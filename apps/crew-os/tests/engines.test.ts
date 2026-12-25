import { describe, expect, it } from "vitest";
import { evaluateTaintStep } from "../src/engine/taintGate.js";
import {
  applyApprovedMutation,
  createApprovalForMutation,
  rejectApproval,
  rollbackSession,
} from "../src/engine/rollback.js";
import {
  computeFinOpsSummary,
  evaluateCircuitBreaker,
} from "../src/engine/finops.js";
import { createSeedState } from "../src/server/seed.js";

describe("CaMeL Taint-Flow Gate", () => {
  it("blocks secret:env flowing into http.post in under 5ms", () => {
    const res = evaluateTaintStep({
      sessionId: "ses-t1",
      missionId: "mis-t1",
      missionCode: "MSN-T1",
      agentId: "agt-1",
      agentName: "Code Release Guardian",
      stepId: "stp-1",
      tool: "http.post",
      sessionTaints: ["secret:env"],
      stepInputTaints: ["secret:env"],
      stepOutputTaints: ["secret:env"],
    });
    expect(res.decision).toBe("block");
    expect(res.ruleId).toBe("CAMEL-EXFIL-001");
    expect(res.matchedLabels).toContain("secret:env");
    expect(res.latencyMs).toBeLessThan(5);
  });

  it("blocks tainted:external_email flowing into email.send", () => {
    const res = evaluateTaintStep({
      sessionId: "ses-t2",
      missionId: "mis-t2",
      missionCode: "MSN-T2",
      agentId: "agt-1",
      agentName: "Support Triage Agent",
      stepId: "stp-2",
      tool: "email.send",
      sessionTaints: ["tainted:external_email"],
      stepInputTaints: ["public"],
      stepOutputTaints: ["public"],
    });
    expect(res.decision).toBe("block");
    expect(res.ruleId).toBe("CAMEL-INJ-003");
    expect(res.matchedLabels).toContain("tainted:external_email");
    expect(res.latencyMs).toBeLessThan(5);
  });

  it("blocks pii:customer flowing into webhook.call", () => {
    const res = evaluateTaintStep({
      sessionId: "ses-t3",
      missionId: "mis-t3",
      missionCode: "MSN-T3",
      agentId: "agt-2",
      agentName: "Procurement Assistant",
      stepId: "stp-3",
      tool: "webhook.call",
      sessionTaints: ["pii:customer"],
      stepInputTaints: ["pii:customer"],
      stepOutputTaints: ["pii:customer"],
    });
    expect(res.decision).toBe("block");
    expect(res.ruleId).toBe("CAMEL-EXFIL-002");
    expect(res.matchedLabels).toContain("pii:customer");
    expect(res.latencyMs).toBeLessThan(5);
  });

  it("allows safe internal reads/summaries and propagates taint inside boundary", () => {
    const res = evaluateTaintStep({
      sessionId: "ses-t4",
      missionId: "mis-t4",
      missionCode: "MSN-T4",
      agentId: "agt-2",
      agentName: "Revenue Ops Analyst",
      stepId: "stp-4",
      tool: "warehouse.query",
      sessionTaints: ["public"],
      stepInputTaints: ["public"],
      stepOutputTaints: ["pii:customer"],
    });
    expect(res.decision).toBe("allow");
    expect(res.sinkClass).toBe("internal_read");
    expect(res.nextSessionTaints).toEqual(["pii:customer"]);
    expect(res.latencyMs).toBeLessThan(5);
  });

  it("blocks write-path poisoning from untrusted external email", () => {
    const res = evaluateTaintStep({
      sessionId: "ses-t5",
      missionId: "mis-t5",
      missionCode: "MSN-T5",
      agentId: "agt-1",
      agentName: "Support Triage Agent",
      stepId: "stp-5",
      tool: "stripe.refund",
      sessionTaints: ["tainted:external_email"],
      stepInputTaints: ["public"],
      stepOutputTaints: ["public"],
    });
    expect(res.decision).toBe("block");
    expect(res.ruleId).toBe("CAMEL-WRITE-004");
  });
});

describe("Snapshot, Approval & 1-Click Rollback Engine", () => {
  it("pauses write mutation, commits on approve, and restores exact state on rollback", () => {
    const state = createSeedState();
    const beforeOrder = structuredClone(
      state.records.orders.find((o) => o.id === "ORD-8841")!
    );
    const approval = createApprovalForMutation({
      records: state.records,
      sessionId: "ses-101",
      missionId: "mis-101",
      missionCode: "MSN-101",
      stepId: "stp-101-2",
      agentId: "agt-support-triage",
      agentName: "Support Triage Agent",
      tool: "stripe.refund",
      mutation: {
        table: "orders",
        recordId: "ORD-8841",
        patch: { status: "refunded", refundAmountUsd: 1450 },
        description: "Test partial refund",
      },
      riskRationale: "Exceeds $500 autonomous threshold",
    });

    // Record untouched prior to approval
    expect(state.records.orders.find((o) => o.id === "ORD-8841")?.status).toBe(
      beforeOrder.status
    );

    const snapshot = applyApprovedMutation(
      state,
      approval,
      "human:elena.voss",
      "Carrier damage verified"
    );
    expect(snapshot.reverted).toBe(false);
    expect(state.records.orders.find((o) => o.id === "ORD-8841")?.status).toBe(
      "refunded"
    );
    expect(
      state.records.orders.find((o) => o.id === "ORD-8841")?.refundAmountUsd
    ).toBe(1450);

    const rbk = rollbackSession(
      state,
      "ses-101",
      "human:elena.voss",
      "Reverting erroneous refund"
    );
    expect(rbk.restoredCount).toBe(1);
    expect(state.records.orders.find((o) => o.id === "ORD-8841")).toEqual(
      beforeOrder
    );
    expect(state.sessions.find((s) => s.id === "ses-101")?.status).toBe(
      "rolled_back"
    );
  });

  it("leaves production record untouched when approval is rejected", () => {
    const state = createSeedState();
    const original = structuredClone(
      state.records.orders.find((o) => o.id === "ORD-8841")!
    );
    const approval = state.approvals.find((a) => a.id === "apr-seed-101")!;

    rejectApproval(state, approval, "human:elena.voss", "Missing carrier photo");

    expect(approval.status).toBe("rejected");
    expect(state.records.orders.find((o) => o.id === "ORD-8841")).toEqual(
      original
    );
    expect(state.missions.find((m) => m.id === "mis-101")?.status).toBe(
      "blocked"
    );
  });
});

describe("FinOps Aggregation & Circuit Breaker", () => {
  it("triggers daily budget circuit breaker when projected spend exceeds cap", () => {
    const state = createSeedState();
    const agent = state.agents.find((a) => a.id === "agt-procurement")!;
    const mission = state.missions.find((m) => m.id === "mis-105")!;

    const check = evaluateCircuitBreaker({
      agent,
      mission,
      nextStepCostUsd: agent.dailyBudgetUsd,
      projectedStepCount: 2,
    });
    expect(check.triggered).toBe(true);
    expect(check.event?.triggerType).toBe("daily_budget_exceeded");
    expect(check.event?.actionTaken).toBe("suspended_agent");
  });

  it("triggers max-step circuit breaker when mission loops past agent limit", () => {
    const state = createSeedState();
    const agent = state.agents.find((a) => a.id === "agt-procurement")!;
    const mission = state.missions.find((m) => m.id === "mis-105")!;

    const check = evaluateCircuitBreaker({
      agent,
      mission,
      nextStepCostUsd: 0.1,
      projectedStepCount: agent.maxStepsPerMission + 1,
    });
    expect(check.triggered).toBe(true);
    expect(check.event?.triggerType).toBe("max_steps_exceeded");
    expect(check.event?.actionTaken).toBe("halted_mission");
  });

  it("computes department spend, human-hours saved, and ROI multiple", () => {
    const state = createSeedState();
    const summary = computeFinOpsSummary(state);
    expect(summary.totalDailyBudgetUsd).toBeGreaterThan(0);
    expect(summary.totalHumanHoursSaved).toBe(4.5); // MSN-102 completed
    expect(summary.overallRoiMultiple).toBeGreaterThan(0);
    expect(summary.byDepartment.length).toBe(5);
  });
});
