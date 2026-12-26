import { randomUUID } from "node:crypto";
import { resolve } from "node:path";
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
  SANDBOX_ACCOUNTS,
  buildX402Header,
  computeExactSplitPayouts,
  evaluatePolicyStack,
  fetchLiveNetworkSnapshot,
  hashCanonicalPayload,
  parseX402Header,
  type X402EscrowRecord,
  type X402PaymentHeader,
} from "@hackathon/web3-core";
import { compileContractByName } from "@hackathon/web3-core/contracts";
import {
  LiveEventBus,
  applyProductionMiddleware,
  buildOpenApiSpec,
  mountSseEndpoint,
} from "@hackathon/web3-core/http";
import { architectWorkflowWithAi } from "../engine/aiArchitect.js";
import { AegisEvmBridge } from "../engine/evmBridge.js";
import {
  ConflictError,
  NotFoundError,
  createSignedSessionGrant,
  revokeSessionGrant,
  signApprovalDecision,
} from "../engine/policyFirewall.js";
import { replayRunAgainstPolicy } from "../engine/preflightReplay.js";
import { executeWorkflowRun } from "../engine/workflowRunner.js";
import type {
  AegisEvmStatusResponse,
  AegisMeshMetrics,
  AegisMeshSnapshot,
  AegisMeshState,
  ComposableWorkflow,
  ContractsBundleResponse,
  CrossOsAuthorizeResponse,
  X402ChallengeInvoice,
} from "../shared/types.js";
import { createBaseSeedState, hydrateSeedSessions } from "./seed.js";

const AddressSchema = z.string().regex(/^0x[0-9a-fA-F]{40}$/, "Invalid EVM address") as z.ZodType<`0x${string}`>;
const SelectorSchema = z.string().regex(/^0x[0-9a-fA-F]{8}$/, "Invalid 4-byte selector");

const DagNodeSchema = z.object({
  id: z.string().min(1).max(64),
  label: z.string().min(2).max(120),
  kind: z.enum(["mcp_tool", "erc8004_agent", "onchain_action", "human_gate"]),
  agentId: z.string().optional(),
  toolName: z.string().optional(),
  target: AddressSchema.optional(),
  selector: SelectorSchema.optional(),
  amountUsdc: z.number().nonnegative(),
  slippageBps: z.number().int().min(0).max(5000).default(30),
  description: z.string().max(400).default(""),
  position: z.object({
    x: z.number(),
    y: z.number(),
  }),
});

const DagEdgeSchema = z.object({
  id: z.string().min(1).max(64),
  from: z.string().min(1),
  to: z.string().min(1),
  condition: z.string().optional(),
});

const SplitSchema = z.object({
  agentId: z.string().min(1),
  recipient: AddressSchema,
  bps: z.number().int().positive().max(10000),
  role: z.string().min(1).max(120),
});

const CreateWorkflowSchema = z.object({
  name: z.string().min(3).max(140),
  description: z.string().min(5).max(500),
  category: z.string().min(2).max(80).default("Custom DAG"),
  budgetUsdc: z.number().positive().max(1_000_000),
  verifierType: z
    .enum(["schema_deterministic", "fork_sim_proof", "zktls_proof", "optimistic_jury"])
    .default("fork_sim_proof"),
  deliverableSpec: z.string().min(3).max(300).default("Deterministic JSON + proof hash"),
  splits: z.array(SplitSchema).min(1),
  nodes: z.array(DagNodeSchema).min(1),
  edges: z.array(DagEdgeSchema).default([]),
});

const AiArchitectSchema = z.object({
  prompt: z.string().min(5).max(1000),
  policyId: z.string().optional(),
});

const RunWorkflowSchema = z.object({
  mode: z.enum(["normal", "rogue_subagent", "prompt_injection"]).default("normal"),
  policyId: z.string().optional(),
  verifierType: z
    .enum(["schema_deterministic", "fork_sim_proof", "zktls_proof", "optimistic_jury"])
    .optional(),
});

const CreatePolicySchema = z.object({
  name: z.string().min(3).max(100),
  maxPerTxUsdc: z.number().positive(),
  maxDailyUsdc: z.number().positive(),
  maxSlippageBps: z.number().int().min(1).max(2000),
  maxDrawdownBps: z.number().int().min(1).max(5000),
  humanApprovalThresholdUsdc: z.number().positive(),
  allowedTargets: z.array(AddressSchema).min(1),
  allowedSelectors: z.array(SelectorSchema).min(1),
  expiresAt: z.string().optional(),
});

const PatchPolicySchema = z.object({
  name: z.string().min(3).max(100).optional(),
  active: z.boolean().optional(),
  maxPerTxUsdc: z.number().positive().optional(),
  maxDailyUsdc: z.number().positive().optional(),
  maxSlippageBps: z.number().int().min(1).max(2000).optional(),
  maxDrawdownBps: z.number().int().min(1).max(5000).optional(),
  humanApprovalThresholdUsdc: z.number().positive().optional(),
  allowedTargets: z.array(AddressSchema).min(1).optional(),
  allowedSelectors: z.array(SelectorSchema).min(1).optional(),
  expiresAt: z.string().optional(),
});

const DecideApprovalSchema = z.object({
  decision: z.enum(["approve", "reject"]),
  reviewer: z.string().min(2).max(100).default("guardian-multisig"),
});

const ReplaySchema = z.object({
  runId: z.string().min(1),
  targetPolicyId: z.string().min(1),
});

const RegisterAgentSchema = z.object({
  name: z.string().min(2).max(100),
  role: z.string().min(2).max(120),
  operator: AddressSchema.optional(),
  principal: AddressSchema.optional(),
  endpoint: z.string().url().optional(),
  mcpTools: z.array(z.string().min(1)).min(1),
  rateMicroUsdc: z.number().int().positive().max(1_000_000_000),
});

const CrossOsAuthorizeSchema = z.object({
  originOs: z.string().min(2).max(80),
  target: AddressSchema,
  selector: SelectorSchema,
  amountUsdc: z.number().nonnegative().max(1_000_000_000),
  slippageBps: z.number().int().min(0).max(5000).default(25),
  currentDrawdownBps: z.number().int().min(0).max(5000).default(30),
  policyId: z.string().optional(),
});

const X402HandshakeSchema = z.object({
  agentId: z.string().min(1).default("agent-alpha"),
});

const AEGIS_CONTRACTS = [
  "ERC7579PolicyGuard",
  "X402ConditionalEscrow",
  "ERC8004AgentRegistry",
] as const;

function computeMetrics(state: AegisMeshState, audit: AuditChain): AegisMeshMetrics {
  const verifiedReleasedCount = state.runs.filter((r) => r.status === "VERIFIED_RELEASED").length;
  const refundedCount = state.runs.filter((r) => r.status === "REFUNDED").length;
  const blockedAttackCount = state.runs.filter((r) => r.status === "BLOCKED_FIREWALL").length;
  const pendingApprovalsCount = state.approvals.filter((a) => a.status === "pending").length;
  const activeSessionsCount = state.sessions.filter((s) => s.status === "active").length;
  const totalEscrowedUsdc = Number(
    state.escrows.reduce((sum, e) => sum + e.amountUsdc, 0).toFixed(2)
  );
  const totalRefundedUsdc = Number(
    state.escrows
      .filter((e) => e.status === "REFUNDED")
      .reduce((sum, e) => sum + e.amountUsdc, 0)
      .toFixed(2)
  );
  const totalLossPreventedUsdc = Number(
    state.runs.reduce((sum, r) => sum + r.lossPreventedUsdc, 0).toFixed(2)
  );

  const evalLatencies: number[] = [];
  for (const run of state.runs) {
    for (const step of run.steps) {
      evalLatencies.push(step.policyEval.latencyMs);
    }
  }
  const avgFirewallLatencyMs =
    evalLatencies.length > 0
      ? Number((evalLatencies.reduce((a, b) => a + b, 0) / evalLatencies.length).toFixed(2))
      : 0;

  const verification = audit.verifyIntegrity();
  return {
    totalRuns: state.runs.length,
    verifiedReleasedCount,
    refundedCount,
    blockedAttackCount,
    pendingApprovalsCount,
    activeSessionsCount,
    totalEscrowedUsdc,
    totalRefundedUsdc,
    totalLossPreventedUsdc,
    avgFirewallLatencyMs,
    auditIntegrity: verification.valid,
    auditEntries: verification.count,
  };
}

function encodeBase64UrlJson(value: unknown): string {
  return Buffer.from(JSON.stringify(value), "utf8").toString("base64url");
}

function buildAegisOpenApiSpec() {
  return buildOpenApiSpec({
    title: "AegisMesh OS API",
    version: "2.0.0",
    description:
      "Production ERC-7579/7715 Policy Firewall, real EthereumJS Cancun EVM execution, HTTP x402 conditional escrow, ERC-8004 KYA registry, AI DAG architect, and cross-OS authorization API.",
    serverUrl: "http://127.0.0.1:4104",
    endpoints: [
      { path: "/api/health", method: "get", summary: "Service health, AI mode, and AuditChain status", tags: ["system"] },
      { path: "/api/openapi.json", method: "get", summary: "OpenAPI 3.1.0 specification", tags: ["system"] },
      { path: "/api/events", method: "get", summary: "Server-Sent Events (SSE) live telemetry stream", tags: ["realtime"] },
      { path: "/api/state", method: "get", summary: "Full hydrated AegisMesh OS snapshot", tags: ["state"] },
      { path: "/api/evm/status", method: "get", summary: "Embedded EthereumJS Cancun EVM snapshot, addresses, balances, and ERC-8004 readbacks", tags: ["evm"] },
      { path: "/api/network/live", method: "get", summary: "Live RPC network telemetry (Base Sepolia or RPC_URL)", tags: ["evm"] },
      { path: "/api/contracts", method: "get", summary: "Compile Solidity 0.8.28 artifacts via solc", tags: ["evm"] },
      { path: "/api/workflows", method: "post", summary: "Deploy a custom composable DAG workflow", tags: ["workflows"] },
      { path: "/api/workflows/ai-architect", method: "post", summary: "Generate & deploy a composable DAG workflow using AiAdapter", tags: ["workflows", "ai"] },
      { path: "/api/workflows/{id}/run", method: "post", summary: "Execute DAG in normal, rogue_subagent, or prompt_injection mode on embedded EVM", tags: ["workflows", "evm"] },
      { path: "/api/x402/resource/{agentId}", method: "get", summary: "Real HTTP 402 Payment Required challenge / X-PAYMENT EVM settlement", tags: ["x402"], responses: { "200": "Settled on EVM with X-PAYMENT-RESPONSE", "402": "Payment Required with X-PAYMENT-REQUIRED invoice header" } },
      { path: "/api/x402/handshake", method: "post", summary: "Execute 2-step HTTP 402 -> X-PAYMENT -> 200 handshake on embedded EVM", tags: ["x402"] },
      { path: "/api/cross-os/authorize", method: "post", summary: "Evaluate cross-OS call against ERC-7579 policy off-chain and on EVM", tags: ["policy", "cross-os"] },
      { path: "/api/policies", method: "post", summary: "Install a new ERC-7579 policy & signed ERC-7715 session grant", tags: ["policy"] },
      { path: "/api/policies/{id}", method: "patch", summary: "Update ERC-7579 guardrail limits or allowlists", tags: ["policy"] },
      { path: "/api/sessions/{id}/revoke", method: "post", summary: "Emergency Kill Switch revoking ERC-7715 session on EVM", tags: ["policy", "evm"] },
      { path: "/api/approvals/{id}/decide", method: "post", summary: "Sign guardian EIP-712 approval or rejection", tags: ["governance"] },
      { path: "/api/replay", method: "post", summary: "Replay historical execution trace against target policy", tags: ["replay"] },
      { path: "/api/agents", method: "post", summary: "Register ERC-8004 KYA agent off-chain and on-chain", tags: ["registry"] },
      { path: "/api/audit", method: "get", summary: "Read SHA-256 hash-chained audit ledger", tags: ["audit"] },
      { path: "/api/audit/export", method: "get", summary: "Export verifiable AuditChain bundle", tags: ["audit"] },
    ],
  });
}

export interface CreateAppOptions {
  dataDir?: string;
  apiKey?: string;
  enableRateLimit?: boolean;
}

export function createApp(options: CreateAppOptions = {}) {
  const startedAtMs = Date.now();
  const isMemory = options.dataDir === ":memory:";
  const dataDir = isMemory ? ":memory:" : resolve(options.dataDir ?? resolve(process.cwd(), ".data"));

  const statePath = isMemory ? ":memory:" : resolve(dataDir, "aegismesh-state.json");
  const auditPath = isMemory ? ":memory:" : resolve(dataDir, "aegismesh-audit.json");

  const store = new JsonStore<AegisMeshState>(statePath, createBaseSeedState());
  const auditStore = new JsonStore<{ entries: AuditEntry[] }>(auditPath, { entries: [] });
  const audit = new AuditChain("aegismesh-os", auditStore.getState().entries);
  const bus = new LiveEventBus("aegismesh-os");
  const evmBridge = new AegisEvmBridge();
  const aiAdapter = new AiAdapter();

  function appendAudit(entry: Parameters<AuditChain["append"]>[0]): AuditEntry {
    const created = audit.append(entry);
    auditStore.update((draft) => {
      draft.entries.push(created);
    });
    return created;
  }

  let seedHydrationPromise: Promise<void> | null = null;
  function ensureSeeded(): Promise<void> {
    if (!seedHydrationPromise) {
      seedHydrationPromise = (async () => {
        const current = store.getState();
        if (current.sessions.length === 0) {
          const sessions = await hydrateSeedSessions(current);
          store.update((draft) => {
            if (draft.sessions.length === 0) {
              draft.sessions = sessions;
            }
          });
        }
        if (audit.list().length === 0) {
          appendAudit({
            actor: "system:aegismesh",
            action: "genesis.initialized",
            target: "aegismesh-os",
            severity: "info",
            outcome: "recorded",
            summary: "Initialized AegisMesh OS v2.0 ledger with 3 DAG workflows, 4 ERC-8004 agents, 2 ERC-7579 policies, signed ERC-7715 session grants, and embedded EthereumJS Cancun EVM.",
            metadata: {
              workflows: current.workflows.length,
              agents: current.agents.length,
              policies: current.policies.length,
            },
          });
          appendAudit({
            actor: "firewall:erc7579",
            action: "prompt_injection.blocked",
            target: "0xdEaD00000000000000000000000000000000Bad1",
            severity: "critical",
            outcome: "blocked",
            summary: "Seeded attack trace: blocked unauthorized approve(attacker, MAX_UINT256) [0x095ea7b3] with $0 loss.",
            metadata: { runId: "run-inj-001", selector: "0x095ea7b3", lossPreventedUsdc: 25000 },
          });
        }
      })();
    }
    return seedHydrationPromise;
  }

  async function ensureEvmReady(): Promise<void> {
    await ensureSeeded();
    const state = store.getState();
    await evmBridge.ensureInitialized(state.policies, state.agents);
  }

  const app = new Hono();
  applyProductionMiddleware(app, {
    serviceName: "aegismesh-os",
    version: "2.0.0",
    apiKey: options.apiKey,
    enableRateLimit: options.enableRateLimit,
  });

  app.use("/api/*", async (_c, next) => {
    await ensureSeeded();
    await next();
  });

  mountSseEndpoint(app, "/api/events", bus);

  function buildSnapshot(): AegisMeshSnapshot {
    const state = store.getState();
    const auditVerification = audit.verifyIntegrity();
    return {
      ...state,
      metrics: computeMetrics(state, audit),
      auditVerification,
      recentAudit: audit.list(80).reverse(),
    };
  }

  app.get("/api/openapi.json", (c) => {
    return c.json(buildAegisOpenApiSpec());
  });

  app.get("/api/health", (c) => {
    const verification = audit.verifyIntegrity();
    const payload: SystemHealth & { contractsCompiled: number; evmReady: boolean } = {
      service: "aegismesh-os",
      version: "2.0.0",
      status: verification.valid ? "healthy" : "degraded",
      uptimeSeconds: Math.floor((Date.now() - startedAtMs) / 1000),
      aiMode: aiAdapter.getMode(),
      auditEntries: verification.count,
      auditIntegrity: verification.valid,
      contractsCompiled: AEGIS_CONTRACTS.length,
      evmReady: evmBridge.getAddresses() !== null,
      timestamp: new Date().toISOString(),
    };
    return c.json(okResponse(payload));
  });

  app.get("/api/state", (c) => {
    return c.json(okResponse(buildSnapshot()));
  });

  app.get("/api/evm/status", async (c) => {
    await ensureEvmReady();
    const state = store.getState();
    const raw = await evmBridge.getEvmStatusSnapshot(state.agents);
    const response: AegisEvmStatusResponse = {
      engine: raw.engine,
      hardfork: raw.hardfork,
      blockNumber: raw.blockNumber,
      blockTimestamp: raw.blockTimestamp,
      txCount: raw.txCount,
      totalGasUsed: raw.totalGasUsed,
      deployedContracts: raw.deployedContracts,
      addresses: raw.addresses,
      principalUsdcBalance: raw.principalUsdcBalance,
      agentUsdcBalances: raw.agentUsdcBalances,
      agentReputations: state.agents
        .map((agent) => {
          const rep = raw.agentReputations[agent.onChainId];
          return {
            agentId: agent.id,
            onChainId: agent.onChainId,
            name: agent.name,
            completedTasks: rep?.completedTasks ?? 0,
            failedTasks: rep?.failedTasks ?? 0,
            cumulativeScore: rep?.cumulativeScore ?? 1000,
            lastUpdated: rep?.lastUpdated ?? 0,
          };
        }),
      deployments: raw.deployments,
    };
    return c.json(okResponse(response));
  });

  app.get("/api/network/live", async (c) => {
    const rpcUrl = c.req.query("rpcUrl");
    const snapshot = await fetchLiveNetworkSnapshot(rpcUrl);
    return c.json(okResponse(snapshot));
  });

  app.get("/api/contracts", (c) => {
    const contracts = AEGIS_CONTRACTS.map((name) => compileContractByName(name));
    const bundle: ContractsBundleResponse = {
      compilerVersion: contracts[0]?.compilerVersion ?? "unknown",
      contracts,
    };
    return c.json(okResponse(bundle));
  });

  app.post("/api/workflows", async (c) => {
    const raw = await c.req.json().catch(() => null);
    const parsed = CreateWorkflowSchema.safeParse(raw);
    if (!parsed.success) {
      return c.json(errResponse(parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ")), 400);
    }

    const totalBps = parsed.data.splits.reduce((acc, s) => acc + s.bps, 0);
    if (totalBps !== 10_000) {
      return c.json(errResponse(`Split basis points must sum to 10000, received ${totalBps}`), 400);
    }

    const budgetMicroUsdc = Math.round(parsed.data.budgetUsdc * 1_000_000);
    const workflow: ComposableWorkflow = {
      id: `wf-${randomUUID().slice(0, 8)}`,
      name: parsed.data.name,
      description: parsed.data.description,
      category: parsed.data.category,
      budgetMicroUsdc,
      budgetUsdc: Number((budgetMicroUsdc / 1_000_000).toFixed(6)),
      verifierType: parsed.data.verifierType,
      deliverableSpec: parsed.data.deliverableSpec,
      splits: parsed.data.splits,
      nodes: parsed.data.nodes,
      edges: parsed.data.edges,
      createdAt: new Date().toISOString(),
    };

    store.update((draft) => {
      draft.workflows.unshift(workflow);
    });

    appendAudit({
      actor: "operator:studio",
      action: "workflow.created",
      target: workflow.id,
      severity: "info",
      outcome: "recorded",
      summary: `Created composable DAG workflow "${workflow.name}" (${workflow.nodes.length} nodes, $${workflow.budgetUsdc.toFixed(2)} USDC).`,
      metadata: { workflowId: workflow.id, budgetMicroUsdc, verifierType: workflow.verifierType },
    });

    bus.emit({
      topic: "workflow.created",
      severity: "info",
      summary: `Deployed DAG "${workflow.name}"`,
      payload: { workflowId: workflow.id },
    });

    return c.json(okResponse(workflow), 201);
  });

  app.post("/api/workflows/ai-architect", async (c) => {
    const raw = await c.req.json().catch(() => null);
    const parsed = AiArchitectSchema.safeParse(raw);
    if (!parsed.success) {
      return c.json(errResponse(parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ")), 400);
    }

    const state = store.getState();
    const policy = parsed.data.policyId
      ? state.policies.find((p) => p.id === parsed.data.policyId)
      : state.policies[0];
    if (!policy) {
      return c.json(errResponse("Policy not found"), 404);
    }

    const architected = await architectWorkflowWithAi({
      prompt: parsed.data.prompt,
      agents: state.agents,
      policy,
    });

    store.update((draft) => {
      draft.workflows.unshift(architected.workflow);
    });

    appendAudit({
      actor: `ai:${architected.provider}`,
      action: "workflow.ai_architected",
      target: architected.workflow.id,
      severity: "info",
      outcome: "recorded",
      summary: `AI Architect (${architected.aiMode}/${architected.provider}) synthesized DAG "${architected.workflow.name}" ($${architected.workflow.budgetUsdc.toFixed(2)} USDC, ${architected.workflow.nodes.length} nodes).`,
      metadata: {
        workflowId: architected.workflow.id,
        aiMode: architected.aiMode,
        provider: architected.provider,
        verifierType: architected.workflow.verifierType,
      },
    });

    bus.emit({
      topic: "workflow.architected",
      severity: "info",
      summary: `AI Architect generated "${architected.workflow.name}" (${architected.provider})`,
      payload: { workflowId: architected.workflow.id, aiMode: architected.aiMode },
    });

    return c.json(okResponse(architected), 201);
  });

  app.post("/api/workflows/:id/run", async (c) => {
    const workflowId = c.req.param("id");
    const raw = await c.req.json().catch(() => ({}));
    const parsed = RunWorkflowSchema.safeParse(raw);
    if (!parsed.success) {
      return c.json(errResponse(parsed.error.issues.map((i) => i.message).join("; ")), 400);
    }

    await ensureEvmReady();
    const state = store.getState();
    const workflow = state.workflows.find((w) => w.id === workflowId);
    if (!workflow) {
      return c.json(errResponse(`Workflow ${workflowId} not found`), 404);
    }

    const policy = parsed.data.policyId
      ? state.policies.find((p) => p.id === parsed.data.policyId)
      : state.policies[0];
    if (!policy) {
      return c.json(errResponse("Policy not found"), 404);
    }

    const execution = await executeWorkflowRun({
      workflow,
      policy,
      agents: state.agents,
      mode: parsed.data.mode,
      verifierType: parsed.data.verifierType,
      evmBridge,
    });

    store.update((draft) => {
      draft.runs.unshift(execution.run);
      draft.escrows.unshift(execution.escrow);
      draft.agents = execution.updatedAgents;
      if (execution.newApproval) {
        draft.approvals.unshift(execution.newApproval);
      }
      const p = draft.policies.find((item) => item.id === policy.id);
      if (p) {
        p.spentTodayUsdc = execution.updatedSpentTodayUsdc;
      }
    });

    const outcomeMap = {
      VERIFIED_RELEASED: "allowed",
      REFUNDED: "rolled_back",
      BLOCKED_FIREWALL: "blocked",
      ESCALATED_APPROVAL: "recorded",
    } as const;
    const severityMap = {
      VERIFIED_RELEASED: "info",
      REFUNDED: "high",
      BLOCKED_FIREWALL: "critical",
      ESCALATED_APPROVAL: "medium",
    } as const;

    const revertedReceipt = execution.evmReceipts.find((r) => r.status === "REVERTED");

    appendAudit({
      actor: `engine:${parsed.data.mode}`,
      action: `workflow.${execution.run.status.toLowerCase()}`,
      target: execution.run.id,
      severity: severityMap[execution.run.status],
      outcome: outcomeMap[execution.run.status],
      summary: execution.run.summary,
      metadata: {
        runId: execution.run.id,
        escrowId: execution.escrow.escrowId,
        workflowId: workflow.id,
        policyId: policy.id,
        mode: parsed.data.mode,
        amountMicroUsdc: execution.run.amountMicroUsdc,
        lossPreventedUsdc: execution.run.lossPreventedUsdc,
        evmReceiptCount: execution.evmReceipts.length,
        evmDecodedError: revertedReceipt?.decodedError ?? null,
      },
    });

    if (revertedReceipt) {
      bus.emit({
        topic: "evm.revert",
        severity: "critical",
        summary: `EVM REVERT ${revertedReceipt.decodedError ?? "ExecutionReverted"} on ${revertedReceipt.contractName}`,
        payload: {
          runId: execution.run.id,
          txHash: revertedReceipt.txHash,
          decodedError: revertedReceipt.decodedError,
          selector: revertedReceipt.selector,
        },
      });
    } else if (execution.run.status === "VERIFIED_RELEASED") {
      bus.emit({
        topic: "escrow.settled",
        severity: "info",
        summary: `Settled $${execution.run.amountUsdc.toFixed(2)} USDC on EVM (${execution.evmReceipts.length} txs)`,
        payload: { runId: execution.run.id, escrowId: execution.escrow.escrowId },
      });
    } else if (execution.run.status === "REFUNDED") {
      bus.emit({
        topic: "escrow.refunded",
        severity: "warn",
        summary: `Refunded 100% ($${execution.run.amountUsdc.toFixed(2)} USDC) on EVM`,
        payload: { runId: execution.run.id, escrowId: execution.escrow.escrowId },
      });
    }

    bus.emit({
      topic: "workflow.run",
      severity: execution.run.status === "BLOCKED_FIREWALL" ? "critical" : "info",
      summary: execution.run.summary,
      payload: { runId: execution.run.id, status: execution.run.status },
    });

    return c.json(okResponse(execution));
  });

  app.get("/api/x402/resource/:agentId", async (c) => {
    const agentId = c.req.param("agentId");
    await ensureEvmReady();
    const state = store.getState();
    const agent = state.agents.find((a) => a.id === agentId);
    if (!agent) {
      return c.json(errResponse(`Agent ${agentId} not found`), 404);
    }

    const addresses = evmBridge.getAddresses()!;
    const xPaymentHeader = c.req.header("x-payment");

    if (!xPaymentHeader) {
      const escrowId = `escrow-x402-${randomUUID().slice(0, 8)}`;
      const deadline = (await evmBridge.getBlockTimestamp()) + 3600;
      const deliverableSpecHash = hashCanonicalPayload({
        agentId: agent.id,
        endpoint: agent.endpoint,
        mcpTools: agent.mcpTools,
        rateMicroUsdc: agent.rateMicroUsdc,
      });

      const invoice: X402ChallengeInvoice = {
        version: "x402-v2-conditional",
        escrowId,
        workflowId: `wf-x402-${agent.id}`,
        agentId: agent.id,
        payer: SANDBOX_ACCOUNTS.principal,
        payee: agent.operator,
        escrowContract: addresses.conditionalEscrow,
        verifier: SANDBOX_ACCOUNTS.verifier,
        amountMicroUsdc: agent.rateMicroUsdc,
        asset: "USDC",
        chainId: 84532,
        verifierType: "schema_deterministic",
        deliverableSpecHash,
        deadline,
        nonce: randomUUID().slice(0, 12),
      };

      const encodedInvoice = encodeBase64UrlJson(invoice);
      c.header("X-PAYMENT-REQUIRED", encodedInvoice);
      return c.json(
        {
          ok: false,
          status: 402,
          paymentRequired: true,
          invoice,
          instructions:
            "Retry GET with header X-PAYMENT: <base64url x402-v2-conditional payment payload> to settle via X402ConditionalEscrow on EthereumJS Cancun EVM.",
        },
        402
      );
    }

    let payment: X402PaymentHeader;
    try {
      payment = parseX402Header(xPaymentHeader);
    } catch (err) {
      return c.json(errResponse(err instanceof Error ? err.message : "Invalid X-PAYMENT header"), 400);
    }

    if (payment.amountMicroUsdc < agent.rateMicroUsdc) {
      return c.json(
        errResponse(
          `Insufficient x402 payment: received ${payment.amountMicroUsdc} micro-USDC, required ${agent.rateMicroUsdc}`
        ),
        402
      );
    }

    const splitSpecs = [
      { agentId: agent.id, recipient: agent.operator, bps: 8000, role: "Resource Provider" },
      { agentId: "agent-verifier", recipient: SANDBOX_ACCOUNTS.verifier, bps: 2000, role: "x402 Attestor" },
    ];
    const computedSplits = computeExactSplitPayouts(payment.amountMicroUsdc, splitSpecs);
    const bindingHash = hashCanonicalPayload(payment);
    const proofHash = hashCanonicalPayload({
      escrowId: payment.escrowId,
      agentId: agent.id,
      bindingHash,
      splits: computedSplits.map((s) => s.amountMicroUsdc),
    });

    const openReceipt = await evmBridge.openEscrowOnEvm({
      escrowId: payment.escrowId,
      workflowId: payment.workflowId,
      deliverableSpecHash: payment.deliverableSpecHash,
      amountMicroUsdc: payment.amountMicroUsdc,
    });
    const releaseReceipt = await evmBridge.releaseEscrowWithSplitOnEvm({
      escrowId: payment.escrowId,
      proofHash,
      splits: splitSpecs.map((s) => ({ recipient: s.recipient, bps: s.bps })),
    });
    const feedbackReceipt = await evmBridge.recordFeedbackOnEvm({
      agentId: agent.id,
      fallbackOnChainId: agent.onChainId,
      receiptTag: `${payment.escrowId}:${agent.id}:x402`,
      scoreDelta: 5,
      success: true,
    });
    const evmReceipts = [openReceipt, releaseReceipt, feedbackReceipt];

    const nowIso = new Date().toISOString();
    const escrow: X402EscrowRecord = {
      escrowId: payment.escrowId,
      workflowId: payment.workflowId,
      runId: `x402-http-${randomUUID().slice(0, 6)}`,
      amountMicroUsdc: payment.amountMicroUsdc,
      amountUsdc: Number((payment.amountMicroUsdc / 1_000_000).toFixed(6)),
      status: "VERIFIED_RELEASED",
      headerEncoded: xPaymentHeader,
      bindingHash,
      verifierType: payment.verifierType,
      proofHash,
      splits: computedSplits,
      createdAt: nowIso,
      settledAt: nowIso,
    };

    store.update((draft) => {
      draft.escrows.unshift(escrow);
      const targetAgent = draft.agents.find((a) => a.id === agent.id);
      if (targetAgent) {
        targetAgent.completedTasks += 1;
        targetAgent.reputationScore += 5;
      }
    });

    const paymentResponseHeader = encodeBase64UrlJson({
      escrowId: payment.escrowId,
      settled: true,
      proofHash,
      txHashes: evmReceipts.map((r) => r.txHash),
      blockNumber: releaseReceipt.blockNumber,
    });
    c.header("X-PAYMENT-RESPONSE", paymentResponseHeader);

    appendAudit({
      actor: "protocol:x402",
      action: "x402.resource_settled",
      target: payment.escrowId,
      severity: "info",
      outcome: "allowed",
      summary: `HTTP 402 -> 200 settled $${escrow.amountUsdc.toFixed(2)} USDC for ${agent.name} via X402ConditionalEscrow (block #${releaseReceipt.blockNumber}).`,
      metadata: {
        agentId: agent.id,
        escrowId: payment.escrowId,
        amountMicroUsdc: payment.amountMicroUsdc,
        txHash: releaseReceipt.txHash,
      },
    });

    bus.emit({
      topic: "x402.settled",
      severity: "info",
      summary: `HTTP 402 -> 200 settled for ${agent.name} ($${escrow.amountUsdc.toFixed(2)} USDC)`,
      payload: { agentId: agent.id, escrowId: payment.escrowId, txHash: releaseReceipt.txHash },
    });

    return c.json(
      okResponse({
        resource: {
          agentId: agent.id,
          name: agent.name,
          role: agent.role,
          endpoint: agent.endpoint,
          mcpTools: agent.mcpTools,
          attestation: proofHash,
          payload: {
            signal: "verified_liquidity_snapshot",
            chainId: 84532,
            generatedAt: nowIso,
            confidence: 0.96,
          },
        },
        payment,
        escrow,
        evmReceipts,
        paymentResponseHeader,
      })
    );
  });

  app.post("/api/x402/handshake", async (c) => {
    const raw = await c.req.json().catch(() => ({}));
    const parsed = X402HandshakeSchema.safeParse(raw);
    if (!parsed.success) {
      return c.json(errResponse(parsed.error.issues.map((i) => i.message).join("; ")), 400);
    }

    const challengeRes = await app.request(`/api/x402/resource/${encodeURIComponent(parsed.data.agentId)}`);
    const challengeHeader = challengeRes.headers.get("x-payment-required") ?? "";
    if (challengeRes.status !== 402 || !challengeHeader) {
      const errBody = await challengeRes.json().catch(() => ({ error: "Challenge failed" }));
      return c.json(errResponse((errBody as { error?: string }).error ?? "Challenge failed"), challengeRes.status as 404 | 500);
    }
    const challengeJson = (await challengeRes.json()) as { invoice: X402ChallengeInvoice };
    const inv = challengeJson.invoice;

    const paymentHeader = buildX402Header({
      version: inv.version,
      escrowId: inv.escrowId,
      workflowId: inv.workflowId,
      payer: inv.payer,
      amountMicroUsdc: inv.amountMicroUsdc,
      asset: inv.asset,
      chainId: inv.chainId,
      verifierType: inv.verifierType,
      deliverableSpecHash: inv.deliverableSpecHash,
      deadline: inv.deadline,
      nonce: inv.nonce,
    });

    const settleRes = await app.request(`/api/x402/resource/${encodeURIComponent(parsed.data.agentId)}`, {
      headers: { "X-PAYMENT": paymentHeader },
    });
    const settlementHeader = settleRes.headers.get("x-payment-response") ?? "";
    const settleJson = (await settleRes.json()) as {
      ok: boolean;
      data?: { escrow: X402EscrowRecord; evmReceipts: unknown[] };
      error?: string;
    };
    if (!settleRes.ok || !settleJson.ok || !settleJson.data) {
      return c.json(errResponse(settleJson.error ?? "Settlement failed"), settleRes.status as 400 | 402 | 500);
    }

    return c.json(
      okResponse({
        challengeStatus: challengeRes.status,
        challengeHeader,
        invoice: inv,
        settlementStatus: settleRes.status,
        settlementHeader,
        escrow: settleJson.data.escrow,
        evmReceipts: settleJson.data.evmReceipts,
      })
    );
  });

  app.post("/api/cross-os/authorize", async (c) => {
    const raw = await c.req.json().catch(() => null);
    const parsed = CrossOsAuthorizeSchema.safeParse(raw);
    if (!parsed.success) {
      return c.json(errResponse(parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ")), 400);
    }

    await ensureEvmReady();
    const state = store.getState();
    const policy = parsed.data.policyId
      ? state.policies.find((p) => p.id === parsed.data.policyId)
      : state.policies[0];
    if (!policy) {
      return c.json(errResponse("Policy not found"), 404);
    }

    const evalResult = evaluatePolicyStack(policy, {
      target: parsed.data.target,
      selector: parsed.data.selector,
      amountUsdc: parsed.data.amountUsdc,
      slippageBps: parsed.data.slippageBps,
      currentDrawdownBps: parsed.data.currentDrawdownBps,
    });

    const evmReceipt = await evmBridge.validatePolicyOnEvm({
      sessionKey: policy.sessionKey,
      target: parsed.data.target,
      selector: parsed.data.selector,
      amountUsdc: parsed.data.amountUsdc,
      slippageBps: parsed.data.slippageBps,
      currentDrawdownBps: parsed.data.currentDrawdownBps,
    });

    const authorized = evalResult.decision === "ALLOW" && evmReceipt.status === "SUCCESS";
    const decision: CrossOsAuthorizeResponse["decision"] = authorized
      ? "ALLOW"
      : evalResult.decision === "ESCALATE" && evmReceipt.status === "SUCCESS"
      ? "ESCALATE"
      : "BLOCK";

    const response: CrossOsAuthorizeResponse = {
      authorized,
      decision,
      originOs: parsed.data.originOs,
      policyId: policy.id,
      policyName: policy.name,
      policyHash: evalResult.evaluationHash,
      violatedRules: evalResult.violatedRules,
      reasons:
        evmReceipt.status === "REVERTED" && evmReceipt.decodedError
          ? [...evalResult.reasons, `EVM REVERT: ${evmReceipt.decodedError}`]
          : evalResult.reasons,
      evmReceipt,
    };

    appendAudit({
      actor: `cross-os:${parsed.data.originOs}`,
      action: authorized ? "cross_os.authorized" : "cross_os.denied",
      target: parsed.data.target,
      severity: authorized ? "info" : "high",
      outcome: authorized ? "allowed" : "blocked",
      summary: `Cross-OS auth from ${parsed.data.originOs} for ${parsed.data.selector} ($${parsed.data.amountUsdc.toFixed(2)} USDC): ${decision}${evmReceipt.decodedError ? ` (${evmReceipt.decodedError})` : ""}.`,
      metadata: {
        originOs: parsed.data.originOs,
        policyId: policy.id,
        decision,
        policyHash: evalResult.evaluationHash,
        evmStatus: evmReceipt.status,
        decodedError: evmReceipt.decodedError ?? null,
      },
    });

    bus.emit({
      topic: "cross_os.authorized",
      severity: authorized ? "info" : "warn",
      summary: `Cross-OS ${parsed.data.originOs} -> ${decision} (${parsed.data.selector})`,
      payload: { originOs: parsed.data.originOs, authorized, decision },
    });

    return c.json(okResponse(response));
  });

  app.post("/api/policies", async (c) => {
    const raw = await c.req.json().catch(() => null);
    const parsed = CreatePolicySchema.safeParse(raw);
    if (!parsed.success) {
      return c.json(errResponse(parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ")), 400);
    }

    await ensureEvmReady();
    const policyId = `pol-${randomUUID().slice(0, 8)}`;
    const policy = {
      id: policyId,
      name: parsed.data.name,
      principal: SANDBOX_ACCOUNTS.principal,
      sessionKey: SANDBOX_ACCOUNTS.sentinel,
      active: true,
      expiresAt: parsed.data.expiresAt ?? new Date(Date.now() + 14 * 86_400_000).toISOString(),
      maxPerTxUsdc: parsed.data.maxPerTxUsdc,
      maxDailyUsdc: parsed.data.maxDailyUsdc,
      spentTodayUsdc: 0,
      maxSlippageBps: parsed.data.maxSlippageBps,
      maxDrawdownBps: parsed.data.maxDrawdownBps,
      humanApprovalThresholdUsdc: parsed.data.humanApprovalThresholdUsdc,
      allowedTargets: parsed.data.allowedTargets,
      allowedSelectors: parsed.data.allowedSelectors.map((s) => s.toLowerCase()),
    };

    const session = await createSignedSessionGrant(policy, `sess-${randomUUID().slice(0, 8)}`);
    await evmBridge.installPolicyOnEvm(policy);

    store.update((draft) => {
      draft.policies.push(policy);
      draft.sessions.unshift(session);
    });

    appendAudit({
      actor: "principal:erc7579",
      action: "policy.created",
      target: policy.id,
      severity: "info",
      outcome: "recorded",
      summary: `Installed ERC-7579 policy "${policy.name}" with signed ERC-7715 session grant ${session.id}.`,
      metadata: {
        policyId: policy.id,
        sessionId: session.id,
        maxPerTxUsdc: policy.maxPerTxUsdc,
        maxDailyUsdc: policy.maxDailyUsdc,
      },
    });

    bus.emit({
      topic: "policy.updated",
      severity: "info",
      summary: `Installed policy "${policy.name}"`,
      payload: { policyId: policy.id },
    });

    return c.json(okResponse({ policy, session }), 201);
  });

  app.patch("/api/policies/:id", async (c) => {
    const policyId = c.req.param("id");
    const raw = await c.req.json().catch(() => null);
    const parsed = PatchPolicySchema.safeParse(raw);
    if (!parsed.success) {
      return c.json(errResponse(parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ")), 400);
    }

    const updated = store.update((draft) => {
      const target = draft.policies.find((p) => p.id === policyId);
      if (!target) return null;
      if (parsed.data.name !== undefined) target.name = parsed.data.name;
      if (parsed.data.active !== undefined) target.active = parsed.data.active;
      if (parsed.data.maxPerTxUsdc !== undefined) target.maxPerTxUsdc = parsed.data.maxPerTxUsdc;
      if (parsed.data.maxDailyUsdc !== undefined) target.maxDailyUsdc = parsed.data.maxDailyUsdc;
      if (parsed.data.maxSlippageBps !== undefined) target.maxSlippageBps = parsed.data.maxSlippageBps;
      if (parsed.data.maxDrawdownBps !== undefined) target.maxDrawdownBps = parsed.data.maxDrawdownBps;
      if (parsed.data.humanApprovalThresholdUsdc !== undefined) {
        target.humanApprovalThresholdUsdc = parsed.data.humanApprovalThresholdUsdc;
      }
      if (parsed.data.allowedTargets !== undefined) target.allowedTargets = parsed.data.allowedTargets;
      if (parsed.data.allowedSelectors !== undefined) {
        target.allowedSelectors = parsed.data.allowedSelectors.map((s) => s.toLowerCase());
      }
      if (parsed.data.expiresAt !== undefined) target.expiresAt = parsed.data.expiresAt;
      return { ...target };
    });

    if (!updated) {
      return c.json(errResponse(`Policy ${policyId} not found`), 404);
    }

    appendAudit({
      actor: "principal:erc7579",
      action: "policy.updated",
      target: updated.id,
      severity: "medium",
      outcome: "recorded",
      summary: `Updated ERC-7579 policy "${updated.name}" (maxTx=$${updated.maxPerTxUsdc}, daily=$${updated.maxDailyUsdc}, slip=${updated.maxSlippageBps}bps).`,
      metadata: {
        policyId: updated.id,
        maxPerTxUsdc: updated.maxPerTxUsdc,
        maxDailyUsdc: updated.maxDailyUsdc,
        maxSlippageBps: updated.maxSlippageBps,
        humanApprovalThresholdUsdc: updated.humanApprovalThresholdUsdc,
        active: updated.active,
      },
    });

    bus.emit({
      topic: "policy.updated",
      severity: "info",
      summary: `Updated policy "${updated.name}"`,
      payload: { policyId: updated.id },
    });

    return c.json(okResponse(updated));
  });

  app.post("/api/sessions/:id/revoke", async (c) => {
    const sessionId = c.req.param("id");
    await ensureEvmReady();
    const state = store.getState();
    const session = state.sessions.find((s) => s.id === sessionId);
    if (!session) {
      return c.json(errResponse(`Session ${sessionId} not found`), 404);
    }

    const policy = state.policies.find((p) => p.id === session.policyId);
    try {
      const revoked = revokeSessionGrant(session, policy);
      const revokeEvmReceipt = await evmBridge.revokeSessionOnEvm(session.sessionKey);
      revoked.session = {
        ...revoked.session,
        revokeEvmReceipt,
      };

      store.update((draft) => {
        const sIdx = draft.sessions.findIndex((s) => s.id === sessionId);
        if (sIdx !== -1) draft.sessions[sIdx] = revoked.session;
        if (revoked.policy) {
          const pIdx = draft.policies.findIndex((p) => p.id === revoked.policy!.id);
          if (pIdx !== -1) draft.policies[pIdx] = revoked.policy;
        }
      });

      appendAudit({
        actor: "principal:killswitch",
        action: "session.revoked",
        target: sessionId,
        severity: "critical",
        outcome: "blocked",
        summary: `Emergency Kill Switch revoked ERC-7715 session ${sessionId} on-chain (tx ${revokeEvmReceipt.txHash.slice(0, 12)}…) and deactivated policy ${session.policyId}.`,
        metadata: {
          sessionId,
          policyId: session.policyId,
          sessionKey: session.sessionKey,
          evmTxHash: revokeEvmReceipt.txHash,
          evmStatus: revokeEvmReceipt.status,
        },
      });

      bus.emit({
        topic: "session.revoked",
        severity: "critical",
        summary: `Kill Switch revoked session ${sessionId} on EVM`,
        payload: { sessionId, policyId: session.policyId, txHash: revokeEvmReceipt.txHash },
      });

      return c.json(okResponse({ ...revoked, evmReceipt: revokeEvmReceipt }));
    } catch (err) {
      if (err instanceof ConflictError) {
        return c.json(errResponse(err.message), 409);
      }
      if (err instanceof NotFoundError) {
        return c.json(errResponse(err.message), 404);
      }
      throw err;
    }
  });

  app.post("/api/approvals/:id/decide", async (c) => {
    const approvalId = c.req.param("id");
    const raw = await c.req.json().catch(() => null);
    const parsed = DecideApprovalSchema.safeParse(raw);
    if (!parsed.success) {
      return c.json(errResponse(parsed.error.issues.map((i) => i.message).join("; ")), 400);
    }

    const state = store.getState();
    const approval = state.approvals.find((a) => a.id === approvalId);
    if (!approval) {
      return c.json(errResponse(`Approval ${approvalId} not found`), 404);
    }

    try {
      const { approval: updated, receipt } = await signApprovalDecision({
        approval,
        decision: parsed.data.decision,
        reviewer: parsed.data.reviewer,
      });

      store.update((draft) => {
        const idx = draft.approvals.findIndex((a) => a.id === approvalId);
        if (idx !== -1) draft.approvals[idx] = updated;
        const run = draft.runs.find((r) => r.id === approval.runId);
        if (run && run.status === "ESCALATED_APPROVAL") {
          run.status = parsed.data.decision === "approve" ? "VERIFIED_RELEASED" : "BLOCKED_FIREWALL";
          run.escrowReceipt = receipt;
          const esc = draft.escrows.find((e) => e.escrowId === run.escrowId);
          if (esc) {
            esc.status = parsed.data.decision === "approve" ? "VERIFIED_RELEASED" : "REFUNDED";
            esc.settledAt = updated.decidedAt;
          }
        }
      });

      appendAudit({
        actor: `guardian:${parsed.data.reviewer}`,
        action: `approval.${parsed.data.decision}d`,
        target: approvalId,
        severity: parsed.data.decision === "approve" ? "medium" : "high",
        outcome: parsed.data.decision === "approve" ? "approved" : "rejected",
        summary: `Guardian ${parsed.data.reviewer} ${parsed.data.decision}d escalated action $${approval.amountUsdc.toFixed(2)} USDC (${approval.target}) with EIP-712 signature.`,
        metadata: {
          approvalId,
          runId: approval.runId,
          decision: parsed.data.decision,
          payloadHash: receipt.payloadHash,
        },
      });

      bus.emit({
        topic: "approval.decided",
        severity: parsed.data.decision === "approve" ? "info" : "warn",
        summary: `Approval ${approvalId} ${parsed.data.decision}d`,
        payload: { approvalId, decision: parsed.data.decision },
      });

      return c.json(okResponse({ approval: updated, receipt }));
    } catch (err) {
      if (err instanceof ConflictError) {
        return c.json(errResponse(err.message), 409);
      }
      throw err;
    }
  });

  app.post("/api/replay", async (c) => {
    const raw = await c.req.json().catch(() => null);
    const parsed = ReplaySchema.safeParse(raw);
    if (!parsed.success) {
      return c.json(errResponse(parsed.error.issues.map((i) => i.message).join("; ")), 400);
    }

    const state = store.getState();
    const run = state.runs.find((r) => r.id === parsed.data.runId);
    if (!run) {
      return c.json(errResponse(`Run ${parsed.data.runId} not found`), 404);
    }
    const targetPolicy = state.policies.find((p) => p.id === parsed.data.targetPolicyId);
    if (!targetPolicy) {
      return c.json(errResponse(`Target policy ${parsed.data.targetPolicyId} not found`), 404);
    }
    const originalPolicy = state.policies.find((p) => p.id === run.policyId);
    const diff = replayRunAgainstPolicy(
      run,
      originalPolicy?.name ?? run.policyName,
      targetPolicy
    );

    appendAudit({
      actor: "lab:replay",
      action: "policy.replayed",
      target: run.id,
      severity: "info",
      outcome: "recorded",
      summary: `Replayed run ${run.id} against policy "${targetPolicy.name}": ${diff.changedStepCount} step verdict(s) changed.`,
      metadata: {
        runId: run.id,
        originalPolicyId: run.policyId,
        targetPolicyId: targetPolicy.id,
        changedStepCount: diff.changedStepCount,
      },
    });

    return c.json(okResponse(diff));
  });

  app.post("/api/agents", async (c) => {
    const raw = await c.req.json().catch(() => null);
    const parsed = RegisterAgentSchema.safeParse(raw);
    if (!parsed.success) {
      return c.json(errResponse(parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ")), 400);
    }

    await ensureEvmReady();
    const state = store.getState();
    const nextChainId = state.agents.reduce((m, a) => Math.max(m, a.onChainId), 0) + 1;
    const operator = parsed.data.operator ?? SANDBOX_ACCOUNTS.agentAlpha;
    const principal = parsed.data.principal ?? SANDBOX_ACCOUNTS.principal;
    const id = `agent-${randomUUID().slice(0, 8)}`;
    const kyaHash = hashCanonicalPayload({
      id,
      name: parsed.data.name,
      role: parsed.data.role,
      operator,
      principal,
      mcpTools: parsed.data.mcpTools,
      registeredAt: new Date().toISOString(),
    });

    const card = {
      id,
      onChainId: nextChainId,
      name: parsed.data.name,
      role: parsed.data.role,
      operator,
      principal,
      kyaHash,
      endpoint: parsed.data.endpoint ?? `https://mesh.aegismesh.local/agents/${id}/x402`,
      mcpTools: parsed.data.mcpTools,
      rateMicroUsdc: parsed.data.rateMicroUsdc,
      completedTasks: 0,
      failedTasks: 0,
      reputationScore: 1000,
      active: true,
      createdAt: new Date().toISOString(),
    };

    const evmReceipt = await evmBridge.registerAgentOnEvm(card);

    store.update((draft) => {
      draft.agents.push(card);
    });

    appendAudit({
      actor: "registry:erc8004",
      action: "agent.registered",
      target: card.id,
      severity: "info",
      outcome: "recorded",
      summary: `Registered ERC-8004 KYA agent "${card.name}" (#${card.onChainId}) on-chain (tx ${evmReceipt.txHash.slice(0, 12)}…) bound to principal ${principal}.`,
      metadata: { agentId: card.id, onChainId: card.onChainId, kyaHash, evmTxHash: evmReceipt.txHash },
    });

    bus.emit({
      topic: "agent.registered",
      severity: "info",
      summary: `Registered ERC-8004 agent "${card.name}" (#${card.onChainId})`,
      payload: { agentId: card.id, onChainId: card.onChainId },
    });

    return c.json(okResponse(card), 201);
  });

  app.get("/api/audit", (c) => {
    const limitParam = c.req.query("limit");
    const limit = limitParam ? Number(limitParam) : undefined;
    const entries = audit.list(Number.isFinite(limit) ? limit : undefined).reverse();
    return c.json(
      okResponse({
        verification: audit.verifyIntegrity(),
        entries,
      })
    );
  });

  app.get("/api/audit/export", (c) => {
    return c.json(audit.exportBundle());
  });

  return app;
}
