import { AuditChain } from "@hackathon/core";
import { describe, expect, it } from "vitest";
import { buildArchitectureGraph, syncDocsOnMerge } from "../src/engine/architectureGraph.js";
import {
  decomposeSpecToRun,
  executeAgentRun,
  parseInvariantExpression,
} from "../src/engine/dagPlanner.js";
import { correlateIncident, generateSelfHealPr } from "../src/engine/incidentHealer.js";
import { computeTelemetry } from "../src/engine/telemetry.js";
import {
  applyVerifiedFixToPr,
  runBehavioralVerificationGate,
} from "../src/engine/verificationGate.js";
import { createSeedState } from "../src/server/seed.js";

describe("IntentOS Deterministic Engines", () => {
  it("computes transitive upstream and downstream blast-radius BFS for a PR", () => {
    const state = createSeedState();
    const graph = buildArchitectureGraph({
      services: state.services,
      edges: state.edges,
      specs: state.specs,
      prs: state.prs,
      prId: "PR-418",
    });

    expect(graph.blastRadius).not.toBeNull();
    expect(graph.blastRadius?.directServices).toEqual([
      "ai-support-agent",
      "checkout-svc",
      "discount-engine",
    ]);
    expect(graph.blastRadius?.upstreamServices).toContain("api-gateway");
    expect(graph.blastRadius?.downstreamServices).toContain("billing-ledger");
    expect(graph.blastRadius?.downstreamServices).toContain("tenant-cache");
    expect(graph.blastRadius?.riskLevel).toBe("critical");
  });

  it("computes blast-radius BFS for an Executable Intent Spec", () => {
    const state = createSeedState();
    const graph = buildArchitectureGraph({
      services: state.services,
      edges: state.edges,
      specs: state.specs,
      prs: state.prs,
      specId: "SPEC-102",
    });

    expect(graph.blastRadius?.focusType).toBe("spec");
    expect(graph.blastRadius?.directServices).toEqual(["api-gateway", "tenant-cache"]);
    expect(graph.blastRadius?.downstreamServices).toContain("checkout-svc");
    expect(graph.blastRadius?.downstreamServices).toContain("ai-support-agent");
  });

  it("parses machine-checkable invariant expressions deterministically", () => {
    const pricing = parseInvariantExpression("pricing_non_negative(cart.totalCents >= 0)");
    expect(pricing.ruleId).toBe("pricing_non_negative");
    expect(pricing.threshold).toBe(0);

    const cache = parseInvariantExpression("tenant_cache_isolation(key.startsWith(tenantId))");
    expect(cache.ruleId).toBe("tenant_cache_isolation");

    const refund = parseInvariantExpression("idempotent_refund(duplicateKeyCharges === 0)");
    expect(refund.ruleId).toBe("idempotent_refund");

    const token = parseInvariantExpression("agent_token_budget <= 0.12");
    expect(token.ruleId).toBe("agent_token_budget");
    expect(token.threshold).toBe(0.12);
  });

  it("decomposes a Spec into a 4-agent parallel DAG and executes to produce a draft PR", () => {
    const state = createSeedState();
    const spec = state.specs[0]!;
    const planned = decomposeSpecToRun(spec, state.runs.length);

    expect(planned.status).toBe("planned");
    expect(planned.subtasks).toHaveLength(4);
    expect(planned.subtasks.filter((t) => t.stage === 0)).toHaveLength(2);
    expect(planned.subtasks.some((t) => t.agent === "Security Verifier")).toBe(true);

    const { updatedRun, draftPr } = executeAgentRun({
      run: planned,
      spec,
      nextPrNumber: 421,
    });
    expect(updatedRun.status).toBe("completed");
    expect(updatedRun.totalTokens).toBeGreaterThan(0);
    expect(updatedRun.draftPrId).toBe("PR-421");
    expect(draftPr.id).toBe("PR-421");
    expect(draftPr.diff).toContain("diff --git");
    expect(draftPr.unitTestsPassed).toBe(draftPr.unitTestsTotal);
  });

  it("detects stacked discount rounding regression (pricing_non_negative) on PR-418", () => {
    const state = createSeedState();
    const pr418 = state.prs.find((p) => p.id === "PR-418")!;
    const spec101 = state.specs.find((s) => s.id === "SPEC-101")!;

    const report = runBehavioralVerificationGate({ pr: pr418, spec: spec101 });
    expect(report.overallStatus).toBe("fail");
    const pricingCmp = report.comparisons.find((c) => c.ruleId === "pricing_non_negative");
    expect(pricingCmp).toBeDefined();
    expect(pricingCmp?.passed).toBe(false);
    expect((pricingCmp?.prOutput?.totalUsd as number) ?? 0).toBeLessThan(0);
    expect(pricingCmp?.reproducerTest).toContain("toBeGreaterThanOrEqual(0)");
  });

  it("detects 5.4x AI agent token-cost spike (agent_token_budget) on PR-418", () => {
    const state = createSeedState();
    const pr418 = state.prs.find((p) => p.id === "PR-418")!;
    const spec101 = state.specs.find((s) => s.id === "SPEC-101")!;

    const report = runBehavioralVerificationGate({ pr: pr418, spec: spec101 });
    const finopsCmp = report.comparisons.find((c) => c.ruleId === "agent_token_budget");
    expect(finopsCmp).toBeDefined();
    expect(finopsCmp?.passed).toBe(false);
    expect(finopsCmp?.tokenDelta?.multiplier).toBe(5.4);
    expect((finopsCmp?.tokenDelta?.prCostUsd ?? 0)).toBeGreaterThan(0.15);
  });

  it("detects cross-tenant cache key leak (tenant_cache_isolation) on PR-412", () => {
    const state = createSeedState();
    const pr412 = state.prs.find((p) => p.id === "PR-412")!;
    const spec102 = state.specs.find((s) => s.id === "SPEC-102")!;

    const report = runBehavioralVerificationGate({ pr: pr412, spec: spec102 });
    expect(report.overallStatus).toBe("fail");
    const cacheCmp = report.comparisons.find((c) => c.ruleId === "tenant_cache_isolation");
    expect(cacheCmp?.passed).toBe(false);
    expect(cacheCmp?.prOutput?.isolationStatus).toBe("CROSS_TENANT_LEAK");
  });

  it("detects duplicate refund charge (idempotent_refund) on PR-420", () => {
    const state = createSeedState();
    const pr420 = state.prs.find((p) => p.id === "PR-420")!;
    const spec103 = state.specs.find((s) => s.id === "SPEC-103")!;

    const report = runBehavioralVerificationGate({ pr: pr420, spec: spec103 });
    expect(report.overallStatus).toBe("fail");
    const refundCmp = report.comparisons.find((c) => c.ruleId === "idempotent_refund");
    expect(refundCmp?.passed).toBe(false);
    expect(refundCmp?.prOutput?.ledgerEntriesCreated).toBe(2);
  });

  it("applies verified fix and re-verifies PR-418 green to unlock merge", () => {
    const state = createSeedState();
    const pr418 = state.prs.find((p) => p.id === "PR-418")!;
    const spec101 = state.specs.find((s) => s.id === "SPEC-101")!;

    pr418.latestReport = runBehavioralVerificationGate({ pr: pr418, spec: spec101 });
    expect(pr418.latestReport.overallStatus).toBe("fail");

    const { updatedPr, report } = applyVerifiedFixToPr(pr418, spec101);
    expect(updatedPr.fixApplied).toBe(true);
    expect(report.overallStatus).toBe("pass");
    expect(report.failedInvariants).toBe(0);
    expect(updatedPr.status).toBe("verified");
    expect(updatedPr.diff).toContain("IntentOS Verified Auto-Patch");

    const syncedServices = syncDocsOnMerge(state.services, updatedPr);
    const checkout = syncedServices.find((s) => s.id === "checkout-svc");
    expect(checkout?.docsSummary).toContain("PR-418");
  });

  it("correlates production incident and generates pre-verified self-heal PR", () => {
    const state = createSeedState();
    const correlated = correlateIncident({
      incident: {
        id: "INC-900",
        title: "Cross-tenant cache read leak",
        severity: "critical",
        status: "open",
        serviceId: "tenant-cache",
        detectedAt: new Date().toISOString(),
        errorClass: "TenantIsolationBreach",
        message: "Tenant B received Tenant A promo payload from cache.",
        traceId: "tr-test",
        samplePayload: { writerTenantId: "a", readerTenantId: "b" },
        latencyMs: 12,
        impactedRequests: 11,
        stackTrace: ["TenantIsolationBreach"],
      },
      prs: state.prs,
      specs: state.specs,
    });

    expect(correlated.correlatedPrId).toBe("PR-412");
    expect(correlated.violatedRuleId).toBe("tenant_cache_isolation");
    expect(correlated.reproducerTest).toContain("INC-900");

    const { updatedIncident, selfHealPr } = generateSelfHealPr({
      incident: correlated,
      specs: state.specs,
      prs: state.prs,
      nextPrNumber: 425,
    });
    expect(updatedIncident.status).toBe("healed");
    expect(updatedIncident.selfHealPrId).toBe("PR-425");
    expect(selfHealPr.latestReport?.overallStatus).toBe("pass");
    expect(selfHealPr.status).toBe("verified");
  });

  it("computes real engineering telemetry and verifies AuditChain integrity", () => {
    const state = createSeedState();
    const pr418 = state.prs.find((p) => p.id === "PR-418")!;
    const spec101 = state.specs.find((s) => s.id === "SPEC-101")!;
    pr418.latestReport = runBehavioralVerificationGate({ pr: pr418, spec: spec101 });

    const telemetry = computeTelemetry(state);
    expect(telemetry.aiCostPerFeatureUsd).toBeGreaterThan(0);
    expect(telemetry.preventedBugSavingsUsd).toBeGreaterThan(0);
    expect(telemetry.blockedTokenWasteUsd).toBeGreaterThan(0);
    expect(telemetry.serviceBreakdown).toHaveLength(6);

    const chain = new AuditChain("intent-os", state.auditEntries);
    expect(chain.verifyIntegrity().valid).toBe(true);
    const bundle = chain.exportBundle();
    expect(bundle.verification.valid).toBe(true);
    expect(bundle.entries.length).toBeGreaterThanOrEqual(3);
  });
});
