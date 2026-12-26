export interface VaultMarketInput {
  id: string;
  label: string;
  protocol: string;
  collateral: string;
  allocatedUsd: number;
  borrowUsd: number;
  supplyCapUsd: number;
  lltvPct: number;
  dexLiquidityUsd: number;
  apyPct: number;
  oracleHealthy: boolean;
  collateralDepegSensitive: boolean;
}

export interface ContagionShockInput {
  collateralDepegPct: number; // e.g., 25 means -25% drop
  ethCrashPct: number; // e.g., 30 means -30% drop
  dexLiquidityDropPct: number; // e.g., 65 means 65% liquidity disappears
  oracleFreeze: boolean;
  whaleRedemptionPct: number; // e.g., 20 means 20% of vault seeks instant exit
}

export interface MarketContagionResult {
  marketId: string;
  label: string;
  collateralValueAfterUsd: number;
  liquidationSlippagePct: number;
  badDebtUsd: number;
  recoverableUsd: number;
  stressed: boolean;
}

export interface VaultContagionSummary {
  totalAssetsBeforeUsd: number;
  totalAssetsAfterUsd: number;
  totalBadDebtUsd: number;
  badDebtBps: number;
  sharePriceBefore: number;
  sharePriceAfter: number;
  instantLiquidityBeforeUsd: number;
  redemptionDemandUsd: number;
  liquidityGapUsd: number;
  withdrawalQueueFrozen: boolean;
  markets: MarketContagionResult[];
}

export interface VaultGuardrailConfig {
  maxSingleCollateralPct: number;
  minInstantLiquidityPct: number;
  maxProjectedBadDebtBps: number;
}

export interface VaultGuardrailCheck {
  passed: boolean;
  violations: string[];
  maxCollateralObservedPct: number;
  maxCollateralLabel: string;
  instantLiquidityPct: number;
  projectedBadDebtBps: number;
}

export function convertToShares(
  assets: number,
  totalAssets: number,
  totalShares: number
): number {
  if (totalAssets <= 0 || totalShares <= 0) return assets;
  return (assets * totalShares) / totalAssets;
}

export function convertToAssets(
  shares: number,
  totalAssets: number,
  totalShares: number
): number {
  if (totalAssets <= 0 || totalShares <= 0) return shares;
  return (shares * totalAssets) / totalShares;
}

export function simulateMarketContagion(
  markets: VaultMarketInput[],
  idleLiquidityUsd: number,
  totalShares: number,
  shock: ContagionShockInput
): VaultContagionSummary {
  const totalAllocated = markets.reduce((sum, m) => sum + m.allocatedUsd, 0);
  const totalAssetsBeforeUsd = totalAllocated + idleLiquidityUsd;
  const sharePriceBefore = totalShares > 0 ? totalAssetsBeforeUsd / totalShares : 1;

  const liquidityMultiplier = Math.max(0.08, 1 - shock.dexLiquidityDropPct / 100);
  const marketResults: MarketContagionResult[] = [];
  let totalBadDebtUsd = 0;

  for (const m of markets) {
    const impliedCollateralUsd = m.lltvPct > 0 ? m.borrowUsd / (m.lltvPct / 100) : m.allocatedUsd;
    const effectiveShockPct = m.collateralDepegSensitive
      ? shock.collateralDepegPct
      : shock.ethCrashPct * (m.collateral.toUpperCase().includes("BILL") ? 0.02 : 0.45);
    const oraclePenaltyPct = shock.oracleFreeze && m.collateralDepegSensitive ? 9 : 0;
    const totalPriceDropPct = Math.min(92, effectiveShockPct + oraclePenaltyPct);

    const effectiveDexDepth = Math.max(100_000, m.dexLiquidityUsd * liquidityMultiplier);
    const sellPressureRatio = m.borrowUsd / effectiveDexDepth;
    const liquidationSlippagePct = Math.min(
      38,
      Number((Math.max(0, sellPressureRatio - 0.15) * 14).toFixed(2))
    );

    const collateralValueAfterUsd = Math.max(
      0,
      impliedCollateralUsd * (1 - totalPriceDropPct / 100)
    );
    const netLiquidationProceeds =
      collateralValueAfterUsd * (1 - liquidationSlippagePct / 100);

    const shortfall =
      m.borrowUsd > 0 ? Math.max(0, m.borrowUsd - netLiquidationProceeds) : 0;
    const badDebtUsd = Math.min(m.allocatedUsd, Number(shortfall.toFixed(2)));
    const recoverableUsd = Math.max(0, Number((m.allocatedUsd - badDebtUsd).toFixed(2)));

    totalBadDebtUsd += badDebtUsd;
    marketResults.push({
      marketId: m.id,
      label: m.label,
      collateralValueAfterUsd: Number(collateralValueAfterUsd.toFixed(2)),
      liquidationSlippagePct,
      badDebtUsd,
      recoverableUsd,
      stressed: badDebtUsd > 1_000 || liquidationSlippagePct > 8,
    });
  }

  const totalAssetsAfterUsd = Math.max(0, Number((totalAssetsBeforeUsd - totalBadDebtUsd).toFixed(2)));
  const badDebtBps =
    totalAssetsBeforeUsd > 0
      ? Math.round((totalBadDebtUsd / totalAssetsBeforeUsd) * 10_000)
      : 0;
  const sharePriceAfter = totalShares > 0 ? totalAssetsAfterUsd / totalShares : 1;

  const redemptionDemandUsd = Number(
    (totalAssetsBeforeUsd * (shock.whaleRedemptionPct / 100)).toFixed(2)
  );
  const liquidableUnutilized = markets.reduce(
    (sum, m) => sum + Math.max(0, m.allocatedUsd - m.borrowUsd) * (m.collateralDepegSensitive && shock.collateralDepegPct >= 20 ? 0.25 : 0.7),
    0
  );
  const instantLiquidityAvailable = idleLiquidityUsd + liquidableUnutilized;
  const liquidityGapUsd = Math.max(
    0,
    Number((redemptionDemandUsd - instantLiquidityAvailable).toFixed(2))
  );

  return {
    totalAssetsBeforeUsd: Number(totalAssetsBeforeUsd.toFixed(2)),
    totalAssetsAfterUsd,
    totalBadDebtUsd: Number(totalBadDebtUsd.toFixed(2)),
    badDebtBps,
    sharePriceBefore: Number(sharePriceBefore.toFixed(6)),
    sharePriceAfter: Number(sharePriceAfter.toFixed(6)),
    instantLiquidityBeforeUsd: Number(idleLiquidityUsd.toFixed(2)),
    redemptionDemandUsd,
    liquidityGapUsd,
    withdrawalQueueFrozen: liquidityGapUsd > 0,
    markets: marketResults,
  };
}

export function validateVaultGuardrails(
  markets: VaultMarketInput[],
  idleLiquidityUsd: number,
  projectedBadDebtBps: number,
  guardrails: VaultGuardrailConfig
): VaultGuardrailCheck {
  const totalAssets = markets.reduce((sum, m) => sum + m.allocatedUsd, 0) + idleLiquidityUsd;
  const violations: string[] = [];

  const byCollateral = new Map<string, number>();
  for (const m of markets) {
    byCollateral.set(m.collateral, (byCollateral.get(m.collateral) ?? 0) + m.allocatedUsd);
  }

  let maxCollateralObservedPct = 0;
  let maxCollateralLabel = "None";
  for (const [col, amount] of byCollateral.entries()) {
    const pct = totalAssets > 0 ? (amount / totalAssets) * 100 : 0;
    if (pct > maxCollateralObservedPct) {
      maxCollateralObservedPct = pct;
      maxCollateralLabel = col;
    }
  }

  if (maxCollateralObservedPct > guardrails.maxSingleCollateralPct) {
    violations.push(
      `Collateral ${maxCollateralLabel} exposure ${maxCollateralObservedPct.toFixed(1)}% exceeds cap ${guardrails.maxSingleCollateralPct}%.`
    );
  }

  const instantLiquidityPct = totalAssets > 0 ? (idleLiquidityUsd / totalAssets) * 100 : 0;
  if (instantLiquidityPct < guardrails.minInstantLiquidityPct) {
    violations.push(
      `Instant liquidity ${instantLiquidityPct.toFixed(1)}% is below minimum ${guardrails.minInstantLiquidityPct}%.`
    );
  }

  if (projectedBadDebtBps > guardrails.maxProjectedBadDebtBps) {
    violations.push(
      `Projected bad debt ${projectedBadDebtBps} bps exceeds ceiling ${guardrails.maxProjectedBadDebtBps} bps.`
    );
  }

  return {
    passed: violations.length === 0,
    violations,
    maxCollateralObservedPct: Number(maxCollateralObservedPct.toFixed(2)),
    maxCollateralLabel,
    instantLiquidityPct: Number(instantLiquidityPct.toFixed(2)),
    projectedBadDebtBps,
  };
}
