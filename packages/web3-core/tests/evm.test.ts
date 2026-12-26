import { describe, expect, it } from "vitest";
import { Hono } from "hono";
import { keccak256, toHex } from "viem";
import { SANDBOX_ACCOUNTS } from "../src/index.js";
import { LocalEvmRuntime } from "../src/evm/index.js";
import { compileCustomSolidity } from "../src/contracts/index.js";
import {
  applyProductionMiddleware,
  buildOpenApiSpec,
  LiveEventBus,
} from "../src/http/index.js";

describe("LocalEvmRuntime — real @ethereumjs/vm execution of all 5 Solidity 0.8.28 contracts", () => {
  it("deploys and executes ERC7579PolicyGuard with real ALLOW, SelectorNotAllowed, and SessionRevoked reverts", async () => {
    const evm = await LocalEvmRuntime.create({ initialTimestamp: 1_800_000_000 });
    const dep = await evm.deployContract({
      contractName: "ERC7579PolicyGuard",
      deployerRole: "principal",
    });
    expect(dep.bytecodeSizeBytes).toBeGreaterThan(500);

    const target = "0x1111111111111111111111111111111111111111";
    const transferSel = "0xa9059cbb";
    const approveSel = "0x095ea7b3";

    const install = await evm.executeContract({
      contractName: "ERC7579PolicyGuard",
      contractAddress: dep.contractAddress,
      callerRole: "principal",
      functionName: "installSessionPolicy",
      args: [
        SANDBOX_ACCOUNTS.agentAlpha,
        500_000_000n,
        1_200_000_000n,
        1_900_000_000n,
        50,
        300,
      ],
    });
    expect(install.status).toBe("SUCCESS");

    const allow = await evm.executeContract({
      contractName: "ERC7579PolicyGuard",
      contractAddress: dep.contractAddress,
      callerRole: "principal",
      functionName: "allowTargetSelector",
      args: [SANDBOX_ACCOUNTS.agentAlpha, target, transferSel, true],
    });
    expect(allow.status).toBe("SUCCESS");

    const okExec = await evm.executeContract({
      contractName: "ERC7579PolicyGuard",
      contractAddress: dep.contractAddress,
      callerRole: "agentAlpha",
      functionName: "validateExecution",
      args: [SANDBOX_ACCOUNTS.agentAlpha, target, transferSel, 100_000_000n, 20, 50],
    });
    expect(okExec.status).toBe("SUCCESS");
    expect(okExec.returnData).toBe(true);

    const badSel = await evm.executeContract({
      contractName: "ERC7579PolicyGuard",
      contractAddress: dep.contractAddress,
      callerRole: "agentAlpha",
      functionName: "validateExecution",
      args: [SANDBOX_ACCOUNTS.agentAlpha, target, approveSel, 100_000_000n, 20, 50],
    });
    expect(badSel.status).toBe("REVERTED");
    expect(badSel.decodedError).toBe("SelectorNotAllowed");

    const revoke = await evm.executeContract({
      contractName: "ERC7579PolicyGuard",
      contractAddress: dep.contractAddress,
      callerRole: "principal",
      functionName: "revokeSessionKey",
      args: [SANDBOX_ACCOUNTS.agentAlpha],
    });
    expect(revoke.status).toBe("SUCCESS");

    const afterRevoke = await evm.executeContract({
      contractName: "ERC7579PolicyGuard",
      contractAddress: dep.contractAddress,
      callerRole: "agentAlpha",
      functionName: "validateExecution",
      args: [SANDBOX_ACCOUNTS.agentAlpha, target, transferSel, 10_000_000n, 10, 10],
    });
    expect(afterRevoke.status).toBe("REVERTED");
    expect(afterRevoke.decodedError).toBe("SessionRevoked");
  });

  it("executes X402ConditionalEscrow deposit, releaseWithSplit conservation, and refund", async () => {
    const evm = await LocalEvmRuntime.create({ initialTimestamp: 1_800_000_000 });
    const dep = await evm.deployContract({ contractName: "X402ConditionalEscrow" });

    await evm.executeContract({
      contractName: "X402ConditionalEscrow",
      contractAddress: dep.contractAddress,
      callerRole: "principal",
      functionName: "depositMockUsdc",
      args: [SANDBOX_ACCOUNTS.principal, 2_000_000n],
    });

    const escId1 = keccak256(toHex("esc-1"));
    const escId2 = keccak256(toHex("esc-2"));
    const wfHash = keccak256(toHex("wf-1"));
    const specHash = keccak256(toHex("spec-1"));
    const proofHash = keccak256(toHex("proof-1"));

    expect(
      (
        await evm.executeContract({
          contractName: "X402ConditionalEscrow",
          contractAddress: dep.contractAddress,
          callerRole: "principal",
          functionName: "openEscrow",
          args: [escId1, wfHash, specHash, 1_000_003n, 1_900_000_000n, SANDBOX_ACCOUNTS.verifier],
        })
      ).status
    ).toBe("SUCCESS");

    const release = await evm.executeContract({
      contractName: "X402ConditionalEscrow",
      contractAddress: dep.contractAddress,
      callerRole: "verifier",
      functionName: "releaseWithSplit",
      args: [
        escId1,
        proofHash,
        [
          { recipient: SANDBOX_ACCOUNTS.agentAlpha, bps: 5000 },
          { recipient: SANDBOX_ACCOUNTS.agentBeta, bps: 3000 },
          { recipient: SANDBOX_ACCOUNTS.agentGamma, bps: 2000 },
        ],
      ],
    });
    expect(release.status).toBe("SUCCESS");

    const b1 = BigInt(
      String(
        (
          await evm.readContract({
            contractName: "X402ConditionalEscrow",
            contractAddress: dep.contractAddress,
            functionName: "usdcBalance",
            args: [SANDBOX_ACCOUNTS.agentAlpha],
          })
        ).returnData
      )
    );
    const b2 = BigInt(
      String(
        (
          await evm.readContract({
            contractName: "X402ConditionalEscrow",
            contractAddress: dep.contractAddress,
            functionName: "usdcBalance",
            args: [SANDBOX_ACCOUNTS.agentBeta],
          })
        ).returnData
      )
    );
    const b3 = BigInt(
      String(
        (
          await evm.readContract({
            contractName: "X402ConditionalEscrow",
            contractAddress: dep.contractAddress,
            functionName: "usdcBalance",
            args: [SANDBOX_ACCOUNTS.agentGamma],
          })
        ).returnData
      )
    );
    expect(b1 + b2 + b3).toBe(1_000_003n);

    // Refund flow
    await evm.executeContract({
      contractName: "X402ConditionalEscrow",
      contractAddress: dep.contractAddress,
      callerRole: "principal",
      functionName: "openEscrow",
      args: [escId2, wfHash, specHash, 500_000n, 1_900_000_000n, SANDBOX_ACCOUNTS.verifier],
    });
    const refund = await evm.executeContract({
      contractName: "X402ConditionalEscrow",
      contractAddress: dep.contractAddress,
      callerRole: "verifier",
      functionName: "refundOnVerificationFailure",
      args: [escId2, keccak256(toHex("bad-schema"))],
    });
    expect(refund.status).toBe("SUCCESS");
    const principalBal = await evm.readContract({
      contractName: "X402ConditionalEscrow",
      contractAddress: dep.contractAddress,
      functionName: "usdcBalance",
      args: [SANDBOX_ACCOUNTS.principal],
    });
    expect(principalBal.returnData).toBe("999997");
  });

  it("executes ERC8004AgentRegistry registration and verified reputation readback", async () => {
    const evm = await LocalEvmRuntime.create();
    const dep = await evm.deployContract({ contractName: "ERC8004AgentRegistry" });
    const reg = await evm.executeContract({
      contractName: "ERC8004AgentRegistry",
      contractAddress: dep.contractAddress,
      functionName: "registerAgent",
      args: [
        SANDBOX_ACCOUNTS.agentAlpha,
        SANDBOX_ACCOUNTS.principal,
        "ipfs://agent-alpha",
        keccak256(toHex("kya-alpha")),
      ],
    });
    expect(reg.status).toBe("SUCCESS");
    expect(reg.returnData).toBe("1");

    await evm.executeContract({
      contractName: "ERC8004AgentRegistry",
      contractAddress: dep.contractAddress,
      functionName: "recordVerifiedFeedback",
      args: [1n, keccak256(toHex("receipt-1")), 25, true],
    });
    const rep = await evm.readContract({
      contractName: "ERC8004AgentRegistry",
      contractAddress: dep.contractAddress,
      functionName: "getReputation",
      args: [1n],
    });
    expect((rep.returnData as { completedTasks: string; cumulativeScore: string }).completedTasks).toBe("1");
    expect((rep.returnData as { completedTasks: string; cumulativeScore: string }).cumulativeScore).toBe("1025");
  });

  it("executes InvariantCircuitBreakerHook HARD_REVERT and emergencyPause", async () => {
    const evm = await LocalEvmRuntime.create();
    const dep = await evm.deployContract({
      contractName: "InvariantCircuitBreakerHook",
      constructorArgs: [SANDBOX_ACCOUNTS.guardian],
    });

    const configure = await evm.executeContract({
      contractName: "InvariantCircuitBreakerHook",
      contractAddress: dep.contractAddress,
      callerRole: "guardian",
      functionName: "configureInvariants",
      args: [500, 150, 11500, 2], // MODE_HARD_REVERT
    });
    expect(configure.status).toBe("SUCCESS");

    const blocked = await evm.executeContract({
      contractName: "InvariantCircuitBreakerHook",
      contractAddress: dep.contractAddress,
      callerRole: "agentAlpha",
      functionName: "checkAndGuard",
      args: [10_000_000n, 2_000_000n, 20, 12000],
    });
    expect(blocked.status).toBe("REVERTED");
    expect(blocked.decodedError).toBe("InvariantViolated");

    const paused = await evm.executeContract({
      contractName: "InvariantCircuitBreakerHook",
      contractAddress: dep.contractAddress,
      callerRole: "guardian",
      functionName: "emergencyPause",
      args: [keccak256(toHex("incident-1"))],
    });
    expect(paused.status).toBe("SUCCESS");
    const cfg = await evm.readContract({
      contractName: "InvariantCircuitBreakerHook",
      contractAddress: dep.contractAddress,
      functionName: "config",
    });
    expect((cfg.returnData as unknown[])[4]).toBe(true);
  });

  it("executes GuardedERC4626Vault real TimelockNotElapsed revert, advanceTime accept, and revokeCapEmergency", async () => {
    const evm = await LocalEvmRuntime.create({ initialTimestamp: 1_800_000_000 });
    const dep = await evm.deployContract({
      contractName: "GuardedERC4626Vault",
      constructorArgs: [
        SANDBOX_ACCOUNTS.principal,
        SANDBOX_ACCOUNTS.curator,
        SANDBOX_ACCOUNTS.curator,
        SANDBOX_ACCOUNTS.sentinel,
        86400n,
        1500,
      ],
    });

    const mId = keccak256(toHex("pt-usde-morpho"));
    await evm.executeContract({
      contractName: "GuardedERC4626Vault",
      contractAddress: dep.contractAddress,
      callerRole: "curator",
      functionName: "submitCap",
      args: [mId, 10_000_000n * 1_000_000n],
    });

    const early = await evm.executeContract({
      contractName: "GuardedERC4626Vault",
      contractAddress: dep.contractAddress,
      callerRole: "curator",
      functionName: "acceptCap",
      args: [mId],
    });
    expect(early.status).toBe("REVERTED");
    expect(early.decodedError).toBe("TimelockNotElapsed");

    evm.advanceTime(86401);
    const accepted = await evm.executeContract({
      contractName: "GuardedERC4626Vault",
      contractAddress: dep.contractAddress,
      callerRole: "curator",
      functionName: "acceptCap",
      args: [mId],
    });
    expect(accepted.status).toBe("SUCCESS");

    const revoked = await evm.executeContract({
      contractName: "GuardedERC4626Vault",
      contractAddress: dep.contractAddress,
      callerRole: "sentinel",
      functionName: "revokeCapEmergency",
      args: [mId],
    });
    expect(revoked.status).toBe("SUCCESS");
    const market = await evm.readContract({
      contractName: "GuardedERC4626Vault",
      contractAddress: dep.contractAddress,
      functionName: "markets",
      args: [mId],
    });
    expect((market.returnData as unknown[])[1]).toBe("0");
  });

  it("compiles custom Solidity live via compileCustomSolidity", () => {
    const art = compileCustomSolidity(
      "TinyVault",
      `// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;
contract TinyVault {
  uint256 public total;
  function add(uint256 x) external { total += x; }
}`
    );
    expect(art.errors).toEqual([]);
    expect(art.bytecodeSizeBytes).toBeGreaterThan(50);
  });

  it("enforces production middleware API key (401), rate limit (429), security headers, and OpenAPI 3.1.0", async () => {
    const app = new Hono();
    applyProductionMiddleware(app, {
      serviceName: "test-os",
      version: "2.0.0",
      apiKey: "secret-key-123",
      rateLimitRpm: 2,
    });
    app.post("/api/mutate", (c) => c.json({ ok: true }));
    app.get("/api/openapi.json", (c) =>
      c.json(
        buildOpenApiSpec({
          title: "Test",
          version: "2.0.0",
          description: "spec",
          serverUrl: "http://127.0.0.1:4100",
          endpoints: [{ path: "/api/mutate", method: "post", summary: "Mutate" }],
        })
      )
    );

    const noKey = await app.request("/api/mutate", { method: "POST" });
    expect(noKey.status).toBe(401);
    expect(noKey.headers.get("X-Content-Type-Options")).toBe("nosniff");

    const ok1 = await app.request("/api/mutate", {
      method: "POST",
      headers: { Authorization: "Bearer secret-key-123" },
    });
    expect(ok1.status).toBe(200);
    const ok2 = await app.request("/api/mutate", {
      method: "POST",
      headers: { "X-API-Key": "secret-key-123" },
    });
    expect(ok2.status).toBe(200);
    const limited = await app.request("/api/mutate", {
      method: "POST",
      headers: { "X-API-Key": "secret-key-123" },
    });
    expect(limited.status).toBe(429);

    const spec = (await (await app.request("/api/openapi.json")).json()) as { openapi: string };
    expect(spec.openapi).toBe("3.1.0");

    const bus = new LiveEventBus("test-os");
    const received: string[] = [];
    const unsub = bus.subscribe((e) => received.push(e.topic));
    bus.emit({ topic: "evm.tx", summary: "ok" });
    unsub();
    bus.emit({ topic: "evm.tx2", summary: "ignored" });
    expect(received).toEqual(["evm.tx"]);
  });
});
