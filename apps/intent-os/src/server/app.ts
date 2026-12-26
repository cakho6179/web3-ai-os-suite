import { Hono } from "hono";
import { cors } from "hono/cors";
import { z } from "zod";
import {
  AiAdapter,
  AuditChain,
  JsonStore,
  errResponse,
  okResponse,
  type SystemHealth,
} from "@hackathon/core";
import { buildArchitectureGraph, syncDocsOnMerge } from "../engine/architectureGraph.js";
import {
  decomposeSpecToRun,
  executeAgentRun,
  parseInvariantExpression,
} from "../engine/dagPlanner.js";
import { correlateIncident, generateSelfHealPr } from "../engine/incidentHealer.js";
import { computeTelemetry } from "../engine/telemetry.js";
import {
  applyVerifiedFixToPr,
  runBehavioralVerificationGate,
} from "../engine/verificationGate.js";
import type { ExecutableSpec, IntentState, ProductionIncident } from "../shared/types.js";
import { createSeedState } from "./seed.js";

const InvariantInputSchema = z.object({
  expression: z.string().min(3).max(240),
  description: z.string().max(400).optional(),
  severity: z.enum(["info", "low", "medium", "high", "critical"]).optional(),
});

const CreateSpecSchema = z.object({
  title: z.string().min(3).max(160),
  signalSource: z.enum([
    "customer-support",
    "production-trace",
    "finops-alert",
    "security-audit",
    "pm-brief",
  ]),
  signalSummary: z.string().min(5).max(800),
  intentStatement: z.string().min(5).max(1000),
  priority: z.enum(["P0", "P1", "P2"]).default("P1"),
  linkedServices: z.array(z.string().min(1)).min(1),
  invariants: z.array(InvariantInputSchema).min(1),
  owner: z.string().min(2).max(120).optional(),
});

const PatchSpecSchema = z.object({
  title: z.string().min(3).max(160).optional(),
  signalSummary: z.string().min(5).max(800).optional(),
  intentStatement: z.string().min(5).max(1000).optional(),
  priority: z.enum(["P0", "P1", "P2"]).optional(),
  status: z.enum(["draft", "ready", "in_execution", "verified", "shipped"]).optional(),
  linkedServices: z.array(z.string().min(1)).min(1).optional(),
  invariants: z.array(InvariantInputSchema).min(1).optional(),
});

const IngestIncidentSchema = z.object({
  title: z.string().min(4).max(180),
  severity: z.enum(["info", "low", "medium", "high", "critical"]).default("high"),
  serviceId: z.string().min(1),
  errorClass: z.string().min(2).max(100),
  message: z.string().min(4).max(600),
  samplePayload: z.record(z.unknown()).default({}),
  latencyMs: z.number().nonnegative().default(42),
  impactedRequests: z.number().int().nonnegative().default(18),
  stackTrace: z.array(z.string()).optional(),
});

function nextNumericId(ids: string[], prefix: string, start: number): number {
  let max = start;
  const re = new RegExp(`^${prefix}(\\d+)$`);
  for (const id of ids) {
    const match = id.match(re);
    if (match?.[1]) {
      max = Math.max(max, Number(match[1]));
    }
  }
  return max + 1;
}

export function createIntentApp(storePath = ".data/intent-os.json") {
  const startedAt = Date.now();
  const store = new JsonStore<IntentState>(storePath, createSeedState());
  const ai = new AiAdapter();
  const app = new Hono();

  app.use("*", cors({ origin: "*" }));

  const appendAudit = (
    draft: IntentState,
    entry: Parameters<AuditChain["append"]>[0]
  ) => {
    const chain = new AuditChain("intent-os", draft.auditEntries);
    chain.append(entry);
    draft.auditEntries = chain.getRawEntries();
  };

  app.get("/api/health", (c) => {
    const state = store.getState();
    const verification = AuditChain.verify(state.auditEntries);
    const payload: SystemHealth = {
      service: "intent-os",
      version: "1.0.0",
      status: verification.valid ? "healthy" : "degraded",
      uptimeSeconds: Math.floor((Date.now() - startedAt) / 1000),
      aiMode: ai.getMode(),
      auditEntries: state.auditEntries.length,
      auditIntegrity: verification.valid,
      timestamp: new Date().toISOString(),
    };
    return c.json(okResponse(payload));
  });

  app.get("/api/state", (c) => {
    return c.json(okResponse(store.getState()));
  });

  app.post("/api/specs", async (c) => {
    const raw = await c.req.json().catch(() => null);
    const parsed = CreateSpecSchema.safeParse(raw);
    if (!parsed.success) {
      return c.json(errResponse(`Invalid spec payload: ${parsed.error.issues[0]?.message ?? "validation failed"}`), 400);
    }

    const input = parsed.data;
    const now = new Date().toISOString();
    const created = store.update((draft) => {
      const id = `SPEC-${nextNumericId(draft.specs.map((s) => s.id), "SPEC-", 104)}`;
      const invariants = input.invariants.map((inv, idx) =>
        parseInvariantExpression(inv.expression, inv.description, inv.severity ?? "high", idx + 1)
      );
      const spec: ExecutableSpec = {
        id,
        title: input.title,
        signalSource: input.signalSource,
        signalSummary: input.signalSummary,
        intentStatement: input.intentStatement,
        priority: input.priority,
        status: "ready",
        linkedServices: [...new Set(input.linkedServices)],
        invariants,
        createdAt: now,
        updatedAt: now,
        owner: input.owner ?? "platform-eng@pulsecart.dev",
      };
      draft.specs.unshift(spec);
      appendAudit(draft, {
        actor: spec.owner,
        action: "spec.created",
        target: spec.id,
        severity: spec.priority === "P0" ? "high" : "info",
        outcome: "recorded",
        summary: `Created Executable Intent Spec ${spec.id}: ${spec.title} (${spec.invariants.length} invariant(s)).`,
        metadata: { linkedServices: spec.linkedServices },
      });
      return spec;
    });

    return c.json(okResponse(created), 201);
  });

  app.patch("/api/specs/:id", async (c) => {
    const id = c.req.param("id");
    const raw = await c.req.json().catch(() => null);
    const parsed = PatchSpecSchema.safeParse(raw);
    if (!parsed.success) {
      return c.json(errResponse(`Invalid spec update: ${parsed.error.issues[0]?.message ?? "validation failed"}`), 400);
    }

    const updated = store.update((draft) => {
      const spec = draft.specs.find((item) => item.id === id);
      if (!spec) return null;
      const patch = parsed.data;
      if (patch.title !== undefined) spec.title = patch.title;
      if (patch.signalSummary !== undefined) spec.signalSummary = patch.signalSummary;
      if (patch.intentStatement !== undefined) spec.intentStatement = patch.intentStatement;
      if (patch.priority !== undefined) spec.priority = patch.priority;
      if (patch.status !== undefined) spec.status = patch.status;
      if (patch.linkedServices !== undefined) {
        spec.linkedServices = [...new Set(patch.linkedServices)];
      }
      if (patch.invariants !== undefined) {
        spec.invariants = patch.invariants.map((inv, idx) =>
          parseInvariantExpression(inv.expression, inv.description, inv.severity ?? "high", idx + 1)
        );
      }
      spec.updatedAt = new Date().toISOString();
      appendAudit(draft, {
        actor: "engineer",
        action: "spec.updated",
        target: spec.id,
        severity: "info",
        outcome: "recorded",
        summary: `Updated Executable Intent Spec ${spec.id}.`,
      });
      return spec;
    });

    if (!updated) {
      return c.json(errResponse(`Spec ${id} not found`), 404);
    }
    return c.json(okResponse(updated));
  });

  app.get("/api/architecture", (c) => {
    const specId = c.req.query("specId") || undefined;
    const prId = c.req.query("prId") || undefined;
    const state = store.getState();

    if (specId && !state.specs.some((s) => s.id === specId)) {
      return c.json(errResponse(`Spec ${specId} not found`), 404);
    }
    if (prId && !state.prs.some((p) => p.id === prId)) {
      return c.json(errResponse(`PR ${prId} not found`), 404);
    }

    const graph = buildArchitectureGraph({
      services: state.services,
      edges: state.edges,
      specs: state.specs,
      prs: state.prs,
      specId,
      prId,
    });
    return c.json(okResponse(graph));
  });

  app.post("/api/specs/:id/decompose", async (c) => {
    const id = c.req.param("id");
    const state = store.getState();
    const spec = state.specs.find((item) => item.id === id);
    if (!spec) {
      return c.json(errResponse(`Spec ${id} not found`), 404);
    }

    const fallbackRun = decomposeSpecToRun(spec, state.runs.length);
    const aiResult = await ai.analyzeStructured({
      systemPrompt: "Decompose software engineering intent into a parallel DAG of agent subtasks.",
      userPrompt: JSON.stringify({ specId: spec.id, title: spec.title, services: spec.linkedServices }),
      validate: (rawOutput) => {
        if (
          typeof rawOutput !== "object" ||
          rawOutput === null ||
          !Array.isArray((rawOutput as { subtasks?: unknown }).subtasks) ||
          typeof (rawOutput as { id?: unknown }).id !== "string" ||
          typeof (rawOutput as { specId?: unknown }).specId !== "string"
        ) {
          throw new Error("Invalid DAG run shape from live AI provider");
        }
        return rawOutput as typeof fallbackRun;
      },
      fallback: () => fallbackRun,
    });

    const created = store.update((draft) => {
      const targetSpec = draft.specs.find((item) => item.id === id);
      if (!targetSpec) return null;
      const run =
        aiResult.mode === "deterministic-fallback"
          ? decomposeSpecToRun(targetSpec, draft.runs.length)
          : aiResult.output;
      draft.runs.unshift(run);
      targetSpec.status = "in_execution";
      targetSpec.updatedAt = new Date().toISOString();
      appendAudit(draft, {
        actor: "dag-planner",
        action: "run.decomposed",
        target: run.id,
        severity: "info",
        outcome: "recorded",
        summary: `Decomposed ${targetSpec.id} into ${run.subtasks.length}-node parallel DAG (${run.id}).`,
        metadata: { specId: targetSpec.id, aiMode: aiResult.mode },
      });
      return run;
    });

    return c.json(okResponse(created), 201);
  });

  app.post("/api/runs/:id/execute", (c) => {
    const id = c.req.param("id");
    const result = store.update((draft) => {
      const runIdx = draft.runs.findIndex((r) => r.id === id);
      if (runIdx === -1) return null;
      const run = draft.runs[runIdx]!;
      if (run.status === "completed") {
        return {
          status: 409 as const,
          error: `Run ${run.id} is already completed and linked to ${run.draftPrId ?? "a draft PR"}.`,
        };
      }
      const spec = draft.specs.find((s) => s.id === run.specId);
      if (!spec) return { status: 404 as const, error: `Spec ${run.specId} not found` };

      const nextPrNumber = nextNumericId(
        draft.prs.map((p) => p.id),
        "PR-",
        420
      );
      const { updatedRun, draftPr } = executeAgentRun({
        run,
        spec,
        nextPrNumber,
      });
      draft.runs[runIdx] = updatedRun;
      draft.prs.unshift(draftPr);

      appendAudit(draft, {
        actor: "intentos-dag-orchestrator",
        action: "run.executed",
        target: updatedRun.id,
        severity: "info",
        outcome: "allowed",
        summary: `Executed ${updatedRun.id} in ${updatedRun.totalDurationMs}ms ($${updatedRun.totalCostUsd.toFixed(3)}) and opened ${draftPr.id}.`,
        metadata: { draftPrId: draftPr.id, totalTokens: updatedRun.totalTokens },
      });

      return { status: 200 as const, run: updatedRun, draftPr };
    });

    if (!result) {
      return c.json(errResponse(`Run ${id} not found`), 404);
    }
    if (result.status !== 200) {
      return c.json(errResponse(result.error), result.status);
    }
    return c.json(okResponse({ run: result.run, draftPr: result.draftPr }));
  });

  app.post("/api/prs/:id/verify", (c) => {
    const id = c.req.param("id");
    const result = store.update((draft) => {
      const pr = draft.prs.find((item) => item.id === id);
      if (!pr) return null;
      const spec = draft.specs.find((s) => s.id === pr.specId);
      const report = runBehavioralVerificationGate({ pr, spec });
      pr.latestReport = report;
      if (pr.status !== "merged") {
        pr.status = report.overallStatus === "pass" ? "verified" : "open";
      }

      appendAudit(draft, {
        actor: "behavioral-gate",
        action: "pr.verified",
        target: pr.id,
        severity: report.overallStatus === "pass" ? "info" : "critical",
        outcome: report.overallStatus === "pass" ? "allowed" : "blocked",
        summary: report.summary,
        metadata: {
          passedInvariants: report.passedInvariants,
          failedInvariants: report.failedInvariants,
          tokenMultiplier: report.tokenMultiplier,
          estimatedSavingsUsd: report.estimatedSavingsUsd,
        },
      });

      return { pr, report };
    });

    if (!result) {
      return c.json(errResponse(`PR ${id} not found`), 404);
    }
    return c.json(okResponse(result));
  });

  app.post("/api/prs/:id/apply-fix", (c) => {
    const id = c.req.param("id");
    const result = store.update((draft) => {
      const prIdx = draft.prs.findIndex((item) => item.id === id);
      if (prIdx === -1) return null;
      const pr = draft.prs[prIdx]!;
      if (pr.status === "merged") {
        return {
          status: 409 as const,
          error: `PR ${pr.id} is already merged and cannot be modified by apply-fix.`,
        };
      }
      const spec = draft.specs.find((s) => s.id === pr.specId);
      if (!pr.latestReport) {
        pr.latestReport = runBehavioralVerificationGate({ pr, spec });
      }
      const { updatedPr, report } = applyVerifiedFixToPr(pr, spec);
      draft.prs[prIdx] = updatedPr;

      appendAudit(draft, {
        actor: "auto-patch-verifier",
        action: "pr.fix_applied",
        target: updatedPr.id,
        severity: report.overallStatus === "pass" ? "info" : "high",
        outcome: report.overallStatus === "pass" ? "approved" : "blocked",
        summary: `Applied verified fix to ${updatedPr.id} and re-ran shadow replay (${report.overallStatus.toUpperCase()}).`,
      });

      return { status: 200 as const, pr: updatedPr, report };
    });

    if (!result) {
      return c.json(errResponse(`PR ${id} not found`), 404);
    }
    if (result.status !== 200) {
      return c.json(errResponse(result.error), result.status);
    }
    return c.json(okResponse({ pr: result.pr, report: result.report }));
  });

  app.post("/api/prs/:id/merge", (c) => {
    const id = c.req.param("id");
    const outcome = store.update((draft) => {
      const pr = draft.prs.find((item) => item.id === id);
      if (!pr) return { status: 404 as const, error: `PR ${id} not found` };
      if (!pr.latestReport) {
        return {
          status: 409 as const,
          error: `Merge blocked: ${pr.id} has not completed Autonomous Behavioral Verification Gate.`,
        };
      }
      if (pr.latestReport.overallStatus !== "pass") {
        return {
          status: 409 as const,
          error: `Merge blocked: ${pr.id} failed ${pr.latestReport.failedInvariants} behavioral/FinOps invariant(s). Apply verified fix first.`,
        };
      }
      if (pr.status === "merged") {
        return { status: 200 as const, pr };
      }

      pr.status = "merged";
      pr.mergedAt = new Date().toISOString();
      draft.services = syncDocsOnMerge(draft.services, pr);

      const linkedSpec = draft.specs.find((s) => s.id === pr.specId);
      if (linkedSpec && linkedSpec.status !== "shipped") {
        linkedSpec.status = "shipped";
        linkedSpec.updatedAt = new Date().toISOString();
      }

      appendAudit(draft, {
        actor: "release-gate",
        action: "pr.merged",
        target: pr.id,
        severity: "info",
        outcome: "approved",
        summary: `Merged ${pr.id} after green Behavioral Gate (${pr.latestReport.passedInvariants}/${pr.latestReport.passedInvariants + pr.latestReport.failedInvariants} invariants passed) and auto-synced architecture docs.`,
      });

      return { status: 200 as const, pr };
    });

    if (outcome.status !== 200) {
      return c.json(errResponse(outcome.error), outcome.status);
    }
    return c.json(okResponse(outcome.pr));
  });

  app.get("/api/telemetry", (c) => {
    return c.json(okResponse(computeTelemetry(store.getState())));
  });

  app.post("/api/incidents/ingest", async (c) => {
    const raw = await c.req.json().catch(() => null);
    const parsed = IngestIncidentSchema.safeParse(raw);
    if (!parsed.success) {
      return c.json(
        errResponse(`Invalid incident payload: ${parsed.error.issues[0]?.message ?? "validation failed"}`),
        400
      );
    }

    const input = parsed.data;
    const created = store.update((draft) => {
      const id = `INC-${nextNumericId(draft.incidents.map((i) => i.id), "INC-", 884)}`;
      const baseIncident: ProductionIncident = {
        id,
        title: input.title,
        severity: input.severity,
        status: "open",
        serviceId: input.serviceId,
        detectedAt: new Date().toISOString(),
        errorClass: input.errorClass,
        message: input.message,
        traceId: `tr-${Math.random().toString(16).slice(2, 10)}`,
        samplePayload: input.samplePayload,
        latencyMs: input.latencyMs,
        impactedRequests: input.impactedRequests,
        stackTrace:
          input.stackTrace && input.stackTrace.length > 0
            ? input.stackTrace
            : [
                `${input.errorClass}: ${input.message}`,
                `  at handler (services/${input.serviceId}/src/index.ts:48:11)`,
              ],
      };

      const correlated = correlateIncident({
        incident: baseIncident,
        prs: draft.prs,
        specs: draft.specs,
      });
      draft.incidents.unshift(correlated);

      appendAudit(draft, {
        actor: "incident-correlator",
        action: "incident.ingested",
        target: correlated.id,
        severity: correlated.severity,
        outcome: "blocked",
        summary: `Ingested ${correlated.id} (${correlated.errorClass}) and correlated to ${correlated.correlatedPrId ?? "invariant rule"} (${correlated.correlationConfidence ?? 0}% confidence).`,
      });

      return correlated;
    });

    return c.json(okResponse(created), 201);
  });

  app.post("/api/incidents/:id/self-heal", (c) => {
    const id = c.req.param("id");
    const result = store.update((draft) => {
      const incIdx = draft.incidents.findIndex((i) => i.id === id);
      if (incIdx === -1) return null;
      const incident = draft.incidents[incIdx]!;
      if (incident.status === "healed") {
        return {
          status: 409 as const,
          error: `Incident ${incident.id} is already healed (${incident.selfHealPrId ?? "PR merged"}).`,
        };
      }
      const nextPrNumber = nextNumericId(
        draft.prs.map((p) => p.id),
        "PR-",
        420
      );

      const { updatedIncident, selfHealPr } = generateSelfHealPr({
        incident,
        specs: draft.specs,
        prs: draft.prs,
        nextPrNumber,
      });

      draft.incidents[incIdx] = updatedIncident;
      draft.prs.unshift(selfHealPr);

      appendAudit(draft, {
        actor: "intentos-self-heal-agent",
        action: "incident.self_healed",
        target: updatedIncident.id,
        severity: "info",
        outcome: "approved",
        summary: `Generated and verified self-heal ${selfHealPr.id} for ${updatedIncident.id} (${selfHealPr.latestReport?.overallStatus.toUpperCase() ?? "PENDING"}).`,
        metadata: {
          selfHealPrId: selfHealPr.id,
          violatedRuleId: updatedIncident.violatedRuleId,
        },
      });

      return { status: 200 as const, incident: updatedIncident, selfHealPr };
    });

    if (!result) {
      return c.json(errResponse(`Incident ${id} not found`), 404);
    }
    if (result.status !== 200) {
      return c.json(errResponse(result.error), result.status);
    }
    return c.json(okResponse({ incident: result.incident, selfHealPr: result.selfHealPr }));
  });

  app.get("/api/audit", (c) => {
    const limitParam = c.req.query("limit");
    const limit = limitParam ? Number(limitParam) : undefined;
    const state = store.getState();
    const chain = new AuditChain("intent-os", state.auditEntries);
    const entries =
      limit !== undefined && Number.isFinite(limit) && limit >= 0
        ? chain.list(limit)
        : chain.list();
    return c.json(okResponse(entries.reverse()));
  });

  app.get("/api/audit/verify", (c) => {
    const state = store.getState();
    const verification = AuditChain.verify(state.auditEntries);
    return c.json(okResponse(verification));
  });

  app.get("/api/audit/export", (c) => {
    const state = store.getState();
    const chain = new AuditChain("intent-os", state.auditEntries);
    return c.json(okResponse(chain.exportBundle()));
  });

  return app;
}
