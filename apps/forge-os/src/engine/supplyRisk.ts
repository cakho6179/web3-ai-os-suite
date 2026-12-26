import type {
  BomItem,
  BomRevision,
  CbamQuarter,
  CountryCode,
  DestinationMarket,
  Supplier,
  SupplyRiskAssessment,
} from "../types/domain.js";
import { calculateLandedCost, round2 } from "./landedCost.js";

const CORRIDOR_RISK_TABLE: Record<CountryCode, Record<DestinationMarket, number>> = {
  VN: { EU: 22, US: 34 },
  CN: { EU: 72, US: 88 },
  TW: { EU: 56, US: 58 },
  DE: { EU: 10, US: 20 },
  KR: { EU: 24, US: 28 },
  JP: { EU: 20, US: 22 },
  US: { EU: 24, US: 8 },
};

function classifyRiskBand(score: number): "low" | "moderate" | "high" | "critical" {
  if (score >= 70) return "critical";
  if (score >= 50) return "high";
  if (score >= 30) return "moderate";
  return "low";
}

function clamp(value: number, min = 0, max = 100): number {
  return Math.max(min, Math.min(max, value));
}

function scoreDefectPpm(defectPpm: number): number {
  return defectPpm >= 1000 ? 6 : defectPpm >= 500 ? 4 : defectPpm >= 250 ? 2 : 0;
}

export function scoreBomItemRisk(
  item: BomItem,
  supplier: Supplier | undefined,
  options: {
    destination: DestinationMarket;
    quarter: CbamQuarter;
    eurToUsdRate: number;
    allSuppliers: readonly Supplier[];
  }
): SupplyRiskAssessment {
  const supplierName = supplier?.name ?? item.supplierId;
  const supplierMap = new Map(options.allSuppliers.map((s) => [s.id, s]));

  // 1. Single-source dependency (0–28 pts)
  const singleSourceFlag = item.sourceCount <= 1;
  const singleSourcePoints = singleSourceFlag ? 28 : item.sourceCount === 2 ? 12 : 4;

  // 2. Lead-time bottleneck (0–24 pts)
  const leadTimeBottleneckFlag = item.leadTimeDays >= 45;
  const leadTimePoints =
    item.leadTimeDays >= 60 ? 24 : item.leadTimeDays >= 45 ? 18 : item.leadTimeDays >= 28 ? 10 : 4;

  // 3. Geopolitical corridor exposure (0–22 pts)
  const corridorFactor = CORRIDOR_RISK_TABLE[item.countryOfOrigin][options.destination];
  const corridorPoints = Math.round((corridorFactor / 100) * 22);

  // 4. Tariff exposure (0–14 pts)
  const tariffExposureFlag = item.tariffRatePct >= 10;
  const tariffPoints =
    item.tariffRatePct >= 20 ? 14 : item.tariffRatePct >= 10 ? 10 : item.tariffRatePct >= 4 ? 5 : 1;

  // 5. Supplier quality reliability (0–6 pts)
  const defectPpm = supplier?.defectRatePpm ?? 400;
  const qualityPoints = scoreDefectPpm(defectPpm);

  // 6. CBAM primary data gap (0–6 pts)
  const cbamGap = item.cbamCovered && item.cbamActualFactorTco2ePerTonne <= 0;
  const cbamDataGapPoints = cbamGap ? 6 : 0;

  const riskScore = clamp(
    singleSourcePoints +
      leadTimePoints +
      corridorPoints +
      tariffPoints +
      qualityPoints +
      cbamDataGapPoints
  );

  const flags: string[] = [];
  if (singleSourceFlag) flags.push("Single-Source");
  if (leadTimeBottleneckFlag) flags.push(`Lead Bottleneck (${item.leadTimeDays}d)`);
  if (tariffExposureFlag) flags.push(`High Tariff (${item.tariffRatePct}%)`);
  if (corridorFactor >= 55) flags.push(`Corridor ${item.countryOfOrigin}→${options.destination}`);
  if (cbamGap) flags.push("CBAM Default Penalty Risk");

  const currentCbam = calculateLandedCost({
    fobUnitUsd: item.unitCostUsd,
    freightUsd: item.freightUsd,
    dutyRatePct: item.tariffRatePct,
    cbamCovered: item.cbamCovered,
    weightKg: item.weightKg,
    cbamEmissionsTco2ePerTonne:
      item.cbamActualFactorTco2ePerTonne > 0
        ? item.cbamActualFactorTco2ePerTonne
        : item.cbamDefaultFactorTco2ePerTonne,
    quarter: options.quarter,
    eurToUsdRate: options.eurToUsdRate,
    destination: options.destination,
  }).cbamEur;

  const alternates = item.alternates.map((alt) => {
    const altSupplier = supplierMap.get(alt.supplierId);
    const altCbam = calculateLandedCost({
      fobUnitUsd: alt.unitCostUsd,
      freightUsd: alt.freightUsd,
      dutyRatePct: alt.tariffRatePct,
      cbamCovered: alt.cbamCovered,
      weightKg: alt.weightKg,
      cbamEmissionsTco2ePerTonne:
        alt.cbamActualFactorTco2ePerTonne > 0
          ? alt.cbamActualFactorTco2ePerTonne
          : alt.cbamDefaultFactorTco2ePerTonne,
      quarter: options.quarter,
      eurToUsdRate: options.eurToUsdRate,
      destination: options.destination,
    }).cbamEur;

    const altCorridor = CORRIDOR_RISK_TABLE[alt.country][options.destination];
    const simulatedAltScore = clamp(
      12 + // dual-source credit once alternate qualified & activated
        (alt.leadTimeDays >= 60 ? 24 : alt.leadTimeDays >= 45 ? 18 : alt.leadTimeDays >= 28 ? 10 : 4) +
        Math.round((altCorridor / 100) * 22) +
        (alt.tariffRatePct >= 20 ? 14 : alt.tariffRatePct >= 10 ? 10 : alt.tariffRatePct >= 4 ? 5 : 1) +
        scoreDefectPpm(altSupplier?.defectRatePpm ?? 400) +
        (alt.cbamCovered && alt.cbamActualFactorTco2ePerTonne <= 0 ? 6 : 0)
    );

    return {
      alternate: alt,
      supplierName: altSupplier?.name ?? alt.supplierId,
      costDeltaUsd: round2(alt.unitCostUsd - item.unitCostUsd),
      leadTimeDeltaDays: alt.leadTimeDays - item.leadTimeDays,
      tariffDeltaPct: round2(alt.tariffRatePct - item.tariffRatePct),
      cbamDeltaEur: round2(altCbam - currentCbam),
      estimatedRiskReduction: Math.max(0, riskScore - simulatedAltScore),
    };
  });

  return {
    itemId: item.id,
    partNumber: item.partNumber,
    name: item.name,
    supplierId: item.supplierId,
    supplierName,
    country: item.countryOfOrigin,
    hsCode: item.hsCode,
    riskScore,
    band: classifyRiskBand(riskScore),
    singleSourceFlag,
    leadTimeBottleneckFlag,
    tariffExposureFlag,
    corridorFactor,
    flags,
    breakdown: {
      singleSourcePoints,
      leadTimePoints,
      corridorPoints,
      tariffPoints,
      qualityPoints,
      cbamDataGapPoints,
    },
    alternates,
  };
}

export function buildRiskRadar(
  revision: BomRevision,
  suppliers: readonly Supplier[],
  options: {
    destination: DestinationMarket;
    quarter: CbamQuarter;
    eurToUsdRate: number;
  }
): SupplyRiskAssessment[] {
  const supplierMap = new Map(suppliers.map((s) => [s.id, s]));
  // Evaluate all leaf components (where supply disruption originates)
  const parentIds = new Set(revision.items.map((item) => item.parentId).filter(Boolean));
  const leaves = revision.items.filter((item) => !parentIds.has(item.id));

  return leaves
    .map((item) =>
      scoreBomItemRisk(item, supplierMap.get(item.supplierId), {
        ...options,
        allSuppliers: suppliers,
      })
    )
    .sort((a, b) => b.riskScore - a.riskScore);
}

/**
 * Performs a deterministic 1-click swap of a BOM item to one of its qualified alternates.
 * The displaced primary part is preserved as an alternate so the user can reverse or dual-source.
 */
export function applyAlternateSwap(
  revision: BomRevision,
  itemId: string,
  alternatePartNumber: string
): { updatedItem: BomItem; previousPartNumber: string; swappedToPartNumber: string } {
  const idx = revision.items.findIndex((i) => i.id === itemId);
  if (idx === -1) {
    throw new Error(`BOM item not found: ${itemId}`);
  }
  const current = revision.items[idx]!;
  const altIdx = current.alternates.findIndex((a) => a.partNumber === alternatePartNumber);
  if (altIdx === -1) {
    throw new Error(`Alternate part ${alternatePartNumber} not found on ${current.partNumber}`);
  }
  const chosen = current.alternates[altIdx]!;

  const demotedPrimary = {
    partNumber: current.partNumber,
    name: current.name,
    supplierId: current.supplierId,
    country: current.countryOfOrigin,
    hsCode: current.hsCode,
    unitCostUsd: current.unitCostUsd,
    freightUsd: current.freightUsd,
    leadTimeDays: current.leadTimeDays,
    weightKg: current.weightKg,
    tariffRatePct: current.tariffRatePct,
    carbonKgPerUnit: current.carbonKgPerUnit,
    cbamCovered: current.cbamCovered,
    cbamDefaultFactorTco2ePerTonne: current.cbamDefaultFactorTco2ePerTonne,
    cbamActualFactorTco2ePerTonne: current.cbamActualFactorTco2ePerTonne,
    qualificationStatus: "Qualified" as const,
    qualificationNotes: "Previously active primary part; retained for dual-source fallback.",
  };

  const remainingAlts = current.alternates.filter((_, i) => i !== altIdx);
  const updated: BomItem = {
    ...current,
    partNumber: chosen.partNumber,
    name: chosen.name,
    supplierId: chosen.supplierId,
    countryOfOrigin: chosen.country,
    hsCode: chosen.hsCode,
    unitCostUsd: chosen.unitCostUsd,
    freightUsd: chosen.freightUsd,
    leadTimeDays: chosen.leadTimeDays,
    weightKg: chosen.weightKg,
    tariffRatePct: chosen.tariffRatePct,
    carbonKgPerUnit: chosen.carbonKgPerUnit,
    cbamCovered: chosen.cbamCovered,
    cbamDefaultFactorTco2ePerTonne: chosen.cbamDefaultFactorTco2ePerTonne,
    cbamActualFactorTco2ePerTonne: chosen.cbamActualFactorTco2ePerTonne,
    sourceCount: Math.max(2, current.sourceCount),
    alternates: [demotedPrimary, ...remainingAlts],
  };

  revision.items[idx] = updated;
  return {
    updatedItem: updated,
    previousPartNumber: current.partNumber,
    swappedToPartNumber: chosen.partNumber,
  };
}
