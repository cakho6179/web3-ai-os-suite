import type {
  AgentExecutionRun,
  AgentSubtask,
  BehaviorDefectProfile,
  ExecutableSpec,
  InvariantRuleId,
  PullRequestRecord,
  SpecInvariant,
} from "../shared/types.js";

function slugify(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 38);
}

export function parseInvariantExpression(
  expression: string,
  description?: string,
  severity: SpecInvariant["severity"] = "high",
  index = 1
): SpecInvariant {
  const normalized = expression.toLowerCase();
  let ruleId: InvariantRuleId = "custom_expression";
  let threshold: number | undefined;

  if (
    normalized.includes("pricing_non_negative") ||
    normalized.includes("total >= 0") ||
    normalized.includes("discount") ||
    normalized.includes("net_total")
  ) {
    ruleId = "pricing_non_negative";
    threshold = 0;
  } else if (
    normalized.includes("tenant_cache_isolation") ||
    normalized.includes("tenant") && normalized.includes("cache")
  ) {
    ruleId = "tenant_cache_isolation";
  } else if (
    normalized.includes("idempotent_refund") ||
    normalized.includes("refund") && (normalized.includes("idempoten") || normalized.includes("once"))
  ) {
    ruleId = "idempotent_refund";
  } else if (
    normalized.includes("agent_token_budget") ||
    normalized.includes("token") ||
    normalized.includes("cost") && normalized.includes("<=")
  ) {
    ruleId = "agent_token_budget";
    const match = expression.match(/(?:<=|<|=|\$)\s*(\d+(?:\.\d+)?)/);
    threshold = match?.[1] ? Number(match[1]) : 0.15;
  }

  return {
    id: `INV-${index}-${ruleId.replace(/_/g, "").slice(0, 6).toUpperCase()}`,
    ruleId,
    expression: expression.trim(),
    description: description?.trim() || `Enforce invariant: ${expression.trim()}`,
    severity,
    threshold,
  };
}

export function decomposeSpecToRun(
  spec: ExecutableSpec,
  existingRunCount: number
): AgentExecutionRun {
  const runId = `RUN-${String(300 + existingRunCount + 1)}`;
  const primaryService = spec.linkedServices[0] ?? "checkout-svc";
  const secondaryService = spec.linkedServices[1] ?? primaryService;
  const invariantIds = spec.invariants.map((inv) => inv.id);

  const backendId = `${runId}-T1`;
  const dbId = `${runId}-T2`;
  const frontendId = `${runId}-T3`;
  const securityId = `${runId}-T4`;

  const slug = slugify(spec.title) || "intent-spec";

  const subtasks: AgentSubtask[] = [
    {
      id: backendId,
      agent: "Backend Agent",
      title: `Implement core service logic for ${primaryService}`,
      stage: 0,
      dependsOn: [],
      targetService: primaryService,
      targetFiles: [
        `services/${primaryService}/src/handler.ts`,
        `services/${primaryService}/src/guards.ts`,
      ],
      invariantTargets: invariantIds.slice(0, 2),
      status: "queued",
      reasoningTrace: [],
      diffSnippet: "",
      tokensUsed: 0,
      costUsd: 0,
      durationMs: 0,
    },
    {
      id: dbId,
      agent: "DB Migration Agent",
      title: `Prepare contract schema & idempotency index`,
      stage: 0,
      dependsOn: [],
      targetService: spec.linkedServices.includes("billing-ledger")
        ? "billing-ledger"
        : secondaryService,
      targetFiles: [
        `migrations/${slug}.sql`,
        `services/${secondaryService}/src/repository.ts`,
      ],
      invariantTargets: invariantIds.filter((id) => id.includes("IDEMPO") || id.includes("PRICIN")),
      status: "queued",
      reasoningTrace: [],
      diffSnippet: "",
      tokensUsed: 0,
      costUsd: 0,
      durationMs: 0,
    },
    {
      id: frontendId,
      agent: "Frontend Agent",
      title: `Wire typed telemetry & UI surface contract`,
      stage: 1,
      dependsOn: [backendId],
      targetService: "api-gateway",
      targetFiles: [
        `apps/storefront/src/hooks/${slug}.ts`,
        `apps/storefront/src/components/${slug}.tsx`,
      ],
      invariantTargets: invariantIds.slice(0, 1),
      status: "queued",
      reasoningTrace: [],
      diffSnippet: "",
      tokensUsed: 0,
      costUsd: 0,
      durationMs: 0,
    },
    {
      id: securityId,
      agent: "Security Verifier",
      title: `Synthesize invariant assertions & shadow-trace specs`,
      stage: 2,
      dependsOn: [backendId, dbId, frontendId],
      targetService: secondaryService,
      targetFiles: [
        `tests/invariants/${slug}.spec.ts`,
        `services/${primaryService}/src/policy.ts`,
      ],
      invariantTargets: invariantIds,
      status: "queued",
      reasoningTrace: [],
      diffSnippet: "",
      tokensUsed: 0,
      costUsd: 0,
      durationMs: 0,
    },
  ];

  return {
    id: runId,
    specId: spec.id,
    status: "planned",
    startedAt: new Date().toISOString(),
    totalTokens: 0,
    totalCostUsd: 0,
    totalDurationMs: 0,
    subtasks,
    summary: `DAG generated with 4 specialized agent subtasks across 3 topological stages for ${spec.id}.`,
  };
}

function buildDiffForSubtask(task: AgentSubtask, spec: ExecutableSpec): string {
  const file = task.targetFiles[0] ?? "src/index.ts";
  switch (task.agent) {
    case "Backend Agent":
      return [
        `diff --git a/${file} b/${file}`,
        `--- a/${file}`,
        `+++ b/${file}`,
        `@@ -18,9 +18,19 @@ export function executeIntent(ctx: RequestContext) {`,
        `-  const result = computeLegacyFlow(ctx);`,
        `-  return { ok: true, result };`,
        `+  // Generated for ${spec.id}: ${spec.title}`,
        `+  const guarded = applySpecPreconditions(ctx, ${JSON.stringify(spec.invariants.map((i) => i.ruleId))});`,
        `+  const result = computeNormalizedFlow(guarded);`,
        `+  if (typeof result.netCents === "number") {`,
        `+    result.netCents = Math.max(0, Math.round(result.netCents));`,
        `+  }`,
        `+  return { ok: true, result, specId: "${spec.id}" };`,
        ` }`,
      ].join("\n");
    case "DB Migration Agent":
      return [
        `diff --git a/${file} b/${file}`,
        `--- a/${file}`,
        `+++ b/${file}`,
        `@@ -1,4 +1,11 @@`,
        `+-- IntentOS migration for ${spec.id}`,
        `+ALTER TABLE intent_events`,
        `+  ADD COLUMN IF NOT EXISTS idempotency_key TEXT,`,
        `+  ADD COLUMN IF NOT EXISTS tenant_id TEXT NOT NULL DEFAULT 'default';`,
        `+CREATE UNIQUE INDEX IF NOT EXISTS idx_intent_events_idem`,
        `+  ON intent_events (tenant_id, idempotency_key)`,
        `+  WHERE idempotency_key IS NOT NULL;`,
      ].join("\n");
    case "Frontend Agent":
      return [
        `diff --git a/${file} b/${file}`,
        `--- a/${file}`,
        `+++ b/${file}`,
        `@@ -4,7 +4,12 @@ export function useIntentSummary(input: SummaryInput) {`,
        `-  return { label: input.title, amount: input.amount };`,
        `+  return {`,
        `+    label: input.title,`,
        `+    amount: Math.max(0, input.amount),`,
        `+    specRef: "${spec.id}",`,
        `+    verifiedBadge: input.gateStatus === "pass",`,
        `+  };`,
        ` }`,
      ].join("\n");
    case "Security Verifier":
      return [
        `diff --git a/${file} b/${file}`,
        `--- a/${file}`,
        `+++ b/${file}`,
        `@@ -1,3 +1,13 @@`,
        `+import { describe, expect, it } from "vitest";`,
        `+describe("${spec.id} behavioral guard", () => {`,
        `+  it("enforces all linked invariants under adversarial replay", () => {`,
        `+    const invariants = ${JSON.stringify(spec.invariants.map((i) => i.expression))};`,
        `+    expect(invariants.length).toBeGreaterThan(0);`,
        `+  });`,
        `+});`,
      ].join("\n");
  }
}

export function executeAgentRun(params: {
  run: AgentExecutionRun;
  spec: ExecutableSpec;
  nextPrNumber: number;
}): { updatedRun: AgentExecutionRun; draftPr: PullRequestRecord } {
  const { run, spec, nextPrNumber } = params;
  const now = new Date().toISOString();

  // Deterministic realistic token/cost budget per agent role
  const metricsByRole: Record<
    AgentSubtask["agent"],
    { tokens: number; costUsd: number; durationMs: number }
  > = {
    "Backend Agent": { tokens: 12400, costUsd: 0.044, durationMs: 1420 },
    "DB Migration Agent": { tokens: 6800, costUsd: 0.022, durationMs: 890 },
    "Frontend Agent": { tokens: 8200, costUsd: 0.028, durationMs: 1050 },
    "Security Verifier": { tokens: 9600, costUsd: 0.031, durationMs: 1180 },
  };

  const completedSubtasks: AgentSubtask[] = run.subtasks.map((task) => {
    const m = metricsByRole[task.agent];
    const diffSnippet = buildDiffForSubtask(task, spec);
    const trace = [
      `Loaded contract context for ${task.targetService} (${spec.id}).`,
      task.dependsOn.length > 0
        ? `Synchronized upstream artifacts from ${task.dependsOn.join(", ")}.`
        : `Executed in parallel root stage (stage 0).`,
      `Evaluated ${Math.max(1, task.invariantTargets.length)} invariant target(s) against sandbox schema.`,
      `Generated diff touching ${task.targetFiles.length} file(s) using ${m.tokens.toLocaleString()} tokens ($${m.costUsd.toFixed(3)}).`,
    ];
    return {
      ...task,
      status: "completed",
      reasoningTrace: trace,
      diffSnippet,
      tokensUsed: m.tokens,
      costUsd: m.costUsd,
      durationMs: m.durationMs,
    };
  });

  // Stage 0 runs in parallel, then Stage 1, then Stage 2
  const stageMaxDuration = (stage: 0 | 1 | 2) =>
    completedSubtasks
      .filter((t) => t.stage === stage)
      .reduce((max, t) => Math.max(max, t.durationMs), 0);

  const totalTokens = completedSubtasks.reduce((sum, t) => sum + t.tokensUsed, 0);
  const totalCostUsd = Number(
    completedSubtasks.reduce((sum, t) => sum + t.costUsd, 0).toFixed(3)
  );
  const totalDurationMs =
    stageMaxDuration(0) + stageMaxDuration(1) + stageMaxDuration(2);

  const prId = `PR-${nextPrNumber}`;
  const combinedDiff = completedSubtasks.map((t) => t.diffSnippet).join("\n\n");
  const changedFiles = [
    ...new Set(completedSubtasks.flatMap((t) => t.targetFiles)),
  ];

  // If the spec specifically touches discount/token rules, generate a clean draft PR
  // with unit tests passing and ready for behavioral verification.
  const defectProfile: BehaviorDefectProfile = {};

  const draftPr: PullRequestRecord = {
    id: prId,
    title: `[Intent ${spec.id}] ${spec.title}`,
    author: "intentos-dag-orchestrator",
    authorType: "ai-agent",
    specId: spec.id,
    runId: run.id,
    branch: `agent/${spec.id.toLowerCase()}-${slugify(spec.title)}`,
    status: "open",
    linkedServices: [...spec.linkedServices],
    changedFiles,
    diff: combinedDiff,
    unitTestsPassed: 28,
    unitTestsTotal: 28,
    aiCostUsd: totalCostUsd,
    linesAdded: combinedDiff.split("\n").filter((l) => l.startsWith("+") && !l.startsWith("+++")).length,
    linesRemoved: combinedDiff.split("\n").filter((l) => l.startsWith("-") && !l.startsWith("---")).length,
    duplicationPct: 4.8,
    createdAt: now,
    defectProfile,
    fixApplied: false,
  };

  const updatedRun: AgentExecutionRun = {
    ...run,
    status: "completed",
    completedAt: now,
    totalTokens,
    totalCostUsd,
    totalDurationMs,
    subtasks: completedSubtasks,
    draftPrId: prId,
    summary: `Executed ${completedSubtasks.length} agent subtasks in ${totalDurationMs}ms (${totalTokens.toLocaleString()} tokens, $${totalCostUsd.toFixed(3)}) and opened draft ${prId}.`,
  };

  return { updatedRun, draftPr };
}
