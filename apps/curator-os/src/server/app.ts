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
import {
  verifyEip712Artifact,
  type VaultGuardrailConfig,
} from "@hackathon/web3-core";
import { compileContractByName } from "@hackathon/web3-core/contracts";
import {
  buildCustomProposal,
  generateAgentAlertsForVault,
  synthesizeProposalsForVault,
} from "../engine/curatorAgents.js";
import { acceptTimelockEntry, executeProposal } from "../engine/roleExecutor.js";
import { runStressScenario } from "../engine/stressEngine.js";
import { computeVaultMetrics } from "../engine/vaultEngine.js";
import type {
  CuratorState,
  HydratedCuratorState,
  HydratedVaultView,
} from "../shared/types.js";
import {
  createHistoricalProofCard,
  createSeedAuditEntries,
  createSeedState,
} from "./seed.js";

const StressTestSchema = z.object({
  vaultId: z.string().min(1),
  scenarioName: z.string().min(3).max(160).optional(),
  presetKey: z.string().max(64).optional(),
  collateralDepegPct: z.number().min(0).max(90),
  ethCrashPct: z.number().min(0).max(90),
  dexLiquidityDropPct: z.number().min(0).max(95),
  oracleFreeze: z.boolean(),
  whaleRedemptionPct: z.number().min(0).max(100),
});

const SynthesizeSchema = z.object({
  vaultId: z.string().min(1),
  scenarioId: z.string().min(1).optional(),
});

const CustomProposalSchema = z.object({
  vaultId: z.string().min(1),
  scenarioId: z.string().min(1).optional(),
  title: z.string().min(3).max(180).optional(),
  targetMarketId: z.string().min(1),
  targetAllocationPct: z.number().min(0).max(100),
  rolePath: z.enum(["SENTINEL_FAST_PATH", "CURATOR_TIMELOCK_PATH"]).optional(),
});

const UpdateGuardrailsSchema = z.object({
  maxSingleCollateralPct: z.number().min(5).max(90).optional(),
  minInstantLiquidityPct: z.number().min(0).max(60).optional(),
  maxProjectedBadDebtBps: z.number().min(0).max(500).optional(),
});

export interface CreateAppOptions {
  dataDir?: string;
}

function hydrateState(
  state: CuratorState,
  auditEntries: AuditEntry[]
): HydratedCuratorState {
  const vaults: HydratedVaultView[] = state.vaults.map((vault) => {
    const metrics = computeVaultMetrics(vault);
    const matching = state.stressScenarios.filter((s) => s.vaultId === vault.id);
    const latestScenario = matching.length > 0 ? matching[matching.length - 1]! : null;
    return {
      ...vault,
      metrics,
      latestScenario,
    };
  });

  const verification = AuditChain.verify(auditEntries);
  return {
    vaults,
    guardrails: state.guardrails,
    stressScenarios: [...state.stressScenarios].reverse(),
    alerts: [...state.alerts].reverse(),
    proposals: [...state.proposals].reverse(),
    timelocks: [...state.timelocks].reverse(),
    proofs: [...state.proofs].reverse(),
    auditCount: auditEntries.length,
    auditIntegrity: verification.valid,
  };
}

function nextId(existingIds: string[], prefix: string): string {
  let max = 0;
  const re = new RegExp(`^${prefix}-(\\d+)$`);
  for (const id of existingIds) {
    const match = id.match(re);
    if (match?.[1]) {
      max = Math.max(max, Number(match[1]));
    }
  }
  return `${prefix}-${String(max + 1).padStart(3, "0")}`;
}

export function createApp(options: CreateAppOptions = {}) {
  const startedAt = Date.now();
  const dataDir = options.dataDir ?? ".data";
  const inMemory = dataDir === ":memory:";

  const statePath = inMemory ? ":memory:" : join(dataDir, "curator-state.json");
  const auditPath = inMemory ? ":memory:" : join(dataDir, "curator-audit.json");

  const stateStore = new JsonStore<CuratorState>(statePath, createSeedState());
  const auditStore = new JsonStore<{ entries: AuditEntry[] }>(auditPath, {
    entries: createSeedAuditEntries(),
  });

  let seededProofPromise: Promise<void> | null = null;
  const ensureSeededProof = async (): Promise<void> => {
    const current = stateStore.getState();
    if (current.proofs.length > 0) return;
    if (!seededProofPromise) {
      seededProofPromise = (async () => {
        const snapshot = stateStore.getState();
        if (snapshot.proofs.length > 0) return;
        const card = await createHistoricalProofCard(snapshot);
        stateStore.update((draft) => {
          if (draft.proofs.length === 0) {
            draft.proofs.push(card);
          }
        });
      })();
    }
    await seededProofPromise;
  };

  const appendAudit = (input: Parameters<AuditChain["append"]>[0]): AuditEntry => {
    let created: AuditEntry | undefined;
    auditStore.update((draft) => {
      const chain = new AuditChain("curator-os", draft.entries);
      created = chain.append(input);
      draft.entries = chain.getRawEntries();
    });
    return created!;
  };

  const app = new Hono();
  app.use("*", cors({ origin: "*" }));

  app.get("/api/health", async (c) => {
    await ensureSeededProof();
    const auditEntries = auditStore.getState().entries;
    const verification = AuditChain.verify(auditEntries);
    const payload: SystemHealth & { contractsCompiled: number } = {
      service: "curator-os",
      version: "1.0.0",
      status: verification.valid ? "healthy" : "degraded",
      uptimeSeconds: Math.floor((Date.now() - startedAt) / 1000),
      aiMode: "deterministic-fallback",
      auditEntries: auditEntries.length,
      auditIntegrity: verification.valid,
      contractsCompiled: 2,
      timestamp: new Date().toISOString(),
    };
    return c.json(okResponse(payload));
  });

  app.get("/api/state", async (c) => {
    await ensureSeededProof();
    const state = stateStore.getState();
    const auditEntries = auditStore.getState().entries;
    return c.json(okResponse(hydrateState(state, auditEntries)));
  });

  app.get("/api/contracts", (c) => {
    const guardedVault = compileContractByName("GuardedERC4626Vault");
    const policyGuard = compileContractByName("ERC7579PolicyGuard");
    return c.json(
      okResponse({
        contracts: [guardedVault, policyGuard],
        totalCompiled: 2,
        totalErrors: guardedVault.errors.length + policyGuard.errors.length,
      })
    );
  });

  app.post("/api/stress-test", async (c) => {
    await ensureSeededProof();
    const raw = await c.req.json().catch(() => null);
    const parsed = StressTestSchema.safeParse(raw);
    if (!parsed.success) {
      return c.json(errResponse(parsed.error.issues.map((i) => i.message).join("; ")), 400);
    }

    const input = parsed.data;
    const state = stateStore.getState();
    const vault = state.vaults.find((v) => v.id === input.vaultId);
    if (!vault) {
      return c.json(errResponse(`Vault "${input.vaultId}" not found.`), 404);
    }

    const scenarioId = nextId(
      state.stressScenarios.map((s) => s.id),
      "scen"
    );
    const scenarioName =
      input.scenarioName ??
      `Stress Test (-${input.collateralDepegPct}% Depeg / -${input.dexLiquidityDropPct}% Liq)`;

    const scenario = runStressScenario({
      id: scenarioId,
      vault,
      scenarioName,
      presetKey: input.presetKey,
      shock: {
        collateralDepegPct: input.collateralDepegPct,
        ethCrashPct: input.ethCrashPct,
        dexLiquidityDropPct: input.dexLiquidityDropPct,
        oracleFreeze: input.oracleFreeze,
        whaleRedemptionPct: input.whaleRedemptionPct,
      },
      guardrails: state.guardrails,
    });

    const newAlerts = generateAgentAlertsForVault(vault, scenario, state.guardrails);

    stateStore.update((draft) => {
      draft.stressScenarios.push(scenario);
      draft.alerts = draft.alerts.filter((a) => a.vaultId !== vault.id);
      draft.alerts.push(...newAlerts);
    });

    appendAudit({
      actor: "Stress Engine",
      action: "STRESS_SCENARIO_EXECUTED",
      target: vault.id,
      severity:
        scenario.result.totalBadDebtUsd > 500_000 || scenario.result.withdrawalQueueFrozen
          ? "critical"
          : scenario.result.totalBadDebtUsd > 0
            ? "high"
            : "info",
      outcome: scenario.guardrailCheck.passed ? "allowed" : "recorded",
      summary: `${vault.name}: "${scenario.name}" produced $${(scenario.result.totalBadDebtUsd / 1_000_000).toFixed(2)}M bad debt (${scenario.result.badDebtBps} bps), queueFrozen=${scenario.result.withdrawalQueueFrozen}.`,
      metadata: {
        scenarioId: scenario.id,
        badDebtUsd: scenario.result.totalBadDebtUsd,
        badDebtBps: scenario.result.badDebtBps,
        liquidityGapUsd: scenario.result.liquidityGapUsd,
        withdrawalQueueFrozen: scenario.result.withdrawalQueueFrozen,
      },
    });

    return c.json(
      okResponse({
        scenario,
        alerts: newAlerts,
        state: hydrateState(stateStore.getState(), auditStore.getState().entries),
      })
    );
  });

  app.post("/api/proposals/synthesize", async (c) => {
    await ensureSeededProof();
    const raw = await c.req.json().catch(() => null);
    const parsed = SynthesizeSchema.safeParse(raw);
    if (!parsed.success) {
      return c.json(errResponse(parsed.error.issues.map((i) => i.message).join("; ")), 400);
    }

    const { vaultId, scenarioId } = parsed.data;
    const state = stateStore.getState();
    const vault = state.vaults.find((v) => v.id === vaultId);
    if (!vault) {
      return c.json(errResponse(`Vault "${vaultId}" not found.`), 404);
    }

    const vaultScenarios = state.stressScenarios.filter((s) => s.vaultId === vaultId);
    const scenario = scenarioId
      ? state.stressScenarios.find((s) => s.id === scenarioId)
      : vaultScenarios[vaultScenarios.length - 1];

    if (!scenario) {
      return c.json(errResponse(`No stress scenario found for vault "${vaultId}".`), 404);
    }

    const existingIds = state.proposals.map((p) => p.id);
    let baseNum = 0;
    for (const id of existingIds) {
      const m = id.match(/^prop-(\d+)$/);
      if (m?.[1]) baseNum = Math.max(baseNum, Number(m[1]));
    }

    const proposals = synthesizeProposalsForVault({
      vault,
      scenario,
      guardrails: state.guardrails,
      nextProposalId: (idx) => `prop-${String(baseNum + idx + 1).padStart(3, "0")}`,
    });

    const alerts = generateAgentAlertsForVault(vault, scenario, state.guardrails);

    stateStore.update((draft) => {
      draft.proposals.push(...proposals);
      draft.alerts = draft.alerts.filter((a) => a.vaultId !== vault.id);
      draft.alerts.push(...alerts);
    });

    appendAudit({
      actor: "Multi-Agent Synthesizer",
      action: "PROPOSALS_SYNTHESIZED",
      target: vault.id,
      severity: "info",
      outcome: "recorded",
      summary: `Synthesized ${proposals.length} rebalance proposals (${proposals.map((p) => p.rolePath).join(", ")}) for ${vault.name}.`,
      metadata: {
        scenarioId: scenario.id,
        proposalIds: proposals.map((p) => p.id),
      },
    });

    return c.json(
      okResponse({
        proposals,
        alerts,
        state: hydrateState(stateStore.getState(), auditStore.getState().entries),
      })
    );
  });

  app.post("/api/proposals/custom", async (c) => {
    await ensureSeededProof();
    const raw = await c.req.json().catch(() => null);
    const parsed = CustomProposalSchema.safeParse(raw);
    if (!parsed.success) {
      return c.json(errResponse(parsed.error.issues.map((i) => i.message).join("; ")), 400);
    }

    const input = parsed.data;
    const state = stateStore.getState();
    const vault = state.vaults.find((v) => v.id === input.vaultId);
    if (!vault) {
      return c.json(errResponse(`Vault "${input.vaultId}" not found.`), 404);
    }

    const market = vault.markets.find((m) => m.id === input.targetMarketId);
    if (!market) {
      return c.json(
        errResponse(`Market "${input.targetMarketId}" not found in vault "${input.vaultId}".`),
        404
      );
    }

    const vaultScenarios = state.stressScenarios.filter((s) => s.vaultId === vault.id);
    const scenario = input.scenarioId
      ? state.stressScenarios.find((s) => s.id === input.scenarioId)
      : vaultScenarios[vaultScenarios.length - 1];
    if (!scenario) {
      return c.json(errResponse(`No stress scenario available for vault "${vault.id}".`), 404);
    }

    const proposalId = nextId(
      state.proposals.map((p) => p.id),
      "prop"
    );
    const proposal = buildCustomProposal({
      id: proposalId,
      vault,
      scenario,
      guardrails: state.guardrails,
      title:
        input.title ??
        `Custom Allocation: ${input.targetAllocationPct.toFixed(1)}% in ${market.label}`,
      targetMarketId: market.id,
      targetAllocationPct: input.targetAllocationPct,
      rolePath: input.rolePath,
    });

    stateStore.update((draft) => {
      draft.proposals.push(proposal);
    });

    appendAudit({
      actor: "Deterministic Guardrail Engine",
      action: proposal.guardrailCheck.passed
        ? "CUSTOM_PROPOSAL_ALLOWED"
        : "CUSTOM_PROPOSAL_BLOCKED",
      target: `${vault.id}:${market.id}`,
      severity: proposal.guardrailCheck.passed ? "info" : "high",
      outcome: proposal.guardrailCheck.passed ? "allowed" : "blocked",
      summary: proposal.guardrailCheck.passed
        ? `Custom proposal ${proposal.id} (${input.targetAllocationPct}% ${market.collateral}) passed all guardrails.`
        : `BLOCKED ${proposal.id}: ${proposal.guardrailCheck.violations.join(" ")}`,
      metadata: {
        proposalId: proposal.id,
        targetAllocationPct: input.targetAllocationPct,
        violations: proposal.guardrailCheck.violations,
      },
    });

    if (!proposal.guardrailCheck.passed) {
      return c.json(
        {
          ok: false,
          error: `Blocked by institutional guardrails: ${proposal.guardrailCheck.violations.join(" ")}`,
          data: {
            proposal,
            violations: proposal.guardrailCheck.violations,
            state: hydrateState(stateStore.getState(), auditStore.getState().entries),
          },
          timestamp: new Date().toISOString(),
        },
        422
      );
    }

    return c.json(
      okResponse({
        proposal,
        state: hydrateState(stateStore.getState(), auditStore.getState().entries),
      })
    );
  });

  app.post("/api/proposals/:id/execute", async (c) => {
    await ensureSeededProof();
    const id = c.req.param("id");
    const state = stateStore.getState();
    const proposal = state.proposals.find((p) => p.id === id);
    if (!proposal) {
      return c.json(errResponse(`Proposal "${id}" not found.`), 404);
    }
    if (proposal.status === "BLOCKED") {
      return c.json(
        errResponse(
          `Proposal "${id}" is BLOCKED by institutional guardrails and cannot execute.`
        ),
        422
      );
    }
    if (proposal.status === "EXECUTED" || proposal.status === "PENDING_TIMELOCK") {
      return c.json(
        errResponse(
          `Proposal "${id}" has already transitioned to status ${proposal.status}.`
        ),
        409
      );
    }

    const vault = state.vaults.find((v) => v.id === proposal.vaultId);
    const scenario = state.stressScenarios.find((s) => s.id === proposal.scenarioId);
    if (!vault || !scenario) {
      return c.json(errResponse("Referenced vault or stress scenario not found."), 404);
    }

    const proofId = nextId(
      state.proofs.map((p) => p.id),
      "proof"
    );
    const timelockId = nextId(
      state.timelocks.map((t) => t.id),
      "tl"
    );

    const outcome = await executeProposal({
      vault,
      proposal,
      scenario,
      proofId,
      timelockId,
    });

    stateStore.update((draft) => {
      const vIdx = draft.vaults.findIndex((v) => v.id === vault.id);
      if (vIdx >= 0) draft.vaults[vIdx] = outcome.updatedVault;

      const pIdx = draft.proposals.findIndex((p) => p.id === proposal.id);
      if (pIdx >= 0) draft.proposals[pIdx] = outcome.updatedProposal;

      if (outcome.timelockEntry) {
        draft.timelocks.push(outcome.timelockEntry);
      }
      if (outcome.proofCard) {
        draft.proofs.push(outcome.proofCard);
      }
    });

    appendAudit({
      actor:
        proposal.rolePath === "SENTINEL_FAST_PATH"
          ? "Sentinel Role"
          : "Curator Role",
      action:
        proposal.rolePath === "SENTINEL_FAST_PATH"
          ? "SENTINEL_FAST_PATH_EXECUTED"
          : "CURATOR_TIMELOCK_QUEUED",
      target: `${vault.id}:${proposal.id}`,
      severity: proposal.rolePath === "SENTINEL_FAST_PATH" ? "high" : "info",
      outcome: "approved",
      summary:
        proposal.rolePath === "SENTINEL_FAST_PATH"
          ? `Executed emergency cap revocation & rotation. Bad debt $${(proposal.badDebtBeforeUsd / 1_000_000).toFixed(2)}M → $${(proposal.badDebtAfterUsd / 1_000_000).toFixed(2)}M. Signed EIP-712 proof ${outcome.proofCard?.id}.`
          : `Queued timelock ${outcome.timelockEntry?.id} for ${outcome.timelockEntry?.marketLabel} (${vault.timelockSeconds / 3600}h delay).`,
      metadata: {
        proposalId: proposal.id,
        rolePath: proposal.rolePath,
        proofId: outcome.proofCard?.id ?? null,
        timelockId: outcome.timelockEntry?.id ?? null,
        selectors: outcome.updatedProposal.encodedCalls.map((call) => call.selector),
      },
    });

    return c.json(
      okResponse({
        proposal: outcome.updatedProposal,
        timelock: outcome.timelockEntry ?? null,
        proof: outcome.proofCard ?? null,
        state: hydrateState(stateStore.getState(), auditStore.getState().entries),
      })
    );
  });

  app.post("/api/timelocks/:id/accept", async (c) => {
    await ensureSeededProof();
    const id = c.req.param("id");
    const state = stateStore.getState();
    const entry = state.timelocks.find((t) => t.id === id);
    if (!entry) {
      return c.json(errResponse(`Timelock entry "${id}" not found.`), 404);
    }
    if (entry.status === "ACCEPTED") {
      return c.json(
        errResponse(`Timelock entry "${id}" has already been accepted.`),
        409
      );
    }

    const vault = state.vaults.find((v) => v.id === entry.vaultId);
    if (!vault) {
      return c.json(errResponse(`Vault "${entry.vaultId}" not found.`), 404);
    }
    const proposal = state.proposals.find((p) => p.id === entry.proposalId);

    const outcome = acceptTimelockEntry({ vault, entry, proposal });

    stateStore.update((draft) => {
      const vIdx = draft.vaults.findIndex((v) => v.id === vault.id);
      if (vIdx >= 0) draft.vaults[vIdx] = outcome.updatedVault;

      const tIdx = draft.timelocks.findIndex((t) => t.id === entry.id);
      if (tIdx >= 0) draft.timelocks[tIdx] = outcome.updatedEntry;

      if (outcome.updatedProposal) {
        const pIdx = draft.proposals.findIndex((p) => p.id === proposal?.id);
        if (pIdx >= 0) draft.proposals[pIdx] = outcome.updatedProposal;
      }
    });

    appendAudit({
      actor: "Curator Role",
      action: "TIMELOCK_CAP_ACCEPTED",
      target: `${vault.id}:${entry.marketId}`,
      severity: "info",
      outcome: "approved",
      summary: `Accepted matured timelock ${entry.id}: ${entry.marketLabel} supplyCap updated $${(entry.previousCapUsd / 1_000_000).toFixed(2)}M → $${(entry.proposedCapUsd / 1_000_000).toFixed(2)}M.`,
      metadata: {
        timelockId: entry.id,
        acceptSelector: outcome.updatedEntry.acceptCall?.selector ?? null,
      },
    });

    return c.json(
      okResponse({
        timelock: outcome.updatedEntry,
        proposal: outcome.updatedProposal ?? null,
        state: hydrateState(stateStore.getState(), auditStore.getState().entries),
      })
    );
  });

  app.patch("/api/guardrails", async (c) => {
    await ensureSeededProof();
    const raw = await c.req.json().catch(() => null);
    const parsed = UpdateGuardrailsSchema.safeParse(raw);
    if (!parsed.success) {
      return c.json(errResponse(parsed.error.issues.map((i) => i.message).join("; ")), 400);
    }

    let nextGuardrails: VaultGuardrailConfig | undefined;
    stateStore.update((draft) => {
      draft.guardrails = {
        ...draft.guardrails,
        ...parsed.data,
      };
      nextGuardrails = draft.guardrails;
    });

    appendAudit({
      actor: "Risk Committee",
      action: "GUARDRAILS_UPDATED",
      target: "global-guardrails",
      severity: "medium",
      outcome: "approved",
      summary: `Updated institutional guardrails: maxCollateral=${nextGuardrails!.maxSingleCollateralPct}%, minLiquidity=${nextGuardrails!.minInstantLiquidityPct}%, maxBadDebt=${nextGuardrails!.maxProjectedBadDebtBps} bps.`,
      metadata: { ...nextGuardrails! },
    });

    return c.json(
      okResponse({
        guardrails: nextGuardrails!,
        state: hydrateState(stateStore.getState(), auditStore.getState().entries),
      })
    );
  });

  app.get("/api/proofs", async (c) => {
    await ensureSeededProof();
    return c.json(okResponse([...stateStore.getState().proofs].reverse()));
  });

  app.post("/api/proofs/:id/verify", async (c) => {
    await ensureSeededProof();
    const id = c.req.param("id");
    const proof = stateStore.getState().proofs.find((p) => p.id === id);
    if (!proof) {
      return c.json(errResponse(`Proof card "${id}" not found.`), 404);
    }

    const valid = await verifyEip712Artifact(proof.envelope);
    appendAudit({
      actor: "Verifier",
      action: "EIP712_PROOF_VERIFIED",
      target: proof.id,
      severity: valid ? "info" : "critical",
      outcome: valid ? "allowed" : "blocked",
      summary: `Cryptographic EIP-712 verification for ${proof.id}: valid=${valid}, signer=${proof.envelope.signer}.`,
      metadata: {
        valid,
        signer: proof.envelope.signer,
        payloadHash: proof.envelope.payloadHash,
      },
    });

    return c.json(
      okResponse({
        proofId: proof.id,
        valid,
        signer: proof.envelope.signer,
        signerRole: proof.envelope.signerRole,
        payloadHash: proof.envelope.payloadHash,
        verifiedAt: new Date().toISOString(),
      })
    );
  });

  app.get("/api/audit", (c) => {
    const entries = auditStore.getState().entries;
    const verification = AuditChain.verify(entries);
    return c.json(
      okResponse({
        verification,
        entries: [...entries].reverse(),
      })
    );
  });

  app.get("/api/audit/export", (c) => {
    const entries = auditStore.getState().entries;
    const chain = new AuditChain("curator-os", entries);
    return c.json(okResponse(chain.exportBundle()));
  });

  return app;
}
