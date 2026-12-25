import {
  CBAM_ETS_PRICE_EUR_PER_TCO2E,
  type CbamQuarter,
  type DestinationMarket,
} from "../types/domain.js";

export interface LandedCostInput {
  fobUnitUsd: number;
  freightUsd: number;
  dutyRatePct: number;
  cbamCovered: boolean;
  weightKg: number;
  cbamEmissionsTco2ePerTonne: number;
  quarter: CbamQuarter;
  eurToUsdRate: number;
  destination: DestinationMarket;
}

export interface LandedCostBreakdown {
  fobUnitUsd: number;
  freightUsd: number;
  dutyUsd: number;
  cbamEur: number;
  cbamUsd: number;
  totalLandedUsd: number;
  etsPriceEurPerTco2e: number;
}

export function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function round4(value: number): number {
  return Math.round((value + Number.EPSILON) * 10000) / 10000;
}

/**
 * Pure deterministic landed-cost calculation:
 *   Landed USD = FOB + Freight + Duty% * FOB + (EU CBAM EUR * eurToUsdRate)
 * CBAM certificate liability applies when destination is EU and part is CBAM-covered.
 */
export function calculateLandedCost(input: LandedCostInput): LandedCostBreakdown {
  const etsPriceEurPerTco2e = CBAM_ETS_PRICE_EUR_PER_TCO2E[input.quarter];
  const dutyUsd = round2(input.fobUnitUsd * (input.dutyRatePct / 100));
  const massTonnes = Math.max(0, input.weightKg) / 1000;
  const cbamEur =
    input.destination === "EU" && input.cbamCovered
      ? round2(massTonnes * Math.max(0, input.cbamEmissionsTco2ePerTonne) * etsPriceEurPerTco2e)
      : 0;
  const cbamUsd = round2(cbamEur * input.eurToUsdRate);
  const totalLandedUsd = round2(input.fobUnitUsd + input.freightUsd + dutyUsd + cbamUsd);

  return {
    fobUnitUsd: round2(input.fobUnitUsd),
    freightUsd: round2(input.freightUsd),
    dutyUsd,
    cbamEur,
    cbamUsd,
    totalLandedUsd,
    etsPriceEurPerTco2e,
  };
}
