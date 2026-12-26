import { describe, expect, it } from "vitest";
import { createIntentApp } from "../src/server/app.js";

describe("IntentOS Hono HTTP API", () => {
  it("returns healthy status and seeded workspace state", async () => {
    const app = createIntentApp(":memory:");

    const healthRes = await app.request("/api/health");
    expect(healthRes.status).toBe(200);
    const healthJson = await healthRes.json();
    expect(healthJson.ok).toBe(true);
    expect(healthJson.data.service).toBe("intent-os");
    expect(healthJson.data.auditIntegrity).toBe(true);

    const stateRes = await app.request("/api/state");
    expect(stateRes.status).toBe(200);
    const stateJson = await stateRes.json();
    expect(stateJson.data.services).toHaveLength(6);
    expect(stateJson.data.prs.some((p: { id: string }) => p.id === "PR-418")).toBe(true);
  });

  it("validates mutating payloads (400) and missing IDs (404)", async () => {
    const app = createIntentApp(":memory:");

    const badSpec = await app.request("/api/specs", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title: "x" }),
    });
    expect(badSpec.status).toBe(400);

    const missingSpec = await app.request("/api/specs/SPEC-999/decompose", {
      method: "POST",
    });
    expect(missingSpec.status).toBe(404);

    const badIncident = await app.request("/api/incidents/ingest", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title: "" }),
    });
    expect(badIncident.status).toBe(400);

    const missingPr = await app.request("/api/prs/PR-999/verify", {
      method: "POST",
    });
    expect(missingPr.status).toBe(404);
  });

  it("blocks merging PR-418 until Behavioral Gate passes, then unlocks after apply-fix", async () => {
    const app = createIntentApp(":memory:");

    // Unverified merge must be blocked (409)
    const mergeUnverified = await app.request("/api/prs/PR-418/merge", { method: "POST" });
    expect(mergeUnverified.status).toBe(409);

    // Run Behavioral Gate -> catches pricing + token spike -> fail
    const verifyFailRes = await app.request("/api/prs/PR-418/verify", { method: "POST" });
    expect(verifyFailRes.status).toBe(200);
    const verifyFail = await verifyFailRes.json();
    expect(verifyFail.data.report.overallStatus).toBe("fail");
    expect(verifyFail.data.report.failedInvariants).toBe(2);

    // Failed gate merge must still be blocked (409)
    const mergeFailed = await app.request("/api/prs/PR-418/merge", { method: "POST" });
    expect(mergeFailed.status).toBe(409);

    // Apply verified fix -> re-runs gate -> pass
    const fixRes = await app.request("/api/prs/PR-418/apply-fix", { method: "POST" });
    expect(fixRes.status).toBe(200);
    const fixJson = await fixRes.json();
    expect(fixJson.data.report.overallStatus).toBe("pass");

    // Merge now succeeds (200)
    const mergeOk = await app.request("/api/prs/PR-418/merge", { method: "POST" });
    expect(mergeOk.status).toBe(200);
    const mergeJson = await mergeOk.json();
    expect(mergeJson.data.status).toBe("merged");
  });

  it("runs full Spec -> Decompose -> Execute -> Telemetry -> Audit lifecycle", async () => {
    const app = createIntentApp(":memory:");

    const specRes = await app.request("/api/specs", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title: "Guard promo stacking floor",
        signalSource: "customer-support",
        signalSummary: "Merchants saw near-negative totals with stacked coupons.",
        intentStatement: "Clamp final checkout total >= 0 cents.",
        priority: "P0",
        linkedServices: ["checkout-svc", "discount-engine"],
        invariants: [
          { expression: "pricing_non_negative(cart.totalCents >= 0)", severity: "critical" },
        ],
      }),
    });
    expect(specRes.status).toBe(201);
    const specId = (await specRes.json()).data.id as string;

    const patchRes = await app.request(`/api/specs/${specId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ priority: "P1" }),
    });
    expect(patchRes.status).toBe(200);

    const archRes = await app.request(`/api/architecture?specId=${specId}`);
    expect(archRes.status).toBe(200);
    const archJson = await archRes.json();
    expect(archJson.data.blastRadius.focusId).toBe(specId);

    const decomposeRes = await app.request(`/api/specs/${specId}/decompose`, {
      method: "POST",
    });
    expect(decomposeRes.status).toBe(201);
    const runId = (await decomposeRes.json()).data.id as string;

    const execRes = await app.request(`/api/runs/${runId}/execute`, {
      method: "POST",
    });
    expect(execRes.status).toBe(200);
    const execJson = await execRes.json();
    expect(execJson.data.run.status).toBe("completed");
    expect(execJson.data.draftPr.id).toMatch(/^PR-/);

    const telRes = await app.request("/api/telemetry");
    expect(telRes.status).toBe(200);
    expect((await telRes.json()).data.totalAgentRuns).toBeGreaterThanOrEqual(3);

    const auditVerifyRes = await app.request("/api/audit/verify");
    expect((await auditVerifyRes.json()).data.valid).toBe(true);

    const auditExportRes = await app.request("/api/audit/export");
    const exportJson = await auditExportRes.json();
    expect(exportJson.data.verification.valid).toBe(true);
    expect(exportJson.data.entries.length).toBeGreaterThan(3);
  });

  it("ingests a production incident and generates a verified self-heal PR", async () => {
    const app = createIntentApp(":memory:");

    const ingestRes = await app.request("/api/incidents/ingest", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title: "Duplicate refund debit on retry",
        severity: "critical",
        serviceId: "billing-ledger",
        errorClass: "DuplicateRefundError",
        message: "Order ORD-81209 emitted 2 debits for same idempotencyKey.",
        samplePayload: { orderId: "ORD-81209", idempotencyKey: "idem-44" },
        latencyMs: 58,
        impactedRequests: 19,
      }),
    });
    expect(ingestRes.status).toBe(201);
    const incId = (await ingestRes.json()).data.id as string;

    const healRes = await app.request(`/api/incidents/${incId}/self-heal`, {
      method: "POST",
    });
    expect(healRes.status).toBe(200);
    const healJson = await healRes.json();
    expect(healJson.data.incident.status).toBe("healed");
    expect(healJson.data.selfHealPr.latestReport.overallStatus).toBe("pass");

    const mergeHealRes = await app.request(`/api/prs/${healJson.data.selfHealPr.id}/merge`, {
      method: "POST",
    });
    expect(mergeHealRes.status).toBe(200);

    // State-machine idempotency guards (409 Conflict)
    const reHealRes = await app.request(`/api/incidents/${incId}/self-heal`, {
      method: "POST",
    });
    expect(reHealRes.status).toBe(409);

    const fixMergedRes = await app.request(`/api/prs/${healJson.data.selfHealPr.id}/apply-fix`, {
      method: "POST",
    });
    expect(fixMergedRes.status).toBe(409);
  });
});
