import {
  simulateMarketContagion,
  validateVaultGuardrails,
  type VaultGuardrailConfig,
  type VaultMarketInput,
} from "@hackathon/web3-core";
import type {
  CuratedVault,
  MarketAllocationDelta,
  RebalanceProposal,
  RiskAgentAlert,
  StressScenarioRecord,
} from "../shared/types.js";
import { computeVaultMetrics, toVaultMarketInputs } from "./vaultEngine.js";

function roundUsd(value: number): number {
  return Number(value.toFixed(2));
}

function computeWeightedApy(markets: VaultMarketInput[], idleUsd: number): number {
  const total = markets.reduce((sum, m) => sum + m.allocatedUsd, 0) + idleUsd;
  if (total <= 0) return 0;
  const weighted = markets.reduce((sum, m) => sum + m.allocatedUsd * m.apyPct, 0);
  return Number((weighted / total).toFixed(2));
}

export function generateAgentAlertsForVault(
  vault: CuratedVault,
  scenario: StressScenarioRecord,
  guardrails: VaultGuardrailConfig,
  timestamp = new Date().toISOString()
): RiskAgentAlert[] {
  const metrics = computeVaultMetrics(vault);
  const depegMarket = vault.markets.find((m) => m.collateralDepegSensitive);
  const stressedMarkets = scenario.result.markets.filter((m) => m.stressed);
  const topBadDebtMarket = [...scenario.result.markets].sort(
    (a, b) => b.badDebtUsd - a.badDebtUsd
  )[0];

  const liquiditySeverity: RiskAgentAlert["severity"] =
    scenario.result.withdrawalQueueFrozen ||
    metrics.instantLiquidityPct < guardrails.minInstantLiquidityPct
      ? "critical"
      : metrics.instantLiquidityPct < guardrails.minInstantLiquidityPct + 4
        ? "medium"
        : "low";

  const depegSeverity: RiskAgentAlert["severity"] =
    scenario.result.totalBadDebtUsd > 500_000
      ? "critical"
      : scenario.result.totalBadDebtUsd > 0
        ? "high"
        : "info";

  const yieldSeverity: RiskAgentAlert["severity"] =
    scenario.result.badDebtBps > guardrails.maxProjectedBadDebtBps
      ? "high"
      : "low";

  return [
    {
      id: `alert-${vault.id}-liq-${timestamp.slice(11, 19).replaceAll(":", "")}`,
      vaultId: vault.id,
      agent: "Liquidity Depth Agent",
      severity: liquiditySeverity,
      title: scenario.result.withdrawalQueueFrozen
        ? "Withdrawal Queue Freeze Risk Detected"
        : "Redemption Buffer Within Safe Margin",
      finding: scenario.result.withdrawalQueueFrozen
        ? `Under "${scenario.name}", idle buffer covers ${metrics.instantLiquidityPct.toFixed(1)}% vs ${guardrails.minInstantLiquidityPct}% floor, leaving a $${(scenario.result.liquidityGapUsd / 1_000_000).toFixed(2)}M instant redemption gap.`
        : `Idle liquidity stands at ${metrics.instantLiquidityPct.toFixed(1)}% ($${(vault.idleLiquidityUsd / 1_000_000).toFixed(2)}M), absorbing the modeled ${scenario.shock.whaleRedemptionPct}% outflow wave.`,
      metricLabel: "Liquidity Gap",
      metricValue:
        scenario.result.liquidityGapUsd > 0
          ? `-$${(scenario.result.liquidityGapUsd / 1_000_000).toFixed(2)}M`
          : "$0.00M",
      recommendedAction:
        metrics.instantLiquidityPct < guardrails.minInstantLiquidityPct
          ? `Rotate liquidity into idle ${vault.asset} buffer until instant liquidity exceeds ${(guardrails.minInstantLiquidityPct + 1.5).toFixed(1)}%.`
          : "Maintain idle buffer and monitor 24h DEX exit depth.",
      createdAt: timestamp,
    },
    {
      id: `alert-${vault.id}-dep-${timestamp.slice(11, 19).replaceAll(":", "")}`,
      vaultId: vault.id,
      agent: "Governance & Depeg Sentinel",
      severity: depegSeverity,
      title: topBadDebtMarket && topBadDebtMarket.badDebtUsd > 0
        ? `${topBadDebtMarket.label} Tail-Risk Insolvent Under Shock`
        : "No Depeg-Induced Bad Debt Detected",
      finding:
        depegMarket && topBadDebtMarket && topBadDebtMarket.badDebtUsd > 0
          ? `${stressedMarkets.length} isolated market(s) stressed. ${depegMarket.label} (LLTV ${depegMarket.lltvPct}%, util ${depegMarket.utilizationPct}%) projects $${(topBadDebtMarket.badDebtUsd / 1_000_000).toFixed(2)}M bad debt (${scenario.result.badDebtBps} bps) when oracle freeze & -${scenario.shock.collateralDepegPct}% depeg stack.`
          : `All isolated markets remain over-collateralized under the active stress parameters.`,
      metricLabel: "Projected Bad Debt",
      metricValue: `$${(scenario.result.totalBadDebtUsd / 1_000_000).toFixed(2)}M (${scenario.result.badDebtBps} bps)`,
      recommendedAction:
        depegMarket && scenario.result.totalBadDebtUsd > 0
          ? `Trigger SENTINEL_FAST_PATH: revokeCapEmergency(${depegMarket.id}) and unwind borrowed exposure to $0.`
          : "Continue monitoring oracle heartbeats and Chainlink/RedStone deviation bounds.",
      createdAt: timestamp,
    },
    {
      id: `alert-${vault.id}-yld-${timestamp.slice(11, 19).replaceAll(":", "")}`,
      vaultId: vault.id,
      agent: "Yield-Risk Allocator",
      severity: yieldSeverity,
      title: "Risk-Adjusted Yield Reallocation Opportunity",
      finding: `Current gross APY is ${metrics.weightedApyPct.toFixed(2)}% (net LP ${metrics.netLenderApyPct.toFixed(2)}%). Concentrating excess depeg risk in ${depegMarket?.collateral ?? metrics.maxSingleCollateralLabel} yields negative expected value under a 1-in-50 tail event.`,
      metricLabel: "Gross / Net APY",
      metricValue: `${metrics.weightedApyPct.toFixed(2)}% / ${metrics.netLenderApyPct.toFixed(2)}%`,
      recommendedAction: `Re-weight capital into low-beta ${vault.asset === "USDC" ? "RWA USTB T-Bills" : "sETH / wstETH low-risk buffer"} via CURATOR_TIMELOCK_PATH cap adjustment.`,
      createdAt: timestamp,
    },
  ];
}

export function synthesizeProposalsForVault(input: {
  vault: CuratedVault;
  scenario: StressScenarioRecord;
  guardrails: VaultGuardrailConfig;
  nextProposalId: (index: number) => string;
  timestamp?: string;
}): RebalanceProposal[] {
  const { vault, scenario, guardrails } = input;
  const timestamp = input.timestamp ?? new Date().toISOString();
  const baseInputs = toVaultMarketInputs(vault.markets);
  const totalAssets =
    vault.markets.reduce((sum, m) => sum + m.allocatedUsd, 0) + vault.idleLiquidityUsd;
  const baseApy = computeWeightedApy(baseInputs, vault.idleLiquidityUsd);
  const baseIdlePct = totalAssets > 0 ? (vault.idleLiquidityUsd / totalAssets) * 100 : 0;

  // Identify depeg-sensitive market(s) and safest sanctuary market
  const depegMarkets = vault.markets.filter((m) => m.collateralDepegSensitive && m.allocatedUsd > 0);
  const riskyMarket =
    depegMarkets.sort((a, b) => b.allocatedUsd - a.allocatedUsd)[0] ??
    [...vault.markets].sort((a, b) => b.lltvPct - a.lltvPct)[0]!;

  const safeMarket =
    vault.markets.find(
      (m) =>
        m.id !== riskyMarket.id &&
        (m.collateral.toUpperCase().includes("USTB") ||
          m.collateral.toUpperCase().includes("SETH"))
    ) ??
    vault.markets.find((m) => m.id !== riskyMarket.id && !m.collateralDepegSensitive) ??
    vault.markets[0]!;

  // --- Proposal 1: SENTINEL_FAST_PATH (Revoke depeg market cap to 0, reallocate to idle + safe market) ---
  const targetIdleFloorUsd = Math.ceil(
    totalAssets * ((guardrails.minInstantLiquidityPct + 1.6) / 100)
  );
  const idleDeficitUsd = Math.max(0, targetIdleFloorUsd - vault.idleLiquidityUsd);
  const evacuatedUsd = riskyMarket.allocatedUsd;
  const maxSafeAllowedUsd = Math.floor(
    totalAssets * ((guardrails.maxSingleCollateralPct - 3.8) / 100)
  );
  const safeRoomUsd = Math.max(0, maxSafeAllowedUsd - safeMarket.allocatedUsd);

  const toIdleFirst = Math.min(evacuatedUsd, idleDeficitUsd);
  const remainingAfterIdle = Math.max(0, evacuatedUsd - toIdleFirst);
  const toSafeMarket = Math.min(remainingAfterIdle, safeRoomUsd);
  const toIdleFinal = toIdleFirst + (remainingAfterIdle - toSafeMarket);

  const sentinelIdleAfter = roundUsd(vault.idleLiquidityUsd + toIdleFinal);
  const sentinelMarketInputs: VaultMarketInput[] = baseInputs.map((m) => {
    if (m.id === riskyMarket.id) {
      return {
        ...m,
        allocatedUsd: 0,
        borrowUsd: 0,
        supplyCapUsd: 0,
      };
    }
    if (m.id === safeMarket.id && toSafeMarket > 0) {
      const nextAllocated = roundUsd(m.allocatedUsd + toSafeMarket);
      const nextBorrowRatio = m.allocatedUsd > 0 ? m.borrowUsd / m.allocatedUsd : 0.7;
      return {
        ...m,
        allocatedUsd: nextAllocated,
        borrowUsd: roundUsd(Math.min(nextAllocated * 0.85, nextAllocated * nextBorrowRatio)),
        supplyCapUsd: Math.max(m.supplyCapUsd, Math.ceil(nextAllocated * 1.12)),
      };
    }
    return { ...m };
  });

  const sentinelSim = simulateMarketContagion(
    sentinelMarketInputs,
    sentinelIdleAfter,
    vault.totalShares,
    scenario.shock
  );
  const sentinelCheck = validateVaultGuardrails(
    sentinelMarketInputs,
    sentinelIdleAfter,
    sentinelSim.badDebtBps,
    guardrails
  );
  const sentinelApy = computeWeightedApy(sentinelMarketInputs, sentinelIdleAfter);

  const sentinelAllocations: MarketAllocationDelta[] = vault.markets.map((m) => {
    const next = sentinelMarketInputs.find((x) => x.id === m.id)!;
    return {
      marketId: m.id,
      label: m.label,
      collateral: m.collateral,
      currentAllocatedUsd: m.allocatedUsd,
      proposedAllocatedUsd: next.allocatedUsd,
      currentSupplyCapUsd: m.supplyCapUsd,
      proposedSupplyCapUsd: next.supplyCapUsd,
      deltaUsd: roundUsd(next.allocatedUsd - m.allocatedUsd),
    };
  });

  const sentinelProposal: RebalanceProposal = {
    id: input.nextProposalId(0),
    vaultId: vault.id,
    scenarioId: scenario.id,
    title: `Emergency Cap Revoke: Unwind ${riskyMarket.collateral} → ${vault.asset} Buffer & ${safeMarket.collateral}`,
    agentSource: "Governance & Depeg Sentinel",
    rolePath: "SENTINEL_FAST_PATH",
    status: sentinelCheck.passed ? "PROPOSED" : "BLOCKED",
    rationale: [
      `Detected ${riskyMarket.label} driving $${(scenario.result.totalBadDebtUsd / 1_000_000).toFixed(2)}M (${scenario.result.badDebtBps} bps) projected bad debt under "${scenario.name}".`,
      `Sentinel role immediately invokes revokeCapEmergency(${riskyMarket.id}) cutting supplyCap from $${(riskyMarket.supplyCapUsd / 1_000_000).toFixed(2)}M to $0.00.`,
      `Reallocates $${(toIdleFinal / 1_000_000).toFixed(2)}M to idle ${vault.asset} buffer (lifting instant liquidity ${baseIdlePct.toFixed(1)}% → ${((sentinelIdleAfter / totalAssets) * 100).toFixed(1)}%) and $${(toSafeMarket / 1_000_000).toFixed(2)}M into ${safeMarket.label}.`,
      `Signs EIP-712 Explainable Risk Proof Card for LP transparency and distributor compliance.`,
    ],
    allocations: sentinelAllocations,
    idleLiquidityBeforeUsd: vault.idleLiquidityUsd,
    idleLiquidityAfterUsd: sentinelIdleAfter,
    badDebtBeforeUsd: scenario.result.totalBadDebtUsd,
    badDebtAfterUsd: sentinelSim.totalBadDebtUsd,
    badDebtBeforeBps: scenario.result.badDebtBps,
    badDebtAfterBps: sentinelSim.badDebtBps,
    instantLiquidityPctBefore: Number(baseIdlePct.toFixed(2)),
    instantLiquidityPctAfter: Number(((sentinelIdleAfter / totalAssets) * 100).toFixed(2)),
    apyDeltaPct: Number((sentinelApy - baseApy).toFixed(2)),
    guardrailCheck: sentinelCheck,
    encodedCalls: [],
    createdAt: timestamp,
  };

  // --- Proposal 2: CURATOR_TIMELOCK_PATH (Raise Safe Sanctuary Cap via Timelock + Moderate Expansion) ---
  const proposedSafeCapUsd = roundUsd(
    Math.min(
      Math.floor(totalAssets * (guardrails.maxSingleCollateralPct / 100)),
      Math.max(safeMarket.supplyCapUsd + 2_000_000, safeMarket.allocatedUsd + 8_000_000)
    )
  );
  const timelockMarketInputs: VaultMarketInput[] = baseInputs.map((m) => {
    if (m.id === safeMarket.id) {
      return {
        ...m,
        supplyCapUsd: proposedSafeCapUsd,
      };
    }
    return { ...m };
  });

  const timelockCheck = validateVaultGuardrails(
    timelockMarketInputs,
    vault.idleLiquidityUsd,
    scenario.result.badDebtBps,
    guardrails
  );

  const timelockAllocations: MarketAllocationDelta[] = vault.markets.map((m) => {
    const next = timelockMarketInputs.find((x) => x.id === m.id)!;
    return {
      marketId: m.id,
      label: m.label,
      collateral: m.collateral,
      currentAllocatedUsd: m.allocatedUsd,
      proposedAllocatedUsd: next.allocatedUsd,
      currentSupplyCapUsd: m.supplyCapUsd,
      proposedSupplyCapUsd: next.supplyCapUsd,
      deltaUsd: roundUsd(next.allocatedUsd - m.allocatedUsd),
    };
  });

  const timelockProposal: RebalanceProposal = {
    id: input.nextProposalId(1),
    vaultId: vault.id,
    scenarioId: scenario.id,
    title: `Timelocked Cap Increase: Expand ${safeMarket.collateral} Sanctuary Cap to $${(proposedSafeCapUsd / 1_000_000).toFixed(1)}M`,
    agentSource: "Yield-Risk Allocator",
    rolePath: "CURATOR_TIMELOCK_PATH",
    status: "PROPOSED",
    rationale: [
      `Cap increases are privileged governance actions routed through Curator role with a ${vault.timelockSeconds / 3600}h Timelock delay so LPs can inspect and exit before execution.`,
      `Raises ${safeMarket.label} supplyCap from $${(safeMarket.supplyCapUsd / 1_000_000).toFixed(2)}M to $${(proposedSafeCapUsd / 1_000_000).toFixed(2)}M so future rotations remain under the ${guardrails.maxSingleCollateralPct}% single-collateral ceiling.`,
      `No instant reallocation occurs until timelock matures and acceptCap(${safeMarket.id}) is finalized on-chain.`,
    ],
    allocations: timelockAllocations,
    idleLiquidityBeforeUsd: vault.idleLiquidityUsd,
    idleLiquidityAfterUsd: vault.idleLiquidityUsd,
    badDebtBeforeUsd: scenario.result.totalBadDebtUsd,
    badDebtAfterUsd: scenario.result.totalBadDebtUsd,
    badDebtBeforeBps: scenario.result.badDebtBps,
    badDebtAfterBps: scenario.result.badDebtBps,
    instantLiquidityPctBefore: Number(baseIdlePct.toFixed(2)),
    instantLiquidityPctAfter: Number(baseIdlePct.toFixed(2)),
    apyDeltaPct: 0,
    guardrailCheck: timelockCheck,
    encodedCalls: [],
    createdAt: timestamp,
  };

  return [sentinelProposal, timelockProposal];
}

export function buildCustomProposal(input: {
  id: string;
  vault: CuratedVault;
  scenario: StressScenarioRecord;
  guardrails: VaultGuardrailConfig;
  title: string;
  targetMarketId: string;
  targetAllocationPct: number;
  rolePath?: RebalanceProposal["rolePath"];
  timestamp?: string;
}): RebalanceProposal {
  const { vault, scenario, guardrails } = input;
  const timestamp = input.timestamp ?? new Date().toISOString();
  const baseInputs = toVaultMarketInputs(vault.markets);
  const totalAssets =
    vault.markets.reduce((sum, m) => sum + m.allocatedUsd, 0) + vault.idleLiquidityUsd;
  const targetMarket =
    vault.markets.find((m) => m.id === input.targetMarketId) ?? vault.markets[0]!;

  const targetUsd = roundUsd(totalAssets * (input.targetAllocationPct / 100));
  const deltaUsd = roundUsd(targetUsd - targetMarket.allocatedUsd);

  // Pull delta proportionally from idle buffer first, then other markets
  let remainingToFund = Math.max(0, deltaUsd);
  let nextIdleUsd = vault.idleLiquidityUsd;
  if (remainingToFund > 0) {
    const fromIdle = Math.min(nextIdleUsd, remainingToFund);
    nextIdleUsd = roundUsd(nextIdleUsd - fromIdle);
    remainingToFund = roundUsd(remainingToFund - fromIdle);
  } else if (deltaUsd < 0) {
    nextIdleUsd = roundUsd(nextIdleUsd + Math.abs(deltaUsd));
  }

  const otherAllocated = vault.markets
    .filter((m) => m.id !== targetMarket.id)
    .reduce((sum, m) => sum + m.allocatedUsd, 0);

  const nextInputs: VaultMarketInput[] = baseInputs.map((m) => {
    if (m.id === targetMarket.id) {
      const ratio = m.allocatedUsd > 0 ? m.borrowUsd / m.allocatedUsd : 0.88;
      return {
        ...m,
        allocatedUsd: targetUsd,
        borrowUsd: roundUsd(Math.min(targetUsd * 0.96, targetUsd * ratio)),
        supplyCapUsd: Math.max(m.supplyCapUsd, Math.ceil(targetUsd)),
      };
    }
    if (remainingToFund > 0 && otherAllocated > 0) {
      const share = m.allocatedUsd / otherAllocated;
      const reduction = Math.min(m.allocatedUsd, remainingToFund * share);
      const nextAllocated = roundUsd(Math.max(0, m.allocatedUsd - reduction));
      const ratio = m.allocatedUsd > 0 ? m.borrowUsd / m.allocatedUsd : 0.75;
      return {
        ...m,
        allocatedUsd: nextAllocated,
        borrowUsd: roundUsd(Math.min(nextAllocated, nextAllocated * ratio)),
      };
    }
    return { ...m };
  });

  const sim = simulateMarketContagion(
    nextInputs,
    nextIdleUsd,
    vault.totalShares,
    scenario.shock
  );
  const check = validateVaultGuardrails(
    nextInputs,
    nextIdleUsd,
    sim.badDebtBps,
    guardrails
  );

  const baseApy = computeWeightedApy(baseInputs, vault.idleLiquidityUsd);
  const nextApy = computeWeightedApy(nextInputs, nextIdleUsd);
  const baseIdlePct = totalAssets > 0 ? (vault.idleLiquidityUsd / totalAssets) * 100 : 0;
  const nextIdlePct = totalAssets > 0 ? (nextIdleUsd / totalAssets) * 100 : 0;

  const allocations: MarketAllocationDelta[] = vault.markets.map((m) => {
    const next = nextInputs.find((x) => x.id === m.id)!;
    return {
      marketId: m.id,
      label: m.label,
      collateral: m.collateral,
      currentAllocatedUsd: m.allocatedUsd,
      proposedAllocatedUsd: next.allocatedUsd,
      currentSupplyCapUsd: m.supplyCapUsd,
      proposedSupplyCapUsd: next.supplyCapUsd,
      deltaUsd: roundUsd(next.allocatedUsd - m.allocatedUsd),
    };
  });

  return {
    id: input.id,
    vaultId: vault.id,
    scenarioId: scenario.id,
    title: input.title,
    agentSource: "Manual Operator",
    rolePath: input.rolePath ?? "CURATOR_TIMELOCK_PATH",
    status: check.passed ? "PROPOSED" : "BLOCKED",
    rationale: [
      `Operator requested ${input.targetAllocationPct.toFixed(1)}% target allocation ($${(targetUsd / 1_000_000).toFixed(2)}M) in ${targetMarket.label}.`,
      check.passed
        ? `Deterministic Guardrail Engine PASSED all institutional caps and liquidity floors.`
        : `Deterministic Guardrail Engine BLOCKED proposal: ${check.violations.join(" ")}`,
    ],
    allocations,
    idleLiquidityBeforeUsd: vault.idleLiquidityUsd,
    idleLiquidityAfterUsd: nextIdleUsd,
    badDebtBeforeUsd: scenario.result.totalBadDebtUsd,
    badDebtAfterUsd: sim.totalBadDebtUsd,
    badDebtBeforeBps: scenario.result.badDebtBps,
    badDebtAfterBps: sim.badDebtBps,
    instantLiquidityPctBefore: Number(baseIdlePct.toFixed(2)),
    instantLiquidityPctAfter: Number(nextIdlePct.toFixed(2)),
    apyDeltaPct: Number((nextApy - baseApy).toFixed(2)),
    guardrailCheck: check,
    encodedCalls: [],
    createdAt: timestamp,
  };
}
