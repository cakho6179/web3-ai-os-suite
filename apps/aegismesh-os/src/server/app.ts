import { randomUUID } from "node:crypto";
import { resolve } from "node:path";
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
import { hashCanonicalPayload, SANDBOX_ACCOUNTS } from "@hackathon/web3-core";
import { compileContractByName } from "@hackathon/web3-core/contracts";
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
  AegisMeshMetrics,
  AegisMeshSnapshot,
  AegisMeshState,
  ComposableWorkflow,
  ContractsBundleResponse,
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

export interface CreateAppOptions {
  dataDir?: string;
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
            summary: "Initialized AegisMesh OS ledger with 3 DAG workflows, 4 ERC-8004 agents, 2 ERC-7579 policies, and signed ERC-7715 session grants.",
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

  const app = new Hono();
  app.use("*", cors());
  app.use("/api/*", async (_c, next) => {
    await ensureSeeded();
    await next();
  });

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

  app.get("/api/health", (c) => {
    const verification = audit.verifyIntegrity();
    const payload: SystemHealth & { contractsCompiled: number } = {
      service: "aegismesh-os",
      version: "1.0.0",
      status: verification.valid ? "healthy" : "degraded",
      uptimeSeconds: Math.floor((Date.now() - startedAtMs) / 1000),
      aiMode: "deterministic-fallback",
      auditEntries: verification.count,
      auditIntegrity: verification.valid,
      contractsCompiled: AEGIS_CONTRACTS.length,
      timestamp: new Date().toISOString(),
    };
    return c.json(okResponse(payload));
  });

  app.get("/api/state", (c) => {
    return c.json(okResponse(buildSnapshot()));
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

    return c.json(okResponse(workflow), 201);
  });

  app.post("/api/workflows/:id/run", async (c) => {
    const workflowId = c.req.param("id");
    const raw = await c.req.json().catch(() => ({}));
    const parsed = RunWorkflowSchema.safeParse(raw);
    if (!parsed.success) {
      return c.json(errResponse(parsed.error.issues.map((i) => i.message).join("; ")), 400);
    }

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
      },
    });

    return c.json(okResponse(execution));
  });

  app.post("/api/policies", async (c) => {
    const raw = await c.req.json().catch(() => null);
    const parsed = CreatePolicySchema.safeParse(raw);
    if (!parsed.success) {
      return c.json(errResponse(parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ")), 400);
    }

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

    return c.json(okResponse(updated));
  });

  app.post("/api/sessions/:id/revoke", (c) => {
    const sessionId = c.req.param("id");
    const state = store.getState();
    const session = state.sessions.find((s) => s.id === sessionId);
    if (!session) {
      return c.json(errResponse(`Session ${sessionId} not found`), 404);
    }

    const policy = state.policies.find((p) => p.id === session.policyId);
    try {
      const revoked = revokeSessionGrant(session, policy);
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
        summary: `Emergency Kill Switch revoked ERC-7715 session ${sessionId} and deactivated policy ${session.policyId}.`,
        metadata: { sessionId, policyId: session.policyId, sessionKey: session.sessionKey },
      });

      return c.json(okResponse(revoked));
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
        // Reflect decision onto matching run/escrow if present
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

    store.update((draft) => {
      draft.agents.push(card);
    });

    appendAudit({
      actor: "registry:erc8004",
      action: "agent.registered",
      target: card.id,
      severity: "info",
      outcome: "recorded",
      summary: `Registered ERC-8004 KYA agent "${card.name}" (#${card.onChainId}) bound to principal ${principal}.`,
      metadata: { agentId: card.id, onChainId: card.onChainId, kyaHash },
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
