import { describe, expect, it } from "vitest";
import { privateKeyToAccount } from "viem/accounts";
import { createApp } from "../src/server/app.js";

function makeTestApp(overrides: Parameters<typeof createApp>[0] = {}) {
  return createApp({ dataDir: ":memory:", ...overrides });
}

describe("CuratorOS Production Upgrade", () => {
  it("GET /api/evm/status returns embedded @ethereumjs/vm Cancun snapshot with deployed vault", async () => {
    const app = makeTestApp();
    const res = await app.request("/api/evm/status");
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      ok: boolean;
      data: {
        engine: string;
        hardfork: string;
        deployedAddress: string;
        blockNumber: number;
        txCount: number;
        totalGasUsed: string;
        markets: Array<{ marketId: string; supplyCapUsd: number }>;
        anchoredProofsCount: number;
      };
    };
    expect(body.ok).toBe(true);
    expect(body.data.engine).toBe("@ethereumjs/vm");
    expect(body.data.hardfork.toLowerCase()).toContain("cancun");
    expect(body.data.deployedAddress).toMatch(/^0x[0-9a-fA-F]{40}$/);
    expect(body.data.blockNumber).toBeGreaterThan(0);
    expect(body.data.txCount).toBeGreaterThan(0);
    expect(BigInt(body.data.totalGasUsed)).toBeGreaterThan(0n);
    expect(body.data.markets.length).toBeGreaterThanOrEqual(5);
  });

  it("executes real EVM revokeCapEmergency & anchors proof in GuardedERC4626Vault.anchoredProofs", async () => {
    const app = makeTestApp();
    const stateRes = await app.request("/api/state");
    const stateBody = (await stateRes.json()) as {
      data: { proposals: Array<{ id: string; rolePath: string }> };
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
        proof: { id: string; evmAnchoredOnChain?: boolean; evmAnchorReceipt?: { txHash: string; functionName: string } };
        evmReceipts: Array<{ functionName: string; status: string; txHash: string }>;
      };
    };
    expect(execBody.ok).toBe(true);
    expect(execBody.data.evmReceipts.some((r) => r.functionName === "revokeCapEmergency" && r.status === "SUCCESS")).toBe(true);
    expect(execBody.data.evmReceipts.some((r) => r.functionName === "anchorRiskProof" && r.status === "SUCCESS")).toBe(true);
    expect(execBody.data.proof.evmAnchoredOnChain).toBe(true);

    // Readback via /api/proofs/:id/verify confirms on-chain storage match
    const verifyRes = await app.request(`/api/proofs/${execBody.data.proof.id}/verify`, {
      method: "POST",
    });
    expect(verifyRes.status).toBe(200);
    const verifyBody = (await verifyRes.json()) as {
      data: { valid: boolean; evmAnchoredVerified: boolean };
    };
    expect(verifyBody.data.valid).toBe(true);
    expect(verifyBody.data.evmAnchoredVerified).toBe(true);

    // Readback via /api/evm/status shows anchoredProofsCount >= 1
    const evmRes = await app.request("/api/evm/status");
    const evmBody = (await evmRes.json()) as {
      data: { anchoredProofsCount: number };
    };
    expect(evmBody.data.anchoredProofsCount).toBeGreaterThanOrEqual(1);
  });

  it("reverts acceptCap with 409 TimelockNotElapsed when advanceEvmClock is false, then succeeds when true", async () => {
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
      data: { timelock: { id: string } };
    };
    const timelockId = queueBody.data.timelock.id;

    // Early accept MUST revert on real EVM with 409 TimelockNotElapsed
    const earlyRes = await app.request(`/api/timelocks/${timelockId}/accept`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ advanceEvmClock: false }),
    });
    expect(earlyRes.status).toBe(409);
    const earlyBody = (await earlyRes.json()) as {
      ok: boolean;
      error: string;
      data: {
        receipt: { status: string; decodedError?: string };
        timelock: { status: string; lastRevertReceipt?: { decodedError?: string } };
      };
    };
    expect(earlyBody.ok).toBe(false);
    expect(earlyBody.data.receipt.status).toBe("REVERTED");
    expect(earlyBody.data.receipt.decodedError ?? earlyBody.error).toContain(
      "TimelockNotElapsed"
    );
    expect(earlyBody.data.timelock.status).toBe("PENDING_TIMELOCK");

    // Advancing the EVM clock succeeds
    const acceptRes = await app.request(`/api/timelocks/${timelockId}/accept`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ advanceEvmClock: true }),
    });
    expect(acceptRes.status).toBe(200);
    const acceptBody = (await acceptRes.json()) as {
      ok: boolean;
      data: { timelock: { status: string }; receipt: { status: string } };
    };
    expect(acceptBody.ok).toBe(true);
    expect(acceptBody.data.timelock.status).toBe("ACCEPTED");
    expect(acceptBody.data.receipt.status).toBe("SUCCESS");
  });

  it("POST /api/markets/sync-live supports live DeFiLlama payloads and graceful fallback", async () => {
    const liveFetch: typeof fetch = async () =>
      new Response(
        JSON.stringify({
          data: [
            {
              project: "morpho-blue",
              chain: "Ethereum",
              symbol: "wstETH-USDC",
              tvlUsd: 120_000_000,
              apy: 7.42,
            },
            {
              project: "pendle",
              chain: "Ethereum",
              symbol: "PT-USDe",
              tvlUsd: 80_000_000,
              apy: 16.1,
            },
          ],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );

    const liveApp = makeTestApp({ fetchFn: liveFetch });
    const liveRes = await liveApp.request("/api/markets/sync-live", {
      method: "POST",
    });
    expect(liveRes.status).toBe(200);
    const liveBody = (await liveRes.json()) as {
      ok: boolean;
      data: { report: { source: string; matchedPoolsCount: number } };
    };
    expect(liveBody.ok).toBe(true);
    expect(liveBody.data.report.source).toBe("live-defillama");
    expect(liveBody.data.report.matchedPoolsCount).toBeGreaterThanOrEqual(1);

    const offlineFetch: typeof fetch = async () => {
      throw new Error("network down");
    };
    const fallbackApp = makeTestApp({ fetchFn: offlineFetch });
    const fbRes = await fallbackApp.request("/api/markets/sync-live", {
      method: "POST",
    });
    expect(fbRes.status).toBe(200);
    const fbBody = (await fbRes.json()) as {
      ok: boolean;
      data: { report: { source: string; note?: string } };
    };
    expect(fbBody.ok).toBe(true);
    expect(fbBody.data.report.source).toBe("cached-fallback");
    expect(fbBody.data.report.note).toBeTruthy();
  });

  it("POST /api/proofs/:id/memo generates and persists an institutional LP risk memo", async () => {
    const app = makeTestApp();
    const proofsRes = await app.request("/api/proofs");
    const proofsBody = (await proofsRes.json()) as {
      data: Array<{ id: string }>;
    };
    const proofId = proofsBody.data[0]!.id;

    const res = await app.request(`/api/proofs/${proofId}/memo`, {
      method: "POST",
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      ok: boolean;
      data: {
        memo: {
          proofId: string;
          summary: string;
          riskFindings: string[];
          actionsTaken: string[];
          nextMonitoringTriggers: string[];
          provider: string;
        };
      };
    };
    expect(body.ok).toBe(true);
    expect(body.data.memo.proofId).toBe(proofId);
    expect(body.data.memo.summary.length).toBeGreaterThan(20);
    expect(body.data.memo.riskFindings.length).toBeGreaterThan(0);
    expect(body.data.memo.actionsTaken.length).toBeGreaterThan(0);
    expect(body.data.memo.nextMonitoringTriggers.length).toBeGreaterThan(0);
  });

  it("POST /api/proposals/:id/cross-verify handles approved and offline peer responses", async () => {
    const mockApprovedFetch: typeof fetch = async (input) => {
      const url = String(input);
      if (url.includes("/api/cross-os/verify-tx")) {
        return new Response(
          JSON.stringify({ ok: true, data: { approved: true, summary: "Twin simulation clean" } }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      return new Response(
        JSON.stringify({ ok: true, data: { decision: "ALLOW", summary: "Aegis policy passed" } }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    };

    const appOk = makeTestApp({ fetchFn: mockApprovedFetch });
    const stateOk = (await (await appOk.request("/api/state")).json()) as {
      data: { proposals: Array<{ id: string }> };
    };
    const propId = stateOk.data.proposals[0]!.id;

    const okRes = await appOk.request(`/api/proposals/${propId}/cross-verify`, {
      method: "POST",
    });
    expect(okRes.status).toBe(200);
    const okBody = (await okRes.json()) as {
      data: { report: { overallApproved: boolean; sentinelCheck: { approved: boolean }; aegisCheck: { approved: boolean } } };
    };
    expect(okBody.data.report.overallApproved).toBe(true);
    expect(okBody.data.report.sentinelCheck.approved).toBe(true);
    expect(okBody.data.report.aegisCheck.approved).toBe(true);

    const mockOfflineFetch: typeof fetch = async () => {
      throw new Error("ECONNREFUSED");
    };
    const appOff = makeTestApp({ fetchFn: mockOfflineFetch });
    const offRes = await appOff.request(`/api/proposals/${propId}/cross-verify`, {
      method: "POST",
    });
    expect(offRes.status).toBe(200);
    const offBody = (await offRes.json()) as {
      data: { report: { overallApproved: boolean; sentinelCheck: { reachable: boolean }; aegisCheck: { reachable: boolean } } };
    };
    expect(offBody.data.report.overallApproved).toBe(false);
    expect(offBody.data.report.sentinelCheck.reachable).toBe(false);
    expect(offBody.data.report.aegisCheck.reachable).toBe(false);
  });

  it("POST /api/proposals/:id/cross-verify sends tvlUsd/outflowUsd schema and parses blocked responses fail-closed", async () => {
    const capturedBodies: Record<string, unknown>[] = [];
    const mockPassFetch: typeof fetch = async (input, init) => {
      const url = String(input);
      if (url.includes("/api/cross-os/verify-tx")) {
        capturedBodies.push(JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>);
        return new Response(
          JSON.stringify({
            ok: true,
            data: { safe: true, blocked: false, reason: "Cleared by InvariantCircuitBreakerHook" },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      return new Response(
        JSON.stringify({ ok: true, data: { authorized: true, decision: "ALLOW", reasons: ["Policy ok"] } }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    };

    const appPass = makeTestApp({ fetchFn: mockPassFetch });
    const statePass = (await (await appPass.request("/api/state")).json()) as {
      data: { proposals: Array<{ id: string }> };
    };
    const propId = statePass.data.proposals[0]!.id;
    const passRes = await appPass.request(`/api/proposals/${propId}/cross-verify`, { method: "POST" });
    expect(passRes.status).toBe(200);
    const passBody = (await passRes.json()) as {
      data: {
        report: {
          overallApproved: boolean;
          sentinelCheck: { approved: boolean; summary: string };
          aegisCheck: { approved: boolean };
        };
      };
    };
    expect(passBody.data.report.overallApproved).toBe(true);
    expect(passBody.data.report.sentinelCheck.approved).toBe(true);
    expect(passBody.data.report.sentinelCheck.summary).toContain("InvariantCircuitBreakerHook");
    expect(passBody.data.report.aegisCheck.approved).toBe(true);
    const capturedSentinelBody = capturedBodies[0];
    expect(typeof capturedSentinelBody?.["tvlUsd"]).toBe("number");
    expect(Number(capturedSentinelBody?.["tvlUsd"])).toBeGreaterThan(0);
    expect(typeof capturedSentinelBody?.["outflowUsd"]).toBe("number");
    expect(typeof capturedSentinelBody?.["oracleDeviationBps"]).toBe("number");
    expect(typeof capturedSentinelBody?.["postCollateralRatioBps"]).toBe("number");

    const mockBlockFetch: typeof fetch = async (input) => {
      const url = String(input);
      if (url.includes("/api/cross-os/verify-tx")) {
        return new Response(
          JSON.stringify({
            ok: true,
            data: { safe: false, blocked: true, reason: "InvariantViolated(INV_MAX_BLOCK_OUTFLOW)" },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      return new Response(
        JSON.stringify({ ok: true, data: { authorized: false, decision: "BLOCK" } }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    };

    const appBlock = makeTestApp({ fetchFn: mockBlockFetch });
    const blockRes = await appBlock.request(`/api/proposals/${propId}/cross-verify`, { method: "POST" });
    expect(blockRes.status).toBe(200);
    const blockBody = (await blockRes.json()) as {
      data: {
        report: {
          overallApproved: boolean;
          sentinelCheck: { approved: boolean; summary: string };
          aegisCheck: { approved: boolean };
        };
      };
    };
    expect(blockBody.data.report.overallApproved).toBe(false);
    expect(blockBody.data.report.sentinelCheck.approved).toBe(false);
    expect(blockBody.data.report.sentinelCheck.summary).toContain("InvariantViolated");
    expect(blockBody.data.report.aegisCheck.approved).toBe(false);
  });

  it("POST /api/proofs/:id/cosign rejects invalid signatures (400) and accepts valid EIP-712 co-signature", async () => {
    const app = makeTestApp();
    const proofsRes = await app.request("/api/proofs");
    const proofsBody = (await proofsRes.json()) as {
      data: Array<{
        id: string;
        envelope: {
          domainName: string;
          domainVersion: string;
          chainId: number;
          types: Record<string, Array<{ name: string; type: string }>>;
          primaryType: string;
          message: Record<string, unknown>;
        };
      }>;
    };
    const card = proofsBody.data[0]!;
    const signerAccount = privateKeyToAccount(
      "0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d"
    );

    // Invalid signature -> 400
    const badRes = await app.request(`/api/proofs/${card.id}/cosign`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        signer: signerAccount.address,
        signature: `0x${"11".repeat(65)}`,
      }),
    });
    expect(badRes.status).toBe(400);

    // Valid EIP-712 co-signature -> 200
    const validSig = await signerAccount.signTypedData({
      domain: {
        name: card.envelope.domainName,
        version: card.envelope.domainVersion,
        chainId: card.envelope.chainId,
      },
      types: card.envelope.types,
      primaryType: card.envelope.primaryType,
      message: card.envelope.message,
    });

    const goodRes = await app.request(`/api/proofs/${card.id}/cosign`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        signer: signerAccount.address,
        signature: validSig,
      }),
    });
    expect(goodRes.status).toBe(200);
    const goodBody = (await goodRes.json()) as {
      ok: boolean;
      data: { coSigner: { signer: string; verified: boolean } };
    };
    expect(goodBody.ok).toBe(true);
    expect(goodBody.data.coSigner.signer.toLowerCase()).toBe(
      signerAccount.address.toLowerCase()
    );
    expect(goodBody.data.coSigner.verified).toBe(true);
  });

  it("GET /api/openapi.json serves OpenAPI 3.1.0 specification", async () => {
    const app = makeTestApp();
    const res = await app.request("/api/openapi.json");
    expect(res.status).toBe(200);
    const spec = (await res.json()) as {
      openapi: string;
      info: { title: string; version: string };
      paths: Record<string, unknown>;
    };
    expect(spec.openapi).toBe("3.1.0");
    expect(spec.info.title).toContain("CuratorOS");
    expect(spec.paths["/api/evm/status"]).toBeDefined();
    expect(spec.paths["/api/markets/sync-live"]).toBeDefined();
    expect(spec.paths["/api/proofs/{id}/cosign"]).toBeDefined();
  });

  it("enforces API_KEY guard returning 401 on mutating routes without valid key", async () => {
    const app = makeTestApp({ apiKey: "curator-secret-key" });

    // Read route remains accessible
    const healthRes = await app.request("/api/health");
    expect(healthRes.status).toBe(200);

    // Mutating route without key -> 401
    const unauthRes = await app.request("/api/guardrails", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ maxSingleCollateralPct: 24 }),
    });
    expect(unauthRes.status).toBe(401);

    // Mutating route with valid Bearer key -> 200
    const authRes = await app.request("/api/guardrails", {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer curator-secret-key",
      },
      body: JSON.stringify({ maxSingleCollateralPct: 24 }),
    });
    expect(authRes.status).toBe(200);
  });
});
