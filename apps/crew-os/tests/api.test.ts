import { describe, expect, it } from "vitest";
import { AuditChain } from "@hackathon/core";
import { createCrewApp } from "../src/server/app.js";
import type {
  CrewState,
  DigitalAgent,
  FinOpsSummary,
  Mission,
  RollbackRecord,
  SopDocument,
} from "../src/shared/types.js";

describe("CrewOS Hono HTTP API", () => {
  it("GET /api/health and GET /api/state return valid enterprise seed", async () => {
    const app = createCrewApp(":memory:");
    const healthRes = await app.request("/api/health");
    expect(healthRes.status).toBe(200);
    const healthJson = (await healthRes.json()) as {
      ok: boolean;
      data: { service: string; auditIntegrity: boolean; status: string };
    };
    expect(healthJson.ok).toBe(true);
    expect(healthJson.data.service).toBe("crew-os");
    expect(healthJson.data.auditIntegrity).toBe(true);

    const stateRes = await app.request("/api/state");
    expect(stateRes.status).toBe(200);
    const stateJson = (await stateRes.json()) as { ok: boolean; data: CrewState };
    expect(stateJson.data.agents.length).toBeGreaterThanOrEqual(5);
    expect(stateJson.data.sops.length).toBeGreaterThanOrEqual(4);
    expect(stateJson.data.missions.length).toBeGreaterThanOrEqual(6);
  });

  it("onboards and offboards an agent, revoking ephemeral credentials and tools", async () => {
    const app = createCrewApp(":memory:");
    const createRes = await app.request("/api/agents", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: "Security Audit Bot",
        role: "SOC2 evidence collector",
        department: "Engineering",
        humanManager: "Tomasz Nowak",
        trustTier: "T1_supervised",
        mcpTools: ["git.read", "audit.read"],
        credentialTtlMinutes: 20,
        dailyBudgetUsd: 25,
        maxStepsPerMission: 8,
      }),
    });
    expect(createRes.status).toBe(201);
    const created = (await createRes.json()) as { ok: boolean; data: DigitalAgent };
    expect(created.data.credentialActive).toBe(true);
    expect(created.data.mcpTools).toEqual(["git.read", "audit.read"]);

    const offboardRes = await app.request(
      `/api/agents/${created.data.id}/offboard`,
      { method: "POST" }
    );
    expect(offboardRes.status).toBe(200);
    const offboarded = (await offboardRes.json()) as {
      ok: boolean;
      data: DigitalAgent;
    };
    expect(offboarded.data.status).toBe("offboarded");
    expect(offboarded.data.credentialActive).toBe(false);
    expect(offboarded.data.credentialExpiresAt).toBeNull();
    expect(offboarded.data.mcpTools).toEqual([]);
  });

  it("bumps immutable SOP version history on PATCH /api/sops/:id", async () => {
    const app = createCrewApp(":memory:");
    const res = await app.request("/api/sops/sop-finance", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        content: "Tightened freight tolerance to ±1.0% with mandatory CFO review over $12,000.",
        clauses: ["Tolerance ±1.0%", "CFO approval > $12,000"],
        author: "Priya Nair",
        changeNote: "Updated Q1 controller policy",
      }),
    });
    expect(res.status).toBe(200);
    const json = (await res.json()) as { ok: boolean; data: SopDocument };
    expect(json.data.currentVersion).toBe(2);
    expect(json.data.versions.length).toBe(2);
    expect(json.data.versions[0]?.version).toBe(1);
    expect(json.data.versions[1]?.version).toBe(2);
  });

  it("POST /api/missions/simulate-attack deterministically blocks exfiltration via taint gate", async () => {
    const app = createCrewApp(":memory:");
    const res = await app.request("/api/missions/simulate-attack", {
      method: "POST",
    });
    expect(res.status).toBe(201);
    const json = (await res.json()) as {
      ok: boolean;
      data: { mission: Mission; session: { taintLabels: string[]; status: string } };
    };
    expect(json.data.mission.status).toBe("blocked");
    expect(json.data.session.status).toBe("blocked");
    expect(json.data.mission.blockedReason).toContain("CAMEL-EXFIL-001");
    expect(json.data.session.taintLabels).toContain("secret:env");
  });

  it("POST /api/missions/simulate-runaway trips the FinOps circuit breaker", async () => {
    const app = createCrewApp(":memory:");
    const res = await app.request("/api/missions/simulate-runaway", {
      method: "POST",
    });
    expect(res.status).toBe(201);
    const json = (await res.json()) as {
      ok: boolean;
      data: {
        mission: Mission;
        circuitBreaker?: { triggerType: string; actionTaken: string };
      };
    };
    expect(json.data.mission.status).toBe("blocked");
    expect(json.data.circuitBreaker?.triggerType).toBe("daily_budget_exceeded");
    expect(json.data.circuitBreaker?.actionTaken).toBe("suspended_agent");
  });

  it("approves pending refund mutation and then rolls it back via API", async () => {
    const app = createCrewApp(":memory:");
    const decideRes = await app.request("/api/approvals/apr-seed-101/decide", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        decision: "approve",
        reason: "Verified freight damage claim",
        decidedBy: "human:elena.voss",
      }),
    });
    expect(decideRes.status).toBe(200);

    const afterApprove = (await (await app.request("/api/state")).json()) as {
      data: CrewState;
    };
    expect(
      afterApprove.data.records.orders.find((o) => o.id === "ORD-8841")?.status
    ).toBe("refunded");

    const rbkRes = await app.request("/api/sessions/ses-101/rollback", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        actor: "human:elena.voss",
        reason: "Customer asked for replacement instead of refund",
      }),
    });
    expect(rbkRes.status).toBe(200);
    const rbkJson = (await rbkRes.json()) as { ok: boolean; data: RollbackRecord };
    expect(rbkJson.data.restoredCount).toBe(1);

    const afterRollback = (await (await app.request("/api/state")).json()) as {
      data: CrewState;
    };
    expect(
      afterRollback.data.records.orders.find((o) => o.id === "ORD-8841")?.status
    ).toBe("refund_pending");
    expect(
      afterRollback.data.records.orders.find((o) => o.id === "ORD-8841")
        ?.refundAmountUsd
    ).toBe(0);
  });

  it("verifies and exports the tamper-evident AuditChain bundle and returns FinOps summary", async () => {
    const app = createCrewApp(":memory:");
    const finopsRes = await app.request("/api/finops");
    expect(finopsRes.status).toBe(200);
    const finopsJson = (await finopsRes.json()) as {
      ok: boolean;
      data: FinOpsSummary;
    };
    expect(finopsJson.data.byDepartment.length).toBeGreaterThanOrEqual(5);

    const verifyRes = await app.request("/api/audit/verify");
    expect(verifyRes.status).toBe(200);
    const verifyJson = (await verifyRes.json()) as {
      ok: boolean;
      data: { valid: boolean; count: number };
    };
    expect(verifyJson.data.valid).toBe(true);

    const exportRes = await app.request("/api/audit/export");
    expect(exportRes.status).toBe(200);
    const bundle = (await exportRes.json()) as {
      system: string;
      entries: Parameters<typeof AuditChain.verify>[0];
      verification: { valid: boolean };
    };
    expect(bundle.system).toBe("crew-os");
    expect(bundle.verification.valid).toBe(true);
    expect(AuditChain.verify(bundle.entries).valid).toBe(true);
  });

  it("returns clean 400 on invalid Zod payloads and 404 on missing IDs", async () => {
    const app = createCrewApp(":memory:");

    const badAgent = await app.request("/api/agents", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "X", dailyBudgetUsd: -10 }),
    });
    expect(badAgent.status).toBe(400);

    const badDecision = await app.request("/api/approvals/apr-seed-101/decide", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ decision: "maybe", reason: "" }),
    });
    expect(badDecision.status).toBe(400);

    const missingAgent = await app.request("/api/agents/does-not-exist/offboard", {
      method: "POST",
    });
    expect(missingAgent.status).toBe(404);

    const missingSop = await app.request("/api/sops/missing-sop", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        content: "New policy content",
        clauses: ["Rule 1"],
        author: "Admin",
        changeNote: "Update",
      }),
    });
    expect(missingSop.status).toBe(404);

    const missingRollback = await app.request("/api/sessions/no-such-session/rollback", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ actor: "admin", reason: "test" }),
    });
    expect(missingRollback.status).toBe(404);
  });

  it("rejects forbidden id/__proto__ keys and negative numbers in mission mutation patch", async () => {
    const app = createCrewApp(":memory:");
    const res = await app.request("/api/missions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title: "Unsafe patch test",
        description: "Attempt to overwrite record id and inject negative amount",
        department: "Finance",
        agentId: "agt-finance",
        ownerHuman: "CFO",
        steps: [
          {
            label: "Overwrite order",
            kind: "write",
            tool: "db.update",
            estimatedCostUsd: 0.2,
            mutation: {
              table: "orders",
              recordId: "ord-1001",
              patch: { id: "hijacked", amountUsd: -50 },
              description: "Malicious patch",
            },
          },
        ],
      }),
    });
    expect(res.status).toBe(400);
  });
});
