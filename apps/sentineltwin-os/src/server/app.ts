import { join } from "node:path";
import { Hono } from "hono";
import { z } from "zod";
import {
  AiAdapter,
  AuditChain,
  JsonStore,
  errResponse,
  okResponse,
  type AuditEntry,
  type SystemHealth,
} from "@hackathon/core";
import {
  fetchLiveNetworkSnapshot,
  hashCanonicalPayload,
  type AddressHex,
  type EvmExecutionReceipt,
} from "@hackathon/web3-core";
import { compileContractByName } from "@hackathon/web3-core/contracts";
import {
  LiveEventBus,
  applyProductionMiddleware,
  buildOpenApiSpec,
  mountSseEndpoint,
} from "@hackathon/web3-core/http";
import { applyShockToTwin } from "../engine/digitalTwin.js";
import { SentinelEvmBridge } from "../engine/evmBridge.js";
import {
  synthesizeInvariantFromFinding,
  updateInvariantEnforcementMode,
} from "../engine/invariantCompiler.js";
import {
  buildEvmGuardParamsForFinding,
  executeRedTeamSwarm,
} from "../engine/redTeamSwarm.js";
import {
  analyzeCustomSolidity,
  inspectAddressBytecode,
} from "../engine/solidityAnalyzer.js";
import { buildEmergencySafeBatch, evaluateUpgradeProposal } from "../engine/upgradeGate.js";
import type {
  ContractsApiPayload,
  CrossOsVerifyTxResult,
  EnforcementMode,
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

const AnalyzeSoliditySchema = z.object({
  contractName: z.string().min(1).max(80).default("CustomContract"),
  source: z.string().min(1).max(120_000),
});

const AnalyzeAddressSchema = z.object({
  address: z.string().regex(/^0x[0-9a-fA-F]{40}$/, "Valid 20-byte 0x EVM address required"),
  rpcUrl: z.string().url().optional(),
});

const CrossOsVerifyTxSchema = z.object({
  originOs: z.string().min(1).max(80),
  target: z.string().max(120).optional(),
  tvlUsd: z.number().finite().positive(),
  outflowUsd: z.number().finite().min(0),
  oracleDeviationBps: z.number().finite().min(0).max(65535).optional(),
  postCollateralRatioBps: z.number().finite().min(0).max(65535).optional(),
});

export interface CreateAppOptions {
  dataDir?: string;
  apiKey?: string;
  evmBridge?: SentinelEvmBridge;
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

function pickHighestActiveMode(state: PersistedSentinelState): EnforcementMode {
  const active = state.invariants.filter((inv) => inv.active);
  if (active.some((inv) => inv.enforcementMode === "HARD_REVERT")) return "HARD_REVERT";
  if (active.some((inv) => inv.enforcementMode === "RATE_LIMIT")) return "RATE_LIMIT";
  return "SHADOW";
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
  const aiAdapter = new AiAdapter();
  const evmBridge = options?.evmBridge ?? new SentinelEvmBridge();
  const eventBus = new LiveEventBus("sentineltwin-os");

  const stateStore = new JsonStore<PersistedSentinelState>(statePath, createSeedState());
  const auditStore = new JsonStore<AuditEntry[]>(auditPath, createSeedAuditEntries());
  const auditChain = new AuditChain("sentineltwin-os", auditStore.getState());

  const app = new Hono();
  applyProductionMiddleware(app, {
    serviceName: "sentineltwin-os",
    version: "2.0.0",
    apiKey: options?.apiKey,
  });

  mountSseEndpoint(app, "/api/events", eventBus);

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

  app.get("/api/openapi.json", (c) => {
    const port = process.env.PORT ? Number(process.env.PORT) : 4105;
    const spec = buildOpenApiSpec({
      title: "SentinelTwin OS API",
      version: "2.0.0",
      description:
        "Closed-Loop Smart Contract Digital Twin, Embedded EthereumJS Cancun EVM, AI Red-Team Swarm, Live Solidity Compiler/Auditor, and Runtime Circuit-Breaker Firewall API.",
      serverUrl: `http://127.0.0.1:${port}`,
      endpoints: [
        { path: "/api/health", method: "get", summary: "Service health, audit integrity, and EVM status", tags: ["system"] },
        { path: "/api/state", method: "get", summary: "Full hydrated Digital Twin and firewall state", tags: ["twin"] },
        { path: "/api/contracts", method: "get", summary: "Compiled core Solidity contract artifacts", tags: ["contracts"] },
        { path: "/api/evm/status", method: "get", summary: "Live embedded EthereumJS Cancun EVM snapshot & on-chain config()", tags: ["evm"] },
        { path: "/api/network/live", method: "get", summary: "Live external RPC telemetry (with local fallback)", tags: ["network"] },
        { path: "/api/events", method: "get", summary: "Server-Sent Events live telemetry stream", tags: ["events"] },
        { path: "/api/twin/shock", method: "post", summary: "Inject upstream contagion shock into Digital Twin", tags: ["twin"] },
        { path: "/api/redteam/run", method: "post", summary: "Execute AI Red-Team Swarm with real EVM checkAndGuard receipts", tags: ["redteam"] },
        { path: "/api/invariants/synthesize", method: "post", summary: "Synthesize & deploy invariant on embedded EVM", tags: ["invariants"] },
        { path: "/api/invariants/{id}", method: "patch", summary: "Toggle invariant mode/status and sync on-chain config", tags: ["invariants"] },
        { path: "/api/upgrades/{id}/evaluate", method: "post", summary: "Evaluate governance upgrade & issue EIP-712 certificate", tags: ["upgrades"] },
        { path: "/api/playbooks/{id}/execute", method: "post", summary: "Execute emergencyPause on EVM & emit Safe batch calldata", tags: ["playbooks"] },
        { path: "/api/analyze/solidity", method: "post", summary: "Compile custom Solidity with solc & audit source/bytecode", tags: ["analyzer"] },
        { path: "/api/analyze/address", method: "post", summary: "Inspect live 0x contract bytecode via eth_getCode", tags: ["analyzer"] },
        { path: "/api/cross-os/verify-tx", method: "post", summary: "Cross-OS pre-execution guard check via InvariantCircuitBreakerHook", tags: ["cross-os"] },
        { path: "/api/audit", method: "get", summary: "Retrieve SHA-256 hash-chained audit ledger entries", tags: ["audit"] },
        { path: "/api/audit/export", method: "get", summary: "Export verified audit ledger bundle JSON", tags: ["audit"] },
      ],
    });
    return c.json(spec);
  });

  app.get("/api/health", async (c) => {
    const verification = auditChain.verifyIntegrity();
    const contracts = getCompiledSentinelContracts();
    const evmStatus = await evmBridge.getEvmStatusSnapshot().catch(() => null);
    const health: SystemHealth & {
      contractsCompiled: number;
      evmBlockNumber?: number;
      evmHookAddress?: string;
      evmPaused?: boolean;
    } = {
      service: "sentineltwin-os",
      version: "2.0.0",
      status: verification.valid ? "healthy" : "degraded",
      uptimeSeconds: Math.floor((Date.now() - startedAt) / 1000),
      aiMode: aiAdapter.getMode(),
      auditEntries: verification.count,
      auditIntegrity: verification.valid,
      contractsCompiled: contracts.contracts.length,
      evmBlockNumber: evmStatus?.blockNumber,
      evmHookAddress: evmStatus?.hookAddress,
      evmPaused: evmStatus?.config.paused,
      timestamp: new Date().toISOString(),
    };
    return c.json(okResponse(health));
  });

  app.get("/api/evm/status", async (c) => {
    try {
      const snapshot = await evmBridge.getEvmStatusSnapshot();
      return c.json(okResponse(snapshot));
    } catch (err) {
      return c.json(
        errResponse(err instanceof Error ? err.message : "Failed to query embedded EVM"),
        500
      );
    }
  });

  app.get("/api/network/live", async (c) => {
    const rpcUrl = c.req.query("rpcUrl") || undefined;
    const snapshot = await fetchLiveNetworkSnapshot(rpcUrl);
    return c.json(okResponse(snapshot));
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

    eventBus.emit({
      topic: "twin.shock",
      severity:
        shock === "none" || updatedTwin.status === "IMMUNIZED"
          ? "info"
          : updatedTwin.status === "BREACHED"
          ? "critical"
          : "warn",
      summary: `Shock "${shock}" -> ${updatedTwin.status} (health ${updatedTwin.overallHealthScore}/100)`,
      payload: {
        shock,
        status: updatedTwin.status,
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
    const preState = stateStore.getState();
    const exec = executeRedTeamSwarm({
      twin: preState.twin,
      invariants: preState.invariants,
      agentIds,
      runSeq: preState.attackRuns.length + 1,
      findingStartSeq: preState.findings.length + 1,
    });

    // Execute real checkAndGuard() transactions on embedded EthereumJS Cancun EVM
    let evmRevertCount = 0;
    let evmTotalGas = 0n;
    const evmReceipts: EvmExecutionReceipt[] = [];
    const currentConfig = await evmBridge.readHookConfig();
    let syncedMode: EnforcementMode = currentConfig.enforcementModeLabel;

    for (const finding of exec.findings) {
      const targetMode: EnforcementMode = finding.matchedRuleMode ?? "SHADOW";
      if (targetMode !== syncedMode) {
        await evmBridge.syncHookConfigOnEvm({
          maxBlockOutflowBps: 500,
          maxOracleDeviationBps: 150,
          minCollateralRatioBps: 11500,
          enforcementMode: targetMode,
        });
        syncedMode = targetMode;
      }

      const guardParams = buildEvmGuardParamsForFinding(finding, 84_500_000);
      const receipt = await evmBridge.checkAndGuardOnEvm(
        guardParams.tvlUsd,
        guardParams.outflowUsd,
        guardParams.oracleDeviationBps,
        guardParams.postCollateralRatioBps
      );

      finding.evmReceipt = receipt;
      evmReceipts.push(receipt);
      evmTotalGas += BigInt(receipt.gasUsed);
      if (receipt.status === "REVERTED") {
        evmRevertCount += 1;
        if (receipt.decodedError) {
          const argSuffix = receipt.decodedErrorArgs?.[0]
            ? `(${receipt.decodedErrorArgs[0]})`
            : "";
          finding.revertError = `${receipt.decodedError}${argSuffix}`;
        }
      }
    }

    // Restore global hook mode to reflect the highest active invariant mode
    const restoredMode = pickHighestActiveMode(preState);
    if (restoredMode !== syncedMode) {
      await evmBridge.syncHookConfigOnEvm({
        maxBlockOutflowBps: 500,
        maxOracleDeviationBps: 150,
        minCollateralRatioBps: 11500,
        enforcementMode: restoredMode,
      });
    }

    exec.run.evmRevertCount = evmRevertCount;
    exec.run.evmTotalGasUsed = evmTotalGas.toString();

    stateStore.update((draft) => {
      draft.attackRuns.unshift(exec.run);
      draft.findings.unshift(...exec.findings);

      draft.invariants = draft.invariants.map((inv) => {
        const delta = exec.updatedInvariantStats[inv.id];
        if (!delta) return inv;
        return {
          ...inv,
          blockedCount: inv.blockedCount + delta.blockedDelta,
          totalProtectedUsd: inv.totalProtectedUsd + delta.protectedDeltaUsd,
        };
      });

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

      const immunized = exec.run.verdict === "IMMUNIZED";
      const hasActiveExploit = exec.run.exploitedCount > 0;
      draft.twin = applyShockToTwin(draft.twin, draft.twin.activeShock, {
        immunized,
        hasActiveExploit,
        nowIso: exec.run.executedAt,
      });
    });

    recordAudit({
      actor: "swarm:red-team",
      action: "redteam.attack_executed",
      target: exec.run.id,
      severity:
        exec.run.verdict === "IMMUNIZED"
          ? "info"
          : exec.run.verdict === "THROTTLED"
          ? "medium"
          : "critical",
      outcome: exec.run.verdict === "IMMUNIZED" ? "blocked" : "recorded",
      summary: `Red-Team Swarm ${exec.run.id} verdict=${exec.run.verdict} (drained=$${(exec.run.totalDrainedUsd / 1e6).toFixed(2)}M, mitigated=$${(exec.run.totalMitigatedUsd / 1e6).toFixed(2)}M, blocked=${exec.run.blockedCount}/${exec.run.agentIds.length}, evmReverts=${evmRevertCount}, gas=${evmTotalGas.toString()}).`,
      metadata: {
        runId: exec.run.id,
        verdict: exec.run.verdict,
        shockContext: exec.run.shockContext,
        totalPotentialDrainUsd: exec.run.totalPotentialDrainUsd,
        totalDrainedUsd: exec.run.totalDrainedUsd,
        totalMitigatedUsd: exec.run.totalMitigatedUsd,
        blockedCount: exec.run.blockedCount,
        evmRevertCount,
        evmTotalGasUsed: evmTotalGas.toString(),
      },
    });

    eventBus.emit({
      topic: "redteam.run",
      severity:
        exec.run.verdict === "IMMUNIZED"
          ? "info"
          : exec.run.verdict === "THROTTLED"
          ? "warn"
          : "critical",
      summary: `${exec.run.id}: ${exec.run.verdict} (${evmRevertCount} EVM revert(s), ${evmTotalGas.toString()} gas)`,
      payload: {
        runId: exec.run.id,
        verdict: exec.run.verdict,
        evmRevertCount,
        evmTotalGasUsed: evmTotalGas.toString(),
      },
    });

    return c.json(
      okResponse({
        run: exec.run,
        findings: exec.findings,
        evmReceipts,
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

    const existing = current.invariants.find((inv) => inv.kind === finding.invariantKind);
    const deployedAddresses = await evmBridge.getDeployedAddresses();

    const candidateRule = existing
      ? updateInvariantEnforcementMode(existing, {
          enforcementMode: enforcementMode ?? existing.enforcementMode,
          active: true,
        })
      : synthesizeInvariantFromFinding({
          finding,
          enforcementMode: enforcementMode ?? "HARD_REVERT",
          seq: current.invariants.length + 1,
        });

    const configReceipt = await evmBridge.syncHookConfigOnEvm({
      maxBlockOutflowBps: 500,
      maxOracleDeviationBps: 150,
      minCollateralRatioBps: 11500,
      enforcementMode: candidateRule.enforcementMode,
    });
    const registerReceipt = await evmBridge.registerRuleOnEvm(
      candidateRule.ruleIdBytes32,
      candidateRule.expression,
      candidateRule.thresholdValue
    );
    const evmReceipts = [configReceipt, registerReceipt];

    const synthesized = stateStore.update((draft) => {
      const enriched = {
        ...candidateRule,
        hookContractAddress: deployedAddresses.hookAddress,
        evmReceipts,
      };
      if (existing) {
        draft.invariants = draft.invariants.map((item) =>
          item.id === existing.id ? enriched : item
        );
      } else {
        draft.invariants.unshift(enriched);
      }
      return enriched;
    });

    recordAudit({
      actor: "compiler:invariant-synth",
      action: existing ? "invariant.updated_from_finding" : "invariant.synthesized",
      target: synthesized.id,
      severity: synthesized.enforcementMode === "HARD_REVERT" ? "low" : "medium",
      outcome: "approved",
      summary: `Synthesized ${synthesized.id} (${synthesized.expression}) mode=${synthesized.enforcementMode} from ${findingId} and synced to EVM hook ${deployedAddresses.hookAddress.slice(0, 10)}…. 200-tx benign replay FP=${synthesized.falsePositiveRatePct}%.`,
      metadata: {
        ruleId: synthesized.id,
        sourceFindingId: findingId,
        enforcementMode: synthesized.enforcementMode,
        benignReplayCount: synthesized.benignReplayCount,
        falsePositiveRatePct: synthesized.falsePositiveRatePct,
        configureSelector: synthesized.configureSelector,
        configTxHash: configReceipt.txHash,
        registerTxHash: registerReceipt.txHash,
      },
    });

    eventBus.emit({
      topic: "invariant.synthesized",
      severity: "info",
      summary: `Deployed ${synthesized.id} (${synthesized.enforcementMode}) on embedded EVM`,
      payload: {
        ruleId: synthesized.id,
        enforcementMode: synthesized.enforcementMode,
        txHash: configReceipt.txHash,
      },
    });

    return c.json(
      okResponse({ invariant: synthesized, evmReceipts, state: hydrateState() }),
      existing ? 200 : 201
    );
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

    const current = stateStore.getState();
    const target = current.invariants.find((inv) => inv.id === id);
    if (!target) {
      return c.json(errResponse(`Invariant "${id}" not found`), 404);
    }

    const nextCandidate = updateInvariantEnforcementMode(target, parsed.data);
    const deployedAddresses = await evmBridge.getDeployedAddresses();

    const configReceipt = await evmBridge.syncHookConfigOnEvm({
      maxBlockOutflowBps: 500,
      maxOracleDeviationBps: 150,
      minCollateralRatioBps: 11500,
      enforcementMode: nextCandidate.active ? nextCandidate.enforcementMode : "SHADOW",
    });
    const registerReceipt = await evmBridge.registerRuleOnEvm(
      nextCandidate.ruleIdBytes32,
      nextCandidate.expression,
      nextCandidate.thresholdValue
    );
    const evmReceipts = [configReceipt, registerReceipt];

    const updated = stateStore.update((draft) => {
      const idx = draft.invariants.findIndex((inv) => inv.id === id);
      if (idx === -1) return null;
      const next = {
        ...nextCandidate,
        hookContractAddress: deployedAddresses.hookAddress,
        evmReceipts,
      };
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
      summary: `Updated firewall rule ${updated.id} -> mode=${updated.enforcementMode}, active=${updated.active} (EVM tx=${configReceipt.txHash.slice(0, 12)}…).`,
      metadata: {
        ruleId: updated.id,
        enforcementMode: updated.enforcementMode,
        active: updated.active,
        configTxHash: configReceipt.txHash,
        registerTxHash: registerReceipt.txHash,
      },
    });

    eventBus.emit({
      topic: "invariant.updated",
      severity: updated.enforcementMode === "HARD_REVERT" && updated.active ? "info" : "warn",
      summary: `Rule ${updated.id} -> ${updated.enforcementMode} (${updated.active ? "ACTIVE" : "PAUSED"})`,
      payload: {
        ruleId: updated.id,
        enforcementMode: updated.enforcementMode,
        active: updated.active,
        txHash: configReceipt.txHash,
      },
    });

    return c.json(okResponse({ invariant: updated, evmReceipts, state: hydrateState() }));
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

    eventBus.emit({
      topic: "upgrade.evaluated",
      severity: evaluation.certificate.decision === "APPROVED" ? "info" : "critical",
      summary: `Upgrade ${proposal.code}: ${evaluation.certificate.decision} (${evaluation.certificate.certificateId})`,
      payload: {
        upgradeId: proposal.id,
        decision: evaluation.certificate.decision,
        certificateId: evaluation.certificate.certificateId,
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

  app.post("/api/playbooks/:id/execute", async (c) => {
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

    const deployedAddresses = await evmBridge.getDeployedAddresses();
    const batch = buildEmergencySafeBatch({
      playbook,
      incidentHash,
      targetAddress: deployedAddresses.hookAddress,
    });

    // Execute real emergencyPause + crisis threshold lock on embedded EVM
    const pauseReceipt = await evmBridge.emergencyPauseOnEvm(incidentHash);
    const tightenReceipt = await evmBridge.syncHookConfigOnEvm({
      maxBlockOutflowBps: 250,
      maxOracleDeviationBps: 100,
      minCollateralRatioBps: 12000,
      enforcementMode: "HARD_REVERT",
    });
    const onChainConfig = await evmBridge.readHookConfig();
    const evmReceipts = [pauseReceipt, tightenReceipt];

    const updatedPlaybook = stateStore.update((draft) => {
      const idx = draft.playbooks.findIndex((p) => p.id === playbook.id);
      if (idx === -1) return null;
      const next = {
        ...draft.playbooks[idx]!,
        targetContract: deployedAddresses.hookAddress,
        status: "EXECUTED" as const,
        executedAt: now,
        executedForShock: draft.twin.activeShock,
        executedForRunId: latestRunId,
        safeBatchTxHash: batch.batchTxHash,
        safeBatchCalls: batch.calls,
        rescueSimulationSummary: batch.rescueSummary,
        evmReceipt: pauseReceipt,
        onChainPaused: onChainConfig.paused,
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
      summary: `Executed ${updatedPlaybook.code}: ${updatedPlaybook.name} (${batch.calls.length} encoded Safe batch calls, on-chain paused=${onChainConfig.paused}, tx=${pauseReceipt.txHash.slice(0, 12)}…).`,
      metadata: {
        playbookId: updatedPlaybook.id,
        safeBatchTxHash: batch.batchTxHash,
        callCount: batch.calls.length,
        shockContext: current.twin.activeShock,
        latestRunId,
        onChainPaused: onChainConfig.paused,
        pauseTxHash: pauseReceipt.txHash,
        pauseGasUsed: pauseReceipt.gasUsed,
      },
    });

    eventBus.emit({
      topic: "playbook.executed",
      severity: "critical",
      summary: `Executed ${updatedPlaybook.code} — on-chain emergencyPause confirmed (paused=${onChainConfig.paused})`,
      payload: {
        playbookId: updatedPlaybook.id,
        onChainPaused: onChainConfig.paused,
        txHash: pauseReceipt.txHash,
      },
    });

    return c.json(
      okResponse({
        playbook: updatedPlaybook,
        evmReceipt: pauseReceipt,
        evmReceipts,
        onChainPaused: onChainConfig.paused,
        state: hydrateState(),
      })
    );
  });

  app.post("/api/analyze/solidity", async (c) => {
    const raw = await c.req.json().catch(() => null);
    const parsed = AnalyzeSoliditySchema.safeParse(raw);
    if (!parsed.success) {
      return c.json(
        errResponse(`Invalid Solidity analyze payload: ${parsed.error.issues[0]?.message ?? "invalid input"}`),
        400
      );
    }

    const report = await analyzeCustomSolidity(parsed.data);

    recordAudit({
      actor: "auditor:solc-engine",
      action: "solidity.analyzed",
      target: report.contractName,
      severity:
        report.riskScore >= 60 ? "critical" : report.riskScore >= 25 ? "medium" : "info",
      outcome: report.compileErrors.length > 0 ? "blocked" : "recorded",
      summary: `Compiled & audited ${report.contractName} (solc ${report.compilerVersion}): ${report.findings.length} finding(s), risk=${report.riskScore}/100, bytecode=${report.bytecodeSizeBytes}B, aiMode=${report.aiMode}.`,
      metadata: {
        contractName: report.contractName,
        riskScore: report.riskScore,
        findingsCount: report.findings.length,
        compileErrors: report.compileErrors.length,
        bytecodeSizeBytes: report.bytecodeSizeBytes,
      },
    });

    eventBus.emit({
      topic: "solidity.audited",
      severity: report.riskScore >= 60 ? "critical" : report.riskScore >= 25 ? "warn" : "info",
      summary: `Audited ${report.contractName}: risk ${report.riskScore}/100 (${report.findings.length} findings)`,
      payload: {
        contractName: report.contractName,
        riskScore: report.riskScore,
        findingsCount: report.findings.length,
      },
    });

    return c.json(okResponse(report));
  });

  app.post("/api/analyze/address", async (c) => {
    const raw = await c.req.json().catch(() => null);
    const parsed = AnalyzeAddressSchema.safeParse(raw);
    if (!parsed.success) {
      return c.json(
        errResponse(`Invalid address payload: ${parsed.error.issues[0]?.message ?? "invalid address"}`),
        400
      );
    }

    const report = await inspectAddressBytecode(
      parsed.data.address as AddressHex,
      parsed.data.rpcUrl
    );

    recordAudit({
      actor: "auditor:rpc-inspector",
      action: "address.inspected",
      target: report.address,
      severity: report.riskFlags.length > 0 ? "medium" : "info",
      outcome: "recorded",
      summary: `Inspected ${report.address} via ${report.rpcUrl} (connected=${report.connected}, bytes=${report.bytecodeSizeBytes}, flags=${report.riskFlags.length}).`,
      metadata: {
        address: report.address,
        connected: report.connected,
        bytecodeSizeBytes: report.bytecodeSizeBytes,
        riskFlagsCount: report.riskFlags.length,
      },
    });

    eventBus.emit({
      topic: "address.inspected",
      severity: report.riskFlags.length > 0 ? "warn" : "info",
      summary: `Bytecode check ${report.address.slice(0, 10)}… (${report.connected ? `${report.bytecodeSizeBytes}B` : "offline"})`,
      payload: {
        address: report.address,
        connected: report.connected,
        bytecodeSizeBytes: report.bytecodeSizeBytes,
      },
    });

    return c.json(okResponse(report));
  });

  app.post("/api/cross-os/verify-tx", async (c) => {
    const raw = await c.req.json().catch(() => null);
    const parsed = CrossOsVerifyTxSchema.safeParse(raw);
    if (!parsed.success) {
      return c.json(
        errResponse(`Invalid cross-OS verify-tx payload: ${parsed.error.issues[0]?.message ?? "invalid input"}`),
        400
      );
    }

    const { originOs, target, tvlUsd, outflowUsd } = parsed.data;
    const oracleDeviationBps = parsed.data.oracleDeviationBps ?? 25;
    const postCollateralRatioBps = parsed.data.postCollateralRatioBps ?? 12800;

    const deployed = await evmBridge.getDeployedAddresses();
    const hookConfig = await evmBridge.readHookConfig();
    const evmReceipt = await evmBridge.checkAndGuardOnEvm(
      tvlUsd,
      outflowUsd,
      oracleDeviationBps,
      postCollateralRatioBps
    );

    let safe = true;
    let blocked = false;
    let reason = `Cleared by InvariantCircuitBreakerHook (${hookConfig.enforcementModeLabel} mode, gas=${evmReceipt.gasUsed}).`;

    if (evmReceipt.status === "REVERTED") {
      safe = false;
      blocked = true;
      reason = `Blocked by on-chain revert: ${evmReceipt.decodedError ?? "REVERTED"}${
        evmReceipt.decodedErrorArgs?.length ? `(${evmReceipt.decodedErrorArgs.join(", ")})` : ""
      }`;
    } else if (Array.isArray(evmReceipt.returnData) && evmReceipt.returnData[0] === false) {
      safe = false;
      blocked = true;
      reason = `Violated invariant on-chain (${hookConfig.enforcementModeLabel} mode): rule=${String(
        evmReceipt.returnData[1] ?? "UNKNOWN"
      )}`;
    }

    const result: CrossOsVerifyTxResult = {
      safe,
      blocked,
      originOs,
      target,
      reason,
      hookAddress: deployed.hookAddress,
      evmReceipt,
    };

    recordAudit({
      actor: `cross-os:${originOs}`,
      action: "cross_os.verify_tx",
      target: target ?? deployed.hookAddress,
      severity: blocked ? "high" : "info",
      outcome: blocked ? "blocked" : "approved",
      summary: `Cross-OS pre-flight from ${originOs}: safe=${safe}, blocked=${blocked}, outflow=$${outflowUsd.toLocaleString()}/$${tvlUsd.toLocaleString()} (${reason}).`,
      metadata: {
        originOs,
        safe,
        blocked,
        txHash: evmReceipt.txHash,
        gasUsed: evmReceipt.gasUsed,
      },
    });

    eventBus.emit({
      topic: "cross_os.verify_tx",
      severity: blocked ? "warn" : "info",
      summary: `Cross-OS tx from ${originOs}: ${blocked ? "BLOCKED" : "SAFE"}`,
      payload: { originOs, safe, blocked, txHash: evmReceipt.txHash },
    });

    return c.json(okResponse(result));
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
