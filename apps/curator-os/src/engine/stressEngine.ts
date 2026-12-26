import {
  simulateMarketContagion,
  validateVaultGuardrails,
  type ContagionShockInput,
  type VaultGuardrailConfig,
} from "@hackathon/web3-core";
import type { CuratedVault, StressScenarioRecord } from "../shared/types.js";
import { toVaultMarketInputs } from "./vaultEngine.js";

export interface StressPreset {
  key: string;
  name: string;
  description: string;
  shock: ContagionShockInput;
}

export const STRESS_PRESETS: StressPreset[] = [
  {
    key: "mild-vol",
    name: "Mild Volatility (-8% Depeg / -25% Liq)",
    description: "Routine basis widening and moderate DEX depth contraction.",
    shock: {
      collateralDepegPct: 8,
      ethCrashPct: 12,
      dexLiquidityDropPct: 25,
      oracleFreeze: false,
      whaleRedemptionPct: 10,
    },
  },
  {
    key: "rate-spike",
    name: "Whale Bank-Run (30% Redemption)",
    description: "Coordinated fintech distributor outflow test with modest slippage.",
    shock: {
      collateralDepegPct: 12,
      ethCrashPct: 15,
      dexLiquidityDropPct: 40,
      oracleFreeze: false,
      whaleRedemptionPct: 30,
    },
  },
  {
    key: "black-swan",
    name: "Black-Swan (PT-USDe / ezETH -25% + Liq -65% + Oracle Freeze)",
    description:
      "Severe correlated synthetic depeg, drained DEX liquidation pools, stale oracle feed, and 25% LP redemption wave.",
    shock: {
      collateralDepegPct: 25,
      ethCrashPct: 30,
      dexLiquidityDropPct: 65,
      oracleFreeze: true,
      whaleRedemptionPct: 25,
    },
  },
];

export const DEFAULT_BLACK_SWAN_SHOCK: ContagionShockInput = {
  collateralDepegPct: 25,
  ethCrashPct: 30,
  dexLiquidityDropPct: 65,
  oracleFreeze: true,
  whaleRedemptionPct: 25,
};

export function runStressScenario(input: {
  id: string;
  vault: CuratedVault;
  scenarioName: string;
  presetKey?: string;
  shock: ContagionShockInput;
  guardrails: VaultGuardrailConfig;
  timestamp?: string;
}): StressScenarioRecord {
  const marketInputs = toVaultMarketInputs(input.vault.markets);
  const result = simulateMarketContagion(
    marketInputs,
    input.vault.idleLiquidityUsd,
    input.vault.totalShares,
    input.shock
  );
  const guardrailCheck = validateVaultGuardrails(
    marketInputs,
    input.vault.idleLiquidityUsd,
    result.badDebtBps,
    input.guardrails
  );

  return {
    id: input.id,
    vaultId: input.vault.id,
    name: input.scenarioName,
    presetKey: input.presetKey,
    shock: input.shock,
    result,
    guardrailCheck,
    createdAt: input.timestamp ?? new Date().toISOString(),
  };
}
