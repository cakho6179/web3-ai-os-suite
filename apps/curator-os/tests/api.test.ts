import { describe, expect, it } from "vitest";
import { AuditChain } from "@hackathon/core";
import { createApp } from "../src/server/app.js";

function makeTestApp() {
  return createApp({ dataDir: ":memory:" });
}

describe("CuratorOS HTTP API", () => {
  it("GET /api/health returns healthy curator-os status with contractsCompiled=2", async () => {
    const app = makeTestApp();
    const res = await app.request("/api/health");
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      ok: boolean;
      data: {
        service: string;
        status: string;
        contractsCompiled: number;
        auditIntegrity: boolean;
      };
    };
    expect(body.ok).toBe(true);
    expect(body.data.service).toBe("curator-os");
    expect(body.data.status).toBe("healthy");
    expect(body.data.contractsCompiled).toBe(2);
    expect(body.data.auditIntegrity).toBe(true);
  });

  it("GET /api/state hydrates 2 vaults, alerts, proposals, and 1 historical EIP-712 proof card", async () => {
    const app = makeTestApp();
    const res = await app.request("/api/state");
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      ok: boolean;
      data: {
        vaults: Array<{ id: string; metrics: { totalAssetsUsd: number } }>;
        alerts: unknown[];
        proposals: unknown[];
        proofs: Array<{ id: string }>;
      };
    };
    expect(body.ok).toBe(true);
    expect(body.data.vaults).toHaveLength(2);
    expect(body.data.vaults[0]!.metrics.totalAssetsUsd).toBe(48_200_000);
    expect(body.data.vaults[1]!.metrics.totalAssetsUsd).toBe(19_600_000);
    expect(body.data.alerts.length).toBeGreaterThanOrEqual(6);
    expect(body.data.proposals.length).toBe(2);
    expect(body.data.proofs).toHaveLength(1);
  });

  it("GET /api/contracts compiles GuardedERC4626Vault and ERC7579PolicyGuard with zero errors", async () => {
    const app = makeTestApp();
    const res = await app.request("/api/contracts");
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      ok: boolean;
      data: {
        totalCompiled: number;
        totalErrors: number;
        contracts: Array<{
          name: string;
          bytecodeSizeBytes: number;
          errors: string[];
          selectors: Record<string, string>;
        }>;
      };
    };
    expect(body.ok).toBe(true);
    expect(body.data.totalCompiled).toBe(2);
    expect(body.data.totalErrors).toBe(0);
    expect(body.data.contracts.map((c) => c.name)).toEqual([
      "GuardedERC4626Vault",
      "ERC7579PolicyGuard",
    ]);
    for (const c of body.data.contracts) {
      expect(c.errors).toHaveLength(0);
      expect(c.bytecodeSizeBytes).toBeGreaterThan(100);
      expect(Object.keys(c.selectors).length).toBeGreaterThan(3);
    }
  });

  it("POST /api/stress-test runs Black-Swan shock on ETH Yield Vault exposing ezETH bad debt", async () => {
    const app = makeTestApp();
    const res = await app.request("/api/stress-test", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        vaultId: "vault-eth-yield",
        scenarioName: "ETH Yield Black-Swan",
        collateralDepegPct: 25,
        ethCrashPct: 30,
        dexLiquidityDropPct: 65,
        oracleFreeze: true,
        whaleRedemptionPct: 25,
      }),
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      ok: boolean;
      data: {
        scenario: {
          result: { totalBadDebtUsd: number; badDebtBps: number };
        };
      };
    };
    expect(body.ok).toBe(true);
    expect(body.data.scenario.result.totalBadDebtUsd).toBeGreaterThan(500_000);
    expect(body.data.scenario.result.badDebtBps).toBeGreaterThan(250);
  });

  it("POST /api/proposals/synthesize generates new proposals for selected vault", async () => {
    const app = makeTestApp();
    const res = await app.request("/api/proposals/synthesize", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ vaultId: "vault-usdc-prime" }),
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      ok: boolean;
      data: { proposals: Array<{ id: string; rolePath: string }> };
    };
    expect(body.ok).toBe(true);
    expect(body.data.proposals).toHaveLength(2);
    expect(body.data.proposals.map((p) => p.rolePath)).toEqual([
      "SENTINEL_FAST_PATH",
      "CURATOR_TIMELOCK_PATH",
    ]);
  });

  it("POST /api/proposals/custom rejects unsafe 55% concentration with HTTP 422 and BLOCKED status", async () => {
    const app = makeTestApp();
    const res = await app.request("/api/proposals/custom", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        vaultId: "vault-usdc-prime",
        targetMarketId: "mkt-pendle-pt-usde",
        targetAllocationPct: 55,
      }),
    });
    expect(res.status).toBe(422);
    const body = (await res.json()) as {
      ok: boolean;
      error: string;
      data: {
        proposal: { id: string; status: string };
        violations: string[];
      };
    };
    expect(body.ok).toBe(false);
    expect(body.data.proposal.status).toBe("BLOCKED");
    expect(body.data.violations.length).toBeGreaterThanOrEqual(1);

    // Attempting to execute the BLOCKED proposal also returns 422
    const execRes = await app.request(
      `/api/proposals/${body.data.proposal.id}/execute`,
      { method: "POST" }
    );
    expect(execRes.status).toBe(422);
  });

  it("POST /api/proposals/:id/execute executes Sentinel fast-path, emits EIP-712 proof, and guards 409 duplicate", async () => {
    const app = makeTestApp();
    const stateRes = await app.request("/api/state");
    const stateBody = (await stateRes.json()) as {
      data: {
        proposals: Array<{ id: string; rolePath: string }>;
      };
    };
    const sentinel = stateBody.data.proposals.find(
      (p) => p.rolePath === "SENTINEL_FAST_PATH"
    )!;

    const execRes = await app.request(`/api/proposals/${sentinel.id}/execute`, {
      method: "POST",
    });
    expect(execRes.status).toBe(200);
    const execBody = (await execRes.json()) as {
      ok: boolean;
      data: {
        proposal: { status: string; badDebtAfterUsd: number; badDebtBeforeUsd: number };
        proof: { id: string } | null;
      };
    };
    expect(execBody.ok).toBe(true);
    expect(execBody.data.proposal.status).toBe("EXECUTED");
    expect(execBody.data.proposal.badDebtAfterUsd).toBe(0);
    expect(execBody.data.proof).not.toBeNull();

    // Verify issued EIP-712 proof card
    const verifyRes = await app.request(
      `/api/proofs/${execBody.data.proof!.id}/verify`,
      { method: "POST" }
    );
    expect(verifyRes.status).toBe(200);
    const verifyBody = (await verifyRes.json()) as {
      data: { valid: boolean; signer: string };
    };
    expect(verifyBody.data.valid).toBe(true);
    expect(verifyBody.data.signer).toMatch(/^0x[0-9a-fA-F]{40}$/);

    // Duplicate execution returns 409
    const dupRes = await app.request(`/api/proposals/${sentinel.id}/execute`, {
      method: "POST",
    });
    expect(dupRes.status).toBe(409);
  });

  it("handles Curator timelock queue, accept, and 409 duplicate guards", async () => {
    const app = makeTestApp();
    const stateRes = await app.request("/api/state");
    const stateBody = (await stateRes.json()) as {
      data: { proposals: Array<{ id: string; rolePath: string }> };
    };
    const curator = stateBody.data.proposals.find(
      (p) => p.rolePath === "CURATOR_TIMELOCK_PATH"
    )!;

    const queueRes = await app.request(`/api/proposals/${curator.id}/execute`, {
      method: "POST",
    });
    expect(queueRes.status).toBe(200);
    const queueBody = (await queueRes.json()) as {
      data: { timelock: { id: string; status: string } };
    };
    expect(queueBody.data.timelock.status).toBe("PENDING_TIMELOCK");

    // Duplicate queue returns 409
    const dupQueue = await app.request(`/api/proposals/${curator.id}/execute`, {
      method: "POST",
    });
    expect(dupQueue.status).toBe(409);

    // Accept matured timelock
    const acceptRes = await app.request(
      `/api/timelocks/${queueBody.data.timelock.id}/accept`,
      { method: "POST" }
    );
    expect(acceptRes.status).toBe(200);
    const acceptBody = (await acceptRes.json()) as {
      data: { timelock: { status: string } };
    };
    expect(acceptBody.data.timelock.status).toBe("ACCEPTED");

    // Duplicate accept returns 409
    const dupAccept = await app.request(
      `/api/timelocks/${queueBody.data.timelock.id}/accept`,
      { method: "POST" }
    );
    expect(dupAccept.status).toBe(409);
  });

  it("PATCH /api/guardrails updates institutional thresholds", async () => {
    const app = makeTestApp();
    const res = await app.request("/api/guardrails", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        maxSingleCollateralPct: 22,
        minInstantLiquidityPct: 20,
        maxProjectedBadDebtBps: 15,
      }),
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      data: {
        guardrails: {
          maxSingleCollateralPct: number;
          minInstantLiquidityPct: number;
          maxProjectedBadDebtBps: number;
        };
      };
    };
    expect(body.data.guardrails.maxSingleCollateralPct).toBe(22);
    expect(body.data.guardrails.minInstantLiquidityPct).toBe(20);
    expect(body.data.guardrails.maxProjectedBadDebtBps).toBe(15);
  });

  it("GET /api/proofs and POST /api/proofs/:id/verify verify seeded historical proof card", async () => {
    const app = makeTestApp();
    const listRes = await app.request("/api/proofs");
    expect(listRes.status).toBe(200);
    const listBody = (await listRes.json()) as {
      data: Array<{ id: string }>;
    };
    expect(listBody.data.length).toBeGreaterThanOrEqual(1);

    const verifyRes = await app.request(
      `/api/proofs/${listBody.data[0]!.id}/verify`,
      { method: "POST" }
    );
    expect(verifyRes.status).toBe(200);
    const verifyBody = (await verifyRes.json()) as {
      data: { valid: boolean; payloadHash: string };
    };
    expect(verifyBody.data.valid).toBe(true);
    expect(verifyBody.data.payloadHash).toMatch(/^0x[0-9a-f]{64}$/i);
  });

  it("maintains tamper-evident SHA-256 AuditChain integrity across mutations and export", async () => {
    const app = makeTestApp();
    await app.request("/api/stress-test", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        vaultId: "vault-usdc-prime",
        collateralDepegPct: 15,
        ethCrashPct: 20,
        dexLiquidityDropPct: 45,
        oracleFreeze: false,
        whaleRedemptionPct: 18,
      }),
    });
    await app.request("/api/proposals/custom", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        vaultId: "vault-usdc-prime",
        targetMarketId: "mkt-pendle-pt-usde",
        targetAllocationPct: 55,
      }),
    });

    const exportRes = await app.request("/api/audit/export");
    expect(exportRes.status).toBe(200);
    const exportBody = (await exportRes.json()) as {
      data: {
        system: string;
        verification: { valid: boolean; count: number };
        entries: Parameters<typeof AuditChain.verify>[0];
      };
    };
    expect(exportBody.data.system).toBe("curator-os");
    expect(exportBody.data.verification.valid).toBe(true);
    expect(exportBody.data.verification.count).toBeGreaterThanOrEqual(4);
    expect(AuditChain.verify(exportBody.data.entries).valid).toBe(true);
  });
});
