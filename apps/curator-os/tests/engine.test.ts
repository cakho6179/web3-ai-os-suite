import { describe, expect, it } from "vitest";
import { verifyEip712Artifact } from "@hackathon/web3-core";
import {
  buildCustomProposal,
  generateAgentAlertsForVault,
  synthesizeProposalsForVault,
} from "../src/engine/curatorAgents.js";
import {
  acceptTimelockEntry,
  encodeRevokeCapEmergencyCall,
  encodeSubmitCapCall,
  executeProposal,
  signLpRiskProofCard,
} from "../src/engine/roleExecutor.js";
import { DEFAULT_BLACK_SWAN_SHOCK, runStressScenario } from "../src/engine/stressEngine.js";
import {
  computeVaultMetrics,
  convertToAssets,
  convertToShares,
} from "../src/engine/vaultEngine.js";
import { createSeedState, DEFAULT_GUARDRAILS } from "../src/server/seed.js";

describe("CuratorOS Engines", () => {
  it("computes ERC-4626 convertToShares / convertToAssets round-trip accurately", () => {
    const totalAssets = 48_200_000;
    const totalShares = 46_124_401.91;
    const deposit = 1_000_000;
    const shares = convertToShares(deposit, totalAssets, totalShares);
    const back = convertToAssets(shares, totalAssets, totalShares);
    expect(back).toBeCloseTo(deposit, 4);
    expect(convertToShares(500, 0, 0)).toBe(500);
    expect(convertToAssets(500, 0, 0)).toBe(500);
  });

  it("computes institutional vault accounting & distributor fee splits summing to 100%", () => {
    const state = createSeedState();
    const usdc = state.vaults[0]!;
    const metrics = computeVaultMetrics(usdc);

    expect(metrics.totalAssetsUsd).toBe(48_200_000);
    expect(metrics.idleLiquidityUsd).toBe(3_400_000);
    expect(metrics.instantLiquidityPct).toBeCloseTo(7.05, 1);
    expect(metrics.sharePrice).toBeCloseTo(1.045, 3);
    expect(metrics.maxSingleCollateralLabel).toBe("PT-USDe");
    expect(metrics.maxSingleCollateralPct).toBeCloseTo(26.14, 1);

    const splitPctSum = metrics.feeAttribution.reduce((s, x) => s + x.shareOfFeePct, 0);
    expect(splitPctSum).toBe(100);
    const splitUsdSum = metrics.feeAttribution.reduce(
      (s, x) => s + x.annualizedRevenueUsd,
      0
    );
    expect(splitUsdSum).toBeCloseTo(metrics.totalAnnualFeeUsd, 1);
  });

  it("exposes clear bad debt and withdrawal queue freeze on Black-Swan stress test", () => {
    const state = createSeedState();
    const usdc = state.vaults[0]!;
    const scenario = runStressScenario({
      id: "scen-test-bs",
      vault: usdc,
      scenarioName: "Black-Swan",
      shock: DEFAULT_BLACK_SWAN_SHOCK,
      guardrails: DEFAULT_GUARDRAILS,
    });

    expect(scenario.result.totalBadDebtUsd).toBeGreaterThan(2_000_000);
    expect(scenario.result.badDebtBps).toBeGreaterThan(400);
    expect(scenario.result.withdrawalQueueFrozen).toBe(true);
    expect(scenario.result.liquidityGapUsd).toBeGreaterThan(0);
    expect(scenario.guardrailCheck.passed).toBe(false);
  });

  it("generates all 3 risk agent alerts reflecting critical stress findings", () => {
    const state = createSeedState();
    const usdc = state.vaults[0]!;
    const scenario = state.stressScenarios[0]!;
    const alerts = generateAgentAlertsForVault(usdc, scenario, DEFAULT_GUARDRAILS);

    expect(alerts).toHaveLength(3);
    const agents = alerts.map((a) => a.agent);
    expect(agents).toContain("Liquidity Depth Agent");
    expect(agents).toContain("Governance & Depeg Sentinel");
    expect(agents).toContain("Yield-Risk Allocator");
    expect(alerts.some((a) => a.severity === "critical")).toBe(true);
  });

  it("synthesizes both SENTINEL_FAST_PATH and CURATOR_TIMELOCK_PATH proposals", () => {
    const state = createSeedState();
    const usdc = state.vaults[0]!;
    const scenario = state.stressScenarios[0]!;
    const proposals = synthesizeProposalsForVault({
      vault: usdc,
      scenario,
      guardrails: DEFAULT_GUARDRAILS,
      nextProposalId: (i) => `prop-synth-${i}`,
    });

    expect(proposals).toHaveLength(2);
    const sentinel = proposals.find((p) => p.rolePath === "SENTINEL_FAST_PATH")!;
    const curator = proposals.find((p) => p.rolePath === "CURATOR_TIMELOCK_PATH")!;

    expect(sentinel).toBeDefined();
    expect(curator).toBeDefined();
    expect(sentinel.badDebtAfterUsd).toBeLessThan(sentinel.badDebtBeforeUsd * 0.1);
    expect(sentinel.instantLiquidityPctAfter).toBeGreaterThanOrEqual(
      DEFAULT_GUARDRAILS.minInstantLiquidityPct
    );
    expect(sentinel.guardrailCheck.passed).toBe(true);
  });

  it("blocks unsafe 55% single-collateral concentration deterministically", () => {
    const state = createSeedState();
    const usdc = state.vaults[0]!;
    const scenario = state.stressScenarios[0]!;
    const proposal = buildCustomProposal({
      id: "prop-unsafe-55",
      vault: usdc,
      scenario,
      guardrails: DEFAULT_GUARDRAILS,
      title: "Unsafe 55% PT-USDe",
      targetMarketId: "mkt-pendle-pt-usde",
      targetAllocationPct: 55,
    });

    expect(proposal.status).toBe("BLOCKED");
    expect(proposal.guardrailCheck.passed).toBe(false);
    expect(proposal.guardrailCheck.maxCollateralObservedPct).toBeCloseTo(55, 1);
    expect(proposal.guardrailCheck.violations.length).toBeGreaterThanOrEqual(1);
  });

  it("encodes real ABI calldata and 4-byte selectors for GuardedERC4626Vault", () => {
    const revoke = encodeRevokeCapEmergencyCall("mkt-pendle-pt-usde");
    const submit = encodeSubmitCapCall("mkt-rwa-ustb", 14_000_000);

    expect(revoke.selector).toMatch(/^0x[0-9a-f]{8}$/i);
    expect(revoke.calldata.startsWith(revoke.selector)).toBe(true);
    expect(submit.selector).toMatch(/^0x[0-9a-f]{8}$/i);
    expect(submit.calldata.startsWith(submit.selector)).toBe(true);
    expect(submit.selector).not.toBe(revoke.selector);
  });

  it("executes Sentinel fast-path, updates balances, and signs a verifiable EIP-712 proof card", async () => {
    const state = createSeedState();
    const usdc = state.vaults[0]!;
    const scenario = state.stressScenarios[0]!;
    const sentinelProp = state.proposals.find(
      (p) => p.rolePath === "SENTINEL_FAST_PATH"
    )!;

    const outcome = await executeProposal({
      vault: usdc,
      proposal: sentinelProp,
      scenario,
      proofId: "proof-test-001",
      timelockId: "tl-unused",
    });

    expect(outcome.updatedProposal.status).toBe("EXECUTED");
    expect(outcome.updatedProposal.encodedCalls.length).toBeGreaterThanOrEqual(3);
    expect(outcome.proofCard).toBeDefined();

    const ptMarket = outcome.updatedVault.markets.find(
      (m) => m.id === "mkt-pendle-pt-usde"
    )!;
    expect(ptMarket.supplyCapUsd).toBe(0);
    expect(ptMarket.allocatedUsd).toBe(0);

    const valid = await verifyEip712Artifact(outcome.proofCard!.envelope);
    expect(valid).toBe(true);
  });

  it("rejects tampered EIP-712 LP risk proof envelopes", async () => {
    const state = createSeedState();
    const card = await signLpRiskProofCard({
      proofId: "proof-tamper-001",
      vault: state.vaults[0]!,
      scenario: state.stressScenarios[0]!,
      proposal: state.proposals[0]!,
      actionSummary: "Tamper verification test",
    });

    expect(await verifyEip712Artifact(card.envelope)).toBe(true);

    const tampered = {
      ...card.envelope,
      message: {
        ...card.envelope.message,
        projectedBadDebtAfterUsd: 999_999,
      },
    };
    expect(await verifyEip712Artifact(tampered)).toBe(false);
  });

  it("queues and accepts a Curator timelock cap change", async () => {
    const state = createSeedState();
    const usdc = state.vaults[0]!;
    const scenario = state.stressScenarios[0]!;
    const curatorProp = state.proposals.find(
      (p) => p.rolePath === "CURATOR_TIMELOCK_PATH"
    )!;

    const queued = await executeProposal({
      vault: usdc,
      proposal: curatorProp,
      scenario,
      proofId: "proof-unused",
      timelockId: "tl-test-001",
    });

    expect(queued.updatedProposal.status).toBe("PENDING_TIMELOCK");
    expect(queued.timelockEntry?.status).toBe("PENDING_TIMELOCK");

    const accepted = acceptTimelockEntry({
      vault: queued.updatedVault,
      entry: queued.timelockEntry!,
      proposal: queued.updatedProposal,
    });

    expect(accepted.updatedEntry.status).toBe("ACCEPTED");
    expect(accepted.updatedProposal?.status).toBe("EXECUTED");
    expect(accepted.updatedEntry.acceptCall?.functionName).toBe("acceptCap");

    const updatedMarket = accepted.updatedVault.markets.find(
      (m) => m.id === accepted.updatedEntry.marketId
    )!;
    expect(updatedMarket.supplyCapUsd).toBe(accepted.updatedEntry.proposedCapUsd);
    expect(updatedMarket.pendingCapUsd).toBeUndefined();
  });
});
