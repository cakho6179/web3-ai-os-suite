import { join } from "node:path";
import { Hono } from "hono";
import { cors } from "hono/cors";
import { z } from "zod";
import {
  AuditChain,
  JsonStore,
  errResponse,
  okResponse,
  type AuditEntry,
  type SystemHealth,
} from "@hackathon/core";
import { hashCanonicalPayload } from "@hackathon/web3-core";
import { compileContractByName } from "@hackathon/web3-core/contracts";
import { applyShockToTwin } from "../engine/digitalTwin.js";
import {
  synthesizeInvariantFromFinding,
  updateInvariantEnforcementMode,
} from "../engine/invariantCompiler.js";
import { executeRedTeamSwarm } from "../engine/redTeamSwarm.js";
import { buildEmergencySafeBatch, evaluateUpgradeProposal } from "../engine/upgradeGate.js";
import type {
  ContractsApiPayload,
  PersistedSentinelState,
  RedTeamAgentId,
  SentinelTwinState,
  ShockType,
} from "../shared/types.js";
import { createSeedAuditEntries, createSeedState } from "./seed.js";

const ShockBodySchema = z.object({
  shock: z.enum([
    "none",
    "oracle_stale",
    "lst_depeg_18pct",
    "proxy_upgrade_pr94",
    "flash_liquidity_drop",
  ]),
});

const RedTeamRunSchema = z
  .object({
    agentIds: z
      .array(
        z.enum([
          "flash_loan_arb",
          "oracle_manipulator",
          "rounding_reentrancy",
          "governance_raider",
        ])
      )
      .min(1)
      .max(4)
      .optional(),
  })
  .optional();

const SynthesizeInvariantSchema = z.object({
  findingId: z.string().min(1),
  enforcementMode: z.enum(["SHADOW", "RATE_LIMIT", "HARD_REVERT"]).optional(),
});

const PatchInvariantSchema = z.object({
  enforcementMode: z.enum(["SHADOW", "RATE_LIMIT", "HARD_REVERT"]).optional(),
  active: z.boolean().optional(),
});

export interface CreateAppOptions {
  dataDir?: string;
}

function resolveStorePaths(dataDir?: string): { statePath: string; auditPath: string } {
  if (dataDir === ":memory:") {
    return { statePath: ":memory:", auditPath: ":memory:" };
  }
  const dir = dataDir ?? ".data";
  return {
    statePath: join(dir, "sentineltwin-state.json"),
    auditPath: join(dir, "sentineltwin-audit.json"),
  };
}

function hasFullHardRevertCoverage(state: PersistedSentinelState): boolean {
  const activeHard = state.invariants.filter(
    (inv) => inv.active && inv.enforcementMode === "HARD_REVERT"
  );
  if (activeHard.length === 0) return false;
  const latestRun = state.attackRuns[0];
  return Boolean(latestRun && latestRun.verdict === "IMMUNIZED");
}

function getCompiledSentinelContracts(): ContractsApiPayload {
  const hook = compileContractByName("InvariantCircuitBreakerHook");
  const guard = compileContractByName("ERC7579PolicyGuard");
  return {
    compilerVersion: hook.compilerVersion,
    contracts: [hook, guard],
  };
}

export function createApp(options?: CreateAppOptions) {
  const startedAt = Date.now();
  const { statePath, auditPath } = resolveStorePaths(options?.dataDir);

  const stateStore = new JsonStore<PersistedSentinelState>(statePath, createSeedState());
  const auditStore = new JsonStore<AuditEntry[]>(auditPath, createSeedAuditEntries());
  const auditChain = new AuditChain("sentineltwin-os", auditStore.getState());

  const app = new Hono();
  app.use("*", cors({ origin: "*" }));

  const recordAudit = (input: Parameters<AuditChain["append"]>[0]) => {
    const entry = auditChain.append(input);
    auditStore.reset(auditChain.getRawEntries());
    return entry;
  };

  const hydrateState = (): SentinelTwinState => {
    const raw = stateStore.getState();
    return {
      ...raw,
      auditSummary: auditChain.verifyIntegrity(),
    };
  };

  app.get("/api/health", (c) => {
    const verification = auditChain.verifyIntegrity();
    const contracts = getCompiledSentinelContracts();
    const health: SystemHealth & { contractsCompiled: number } = {
      service: "sentineltwin-os",
      version: "1.0.0",
      status: verification.valid ? "healthy" : "degraded",
      uptimeSeconds: Math.floor((Date.now() - startedAt) / 1000),
      aiMode: "deterministic-fallback",
      auditEntries: verification.count,
      auditIntegrity: verification.valid,
      contractsCompiled: contracts.contracts.length,
      timestamp: new Date().toISOString(),
    };
    return c.json(okResponse(health));
  });

  app.get("/api/state", (c) => {
    return c.json(okResponse(hydrateState()));
  });

  app.get("/api/contracts", (c) => {
    return c.json(okResponse(getCompiledSentinelContracts()));
  });

  app.post("/api/twin/shock", async (c) => {
    const raw = await c.req.json().catch(() => null);
    const parsed = ShockBodySchema.safeParse(raw);
    if (!parsed.success) {
      return c.json(
        errResponse(`Invalid shock payload: ${parsed.error.issues[0]?.message ?? "invalid shock"}`),
        400
      );
    }

    const shock: ShockType = parsed.data.shock;
    const updatedTwin = stateStore.update((draft) => {
      const immunized = shock !== "none" && hasFullHardRevertCoverage(draft);
      const nextTwin = applyShockToTwin(draft.twin, shock, { immunized });
      draft.twin = nextTwin;
      return nextTwin;
    });

    recordAudit({
      actor: "operator:war-room",
      action: "twin.shock_applied",
      target: updatedTwin.protocolName,
      severity:
        shock === "none"
          ? "info"
          : updatedTwin.status === "BREACHED"
          ? "critical"
          : updatedTwin.status === "IMMUNIZED"
          ? "low"
          : "high",
      outcome: updatedTwin.status === "IMMUNIZED" ? "blocked" : "recorded",
      summary: `Injected upstream shock "${shock}" -> status=${updatedTwin.status}, health=${updatedTwin.overallHealthScore}, TVL at risk=$${(updatedTwin.totalTvlAtRiskUsd / 1e6).toFixed(2)}M.`,
      metadata: {
        shock,
        status: updatedTwin.status,
        overallHealthScore: updatedTwin.overallHealthScore,
        totalTvlAtRiskUsd: updatedTwin.totalTvlAtRiskUsd,
      },
    });

    return c.json(okResponse({ twin: updatedTwin, state: hydrateState() }));
  });

  app.post("/api/redteam/run", async (c) => {
    const raw = await c.req.json().catch(() => ({}));
    const parsed = RedTeamRunSchema.safeParse(raw);
    if (!parsed.success) {
      return c.json(
        errResponse(`Invalid red-team payload: ${parsed.error.issues[0]?.message ?? "validation failed"}`),
        400
      );
    }

    const agentIds: RedTeamAgentId[] | undefined = parsed.data?.agentIds;
    const result = stateStore.update((draft) => {
      const exec = executeRedTeamSwarm({
        twin: draft.twin,
        invariants: draft.invariants,
        agentIds,
        runSeq: draft.attackRuns.length + 1,
        findingStartSeq: draft.findings.length + 1,
      });

      draft.attackRuns.unshift(exec.run);
      draft.findings.unshift(...exec.findings);

      // Update per-invariant protection telemetry
      draft.invariants = draft.invariants.map((inv) => {
        const delta = exec.updatedInvariantStats[inv.id];
        if (!delta) return inv;
        return {
          ...inv,
          blockedCount: inv.blockedCount + delta.blockedDelta,
          totalProtectedUsd: inv.totalProtectedUsd + delta.protectedDeltaUsd,
        };
      });

      // Append telemetry chart snapshot
      draft.telemetryHistory.push({
        runId: exec.run.id,
        label: `${exec.run.id} (${exec.run.verdict})`,
        timestamp: exec.run.executedAt,
        potentialDrainUsd: exec.run.totalPotentialDrainUsd,
        actualDrainUsd: exec.run.totalDrainedUsd,
        protectedUsd: exec.run.totalMitigatedUsd,
        verdict: exec.run.verdict,
      });
      if (draft.telemetryHistory.length > 16) {
        draft.telemetryHistory = draft.telemetryHistory.slice(-16);
      }

      // Sync digital twin status with latest attack verdict
      const immunized = exec.run.verdict === "IMMUNIZED";
      const hasActiveExploit = exec.run.exploitedCount > 0;
      draft.twin = applyShockToTwin(draft.twin, draft.twin.activeShock, {
        immunized,
        hasActiveExploit,
        nowIso: exec.run.executedAt,
      });

      return exec;
    });

    recordAudit({
      actor: "swarm:red-team",
      action: "redteam.attack_executed",
      target: result.run.id,
      severity:
        result.run.verdict === "IMMUNIZED"
          ? "info"
          : result.run.verdict === "THROTTLED"
          ? "medium"
          : "critical",
      outcome: result.run.verdict === "IMMUNIZED" ? "blocked" : "recorded",
      summary: `Red-Team Swarm ${result.run.id} verdict=${result.run.verdict} (drained=$${(result.run.totalDrainedUsd / 1e6).toFixed(2)}M, mitigated=$${(result.run.totalMitigatedUsd / 1e6).toFixed(2)}M, blocked=${result.run.blockedCount}/${result.run.agentIds.length}).`,
      metadata: {
        runId: result.run.id,
        verdict: result.run.verdict,
        shockContext: result.run.shockContext,
        totalPotentialDrainUsd: result.run.totalPotentialDrainUsd,
        totalDrainedUsd: result.run.totalDrainedUsd,
        totalMitigatedUsd: result.run.totalMitigatedUsd,
        blockedCount: result.run.blockedCount,
      },
    });

    return c.json(
      okResponse({
        run: result.run,
        findings: result.findings,
        state: hydrateState(),
      })
    );
  });

  app.post("/api/invariants/synthesize", async (c) => {
    const raw = await c.req.json().catch(() => null);
    const parsed = SynthesizeInvariantSchema.safeParse(raw);
    if (!parsed.success) {
      return c.json(
        errResponse(`Invalid invariant synthesis payload: ${parsed.error.issues[0]?.message ?? "invalid input"}`),
        400
      );
    }

    const { findingId, enforcementMode } = parsed.data;
    const current = stateStore.getState();
    const finding = current.findings.find((f) => f.id === findingId);
    if (!finding) {
      return c.json(errResponse(`Finding "${findingId}" not found`), 404);
    }

    const existing = current.invariants.find(
      (inv) => inv.kind === finding.invariantKind
    );

    const synthesized = stateStore.update((draft) => {
      if (existing) {
        const updated = updateInvariantEnforcementMode(existing, {
          enforcementMode: enforcementMode ?? existing.enforcementMode,
          active: true,
        });
        draft.invariants = draft.invariants.map((item) =>
          item.id === existing.id ? updated : item
        );
        return updated;
      }

      const rule = synthesizeInvariantFromFinding({
        finding,
        enforcementMode: enforcementMode ?? "HARD_REVERT",
        seq: draft.invariants.length + 1,
      });
      draft.invariants.unshift(rule);
      return rule;
    });

    recordAudit({
      actor: "compiler:invariant-synth",
      action: existing ? "invariant.updated_from_finding" : "invariant.synthesized",
      target: synthesized.id,
      severity: synthesized.enforcementMode === "HARD_REVERT" ? "low" : "medium",
      outcome: "approved",
      summary: `Synthesized ${synthesized.id} (${synthesized.expression}) mode=${synthesized.enforcementMode} from ${findingId}. 200-tx benign replay FP=${synthesized.falsePositiveRatePct}%.`,
      metadata: {
        ruleId: synthesized.id,
        sourceFindingId: findingId,
        enforcementMode: synthesized.enforcementMode,
        benignReplayCount: synthesized.benignReplayCount,
        falsePositiveRatePct: synthesized.falsePositiveRatePct,
        configureSelector: synthesized.configureSelector,
      },
    });

    return c.json(okResponse({ invariant: synthesized, state: hydrateState() }), existing ? 200 : 201);
  });

  app.patch("/api/invariants/:id", async (c) => {
    const id = c.req.param("id");
    const raw = await c.req.json().catch(() => null);
    const parsed = PatchInvariantSchema.safeParse(raw);
    if (!parsed.success) {
      return c.json(
        errResponse(`Invalid patch payload: ${parsed.error.issues[0]?.message ?? "invalid input"}`),
        400
      );
    }

    const updated = stateStore.update((draft) => {
      const idx = draft.invariants.findIndex((inv) => inv.id === id);
      if (idx === -1) return null;
      const target = draft.invariants[idx]!;
      const next = updateInvariantEnforcementMode(target, parsed.data);
      draft.invariants[idx] = next;
      return next;
    });

    if (!updated) {
      return c.json(errResponse(`Invariant "${id}" not found`), 404);
    }

    recordAudit({
      actor: "operator:firewall",
      action: "invariant.mode_changed",
      target: updated.id,
      severity: updated.enforcementMode === "HARD_REVERT" ? "info" : "medium",
      outcome: "recorded",
      summary: `Updated firewall rule ${updated.id} -> mode=${updated.enforcementMode}, active=${updated.active}.`,
      metadata: {
        ruleId: updated.id,
        enforcementMode: updated.enforcementMode,
        active: updated.active,
      },
    });

    return c.json(okResponse({ invariant: updated, state: hydrateState() }));
  });

  app.post("/api/upgrades/:id/evaluate", async (c) => {
    const id = c.req.param("id");
    const current = stateStore.getState();
    const proposal = current.upgrades.find(
      (u) => u.id === id || u.code.toLowerCase() === id.toLowerCase()
    );
    if (!proposal) {
      return c.json(errResponse(`Upgrade proposal "${id}" not found`), 404);
    }

    const evaluatedCount = current.upgrades.filter((u) => u.clearanceCertificate !== null).length;
    const evaluation = await evaluateUpgradeProposal({
      proposal,
      twin: current.twin,
      invariants: current.invariants,
      certSeq: evaluatedCount + 1,
    });

    stateStore.update((draft) => {
      draft.upgrades = draft.upgrades.map((u) =>
        u.id === proposal.id ? evaluation.proposal : u
      );
    });

    recordAudit({
      actor: "gate:upgrade-verifier",
      action:
        evaluation.certificate.decision === "APPROVED"
          ? "upgrade.approved"
          : "upgrade.blocked",
      target: proposal.code,
      severity: evaluation.certificate.decision === "APPROVED" ? "info" : "critical",
      outcome: evaluation.certificate.decision === "APPROVED" ? "approved" : "blocked",
      summary: `Upgrade Gate ${evaluation.certificate.decision} ${proposal.code} (${evaluation.certificate.certificateId}) with EIP-712 signature by ${evaluation.certificate.eip712Envelope.signer.slice(0, 10)}…`,
      metadata: {
        upgradeId: proposal.id,
        upgradeCode: proposal.code,
        certificateId: evaluation.certificate.certificateId,
        decision: evaluation.certificate.decision,
        exploitsFound: evaluation.certificate.exploitsFound,
        totalDrainedUsd: evaluation.certificate.totalDrainedUsd,
        signer: evaluation.certificate.eip712Envelope.signer,
      },
    });

    return c.json(
      okResponse({
        upgrade: evaluation.proposal,
        certificate: evaluation.certificate,
        state: hydrateState(),
      })
    );
  });

  app.post("/api/playbooks/:id/execute", (c) => {
    const id = c.req.param("id");
    const current = stateStore.getState();
    const playbook = current.playbooks.find(
      (p) => p.id === id || p.code.toLowerCase() === id.toLowerCase()
    );
    if (!playbook) {
      return c.json(errResponse(`Playbook "${id}" not found`), 404);
    }

    const latestRunId = current.attackRuns[0]?.id ?? null;
    if (
      playbook.status === "EXECUTED" &&
      playbook.executedForShock === current.twin.activeShock &&
      playbook.executedForRunId === latestRunId
    ) {
      return c.json(
        errResponse(
          `Playbook ${playbook.code} was already executed for current state (shock=${current.twin.activeShock}, run=${latestRunId ?? "none"}).`
        ),
        409
      );
    }

    const now = new Date().toISOString();
    const incidentHash = hashCanonicalPayload({
      playbookId: playbook.id,
      shock: current.twin.activeShock,
      latestRunId,
      executedAt: now,
    });

    const batch = buildEmergencySafeBatch({
      playbook,
      incidentHash,
    });

    const updatedPlaybook = stateStore.update((draft) => {
      const idx = draft.playbooks.findIndex((p) => p.id === playbook.id);
      if (idx === -1) return null;
      const next = {
        ...draft.playbooks[idx]!,
        status: "EXECUTED" as const,
        executedAt: now,
        executedForShock: draft.twin.activeShock,
        executedForRunId: latestRunId,
        safeBatchTxHash: batch.batchTxHash,
        safeBatchCalls: batch.calls,
        rescueSimulationSummary: batch.rescueSummary,
      };
      draft.playbooks[idx] = next;
      return next;
    });

    if (!updatedPlaybook) {
      return c.json(errResponse(`Playbook "${id}" not found`), 404);
    }

    recordAudit({
      actor: "safe:emergency-multisig",
      action: "playbook.executed",
      target: updatedPlaybook.code,
      severity: "critical",
      outcome: "approved",
      summary: `Executed ${updatedPlaybook.code}: ${updatedPlaybook.name} (${batch.calls.length} encoded Safe batch calls, rescue $${(updatedPlaybook.whitehatRescueUsd / 1e6).toFixed(2)}M).`,
      metadata: {
        playbookId: updatedPlaybook.id,
        safeBatchTxHash: batch.batchTxHash,
        callCount: batch.calls.length,
        shockContext: current.twin.activeShock,
        latestRunId,
      },
    });

    return c.json(okResponse({ playbook: updatedPlaybook, state: hydrateState() }));
  });

  app.get("/api/audit", (c) => {
    const limitParam = c.req.query("limit");
    const limit = limitParam ? Number(limitParam) : undefined;
    const verification = auditChain.verifyIntegrity();
    const entries =
      limit !== undefined && Number.isFinite(limit) ? auditChain.list(limit) : auditChain.list();
    return c.json(okResponse({ verification, entries }));
  });

  app.get("/api/audit/export", (c) => {
    return c.json(okResponse(auditChain.exportBundle()));
  });

  return app;
}
