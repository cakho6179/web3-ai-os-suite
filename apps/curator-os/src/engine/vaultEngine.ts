import {
  convertToAssets as coreConvertToAssets,
  convertToShares as coreConvertToShares,
  type VaultMarketInput,
} from "@hackathon/web3-core";
import type {
  CuratedVault,
  VaultAccountingMetrics,
  VaultMarket,
} from "../shared/types.js";

export function convertToShares(
  assets: number,
  totalAssets: number,
  totalShares: number
): number {
  return coreConvertToShares(assets, totalAssets, totalShares);
}

export function convertToAssets(
  shares: number,
  totalAssets: number,
  totalShares: number
): number {
  return coreConvertToAssets(shares, totalAssets, totalShares);
}

export function toVaultMarketInputs(markets: VaultMarket[]): VaultMarketInput[] {
  return markets.map((m) => ({
    id: m.id,
    label: m.label,
    protocol: m.protocol,
    collateral: m.collateral,
    allocatedUsd: m.allocatedUsd,
    borrowUsd: m.borrowUsd,
    supplyCapUsd: m.supplyCapUsd,
    lltvPct: m.lltvPct,
    dexLiquidityUsd: m.dexLiquidityUsd,
    apyPct: m.apyPct,
    oracleHealthy: m.oracleHealthy,
    collateralDepegSensitive: m.collateralDepegSensitive,
  }));
}

export function recalculateMarketDerivedFields(
  markets: VaultMarket[],
  idleLiquidityUsd: number
): VaultMarket[] {
  const totalAllocated = markets.reduce((sum, m) => sum + m.allocatedUsd, 0);
  const totalAssets = totalAllocated + idleLiquidityUsd;
  return markets.map((m) => ({
    ...m,
    utilizationPct:
      m.allocatedUsd > 0
        ? Number(((m.borrowUsd / m.allocatedUsd) * 100).toFixed(2))
        : 0,
    allocationPct:
      totalAssets > 0
        ? Number(((m.allocatedUsd / totalAssets) * 100).toFixed(2))
        : 0,
  }));
}

export function computeVaultMetrics(vault: CuratedVault): VaultAccountingMetrics {
  const totalAllocatedUsd = vault.markets.reduce((sum, m) => sum + m.allocatedUsd, 0);
  const totalBorrowedUsd = vault.markets.reduce((sum, m) => sum + m.borrowUsd, 0);
  const totalAssetsUsd = Number((totalAllocatedUsd + vault.idleLiquidityUsd).toFixed(2));
  const instantLiquidityPct =
    totalAssetsUsd > 0
      ? Number(((vault.idleLiquidityUsd / totalAssetsUsd) * 100).toFixed(2))
      : 0;
  const sharePrice =
    vault.totalShares > 0
      ? Number((totalAssetsUsd / vault.totalShares).toFixed(6))
      : 1;
  const utilizationPct =
    totalAllocatedUsd > 0
      ? Number(((totalBorrowedUsd / totalAllocatedUsd) * 100).toFixed(2))
      : 0;

  const weightedApyNumerator = vault.markets.reduce(
    (sum, m) => sum + m.allocatedUsd * m.apyPct,
    0
  );
  const weightedApyPct =
    totalAssetsUsd > 0
      ? Number((weightedApyNumerator / totalAssetsUsd).toFixed(2))
      : 0;

  const grossAnnualYieldUsd = Number(
    (totalAssetsUsd * (weightedApyPct / 100)).toFixed(2)
  );
  const performanceFeeUsd = grossAnnualYieldUsd * (vault.performanceFeePct / 100);
  const managementFeeUsd = totalAssetsUsd * (vault.managementFeePct / 100);
  const totalAnnualFeeUsd = Number((performanceFeeUsd + managementFeeUsd).toFixed(2));

  const netLenderApyPct =
    totalAssetsUsd > 0
      ? Number(
          (((grossAnnualYieldUsd - totalAnnualFeeUsd) / totalAssetsUsd) * 100).toFixed(2)
        )
      : 0;

  const collateralMap = new Map<
    string,
    { allocatedUsd: number; marketCount: number; depegSensitive: boolean }
  >();
  for (const m of vault.markets) {
    const prev = collateralMap.get(m.collateral) ?? {
      allocatedUsd: 0,
      marketCount: 0,
      depegSensitive: false,
    };
    collateralMap.set(m.collateral, {
      allocatedUsd: prev.allocatedUsd + m.allocatedUsd,
      marketCount: prev.marketCount + 1,
      depegSensitive: prev.depegSensitive || m.collateralDepegSensitive,
    });
  }

  const collateralBreakdown = [...collateralMap.entries()]
    .map(([collateral, data]) => ({
      collateral,
      allocatedUsd: Number(data.allocatedUsd.toFixed(2)),
      pctOfVault:
        totalAssetsUsd > 0
          ? Number(((data.allocatedUsd / totalAssetsUsd) * 100).toFixed(2))
          : 0,
      marketCount: data.marketCount,
      depegSensitive: data.depegSensitive,
    }))
    .sort((a, b) => b.allocatedUsd - a.allocatedUsd);

  const topCollateral = collateralBreakdown[0];

  const feeAttribution = vault.feeSplits.map((split) => ({
    ...split,
    annualizedRevenueUsd: Number(
      (totalAnnualFeeUsd * (split.shareOfFeePct / 100)).toFixed(2)
    ),
  }));

  return {
    vaultId: vault.id,
    totalAssetsUsd,
    totalAllocatedUsd: Number(totalAllocatedUsd.toFixed(2)),
    totalBorrowedUsd: Number(totalBorrowedUsd.toFixed(2)),
    idleLiquidityUsd: Number(vault.idleLiquidityUsd.toFixed(2)),
    instantLiquidityPct,
    totalShares: vault.totalShares,
    sharePrice,
    weightedApyPct,
    netLenderApyPct,
    utilizationPct,
    maxSingleCollateralLabel: topCollateral?.collateral ?? "None",
    maxSingleCollateralPct: topCollateral?.pctOfVault ?? 0,
    collateralBreakdown,
    grossAnnualYieldUsd,
    totalAnnualFeeUsd,
    feeAttribution,
  };
}
