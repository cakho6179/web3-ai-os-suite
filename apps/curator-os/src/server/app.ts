import { join, resolve } from "node:path";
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
  verifyEip712Artifact,
  type AddressHex,
  type VaultGuardrailConfig,
} from "@hackathon/web3-core";
import { compileContractByName } from "@hackathon/web3-core/contracts";
import {
  LiveEventBus,
  applyProductionMiddleware,
  buildOpenApiSpec,
  mountSseEndpoint,
  mountStaticFrontend,
} from "@hackathon/web3-core/http";
import { getAddress, isAddress, verifyTypedData, type Hex } from "viem";
import { verifyProposalCrossOs } from "../engine/crossOs.js";
import {
  buildCustomProposal,
  generateAgentAlertsForVault,
  synthesizeProposalsForVault,
} from "../engine/curatorAgents.js";
import { CuratorEvmBridge, type SeedMarketCap } from "../engine/evmBridge.js";
import { generateLpRiskMemo } from "../engine/memoGenerator.js";
import { acceptTimelockEntry, executeProposal } from "../engine/roleExecutor.js";
import { runStressScenario } from "../engine/stressEngine.js";
import { computeVaultMetrics } from "../engine/vaultEngine.js";
import { syncLiveYieldsForVaults } from "../engine/yieldFeed.js";
import type {
  CuratorState,
  EvmTxReceipt,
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

const AcceptTimelockSchema = z.object({
  advanceEvmClock: z.boolean().optional(),
});

const CoSignProofSchema = z.object({
  signer: z.string().min(1),
  signature: z.string().regex(/^0x[0-9a-fA-F]+$/, "Signature must be 0x hex"),
});

export interface CreateAppOptions {
  dataDir?: string;
  apiKey?: string;
  sentinelUrl?: string;
  aegisUrl?: string;
  serveStatic?: boolean;
  staticDir?: string;
  fetchFn?: typeof fetch;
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

function collectSeedMarkets(state: CuratorState): SeedMarketCap[] {
  const caps: SeedMarketCap[] = [];
  for (const vault of state.vaults) {
    for (const market of vault.markets) {
      caps.push({ marketId: market.id, supplyCapUsd: market.supplyCapUsd });
    }
  }
  return caps;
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

  const evmBridge = new CuratorEvmBridge();
  const eventBus = new LiveEventBus("curator-os");
  const aiAdapter = new AiAdapter();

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

  const ensureEvmReady = async () => {
    const seedMarkets = collectSeedMarkets(stateStore.getState());
    return evmBridge.ensureInitialized(seedMarkets);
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
  applyProductionMiddleware(app, {
    serviceName: "curator-os",
    version: "2.0.0",
    apiKey: options.apiKey,
  });

  mountSseEndpoint(app, "/api/events", eventBus);

  app.get("/api/openapi.json", (c) => {
    const spec = buildOpenApiSpec({
      title: "CuratorOS Institutional Vault Risk-Ops API",
      version: "2.0.0",
      description:
        "Composable ERC-4626 Vault Curator with embedded EthereumJS Cancun EVM, live DeFiLlama yield sync, AI LP risk memos, cross-OS verification, and EIP-712 MetaMask co-signing.",
      serverUrl: "http://127.0.0.1:4106",
      endpoints: [
        { path: "/api/health", method: "get", summary: "Service health & audit integrity", tags: ["system"] },
        { path: "/api/state", method: "get", summary: "Hydrated vault curator ledger state", tags: ["state"] },
        { path: "/api/contracts", method: "get", summary: "Compiled Solidity contract artifacts", tags: ["evm"] },
        { path: "/api/evm/status", method: "get", summary: "Live embedded EthereumJS Cancun EVM snapshot", tags: ["evm"] },
        { path: "/api/network/live", method: "get", summary: "Live RPC network telemetry", tags: ["evm"] },
        { path: "/api/events", method: "get", summary: "Server-Sent Events live stream", tags: ["events"] },
        { path: "/api/markets/sync-live", method: "post", summary: "Sync live DeFiLlama pool yields", tags: ["markets"] },
        { path: "/api/stress-test", method: "post", summary: "Run contagion & black-swan stress scenario", tags: ["risk"] },
        { path: "/api/proposals/synthesize", method: "post", summary: "Synthesize multi-agent rebalance proposals", tags: ["agents"] },
        { path: "/api/proposals/custom", method: "post", summary: "Submit custom guardrail-checked proposal", tags: ["agents"] },
        { path: "/api/proposals/{id}/execute", method: "post", summary: "Execute Sentinel fast-path or queue Curator timelock on EVM", tags: ["execution"] },
        { path: "/api/proposals/{id}/cross-verify", method: "post", summary: "Cross-OS verification via SentinelTwin + AegisMesh", tags: ["cross-os"] },
        { path: "/api/timelocks/{id}/accept", method: "post", summary: "Accept timelock cap on EVM (409 TimelockNotElapsed if clock not advanced)", tags: ["execution"] },
        { path: "/api/guardrails", method: "patch", summary: "Update institutional vault guardrails", tags: ["governance"] },
        { path: "/api/proofs", method: "get", summary: "List EIP-712 LP risk proof cards", tags: ["proofs"] },
        { path: "/api/proofs/{id}/verify", method: "post", summary: "Cryptographically verify EIP-712 proof card", tags: ["proofs"] },
        { path: "/api/proofs/{id}/memo", method: "post", summary: "Generate AI institutional LP risk memo", tags: ["proofs"] },
        { path: "/api/proofs/{id}/cosign", method: "post", summary: "Attach verified EIP-1193 wallet co-signature", tags: ["proofs"] },
        { path: "/api/audit", method: "get", summary: "Fetch SHA-256 audit ledger", tags: ["audit"] },
        { path: "/api/audit/export", method: "get", summary: "Export signed audit bundle", tags: ["audit"] },
      ],
    });
    return c.json(spec);
  });

  app.get("/api/health", async (c) => {
    await ensureSeededProof();
    const auditEntries = auditStore.getState().entries;
    const verification = AuditChain.verify(auditEntries);
    const payload: SystemHealth & { contractsCompiled: number } = {
      service: "curator-os",
      version: "2.0.0",
      status: verification.valid ? "healthy" : "degraded",
      uptimeSeconds: Math.floor((Date.now() - startedAt) / 1000),
      aiMode: aiAdapter.getMode(),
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

  app.get("/api/evm/status", async (c) => {
    await ensureSeededProof();
    const seedMarkets = collectSeedMarkets(stateStore.getState());
    const snapshot = await evmBridge.getEvmStatusSnapshot(seedMarkets);
    return c.json(okResponse(snapshot));
  });

  app.get("/api/network/live", async (c) => {
    const rpcUrl = c.req.query("rpcUrl");
    const snapshot = await fetchLiveNetworkSnapshot(rpcUrl);
    return c.json(okResponse(snapshot));
  });

  app.post("/api/markets/sync-live", async (c) => {
    await ensureSeededProof();
    const state = stateStore.getState();
    const { updatedVaults, report } = await syncLiveYieldsForVaults(state.vaults, {
      fetchFn: options.fetchFn,
    });

    stateStore.update((draft) => {
      draft.vaults = updatedVaults;
    });

    appendAudit({
      actor: "Yield Feed Sync",
      action: "LIVE_YIELDS_SYNCED",
      target: updatedVaults.map((v) => v.id).join(","),
      severity: "info",
      outcome: "recorded",
      summary: `Synced market benchmark APYs via ${report.source} (${report.matchedPoolsCount} live pool match(es) across ${report.updatedMarkets.length} markets).`,
      metadata: {
        source: report.source,
        matchedPoolsCount: report.matchedPoolsCount,
        checkedAt: report.checkedAt,
        note: report.note ?? null,
      },
    });

    eventBus.emit({
      topic: "markets.synced",
      severity: "info",
      summary: `DeFiLlama yield sync completed (${report.source}, ${report.matchedPoolsCount} matches).`,
      payload: {
        source: report.source,
        matchedPoolsCount: report.matchedPoolsCount,
      },
    });

    return c.json(
      okResponse({
        report,
        state: hydrateState(stateStore.getState(), auditStore.getState().entries),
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

    eventBus.emit({
      topic: "stress.executed",
      severity: scenario.result.withdrawalQueueFrozen ? "critical" : "info",
      summary: `Stress test on ${vault.symbol}: ${scenario.result.badDebtBps} bps bad debt.`,
      payload: {
        vaultId: vault.id,
        scenarioId: scenario.id,
        badDebtBps: scenario.result.badDebtBps,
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

    eventBus.emit({
      topic: "proposals.synthesized",
      severity: "info",
      summary: `Synthesized ${proposals.length} proposals for ${vault.symbol}.`,
      payload: { vaultId: vault.id, proposalIds: proposals.map((p) => p.id) },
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

    eventBus.emit({
      topic: proposal.guardrailCheck.passed ? "proposal.allowed" : "proposal.blocked",
      severity: proposal.guardrailCheck.passed ? "info" : "warn",
      summary: proposal.guardrailCheck.passed
        ? `Custom proposal ${proposal.id} allowed.`
        : `Custom proposal ${proposal.id} BLOCKED by guardrails.`,
      payload: { proposalId: proposal.id, vaultId: vault.id },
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

  app.post("/api/proposals/:id/cross-verify", async (c) => {
    await ensureSeededProof();
    const id = c.req.param("id");
    const state = stateStore.getState();
    const proposal = state.proposals.find((p) => p.id === id);
    if (!proposal) {
      return c.json(errResponse(`Proposal "${id}" not found.`), 404);
    }
    const vault = state.vaults.find((v) => v.id === proposal.vaultId);
    if (!vault) {
      return c.json(errResponse(`Vault "${proposal.vaultId}" not found.`), 404);
    }

    const report = await verifyProposalCrossOs(vault, proposal, {
      sentinelUrl: options.sentinelUrl,
      aegisUrl: options.aegisUrl,
      apiKey: options.apiKey,
      fetchFn: options.fetchFn,
    });

    stateStore.update((draft) => {
      const pIdx = draft.proposals.findIndex((p) => p.id === id);
      if (pIdx >= 0) {
        draft.proposals[pIdx] = {
          ...draft.proposals[pIdx]!,
          crossOsVerification: report,
        };
      }
    });

    appendAudit({
      actor: "Cross-OS Verifier",
      action: "PROPOSAL_CROSS_OS_VERIFIED",
      target: `${vault.id}:${proposal.id}`,
      severity: report.overallApproved ? "info" : "medium",
      outcome: report.overallApproved ? "approved" : "recorded",
      summary: `Cross-OS verification for ${proposal.id}: overallApproved=${report.overallApproved}, sentinel=${report.sentinelCheck.reachable ? (report.sentinelCheck.approved ? "ALLOW" : "DENY") : "OFFLINE"}, aegis=${report.aegisCheck.reachable ? (report.aegisCheck.approved ? "ALLOW" : "DENY") : "OFFLINE"}.`,
      metadata: {
        overallApproved: report.overallApproved,
        sentinelReachable: report.sentinelCheck.reachable,
        sentinelApproved: report.sentinelCheck.approved,
        aegisReachable: report.aegisCheck.reachable,
        aegisApproved: report.aegisCheck.approved,
      },
    });

    eventBus.emit({
      topic: "proposal.cross_verified",
      severity: report.overallApproved ? "info" : "warn",
      summary: `Cross-OS verify ${proposal.id}: ${report.overallApproved ? "ALL APPROVED" : "PARTIAL/OFFLINE"}.`,
      payload: {
        proposalId: proposal.id,
        overallApproved: report.overallApproved,
      },
    });

    return c.json(
      okResponse({
        report,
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

    await ensureEvmReady();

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

    const evmReceipts: EvmTxReceipt[] = [];
    let proofCard = outcome.proofCard;
    let timelockEntry = outcome.timelockEntry;

    if (proposal.rolePath === "SENTINEL_FAST_PATH") {
      const outgoing = proposal.allocations.filter(
        (a) => a.deltaUsd < -0.01 && a.proposedSupplyCapUsd === 0
      );
      for (const out of outgoing) {
        const revokeReceipt = await evmBridge.revokeCapEmergencyOnEvm(out.marketId);
        evmReceipts.push(revokeReceipt);
      }
      if (proofCard) {
        const anchorReceipt = await evmBridge.anchorRiskProofOnEvm(
          proofCard.envelope.payloadHash,
          proofCard.stressScenarioHash,
          Math.round(proofCard.projectedBadDebtAfterUsd)
        );
        evmReceipts.push(anchorReceipt);
        const storedHash = await evmBridge.getAnchoredProofOnEvm(
          proofCard.envelope.payloadHash
        );
        proofCard = {
          ...proofCard,
          evmAnchorReceipt: anchorReceipt,
          evmAnchoredOnChain: storedHash === proofCard.stressScenarioHash,
        };
      }
    } else if (timelockEntry) {
      const submitReceipt = await evmBridge.submitCapOnEvm(
        timelockEntry.marketId,
        timelockEntry.proposedCapUsd
      );
      evmReceipts.push(submitReceipt);
      timelockEntry = {
        ...timelockEntry,
        evmSubmitReceipt: submitReceipt,
      };
    }

    const updatedProposal = {
      ...outcome.updatedProposal,
      evmReceipts,
    };

    stateStore.update((draft) => {
      const vIdx = draft.vaults.findIndex((v) => v.id === vault.id);
      if (vIdx >= 0) draft.vaults[vIdx] = outcome.updatedVault;

      const pIdx = draft.proposals.findIndex((p) => p.id === proposal.id);
      if (pIdx >= 0) draft.proposals[pIdx] = updatedProposal;

      if (timelockEntry) {
        draft.timelocks.push(timelockEntry);
      }
      if (proofCard) {
        draft.proofs.push(proofCard);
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
          ? `Executed emergency cap revocation & anchorRiskProof on Cancun EVM (${evmReceipts.length} tx). Bad debt $${(proposal.badDebtBeforeUsd / 1_000_000).toFixed(2)}M → $${(proposal.badDebtAfterUsd / 1_000_000).toFixed(2)}M. Proof ${proofCard?.id} anchored=${Boolean(proofCard?.evmAnchoredOnChain)}.`
          : `Queued timelock ${timelockEntry?.id} with live EVM submitCap() tx for ${timelockEntry?.marketLabel} (${vault.timelockSeconds / 3600}h delay).`,
      metadata: {
        proposalId: proposal.id,
        rolePath: proposal.rolePath,
        proofId: proofCard?.id ?? null,
        timelockId: timelockEntry?.id ?? null,
        evmTxHashes: evmReceipts.map((r) => r.txHash),
        evmAnchoredOnChain: proofCard?.evmAnchoredOnChain ?? null,
        selectors: updatedProposal.encodedCalls.map((call) => call.selector),
      },
    });

    eventBus.emit({
      topic:
        proposal.rolePath === "SENTINEL_FAST_PATH"
          ? "proposal.executed"
          : "timelock.queued",
      severity: proposal.rolePath === "SENTINEL_FAST_PATH" ? "warn" : "info",
      summary:
        proposal.rolePath === "SENTINEL_FAST_PATH"
          ? `Sentinel executed ${proposal.id} on Cancun EVM (${evmReceipts.length} txs).`
          : `Curator queued timelock ${timelockEntry?.id} on Cancun EVM.`,
      payload: {
        proposalId: proposal.id,
        txCount: evmReceipts.length,
        proofId: proofCard?.id,
        timelockId: timelockEntry?.id,
      },
    });

    return c.json(
      okResponse({
        proposal: updatedProposal,
        timelock: timelockEntry ?? null,
        proof: proofCard ?? null,
        evmReceipts,
        state: hydrateState(stateStore.getState(), auditStore.getState().entries),
      })
    );
  });

  app.post("/api/timelocks/:id/accept", async (c) => {
    await ensureSeededProof();
    const id = c.req.param("id");
    const rawBody = await c.req.json().catch(() => ({}));
    const parsedBody = AcceptTimelockSchema.safeParse(rawBody ?? {});
    const advanceEvmClock = parsedBody.success
      ? parsedBody.data.advanceEvmClock ?? true
      : true;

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

    await ensureEvmReady();
    const acceptReceipt = await evmBridge.acceptCapOnEvm(
      entry.marketId,
      advanceEvmClock
    );

    if (acceptReceipt.status === "REVERTED") {
      const updatedEntry = {
        ...entry,
        lastRevertReceipt: acceptReceipt,
      };
      stateStore.update((draft) => {
        const tIdx = draft.timelocks.findIndex((t) => t.id === entry.id);
        if (tIdx >= 0) draft.timelocks[tIdx] = updatedEntry;
      });

      appendAudit({
        actor: "GuardedERC4626Vault EVM",
        action: "TIMELOCK_ACCEPT_REVERTED",
        target: `${vault.id}:${entry.marketId}`,
        severity: "medium",
        outcome: "blocked",
        summary: `EVM reverted acceptCap(${entry.marketId}) with ${acceptReceipt.decodedError ?? "REVERTED"} (advanceEvmClock=${advanceEvmClock}).`,
        metadata: {
          timelockId: entry.id,
          decodedError: acceptReceipt.decodedError ?? null,
          txHash: acceptReceipt.txHash,
          gasUsed: acceptReceipt.gasUsed,
        },
      });

      eventBus.emit({
        topic: "timelock.reverted",
        severity: "warn",
        summary: `EVM reverted acceptCap on ${entry.id}: ${acceptReceipt.decodedError ?? "REVERTED"}`,
        payload: {
          timelockId: entry.id,
          decodedError: acceptReceipt.decodedError,
          txHash: acceptReceipt.txHash,
        },
      });

      return c.json(
        {
          ok: false,
          error: `EVM reverted: ${acceptReceipt.decodedError ?? "TimelockNotElapsed"} (timelock delay has not elapsed).`,
          data: {
            receipt: acceptReceipt,
            timelock: updatedEntry,
            state: hydrateState(stateStore.getState(), auditStore.getState().entries),
          },
          timestamp: new Date().toISOString(),
        },
        409
      );
    }

    const outcome = acceptTimelockEntry({ vault, entry, proposal });
    const updatedEntry = {
      ...outcome.updatedEntry,
      evmAcceptReceipt: acceptReceipt,
      lastRevertReceipt: undefined,
    };
    const updatedProposal = outcome.updatedProposal
      ? {
          ...outcome.updatedProposal,
          evmReceipts: [...(outcome.updatedProposal.evmReceipts ?? []), acceptReceipt],
        }
      : undefined;

    stateStore.update((draft) => {
      const vIdx = draft.vaults.findIndex((v) => v.id === vault.id);
      if (vIdx >= 0) draft.vaults[vIdx] = outcome.updatedVault;

      const tIdx = draft.timelocks.findIndex((t) => t.id === entry.id);
      if (tIdx >= 0) draft.timelocks[tIdx] = updatedEntry;

      if (updatedProposal) {
        const pIdx = draft.proposals.findIndex((p) => p.id === proposal?.id);
        if (pIdx >= 0) draft.proposals[pIdx] = updatedProposal;
      }
    });

    appendAudit({
      actor: "Curator Role",
      action: "TIMELOCK_CAP_ACCEPTED",
      target: `${vault.id}:${entry.marketId}`,
      severity: "info",
      outcome: "approved",
      summary: `Accepted matured timelock ${entry.id} on Cancun EVM: ${entry.marketLabel} supplyCap updated $${(entry.previousCapUsd / 1_000_000).toFixed(2)}M → $${(entry.proposedCapUsd / 1_000_000).toFixed(2)}M.`,
      metadata: {
        timelockId: entry.id,
        acceptSelector: updatedEntry.acceptCall?.selector ?? null,
        txHash: acceptReceipt.txHash,
        gasUsed: acceptReceipt.gasUsed,
      },
    });

    eventBus.emit({
      topic: "timelock.accepted",
      severity: "info",
      summary: `Accepted matured timelock ${entry.id} on Cancun EVM.`,
      payload: {
        timelockId: entry.id,
        txHash: acceptReceipt.txHash,
      },
    });

    return c.json(
      okResponse({
        timelock: updatedEntry,
        proposal: updatedProposal ?? null,
        receipt: acceptReceipt,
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

    eventBus.emit({
      topic: "guardrails.updated",
      severity: "info",
      summary: `Guardrails updated (cap ${nextGuardrails!.maxSingleCollateralPct}%, floor ${nextGuardrails!.minInstantLiquidityPct}%).`,
      payload: { ...nextGuardrails! },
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
    let evmAnchoredVerified = false;
    if (proof.evmAnchoredOnChain) {
      await ensureEvmReady();
      const stored = await evmBridge.getAnchoredProofOnEvm(proof.envelope.payloadHash);
      evmAnchoredVerified = stored === proof.stressScenarioHash;
    }

    appendAudit({
      actor: "Verifier",
      action: "EIP712_PROOF_VERIFIED",
      target: proof.id,
      severity: valid ? "info" : "critical",
      outcome: valid ? "allowed" : "blocked",
      summary: `Cryptographic EIP-712 verification for ${proof.id}: valid=${valid}, signer=${proof.envelope.signer}, evmAnchoredVerified=${evmAnchoredVerified}.`,
      metadata: {
        valid,
        signer: proof.envelope.signer,
        payloadHash: proof.envelope.payloadHash,
        evmAnchoredVerified,
      },
    });

    return c.json(
      okResponse({
        proofId: proof.id,
        valid,
        evmAnchoredVerified,
        signer: proof.envelope.signer,
        signerRole: proof.envelope.signerRole,
        payloadHash: proof.envelope.payloadHash,
        verifiedAt: new Date().toISOString(),
      })
    );
  });

  app.post("/api/proofs/:id/memo", async (c) => {
    await ensureSeededProof();
    const id = c.req.param("id");
    const state = stateStore.getState();
    const proof = state.proofs.find((p) => p.id === id);
    if (!proof) {
      return c.json(errResponse(`Proof card "${id}" not found.`), 404);
    }
    const proposal = state.proposals.find((p) => p.id === proof.proposalId);

    const memo = await generateLpRiskMemo({ proof, proposal });

    stateStore.update((draft) => {
      const idx = draft.proofs.findIndex((p) => p.id === id);
      if (idx >= 0) {
        draft.proofs[idx] = {
          ...draft.proofs[idx]!,
          memo,
        };
      }
    });

    appendAudit({
      actor: `AI Memo (${memo.provider})`,
      action: "LP_RISK_MEMO_GENERATED",
      target: proof.id,
      severity: "info",
      outcome: "recorded",
      summary: `Generated institutional LP risk memo for ${proof.id} via ${memo.provider} (${memo.mode}).`,
      metadata: {
        mode: memo.mode,
        provider: memo.provider,
      },
    });

    eventBus.emit({
      topic: "proof.memo_generated",
      severity: "info",
      summary: `AI LP Risk Memo generated for ${proof.id} (${memo.provider}).`,
      payload: { proofId: proof.id, mode: memo.mode, provider: memo.provider },
    });

    return c.json(
      okResponse({
        memo,
        state: hydrateState(stateStore.getState(), auditStore.getState().entries),
      })
    );
  });

  app.post("/api/proofs/:id/cosign", async (c) => {
    await ensureSeededProof();
    const id = c.req.param("id");
    const raw = await c.req.json().catch(() => null);
    const parsed = CoSignProofSchema.safeParse(raw);
    if (!parsed.success) {
      return c.json(errResponse(parsed.error.issues.map((i) => i.message).join("; ")), 400);
    }

    if (!isAddress(parsed.data.signer)) {
      return c.json(errResponse("Invalid signer Ethereum address."), 400);
    }

    const signerAddress = getAddress(parsed.data.signer) as AddressHex;
    const signature = parsed.data.signature as Hex;

    const state = stateStore.getState();
    const proof = state.proofs.find((p) => p.id === id);
    if (!proof) {
      return c.json(errResponse(`Proof card "${id}" not found.`), 404);
    }

    let valid = false;
    try {
      valid = await verifyTypedData({
        address: signerAddress,
        domain: {
          name: proof.envelope.domainName,
          version: proof.envelope.domainVersion,
          chainId: proof.envelope.chainId,
        },
        types: proof.envelope.types,
        primaryType: proof.envelope.primaryType,
        message: proof.envelope.message,
        signature,
      });
    } catch {
      valid = false;
    }

    if (!valid) {
      appendAudit({
        actor: signerAddress,
        action: "PROOF_COSIGN_REJECTED",
        target: proof.id,
        severity: "high",
        outcome: "blocked",
        summary: `Rejected invalid EIP-712 co-signature for ${proof.id} claiming signer ${signerAddress}.`,
      });
      return c.json(
        errResponse("Invalid EIP-712 co-signature for the requested signer address."),
        400
      );
    }

    const coSignerEntry = {
      signer: signerAddress,
      signature,
      signedAt: new Date().toISOString(),
      verified: true as const,
    };

    stateStore.update((draft) => {
      const idx = draft.proofs.findIndex((p) => p.id === id);
      if (idx >= 0) {
        const existing = draft.proofs[idx]!.coSigners ?? [];
        const filtered = existing.filter(
          (cs) => cs.signer.toLowerCase() !== signerAddress.toLowerCase()
        );
        draft.proofs[idx] = {
          ...draft.proofs[idx]!,
          coSigners: [...filtered, coSignerEntry],
        };
      }
    });

    appendAudit({
      actor: signerAddress,
      action: "PROOF_COSIGNED",
      target: proof.id,
      severity: "info",
      outcome: "approved",
      summary: `Verified EIP-712 wallet co-signature appended to ${proof.id} by ${signerAddress}.`,
      metadata: {
        signer: signerAddress,
        payloadHash: proof.envelope.payloadHash,
      },
    });

    eventBus.emit({
      topic: "proof.cosigned",
      severity: "info",
      summary: `Proof ${proof.id} co-signed by ${signerAddress.slice(0, 8)}…`,
      payload: { proofId: proof.id, signer: signerAddress },
    });

    return c.json(
      okResponse({
        proofId: proof.id,
        coSigner: coSignerEntry,
        state: hydrateState(stateStore.getState(), auditStore.getState().entries),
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

  if (options.serveStatic) {
    mountStaticFrontend(app, options.staticDir ?? resolve(process.cwd(), "dist"));
  }

  return app;
}
