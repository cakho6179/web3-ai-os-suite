import type {
  ExecutableSpec,
  InvariantRuleId,
  ProductionIncident,
  PullRequestRecord,
} from "../shared/types.js";
import { runBehavioralVerificationGate } from "./verificationGate.js";

function inferViolatedRule(incident: ProductionIncident): InvariantRuleId {
  const haystack = `${incident.title} ${incident.errorClass} ${incident.message} ${incident.serviceId}`.toLowerCase();
  if (haystack.includes("tenant") || haystack.includes("cache") || haystack.includes("cross-tenant")) {
    return "tenant_cache_isolation";
  }
  if (haystack.includes("refund") || haystack.includes("duplicate") || haystack.includes("idempot")) {
    return "idempotent_refund";
  }
  if (haystack.includes("token") || haystack.includes("budget") || haystack.includes("retry loop")) {
    return "agent_token_budget";
  }
  if (haystack.includes("negative") || haystack.includes("discount") || haystack.includes("price") || haystack.includes("rounding")) {
    return "pricing_non_negative";
  }
  return "custom_expression";
}

function buildReproducerForIncident(incident: ProductionIncident, ruleId: InvariantRuleId): string {
  switch (ruleId) {
    case "tenant_cache_isolation":
      return [
        `import { expect, it } from "vitest";`,
        `import { resolveTenantCacheEntry } from "./${incident.serviceId}";`,
        ``,
        `it("reproduces ${incident.id}: prevents cross-tenant cache collision", () => {`,
        `  const payload = ${JSON.stringify(incident.samplePayload)};`,
        `  const res = resolveTenantCacheEntry(payload);`,
        `  expect(res.returnedTenantId).toBe(payload.readerTenantId ?? payload.tenantId);`,
        `});`,
      ].join("\n");
    case "idempotent_refund":
      return [
        `import { expect, it } from "vitest";`,
        `import { replayRefundTrace } from "./${incident.serviceId}";`,
        ``,
        `it("reproduces ${incident.id}: blocks duplicate refund charges", () => {`,
        `  const res = replayRefundTrace(${JSON.stringify(incident.samplePayload)});`,
        `  expect(res.ledgerEntriesCreated).toBe(1);`,
        `});`,
      ].join("\n");
    case "agent_token_budget":
      return [
        `import { expect, it } from "vitest";`,
        `import { evaluateAgentTrace } from "./${incident.serviceId}";`,
        ``,
        `it("reproduces ${incident.id}: enforces FinOps token budget", () => {`,
        `  const res = evaluateAgentTrace(${JSON.stringify(incident.samplePayload)});`,
        `  expect(res.costUsd).toBeLessThanOrEqual(0.15);`,
        `});`,
      ].join("\n");
    default:
      return [
        `import { expect, it } from "vitest";`,
        `import { replayCheckoutTrace } from "./${incident.serviceId}";`,
        ``,
        `it("reproduces ${incident.id}: enforces non-negative total invariant", () => {`,
        `  const res = replayCheckoutTrace(${JSON.stringify(incident.samplePayload)});`,
        `  expect(res.totalCents).toBeGreaterThanOrEqual(0);`,
        `});`,
      ].join("\n");
  }
}

export function correlateIncident(params: {
  incident: ProductionIncident;
  prs: PullRequestRecord[];
  specs: ExecutableSpec[];
}): ProductionIncident {
  const { incident, prs, specs } = params;
  const ruleId = inferViolatedRule(incident);

  let bestPr: PullRequestRecord | undefined;
  let bestScore = -1;

  for (const pr of prs) {
    let score = 0;
    if (pr.status === "merged") score += 25;
    if (pr.linkedServices.includes(incident.serviceId)) score += 35;

    const spec = specs.find((s) => s.id === pr.specId);
    if (spec?.invariants.some((inv) => inv.ruleId === ruleId)) {
      score += 30;
    }

    const prText = `${pr.title} ${pr.changedFiles.join(" ")}`.toLowerCase();
    if (ruleId === "tenant_cache_isolation" && prText.includes("cache")) score += 20;
    if (ruleId === "idempotent_refund" && prText.includes("refund")) score += 20;
    if (ruleId === "pricing_non_negative" && (prText.includes("discount") || prText.includes("coupon"))) score += 20;
    if (ruleId === "agent_token_budget" && prText.includes("agent")) score += 20;

    if (score > bestScore) {
      bestScore = score;
      bestPr = pr;
    }
  }

  const correlatedSpec = bestPr
    ? specs.find((s) => s.id === bestPr.specId)
    : specs.find((s) => s.invariants.some((inv) => inv.ruleId === ruleId));

  const confidence = bestPr && bestScore > 0 ? Math.min(99, Math.max(30, bestScore)) : 0;

  return {
    ...incident,
    status: "correlated",
    correlatedPrId: bestPr?.id,
    correlatedSpecId: correlatedSpec?.id,
    violatedRuleId: ruleId,
    correlationConfidence: confidence,
    correlationReason: bestPr
      ? `Matched ${bestPr.id} (${confidence}% confidence) via service overlap (${incident.serviceId}) and violated invariant '${ruleId}'.`
      : `Correlated to invariant '${ruleId}' (${confidence}% confidence) on ${incident.serviceId}.`,
    reproducerTest: buildReproducerForIncident(incident, ruleId),
  };
}

export function generateSelfHealPr(params: {
  incident: ProductionIncident;
  specs: ExecutableSpec[];
  prs: PullRequestRecord[];
  nextPrNumber: number;
}): { updatedIncident: ProductionIncident; selfHealPr: PullRequestRecord } {
  const { incident, specs, prs, nextPrNumber } = params;
  const correlated = incident.correlatedPrId
    ? incident
    : correlateIncident({ incident, prs, specs });

  const ruleId = correlated.violatedRuleId ?? inferViolatedRule(correlated);
  const spec =
    specs.find((s) => s.id === correlated.correlatedSpecId) ??
    specs.find((s) => s.invariants.some((i) => i.ruleId === ruleId)) ??
    specs[0];

  const prId = `PR-${nextPrNumber}`;
  const patchByRule: Record<InvariantRuleId, string> = {
    tenant_cache_isolation: [
      `diff --git a/services/${correlated.serviceId}/src/keyBuilder.ts b/services/${correlated.serviceId}/src/keyBuilder.ts`,
      `--- a/services/${correlated.serviceId}/src/keyBuilder.ts`,
      `+++ b/services/${correlated.serviceId}/src/keyBuilder.ts`,
      `@@ -8,4 +8,6 @@ export function buildPromoCacheKey(tenantId: string, bucket: string) {`,
      `-  return \`promotions:\${bucket}\`;`,
      `+  if (!tenantId || !tenantId.trim()) throw new Error("tenantId required");`,
      `+  return \`\${tenantId}:promotions:\${bucket}\`;`,
      ` }`,
    ].join("\n"),
    idempotent_refund: [
      `diff --git a/services/${correlated.serviceId}/src/refunds.ts b/services/${correlated.serviceId}/src/refunds.ts`,
      `--- a/services/${correlated.serviceId}/src/refunds.ts`,
      `+++ b/services/${correlated.serviceId}/src/refunds.ts`,
      `@@ -22,3 +22,6 @@ export async function issueRefund(req: RefundRequest) {`,
      `-  return ledger.insertRefund(req);`,
      `+  const existing = await ledger.findByIdempotencyKey(req.tenantId, req.idempotencyKey);`,
      `+  if (existing) return existing;`,
      `+  return ledger.insertRefundWithUniqueKey(req);`,
      ` }`,
    ].join("\n"),
    agent_token_budget: [
      `diff --git a/services/${correlated.serviceId}/src/promptRunner.ts b/services/${correlated.serviceId}/src/promptRunner.ts`,
      `--- a/services/${correlated.serviceId}/src/promptRunner.ts`,
      `+++ b/services/${correlated.serviceId}/src/promptRunner.ts`,
      `@@ -14,4 +14,4 @@ export function buildAgentConfig() {`,
      `-  return { historyMode: "full", maxRetries: 5 };`,
      `+  return { historyMode: "last-3-summary", maxRetries: 2 };`,
      ` }`,
    ].join("\n"),
    pricing_non_negative: [
      `diff --git a/services/${correlated.serviceId}/src/applyCoupons.ts b/services/${correlated.serviceId}/src/applyCoupons.ts`,
      `--- a/services/${correlated.serviceId}/src/applyCoupons.ts`,
      `+++ b/services/${correlated.serviceId}/src/applyCoupons.ts`,
      `@@ -12,3 +12,4 @@ export function computeDiscountedTotal(subtotal: number, discounts: number) {`,
      `-  return subtotal - discounts;`,
      `+  return Math.max(0, Math.round(subtotal - discounts));`,
      ` }`,
    ].join("\n"),
    custom_expression: [
      `diff --git a/services/${correlated.serviceId}/src/guard.ts b/services/${correlated.serviceId}/src/guard.ts`,
      `--- a/services/${correlated.serviceId}/src/guard.ts`,
      `+++ b/services/${correlated.serviceId}/src/guard.ts`,
      `@@ -1,3 +1,5 @@`,
      `+export function enforceIncidentGuard(payload: unknown) {`,
      `+  if (!payload) throw new Error("Invalid payload for ${correlated.id}");`,
      `+  return payload;`,
      `+}`,
    ].join("\n"),
  };

  const diff = `${patchByRule[ruleId]}\n\n# Regression reproducer for ${correlated.id}\n${correlated.reproducerTest ?? ""}`;

  const draftHealPr: PullRequestRecord = {
    id: prId,
    title: `[Self-Heal ${correlated.id}] Enforce ${ruleId} on ${correlated.serviceId}`,
    author: "intentos-self-heal-agent",
    authorType: "self-heal-agent",
    specId: spec?.id ?? specs[0]?.id ?? "unlinked",
    branch: `self-heal/${correlated.id.toLowerCase()}-${ruleId.replace(/_/g, "-")}`,
    status: "verified",
    linkedServices: [correlated.serviceId],
    changedFiles: [
      `services/${correlated.serviceId}/src/guard.ts`,
      `tests/regressions/${correlated.id.toLowerCase()}.spec.ts`,
    ],
    diff,
    unitTestsPassed: 34,
    unitTestsTotal: 34,
    aiCostUsd: 0.062,
    linesAdded: 18,
    linesRemoved: 4,
    duplicationPct: 4.1,
    createdAt: new Date().toISOString(),
    defectProfile: {},
    fixApplied: true,
  };

  const report = runBehavioralVerificationGate({ pr: draftHealPr, spec });
  draftHealPr.latestReport = report;
  draftHealPr.status = report.overallStatus === "pass" ? "verified" : "open";

  const updatedIncident: ProductionIncident = {
    ...correlated,
    status: "healed",
    selfHealPrId: prId,
  };

  return { updatedIncident, selfHealPr: draftHealPr };
}
