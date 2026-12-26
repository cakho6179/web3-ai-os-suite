import { describe, expect, it } from "vitest";
import {
  SANDBOX_ACCOUNTS,
  buildX402Header,
  computeExactSplitPayouts,
  convertToAssets,
  convertToShares,
  evaluatePolicyStack,
  hashCanonicalPayload,
  parseX402Header,
  signEip712Artifact,
  simulateMarketContagion,
  validateVaultGuardrails,
  verifyEip712Artifact,
  type PolicyRule7579,
  type VaultMarketInput,
} from "../src/index.js";
import { CONTRACT_NAMES, compileAllContracts } from "../src/contracts/index.js";

describe("@hackathon/web3-core", () => {
  it("compiles all 5 Solidity 0.8.28 contracts with zero errors", () => {
    const artifacts = compileAllContracts();
    expect(artifacts).toHaveLength(CONTRACT_NAMES.length);
    for (const art of artifacts) {
      expect(art.errors, `${art.name} errors`).toEqual([]);
      expect(art.bytecodeSizeBytes, `${art.name} bytecode`).toBeGreaterThan(200);
      expect(Object.keys(art.selectors).length).toBeGreaterThan(2);
    }
  });

  it("signs and verifies EIP-712 payloads and rejects tampered payloads", async () => {
    const envelope = await signEip712Artifact({
      accountKey: "curator",
      domainName: "CuratorOS",
      primaryType: "RiskProof",
      types: {
        RiskProof: [
          { name: "vaultId", type: "string" },
          { name: "badDebtAfterUsd", type: "uint256" },
        ],
      },
      message: {
        vaultId: "usdc-prime-v2",
        badDebtAfterUsd: 0,
      },
    });

    expect(envelope.signer).toBe(SANDBOX_ACCOUNTS.curator);
    expect(await verifyEip712Artifact(envelope)).toBe(true);

    const tampered = {
      ...envelope,
      message: {
        ...envelope.message,
        badDebtAfterUsd: 999999,
      },
    };
    expect(await verifyEip712Artifact(tampered)).toBe(false);
  });

  it("hashes canonical payloads deterministically regardless of key order", () => {
    const h1 = hashCanonicalPayload({ b: 2, a: { y: 1, x: 3 } });
    const h2 = hashCanonicalPayload({ a: { x: 3, y: 1 }, b: 2 });
    expect(h1).toBe(h2);
  });

  it("enforces ERC-7579 fail-closed policy stack rules", () => {
    const basePolicy: PolicyRule7579 = {
      id: "pol-1",
      name: "Treasury Guard",
      principal: SANDBOX_ACCOUNTS.principal,
      sessionKey: SANDBOX_ACCOUNTS.agentAlpha,
      active: true,
      expiresAt: "2099-01-01T00:00:00.000Z",
      maxPerTxUsdc: 500,
      maxDailyUsdc: 1200,
      spentTodayUsdc: 800,
      maxSlippageBps: 50,
      maxDrawdownBps: 300,
      humanApprovalThresholdUsdc: 350,
      allowedTargets: ["0x1111111111111111111111111111111111111111"],
      allowedSelectors: ["0xa9059cbb"],
    };

    const allow = evaluatePolicyStack(basePolicy, {
      target: "0x1111111111111111111111111111111111111111",
      selector: "0xa9059cbb",
      amountUsdc: 150,
      slippageBps: 20,
      currentDrawdownBps: 50,
    });
    expect(allow.decision).toBe("ALLOW");

    const escalate = evaluatePolicyStack(basePolicy, {
      target: "0x1111111111111111111111111111111111111111",
      selector: "0xa9059cbb",
      amountUsdc: 380,
      slippageBps: 20,
      currentDrawdownBps: 50,
    });
    expect(escalate.decision).toBe("ESCALATE");

    const blockBadSelector = evaluatePolicyStack(basePolicy, {
      target: "0x1111111111111111111111111111111111111111",
      selector: "0x095ea7b3", // approve
      amountUsdc: 100,
      slippageBps: 10,
      currentDrawdownBps: 10,
    });
    expect(blockBadSelector.decision).toBe("BLOCK");
    expect(blockBadSelector.violatedRules).toContain("SELECTOR_NOT_ALLOWED");

    const blockVelocity = evaluatePolicyStack(basePolicy, {
      target: "0x1111111111111111111111111111111111111111",
      selector: "0xa9059cbb",
      amountUsdc: 450,
      slippageBps: 10,
      currentDrawdownBps: 10,
    });
    expect(blockVelocity.violatedRules).toContain("DAILY_VELOCITY_EXCEEDED");

    const blockRevoked = evaluatePolicyStack(
      { ...basePolicy, active: false },
      {
        target: "0x1111111111111111111111111111111111111111",
        selector: "0xa9059cbb",
        amountUsdc: 10,
        slippageBps: 10,
        currentDrawdownBps: 10,
      }
    );
    expect(blockRevoked.violatedRules).toContain("SESSION_REVOKED");
  });

  it("round-trips x402 headers and preserves exact micro-USDC split conservation", () => {
    const encoded = buildX402Header({
      version: "x402-v2-conditional",
      escrowId: "esc-1",
      workflowId: "wf-1",
      payer: SANDBOX_ACCOUNTS.principal,
      amountMicroUsdc: 1_000_003,
      asset: "USDC",
      chainId: 84532,
      verifierType: "schema_deterministic",
      deliverableSpecHash: hashCanonicalPayload({ schema: "v1" }),
      deadline: 1999999999,
      nonce: "n1",
    });
    const decoded = parseX402Header(encoded);
    expect(decoded.escrowId).toBe("esc-1");

    const splits = computeExactSplitPayouts(1_000_003, [
      { agentId: "a", recipient: SANDBOX_ACCOUNTS.agentAlpha, bps: 5000, role: "research" },
      { agentId: "b", recipient: SANDBOX_ACCOUNTS.agentBeta, bps: 3000, role: "verify" },
      { agentId: "c", recipient: SANDBOX_ACCOUNTS.agentGamma, bps: 2000, role: "execute" },
    ]);
    const total = splits.reduce((acc, s) => acc + s.amountMicroUsdc, 0);
    expect(total).toBe(1_000_003);
  });

  it("simulates ERC-4626 conversion, market contagion, and guardrail violations", () => {
    expect(convertToShares(100, 200, 100)).toBe(50);
    expect(convertToAssets(50, 200, 100)).toBe(100);

    const markets: VaultMarketInput[] = [
      {
        id: "m1",
        label: "Pendle PT-USDe",
        protocol: "Morpho",
        collateral: "PT-USDe",
        allocatedUsd: 20_000_000,
        borrowUsd: 18_000_000,
        supplyCapUsd: 22_000_000,
        lltvPct: 91.5,
        dexLiquidityUsd: 12_000_000,
        apyPct: 11.4,
        oracleHealthy: true,
        collateralDepegSensitive: true,
      },
      {
        id: "m2",
        label: "T-Bill RWA",
        protocol: "Euler v2",
        collateral: "USTB",
        allocatedUsd: 10_000_000,
        borrowUsd: 5_000_000,
        supplyCapUsd: 15_000_000,
        lltvPct: 86,
        dexLiquidityUsd: 40_000_000,
        apyPct: 5.1,
        oracleHealthy: true,
        collateralDepegSensitive: false,
      },
    ];

    const summary = simulateMarketContagion(markets, 3_000_000, 33_000_000, {
      collateralDepegPct: 25,
      ethCrashPct: 20,
      dexLiquidityDropPct: 65,
      oracleFreeze: true,
      whaleRedemptionPct: 25,
    });
    expect(summary.totalBadDebtUsd).toBeGreaterThan(0);
    expect(summary.withdrawalQueueFrozen).toBe(true);

    const check = validateVaultGuardrails(markets, 3_000_000, summary.badDebtBps, {
      maxSingleCollateralPct: 30,
      minInstantLiquidityPct: 15,
      maxProjectedBadDebtBps: 25,
    });
    expect(check.passed).toBe(false);
    expect(check.violations.length).toBe(3);
  });
});
