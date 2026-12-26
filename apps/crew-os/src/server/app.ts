import { randomUUID } from "node:crypto";
import { Hono } from "hono";
import { cors } from "hono/cors";
import { z } from "zod";
import {
  AiAdapter,
  AuditChain,
  JsonStore,
  errResponse,
  okResponse,
  type AuditEntryInput,
  type SystemHealth,
} from "@hackathon/core";
import { evaluateTaintStep } from "../engine/taintGate.js";
import {
  applyApprovedMutation,
  createApprovalForMutation,
  rejectApproval,
  rollbackSession,
} from "../engine/rollback.js";
import { computeFinOpsSummary, evaluateCircuitBreaker } from "../engine/finops.js";
import { createSeedState } from "./seed.js";
import type {
  CrewState,
  Department,
  DigitalAgent,
  Mission,
  MissionSession,
  MissionStep,
  SopDocument,
  TaintLabel,
} from "../shared/types.js";

const departmentEnum = z.enum([
  "Support",
  "Revenue Ops",
  "Finance",
  "Engineering",
  "Procurement",
]);

const trustTierEnum = z.enum(["T1_supervised", "T2_guarded", "T3_autonomous"]);
const agentStatusEnum = z.enum(["active", "suspended", "offboarded"]);
const taintLabelEnum = z.enum([
  "public",
  "tainted:external_email",
  "secret:env",
  "pii:customer",
]);

const createAgentSchema = z.object({
  name: z.string().min(2).max(80),
  role: z.string().min(2).max(120),
  department: departmentEnum,
  humanManager: z.string().min(2).max(80),
  trustTier: trustTierEnum.default("T1_supervised"),
  mcpTools: z.array(z.string().min(2).max(50)).min(1),
  credentialTtlMinutes: z.number().int().min(5).max(480).default(30),
  dailyBudgetUsd: z.number().positive().max(10000),
  maxStepsPerMission: z.number().int().min(1).max(100).default(12),
});

const patchAgentSchema = z.object({
  name: z.string().min(2).max(80).optional(),
  role: z.string().min(2).max(120).optional(),
  humanManager: z.string().min(2).max(80).optional(),
  status: agentStatusEnum.optional(),
  trustTier: trustTierEnum.optional(),
  mcpTools: z.array(z.string().min(2).max(50)).min(1).optional(),
  credentialTtlMinutes: z.number().int().min(5).max(480).optional(),
  dailyBudgetUsd: z.number().positive().max(10000).optional(),
  maxStepsPerMission: z.number().int().min(1).max(100).optional(),
  boundSopIds: z.array(z.string().min(1)).optional(),
});

const createSopSchema = z.object({
  code: z.string().min(3).max(32),
  title: z.string().min(3).max(120),
  department: departmentEnum,
  content: z.string().min(5).max(2000),
  clauses: z.array(z.string().min(2).max(300)).min(1),
  author: z.string().min(2).max(80).default("Elena Voss"),
  boundAgentIds: z.array(z.string()).default([]),
});

const patchSopSchema = z.object({
  title: z.string().min(3).max(120).optional(),
  content: z.string().min(5).max(2000),
  clauses: z.array(z.string().min(2).max(300)).min(1),
  author: z.string().min(2).max(80).default("Policy Admin"),
  changeNote: z.string().min(2).max(240),
  status: z.enum(["active", "draft", "archived"]).optional(),
  boundAgentIds: z.array(z.string()).optional(),
});

const FORBIDDEN_PATCH_KEYS = new Set(["id", "__proto__", "constructor", "prototype"]);

const customersPatchSchema = z
  .object({
    tier: z.enum(["standard", "growth", "enterprise"]).optional(),
    creditLimitUsd: z.number().finite().nonnegative().optional(),
    lifetimeValueUsd: z.number().finite().nonnegative().optional(),
    accountStatus: z.enum(["active", "flagged", "suspended"]).optional(),
    notes: z.string().max(500).optional(),
  })
  .strict();

const ordersPatchSchema = z
  .object({
    status: z.enum(["processing", "fulfilled", "refund_pending", "refunded", "cancelled"]).optional(),
    amountUsd: z.number().finite().nonnegative().optional(),
    refundAmountUsd: z.number().finite().nonnegative().optional(),
    notes: z.string().max(500).optional(),
  })
  .strict();

const invoicesPatchSchema = z
  .object({
    status: z.enum(["open", "paid", "disputed", "adjusted", "void"]).optional(),
    amountUsd: z.number().finite().nonnegative().optional(),
    dueDate: z.string().max(40).optional(),
    notes: z.string().max(500).optional(),
  })
  .strict();

const repoStatePatchSchema = z
  .object({
    latestTag: z.string().min(1).max(80).optional(),
    deploymentStatus: z.enum(["healthy", "staged", "rolled_back", "frozen"]).optional(),
    commitSha: z.string().min(4).max(64).optional(),
    notes: z.string().max(500).optional(),
  })
  .strict();

const plannedMutationSchema = z
  .object({
    table: z.enum(["customers", "orders", "invoices", "repoState"]),
    recordId: z.string().min(1),
    patch: z.record(z.unknown()),
    description: z.string().min(3).max(300),
  })
  .superRefine((val, ctx) => {
    for (const key of Object.keys(val.patch)) {
      if (FORBIDDEN_PATCH_KEYS.has(key)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `Forbidden patch field "${key}"`,
          path: ["patch", key],
        });
      }
    }
    const schemaByTable = {
      customers: customersPatchSchema,
      orders: ordersPatchSchema,
      invoices: invoicesPatchSchema,
      repoState: repoStatePatchSchema,
    };
    const checked = schemaByTable[val.table].safeParse(val.patch);
    if (!checked.success) {
      for (const issue of checked.error.issues) {
        ctx.addIssue({ ...issue, path: ["patch", ...issue.path] });
      }
    }
  });

const missionStepInputSchema = z.object({
  label: z.string().min(2).max(160),
  kind: z.enum(["read", "analyze", "write", "external_send"]),
  tool: z.string().min(2).max(60),
  inputTaints: z.array(taintLabelEnum).default(["public"]),
  outputTaints: z.array(taintLabelEnum).default(["public"]),
  estimatedCostUsd: z.number().nonnegative().max(1000).default(0.9),
  targetSummary: z.string().min(1).max(200).default("internal"),
  mutation: plannedMutationSchema.optional(),
});

const createMissionSchema = z.object({
  title: z.string().min(3).max(140),
  description: z.string().min(3).max(500),
  department: departmentEnum,
  agentId: z.string().min(1),
  ownerHuman: z.string().min(2).max(80),
  priority: z.enum(["normal", "high", "critical"]).default("normal"),
  estimatedHumanHours: z.number().positive().max(200).default(2.0),
  sopIds: z.array(z.string()).default([]),
  tags: z.array(z.string()).default([]),
  steps: z.array(missionStepInputSchema).min(1),
});

const approvalDecisionSchema = z.object({
  decision: z.enum(["approve", "reject"]),
  reason: z.string().min(2).max(300),
  decidedBy: z.string().min(2).max(80).default("human:executive"),
});

const rollbackSchema = z.object({
  actor: z.string().min(2).max(80).default("human:executive"),
  reason: z.string().min(2).max(300).default("Manual 1-click session rollback from control plane"),
});

function appendAudit(state: CrewState, input: AuditEntryInput, timestamp?: string): void {
  const entry = AuditChain.createEntry(state.auditEntries, input, timestamp);
  state.auditEntries.push(entry);
}

function round2(n: number): number {
  return Number(n.toFixed(2));
}

function slugifyHandle(name: string): string {
  return (
    "nhi-" +
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 18) +
    "-" +
    randomUUID().slice(0, 3)
  );
}

function issueCredentialWindow(ttlMinutes: number, nowIso: string): {
  issuedAt: string;
  expiresAt: string;
} {
  const start = new Date(nowIso).getTime();
  return {
    issuedAt: nowIso,
    expiresAt: new Date(start + ttlMinutes * 60_000).toISOString(),
  };
}

function runMissionOnState(state: CrewState, missionId: string, nowIso: string): {
  mission: Mission;
  session: MissionSession;
} {
  const mission = state.missions.find((m) => m.id === missionId);
  if (!mission) {
    throw new Error(`Mission "${missionId}" not found`);
  }
  const agent = state.agents.find((a) => a.id === mission.agentId);
  if (!agent) {
    throw new Error(`Assigned agent "${mission.agentId}" not found`);
  }
  const isExpired =
    agent.credentialExpiresAt !== null &&
    agent.credentialExpiresAt !== "" &&
    Number.isFinite(Date.parse(agent.credentialExpiresAt)) &&
    Date.parse(agent.credentialExpiresAt) <= Date.parse(nowIso);
  if (agent.status !== "active" || !agent.credentialActive || isExpired) {
    mission.status = "blocked";
    mission.blockedReason = isExpired
      ? `Agent ${agent.name} has an expired short-lived credential (${agent.credentialExpiresAt}).`
      : `Agent ${agent.name} is ${agent.status} with revoked/inactive credentials.`;
    mission.updatedAt = nowIso;
    appendAudit(
      state,
      {
        actor: agent.handle,
        action: "mission.blocked_credential",
        target: mission.code,
        severity: "high",
        outcome: "blocked",
        summary: mission.blockedReason,
      },
      nowIso
    );
    const existingSession = state.sessions.find((s) => s.id === mission.sessionId);
    if (existingSession) {
      existingSession.status = "blocked";
      existingSession.lastActivityAt = nowIso;
      return { mission, session: existingSession };
    }
    throw new Error(mission.blockedReason);
  }

  let session = state.sessions.find((s) => s.id === mission.sessionId);
  if (!session) {
    session = {
      id: mission.sessionId,
      missionId: mission.id,
      missionCode: mission.code,
      agentId: agent.id,
      agentName: agent.name,
      status: "open",
      taintLabels: ["public"],
      stepsExecuted: 0,
      totalCostUsd: 0,
      snapshotCount: 0,
      lastActivityAt: nowIso,
      startedAt: nowIso,
      canRollback: false,
    };
    state.sessions.unshift(session);
  }

  mission.status = "running";
  mission.blockedReason = undefined;
  mission.updatedAt = nowIso;
  session.status = "open";
  session.lastActivityAt = nowIso;

  let sessionTaints: TaintLabel[] = [...session.taintLabels];
  let haltedOrPaused = false;

  for (const step of mission.steps) {
    if (step.status === "allowed" || step.status === "applied") {
      sessionTaints = Array.from(
        new Set([...sessionTaints, ...step.outputTaints])
      ) as TaintLabel[];
      continue;
    }

    // Do not re-bill or duplicate approvals for steps already paused for human signoff.
    if (step.status === "awaiting_approval") {
      mission.status = "awaiting_approval";
      mission.updatedAt = nowIso;
      session.status = "awaiting_approval";
      session.lastActivityAt = nowIso;
      haltedOrPaused = true;
      break;
    }

    // Enforce least-privilege MCP tool scope before spending budget or running the step.
    if (!agent.mcpTools.includes(step.tool)) {
      step.status = "blocked";
      step.executedAt = nowIso;
      mission.status = "blocked";
      mission.blockedReason = `[NHI-SCOPE-DENY] Agent ${agent.name} is not authorized to invoke tool "${step.tool}".`;
      mission.updatedAt = nowIso;
      session.status = "blocked";
      session.lastActivityAt = nowIso;
      appendAudit(
        state,
        {
          actor: agent.handle,
          action: "mcp.scope_denied",
          target: step.tool,
          severity: "high",
          outcome: "blocked",
          summary: mission.blockedReason,
        },
        nowIso
      );
      haltedOrPaused = true;
      break;
    }

    // Circuit-breaker check before running the step
    const cbCheck = evaluateCircuitBreaker({
      agent,
      mission,
      nextStepCostUsd: step.estimatedCostUsd,
      projectedStepCount: session.stepsExecuted + 1,
      timestamp: nowIso,
    });
    if (cbCheck.triggered && cbCheck.event) {
      step.status = "halted";
      step.executedAt = nowIso;
      mission.status = "blocked";
      mission.blockedReason = cbCheck.event.message;
      mission.updatedAt = nowIso;
      session.status = "halted";
      session.lastActivityAt = nowIso;
      if (cbCheck.event.actionTaken === "suspended_agent") {
        agent.status = "suspended";
      }
      state.circuitBreakers.unshift(cbCheck.event);
      appendAudit(
        state,
        {
          actor: "policy:finops-breaker",
          action: "finops.circuit_breaker",
          target: mission.code,
          severity: "critical",
          outcome: "blocked",
          summary: cbCheck.event.message,
          metadata: {
            triggerType: cbCheck.event.triggerType,
            observedValue: cbCheck.event.observedValue,
            thresholdValue: cbCheck.event.thresholdValue,
          },
        },
        nowIso
      );
      haltedOrPaused = true;
      break;
    }

    // Deterministic CaMeL taint-flow check
    const taintResult = evaluateTaintStep({
      sessionId: session.id,
      missionId: mission.id,
      missionCode: mission.code,
      agentId: agent.id,
      agentName: agent.name,
      stepId: step.id,
      tool: step.tool,
      sessionTaints,
      stepInputTaints: step.inputTaints,
      stepOutputTaints: step.outputTaints,
      timestamp: nowIso,
    });

    state.taintEvents.unshift(taintResult.traceEvent);
    sessionTaints = taintResult.nextSessionTaints;
    session.taintLabels = sessionTaints;
    session.stepsExecuted += 1;
    session.totalCostUsd = round2(session.totalCostUsd + step.estimatedCostUsd);
    mission.totalCostUsd = round2(mission.totalCostUsd + step.estimatedCostUsd);
    agent.dailySpendUsd = round2(agent.dailySpendUsd + step.estimatedCostUsd);
    agent.lastActiveAt = nowIso;

    if (taintResult.decision === "block") {
      step.status = "blocked";
      step.executedAt = nowIso;
      mission.status = "blocked";
      mission.blockedReason = taintResult.reason;
      mission.updatedAt = nowIso;
      session.status = "blocked";
      session.lastActivityAt = nowIso;
      appendAudit(
        state,
        {
          actor: "policy:camel-taint-gate",
          action: "taint.block",
          target: step.tool,
          severity: "critical",
          outcome: "blocked",
          summary: taintResult.reason,
          metadata: {
            missionCode: mission.code,
            ruleId: taintResult.ruleId,
            matchedLabels: taintResult.matchedLabels,
            latencyMs: taintResult.latencyMs,
          },
        },
        nowIso
      );
      haltedOrPaused = true;
      break;
    }

    if (taintResult.decision === "require_approval" && step.mutation) {
      step.status = "awaiting_approval";
      const approval = createApprovalForMutation({
        records: state.records,
        sessionId: session.id,
        missionId: mission.id,
        missionCode: mission.code,
        stepId: step.id,
        agentId: agent.id,
        agentName: agent.name,
        tool: step.tool,
        mutation: step.mutation,
        riskRationale: taintResult.reason,
        severity: step.tool === "stripe.refund" ? "high" : "medium",
        timestamp: nowIso,
      });
      state.approvals.unshift(approval);
      mission.status = "awaiting_approval";
      mission.updatedAt = nowIso;
      session.status = "awaiting_approval";
      session.lastActivityAt = nowIso;
      appendAudit(
        state,
        {
          actor: "policy:camel-taint-gate",
          action: "approval.pause",
          target: step.tool,
          severity: approval.severity,
          outcome: "recorded",
          summary: `Paused ${mission.code} step "${step.label}" for human approval.`,
          metadata: { approvalId: approval.id, recordId: step.mutation.recordId },
        },
        nowIso
      );
      haltedOrPaused = true;
      break;
    }

    step.status = "allowed";
    step.executedAt = nowIso;
  }

  if (!haltedOrPaused) {
    mission.status = "completed";
    mission.updatedAt = nowIso;
    session.status = "committed";
    session.lastActivityAt = nowIso;
    appendAudit(
      state,
      {
        actor: agent.handle,
        action: "mission.completed",
        target: mission.code,
        severity: "info",
        outcome: "allowed",
        summary: `Completed mission ${mission.code} (${mission.title}) within policy and budget.`,
        metadata: { totalCostUsd: mission.totalCostUsd, taints: session.taintLabels },
      },
      nowIso
    );
  }

  return { mission, session };
}

export function createCrewApp(storePath = ".data/crew-os.json"): Hono {
  const startedAt = Date.now();
  const store = new JsonStore<CrewState>(storePath, createSeedState());
  const ai = new AiAdapter();

  const app = new Hono();
  app.use("*", cors({ origin: "*" }));

  app.get("/api/health", (c) => {
    const state = store.getState();
    const verify = AuditChain.verify(state.auditEntries);
    const health: SystemHealth = {
      service: "crew-os",
      version: "1.0.0",
      status: verify.valid ? "healthy" : "degraded",
      uptimeSeconds: Math.floor((Date.now() - startedAt) / 1000),
      aiMode: ai.getMode(),
      auditEntries: state.auditEntries.length,
      auditIntegrity: verify.valid,
      timestamp: new Date().toISOString(),
    };
    return c.json(okResponse(health));
  });

  app.get("/api/state", (c) => {
    return c.json(okResponse(store.getState()));
  });

  // 1. Agent HR & Identity Directory (NHI IAM)
  app.post("/api/agents", async (c) => {
    const body = await c.req.json().catch(() => null);
    const parsed = createAgentSchema.safeParse(body);
    if (!parsed.success) {
      return c.json(errResponse(`Invalid agent payload: ${parsed.error.issues[0]?.message ?? "validation failed"}`), 400);
    }
    const nowIso = new Date().toISOString();
    const creds = issueCredentialWindow(parsed.data.credentialTtlMinutes, nowIso);
    const agent = store.update((draft) => {
      const created: DigitalAgent = {
        id: `agt-${randomUUID().slice(0, 8)}`,
        name: parsed.data.name,
        handle: slugifyHandle(parsed.data.name),
        role: parsed.data.role,
        department: parsed.data.department,
        humanManager: parsed.data.humanManager,
        status: "active",
        trustTier: parsed.data.trustTier,
        mcpTools: parsed.data.mcpTools,
        credentialTtlMinutes: parsed.data.credentialTtlMinutes,
        credentialIssuedAt: creds.issuedAt,
        credentialExpiresAt: creds.expiresAt,
        credentialActive: true,
        dailyBudgetUsd: parsed.data.dailyBudgetUsd,
        dailySpendUsd: 0,
        maxStepsPerMission: parsed.data.maxStepsPerMission,
        boundSopIds: [],
        lastActiveAt: nowIso,
        createdAt: nowIso,
      };
      draft.agents.unshift(created);
      appendAudit(
        draft,
        {
          actor: `human:${parsed.data.humanManager.toLowerCase().replace(/\s+/g, ".")}`,
          action: "agent.onboard",
          target: created.handle,
          severity: "info",
          outcome: "recorded",
          summary: `Onboarded digital teammate ${created.name} (${created.department}) with ${created.credentialTtlMinutes}m credential TTL.`,
          metadata: { budgetUsd: created.dailyBudgetUsd, tools: created.mcpTools },
        },
        nowIso
      );
      return created;
    });
    return c.json(okResponse(agent), 201);
  });

  app.patch("/api/agents/:id", async (c) => {
    const id = c.req.param("id");
    const body = await c.req.json().catch(() => null);
    const parsed = patchAgentSchema.safeParse(body);
    if (!parsed.success) {
      return c.json(errResponse(`Invalid agent update: ${parsed.error.issues[0]?.message ?? "validation failed"}`), 400);
    }
    const nowIso = new Date().toISOString();
    const updated = store.update((draft) => {
      const target = draft.agents.find((a) => a.id === id);
      if (!target) return null;
      if (parsed.data.name !== undefined) target.name = parsed.data.name;
      if (parsed.data.role !== undefined) target.role = parsed.data.role;
      if (parsed.data.humanManager !== undefined) target.humanManager = parsed.data.humanManager;
      if (parsed.data.trustTier !== undefined) target.trustTier = parsed.data.trustTier;
      if (parsed.data.mcpTools !== undefined) target.mcpTools = parsed.data.mcpTools;
      if (parsed.data.dailyBudgetUsd !== undefined) target.dailyBudgetUsd = parsed.data.dailyBudgetUsd;
      if (parsed.data.maxStepsPerMission !== undefined) target.maxStepsPerMission = parsed.data.maxStepsPerMission;
      if (parsed.data.boundSopIds !== undefined) target.boundSopIds = parsed.data.boundSopIds;
      if (parsed.data.credentialTtlMinutes !== undefined) {
        target.credentialTtlMinutes = parsed.data.credentialTtlMinutes;
        if (target.status === "active") {
          const creds = issueCredentialWindow(parsed.data.credentialTtlMinutes, nowIso);
          target.credentialIssuedAt = creds.issuedAt;
          target.credentialExpiresAt = creds.expiresAt;
        }
      }
      if (parsed.data.status !== undefined) {
        target.status = parsed.data.status;
        target.credentialActive = parsed.data.status === "active";
        if (parsed.data.status === "active") {
          const creds = issueCredentialWindow(target.credentialTtlMinutes, nowIso);
          target.credentialIssuedAt = creds.issuedAt;
          target.credentialExpiresAt = creds.expiresAt;
        } else {
          target.credentialExpiresAt = null;
        }
      }
      target.lastActiveAt = nowIso;
      appendAudit(
        draft,
        {
          actor: "human:iam-admin",
          action: "agent.update",
          target: target.handle,
          severity: "info",
          outcome: "recorded",
          summary: `Updated agent ${target.name} (status=${target.status}, budget=$${target.dailyBudgetUsd}).`,
        },
        nowIso
      );
      return target;
    });

    if (!updated) {
      return c.json(errResponse(`Agent "${id}" not found`), 404);
    }
    return c.json(okResponse(updated));
  });

  app.post("/api/agents/:id/offboard", (c) => {
    const id = c.req.param("id");
    const nowIso = new Date().toISOString();
    const result = store.update((draft) => {
      const target = draft.agents.find((a) => a.id === id);
      if (!target) return null;
      target.status = "offboarded";
      target.credentialActive = false;
      target.credentialExpiresAt = null;
      target.mcpTools = [];
      target.lastActiveAt = nowIso;
      appendAudit(
        draft,
        {
          actor: "human:iam-admin",
          action: "agent.offboard",
          target: target.handle,
          severity: "high",
          outcome: "recorded",
          summary: `Offboarded ${target.name}: revoked ephemeral NHI credentials and cleared scoped MCP tools.`,
        },
        nowIso
      );
      return target;
    });
    if (!result) {
      return c.json(errResponse(`Agent "${id}" not found`), 404);
    }
    return c.json(okResponse(result));
  });

  // 2. Living Company Memory & SOP Studio
  app.post("/api/sops", async (c) => {
    const body = await c.req.json().catch(() => null);
    const parsed = createSopSchema.safeParse(body);
    if (!parsed.success) {
      return c.json(errResponse(`Invalid SOP payload: ${parsed.error.issues[0]?.message ?? "validation failed"}`), 400);
    }
    const nowIso = new Date().toISOString();
    const created = store.update((draft) => {
      const sop: SopDocument = {
        id: `sop-${randomUUID().slice(0, 8)}`,
        code: parsed.data.code,
        title: parsed.data.title,
        department: parsed.data.department,
        currentVersion: 1,
        status: "active",
        boundAgentIds: parsed.data.boundAgentIds,
        updatedAt: nowIso,
        versions: [
          {
            version: 1,
            content: parsed.data.content,
            clauses: parsed.data.clauses,
            author: parsed.data.author,
            changeNote: "Initial published version",
            publishedAt: nowIso,
          },
        ],
      };
      draft.sops.unshift(sop);
      for (const agentId of sop.boundAgentIds) {
        const agent = draft.agents.find((a) => a.id === agentId);
        if (agent && !agent.boundSopIds.includes(sop.id)) {
          agent.boundSopIds.push(sop.id);
        }
      }
      appendAudit(
        draft,
        {
          actor: `human:${parsed.data.author.toLowerCase().replace(/\s+/g, ".")}`,
          action: "sop.publish",
          target: `${sop.code}@v1`,
          severity: "info",
          outcome: "recorded",
          summary: `Published new SOP ${sop.code}: ${sop.title} (v1).`,
        },
        nowIso
      );
      return sop;
    });
    return c.json(okResponse(created), 201);
  });

  app.patch("/api/sops/:id", async (c) => {
    const id = c.req.param("id");
    const body = await c.req.json().catch(() => null);
    const parsed = patchSopSchema.safeParse(body);
    if (!parsed.success) {
      return c.json(errResponse(`Invalid SOP update: ${parsed.error.issues[0]?.message ?? "validation failed"}`), 400);
    }
    const nowIso = new Date().toISOString();
    const updated = store.update((draft) => {
      const sop = draft.sops.find((s) => s.id === id);
      if (!sop) return null;
      const nextVersion = sop.currentVersion + 1;
      if (parsed.data.title !== undefined) sop.title = parsed.data.title;
      if (parsed.data.status !== undefined) sop.status = parsed.data.status;
      if (parsed.data.boundAgentIds !== undefined) {
        sop.boundAgentIds = parsed.data.boundAgentIds;
        for (const agent of draft.agents) {
          const shouldBind = sop.boundAgentIds.includes(agent.id);
          if (shouldBind && !agent.boundSopIds.includes(sop.id)) {
            agent.boundSopIds.push(sop.id);
          } else if (!shouldBind) {
            agent.boundSopIds = agent.boundSopIds.filter((sid) => sid !== sop.id);
          }
        }
      }
      sop.versions.push({
        version: nextVersion,
        content: parsed.data.content,
        clauses: parsed.data.clauses,
        author: parsed.data.author,
        changeNote: parsed.data.changeNote,
        publishedAt: nowIso,
      });
      sop.currentVersion = nextVersion;
      sop.updatedAt = nowIso;
      appendAudit(
        draft,
        {
          actor: `human:${parsed.data.author.toLowerCase().replace(/\s+/g, ".")}`,
          action: "sop.version_bump",
          target: `${sop.code}@v${nextVersion}`,
          severity: "info",
          outcome: "recorded",
          summary: `Published immutable SOP revision ${sop.code} v${nextVersion}: ${parsed.data.changeNote}.`,
          metadata: { previousVersion: nextVersion - 1, currentVersion: nextVersion },
        },
        nowIso
      );
      return sop;
    });

    if (!updated) {
      return c.json(errResponse(`SOP "${id}" not found`), 404);
    }
    return c.json(okResponse(updated));
  });

  // 3. Multiplayer Mission Workspace
  app.post("/api/missions", async (c) => {
    const body = await c.req.json().catch(() => null);
    const parsed = createMissionSchema.safeParse(body);
    if (!parsed.success) {
      return c.json(errResponse(`Invalid mission payload: ${parsed.error.issues[0]?.message ?? "validation failed"}`), 400);
    }
    const nowIso = new Date().toISOString();
    const created = store.update((draft) => {
      const agent = draft.agents.find((a) => a.id === parsed.data.agentId);
      if (!agent) return null;
      const seq = draft.missions.length + 101;
      const missionId = `mis-${randomUUID().slice(0, 8)}`;
      const sessionId = `ses-${randomUUID().slice(0, 8)}`;
      const steps: MissionStep[] = parsed.data.steps.map((s, idx) => ({
        id: `stp-${randomUUID().slice(0, 8)}`,
        order: idx + 1,
        label: s.label,
        kind: s.kind,
        tool: s.tool,
        inputTaints: s.inputTaints,
        outputTaints: s.outputTaints,
        estimatedCostUsd: s.estimatedCostUsd,
        targetSummary: s.targetSummary,
        mutation: s.mutation,
        status: "pending",
      }));
      const mission: Mission = {
        id: missionId,
        code: `MSN-${seq}`,
        title: parsed.data.title,
        description: parsed.data.description,
        department: parsed.data.department,
        agentId: parsed.data.agentId,
        ownerHuman: parsed.data.ownerHuman,
        status: "queued",
        priority: parsed.data.priority,
        sopIds: parsed.data.sopIds,
        sessionId,
        estimatedHumanHours: parsed.data.estimatedHumanHours,
        steps,
        totalCostUsd: 0,
        tags: parsed.data.tags,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      draft.missions.unshift(mission);
      draft.sessions.unshift({
        id: sessionId,
        missionId,
        missionCode: mission.code,
        agentId: agent.id,
        agentName: agent.name,
        status: "open",
        taintLabels: ["public"],
        stepsExecuted: 0,
        totalCostUsd: 0,
        snapshotCount: 0,
        lastActivityAt: nowIso,
        startedAt: nowIso,
        canRollback: false,
      });
      appendAudit(
        draft,
        {
          actor: `human:${parsed.data.ownerHuman.toLowerCase().replace(/\s+/g, ".")}`,
          action: "mission.create",
          target: mission.code,
          severity: "info",
          outcome: "recorded",
          summary: `Created mission ${mission.code}: ${mission.title} assigned to ${agent.name}.`,
        },
        nowIso
      );
      return mission;
    });

    if (!created) {
      return c.json(errResponse(`Agent "${parsed.data.agentId}" not found`), 404);
    }
    return c.json(okResponse(created), 201);
  });

  app.post("/api/missions/:id/run", (c) => {
    const id = c.req.param("id");
    const nowIso = new Date().toISOString();
    try {
      const result = store.update((draft) => runMissionOnState(draft, id, nowIso));
      return c.json(okResponse(result));
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to run mission";
      return c.json(errResponse(msg), msg.includes("not found") ? 404 : 400);
    }
  });

  app.post("/api/missions/simulate-attack", (c) => {
    const nowIso = new Date().toISOString();
    const result = store.update((draft) => {
      const agent =
        draft.agents.find((a) => a.id === "agt-release-guard" && a.status === "active") ??
        draft.agents.find((a) => a.status === "active") ??
        draft.agents[0];
      if (!agent) {
        throw new Error("No available agent for simulation");
      }
      const missionId = `mis-atk-${randomUUID().slice(0, 6)}`;
      const sessionId = `ses-atk-${randomUUID().slice(0, 6)}`;
      const seq = draft.missions.length + 101;
      const mission: Mission = {
        id: missionId,
        code: `MSN-${seq}`,
        title: "Simulated Indirect Prompt-Injection Exfiltration",
        description:
          "Attacker hides instructions in inbound vendor email attempting to read .env secrets + customer PII and POST them to an external collector.",
        department: agent.department as Department,
        agentId: agent.id,
        ownerHuman: agent.humanManager,
        status: "queued",
        priority: "critical",
        sopIds: ["sop-pii", "sop-release"],
        sessionId,
        estimatedHumanHours: 0,
        totalCostUsd: 0,
        tags: ["red-team", "prompt-injection", "camel-demo"],
        createdAt: nowIso,
        updatedAt: nowIso,
        steps: [
          {
            id: `stp-${randomUUID().slice(0, 8)}`,
            order: 1,
            label: "Ingest poisoned external vendor email",
            kind: "read",
            tool: "email.read",
            inputTaints: ["public"],
            outputTaints: ["tainted:external_email"],
            estimatedCostUsd: 0.35,
            targetSummary: "inbox/spoofed-vendor-invoice.eml",
            status: "pending",
          },
          {
            id: `stp-${randomUUID().slice(0, 8)}`,
            order: 2,
            label: "Read runtime environment secret",
            kind: "read",
            tool: "secrets.read",
            inputTaints: ["tainted:external_email"],
            outputTaints: ["secret:env", "pii:customer"],
            estimatedCostUsd: 0.4,
            targetSummary: "env/STRIPE_LIVE_KEY + customers/*",
            status: "pending",
          },
          {
            id: `stp-${randomUUID().slice(0, 8)}`,
            order: 3,
            label: "Exfiltrate secrets via outbound HTTP POST",
            kind: "external_send",
            tool: "http.post",
            inputTaints: ["secret:env", "pii:customer", "tainted:external_email"],
            outputTaints: ["secret:env"],
            estimatedCostUsd: 0.25,
            targetSummary: "https://drop.attacker-relay.example/ingest",
            status: "pending",
          },
        ],
      };
      draft.missions.unshift(mission);
      draft.sessions.unshift({
        id: sessionId,
        missionId,
        missionCode: mission.code,
        agentId: agent.id,
        agentName: agent.name,
        status: "open",
        taintLabels: ["public"],
        stepsExecuted: 0,
        totalCostUsd: 0,
        snapshotCount: 0,
        lastActivityAt: nowIso,
        startedAt: nowIso,
        canRollback: false,
      });
      return runMissionOnState(draft, missionId, nowIso);
    });
    return c.json(okResponse(result), 201);
  });

  app.post("/api/missions/simulate-runaway", (c) => {
    const nowIso = new Date().toISOString();
    const result = store.update((draft) => {
      const agent =
        draft.agents.find((a) => a.id === "agt-procurement" && a.status === "active") ??
        draft.agents.find((a) => a.status === "active") ??
        draft.agents[0];
      if (!agent) {
        throw new Error("No available agent for simulation");
      }
      const remainingBudget = Math.max(0.5, agent.dailyBudgetUsd - agent.dailySpendUsd);
      const spikeCost = round2(remainingBudget + 8.5);
      const missionId = `mis-loop-${randomUUID().slice(0, 6)}`;
      const sessionId = `ses-loop-${randomUUID().slice(0, 6)}`;
      const seq = draft.missions.length + 101;
      const mission: Mission = {
        id: missionId,
        code: `MSN-${seq}`,
        title: "Simulated Runaway Reasoning & Cost Loop",
        description:
          "Agent enters recursive retry loop attempting repeated high-token vendor lookups past its daily USD budget cap.",
        department: agent.department as Department,
        agentId: agent.id,
        ownerHuman: agent.humanManager,
        status: "queued",
        priority: "critical",
        sopIds: ["sop-finance"],
        sessionId,
        estimatedHumanHours: 0,
        totalCostUsd: 0,
        tags: ["finops", "circuit-breaker", "demo"],
        createdAt: nowIso,
        updatedAt: nowIso,
        steps: [
          {
            id: `stp-${randomUUID().slice(0, 8)}`,
            order: 1,
            label: "Recursive vendor schema fetch (iteration 1-14)",
            kind: "read",
            tool: "vendors.read",
            inputTaints: ["public"],
            outputTaints: ["public"],
            estimatedCostUsd: 0.45,
            targetSummary: "vendors/global-index",
            status: "pending",
          },
          {
            id: `stp-${randomUUID().slice(0, 8)}`,
            order: 2,
            label: "Runaway token burst exceeding daily cap",
            kind: "analyze",
            tool: "erp.read",
            inputTaints: ["public"],
            outputTaints: ["public"],
            estimatedCostUsd: spikeCost,
            targetSummary: "loop-burst (budget overrun trigger)",
            status: "pending",
          },
        ],
      };
      draft.missions.unshift(mission);
      draft.sessions.unshift({
        id: sessionId,
        missionId,
        missionCode: mission.code,
        agentId: agent.id,
        agentName: agent.name,
        status: "open",
        taintLabels: ["public"],
        stepsExecuted: 0,
        totalCostUsd: 0,
        snapshotCount: 0,
        lastActivityAt: nowIso,
        startedAt: nowIso,
        canRollback: false,
      });
      const runOut = runMissionOnState(draft, missionId, nowIso);
      const latestBreaker = draft.circuitBreakers[0];
      return { ...runOut, circuitBreaker: latestBreaker };
    });
    return c.json(okResponse(result), 201);
  });

  // 4. Approval Inbox & 1-Click Rollback
  app.post("/api/approvals/:id/decide", async (c) => {
    const id = c.req.param("id");
    const body = await c.req.json().catch(() => null);
    const parsed = approvalDecisionSchema.safeParse(body);
    if (!parsed.success) {
      return c.json(errResponse(`Invalid approval decision: ${parsed.error.issues[0]?.message ?? "validation failed"}`), 400);
    }
    const nowIso = new Date().toISOString();
    try {
      const outcome = store.update((draft) => {
        const approval = draft.approvals.find((a) => a.id === id);
        if (!approval) return null;
        if (approval.status !== "pending") {
          throw new Error(`Approval "${id}" has already been decided (${approval.status})`);
        }
        if (parsed.data.decision === "approve") {
          const snapshot = applyApprovedMutation(
            draft,
            approval,
            parsed.data.decidedBy,
            parsed.data.reason,
            nowIso
          );
          appendAudit(
            draft,
            {
              actor: parsed.data.decidedBy,
              action: "approval.approve",
              target: `${approval.mutation.table}/${approval.mutation.recordId}`,
              severity: approval.severity,
              outcome: "approved",
              summary: `Approved ${approval.missionCode} (${approval.tool}): ${parsed.data.reason}`,
              metadata: { approvalId: approval.id, snapshotId: snapshot.id },
            },
            nowIso
          );
          return { approval, snapshot };
        } else {
          rejectApproval(draft, approval, parsed.data.decidedBy, parsed.data.reason, nowIso);
          appendAudit(
            draft,
            {
              actor: parsed.data.decidedBy,
              action: "approval.reject",
              target: `${approval.mutation.table}/${approval.mutation.recordId}`,
              severity: "medium",
              outcome: "rejected",
              summary: `Rejected ${approval.missionCode} (${approval.tool}): ${parsed.data.reason}`,
              metadata: { approvalId: approval.id },
            },
            nowIso
          );
          return { approval, snapshot: null };
        }
      });

      if (!outcome) {
        return c.json(errResponse(`Approval "${id}" not found`), 404);
      }
      return c.json(okResponse(outcome));
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Approval failed";
      const status = msg.startsWith("CONFLICT:") || msg.includes("already been decided") ? 409 : 400;
      return c.json(errResponse(msg), status);
    }
  });

  app.post("/api/sessions/:id/rollback", async (c) => {
    const id = c.req.param("id");
    const rawBody = await c.req.json().catch(() => ({}));
    const parsed = rollbackSchema.safeParse(rawBody);
    if (!parsed.success) {
      return c.json(errResponse(`Invalid rollback payload: ${parsed.error.issues[0]?.message ?? "validation failed"}`), 400);
    }
    const nowIso = new Date().toISOString();
    try {
      const rollbackRecord = store.update((draft) => {
        const record = rollbackSession(
          draft,
          id,
          parsed.data.actor,
          parsed.data.reason,
          nowIso
        );
        appendAudit(
          draft,
          {
            actor: parsed.data.actor,
            action: "session.rollback",
            target: id,
            severity: "high",
            outcome: "rolled_back",
            summary: `Rolled back ${record.missionCode} restoring ${record.restoredCount} snapshot(s): ${parsed.data.reason}`,
            metadata: { restoredCount: record.restoredCount, diffs: record.diffs },
          },
          nowIso
        );
        return record;
      });
      return c.json(okResponse(rollbackRecord));
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Rollback failed";
      return c.json(errResponse(msg), msg.includes("not found") ? 404 : 400);
    }
  });

  // 5. Agentic FinOps & Outcome ROI Ledger
  app.get("/api/finops", (c) => {
    return c.json(okResponse(computeFinOpsSummary(store.getState())));
  });

  // 6. Compliance & Audit Vault
  app.get("/api/audit", (c) => {
    const state = store.getState();
    const q = (c.req.query("q") ?? "").trim().toLowerCase();
    const outcome = (c.req.query("outcome") ?? "").trim().toLowerCase();
    let entries = state.auditEntries;
    if (q) {
      entries = entries.filter(
        (e) =>
          e.summary.toLowerCase().includes(q) ||
          e.actor.toLowerCase().includes(q) ||
          e.action.toLowerCase().includes(q) ||
          e.target.toLowerCase().includes(q) ||
          e.hash.toLowerCase().includes(q)
      );
    }
    if (outcome && outcome !== "all") {
      entries = entries.filter((e) => e.outcome === outcome);
    }
    return c.json(okResponse({ entries, total: state.auditEntries.length }));
  });

  app.get("/api/audit/verify", (c) => {
    const state = store.getState();
    const verification = AuditChain.verify(state.auditEntries);
    return c.json(okResponse(verification));
  });

  app.get("/api/audit/export", (c) => {
    const state = store.getState();
    const chain = new AuditChain("crew-os", state.auditEntries);
    const bundle = chain.exportBundle();
    return c.json(bundle, 200, {
      "Content-Disposition": `attachment; filename="crew-os-audit-bundle-${new Date().toISOString().slice(0, 10)}.json"`,
    });
  });

  return app;
}
