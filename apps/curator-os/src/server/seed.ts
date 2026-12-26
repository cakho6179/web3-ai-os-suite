import type { AuditEntry } from "@hackathon/core";
import { AuditChain } from "@hackathon/core";
import { SANDBOX_ACCOUNTS, type VaultGuardrailConfig } from "@hackathon/web3-core";
import {
  generateAgentAlertsForVault,
  synthesizeProposalsForVault,
} from "../engine/curatorAgents.js";
import { signLpRiskProofCard } from "../engine/roleExecutor.js";
import { DEFAULT_BLACK_SWAN_SHOCK, runStressScenario } from "../engine/stressEngine.js";
import { recalculateMarketDerivedFields } from "../engine/vaultEngine.js";
import type {
  CuratedVault,
  CuratorState,
  LpRiskProofCard,
} from "../shared/types.js";

export const DEFAULT_GUARDRAILS: VaultGuardrailConfig = {
  maxSingleCollateralPct: 30,
  minInstantLiquidityPct: 15,
  maxProjectedBadDebtBps: 25,
};

function createSeedVaults(): CuratedVault[] {
  const usdcMarkets = recalculateMarketDerivedFields(
    [
      {
        id: "mkt-morpho-eth-wsteth",
        label: "Morpho Blue · wstETH / USDC",
        protocol: "Morpho Blue",
        chain: "Ethereum",
        collateral: "wstETH",
        allocatedUsd: 11_200_000,
        borrowUsd: 7_600_000,
        supplyCapUsd: 14_000_000,
        lltvPct: 77,
        dexLiquidityUsd: 48_000_000,
        apyPct: 6.8,
        oracleHealthy: true,
        collateralDepegSensitive: false,
        utilizationPct: 0,
        allocationPct: 0,
      },
      {
        id: "mkt-morpho-base-cbbtc",
        label: "Morpho Blue · cbBTC / USDC",
        protocol: "Morpho Blue",
        chain: "Base",
        collateral: "cbBTC",
        allocatedUsd: 9_400_000,
        borrowUsd: 6_350_000,
        supplyCapUsd: 12_000_000,
        lltvPct: 77,
        dexLiquidityUsd: 42_000_000,
        apyPct: 7.4,
        oracleHealthy: true,
        collateralDepegSensitive: false,
        utilizationPct: 0,
        allocationPct: 0,
      },
      {
        id: "mkt-euler-weeth",
        label: "Euler v2 · weETH / USDC",
        protocol: "Euler v2",
        chain: "Ethereum",
        collateral: "weETH",
        allocatedUsd: 7_000_000,
        borrowUsd: 4_760_000,
        supplyCapUsd: 9_000_000,
        lltvPct: 77,
        dexLiquidityUsd: 34_000_000,
        apyPct: 8.1,
        oracleHealthy: true,
        collateralDepegSensitive: false,
        utilizationPct: 0,
        allocationPct: 0,
      },
      {
        id: "mkt-pendle-pt-usde",
        label: "Pendle · PT-USDe / USDC",
        protocol: "Pendle",
        chain: "Ethereum",
        collateral: "PT-USDe",
        allocatedUsd: 12_600_000,
        borrowUsd: 11_718_000,
        supplyCapUsd: 13_500_000,
        lltvPct: 91.5,
        dexLiquidityUsd: 8_400_000,
        apyPct: 15.8,
        oracleHealthy: true,
        collateralDepegSensitive: true,
        utilizationPct: 0,
        allocationPct: 0,
      },
      {
        id: "mkt-rwa-ustb",
        label: "RWA T-Bill · USTB / USDC",
        protocol: "Superstate USTB",
        chain: "Ethereum",
        collateral: "USTB-TBILL",
        allocatedUsd: 4_600_000,
        borrowUsd: 3_450_000,
        supplyCapUsd: 12_000_000,
        lltvPct: 94,
        dexLiquidityUsd: 60_000_000,
        apyPct: 4.9,
        oracleHealthy: true,
        collateralDepegSensitive: false,
        utilizationPct: 0,
        allocationPct: 0,
      },
    ],
    3_400_000
  );

  const ethMarkets = recalculateMarketDerivedFields(
    [
      {
        id: "mkt-eth-ezeth",
        label: "Morpho Blue · ezETH / WETH",
        protocol: "Morpho Blue",
        chain: "Ethereum",
        collateral: "ezETH",
        allocatedUsd: 5_200_000,
        borrowUsd: 4_680_000,
        supplyCapUsd: 6_000_000,
        lltvPct: 91.5,
        dexLiquidityUsd: 4_200_000,
        apyPct: 9.4,
        oracleHealthy: true,
        collateralDepegSensitive: true,
        utilizationPct: 0,
        allocationPct: 0,
      },
      {
        id: "mkt-eth-wsteth",
        label: "Morpho Blue · wstETH / WETH",
        protocol: "Morpho Blue",
        chain: "Ethereum",
        collateral: "wstETH",
        allocatedUsd: 4_900_000,
        borrowUsd: 3_626_000,
        supplyCapUsd: 7_000_000,
        lltvPct: 94.5,
        dexLiquidityUsd: 52_000_000,
        apyPct: 4.2,
        oracleHealthy: true,
        collateralDepegSensitive: false,
        utilizationPct: 0,
        allocationPct: 0,
      },
      {
        id: "mkt-eth-weeth",
        label: "Euler v2 · weETH / WETH",
        protocol: "Euler v2",
        chain: "Ethereum",
        collateral: "weETH",
        allocatedUsd: 4_100_000,
        borrowUsd: 3_034_000,
        supplyCapUsd: 6_000_000,
        lltvPct: 94.5,
        dexLiquidityUsd: 40_000_000,
        apyPct: 5.1,
        oracleHealthy: true,
        collateralDepegSensitive: false,
        utilizationPct: 0,
        allocationPct: 0,
      },
      {
        id: "mkt-eth-seth",
        label: "Low-Risk Buffer · sETH / WETH",
        protocol: "Curator Reserve",
        chain: "Ethereum",
        collateral: "sETH",
        allocatedUsd: 2_200_000,
        borrowUsd: 1_320_000,
        supplyCapUsd: 8_000_000,
        lltvPct: 86,
        dexLiquidityUsd: 36_000_000,
        apyPct: 3.1,
        oracleHealthy: true,
        collateralDepegSensitive: false,
        utilizationPct: 0,
        allocationPct: 0,
      },
    ],
    3_200_000
  );

  return [
    {
      id: "vault-usdc-prime",
      name: "USDC Prime Curated Vault",
      symbol: "cUSDC-PRIME",
      asset: "USDC",
      vaultAddress: "0x4626000000000000000000000000000000004820",
      chain: "Ethereum + Base",
      chainId: 84532,
      strategySummary:
        "Institutional USDC yield vault balancing blue-chip Morpho/Euler collateral, Pendle fixed-rate basis, and RWA T-Bill liquidity.",
      idleLiquidityUsd: 3_400_000,
      totalShares: 46_124_401.91,
      performanceFeePct: 10,
      managementFeePct: 0.5,
      timelockSeconds: 86_400,
      roles: {
        owner: SANDBOX_ACCOUNTS.principal,
        curator: SANDBOX_ACCOUNTS.curator,
        allocator: SANDBOX_ACCOUNTS.agentAlpha,
        sentinel: SANDBOX_ACCOUNTS.sentinel,
      },
      markets: usdcMarkets,
      feeSplits: [
        {
          id: "fee-curator",
          party: "Curator",
          entityName: "CuratorOS Institutional Labs",
          wallet: SANDBOX_ACCOUNTS.curator,
          shareOfFeePct: 40,
        },
        {
          id: "fee-distributor",
          party: "Distributor Fintech",
          entityName: "Robinhood Prime Earn",
          wallet: SANDBOX_ACCOUNTS.principal,
          shareOfFeePct: 45,
        },
        {
          id: "fee-protocol",
          party: "Protocol",
          entityName: "Morpho / Euler / Pendle DAO",
          wallet: SANDBOX_ACCOUNTS.verifier,
          shareOfFeePct: 15,
        },
      ],
    },
    {
      id: "vault-eth-yield",
      name: "ETH Yield Curated Vault",
      symbol: "cWETH-YIELD",
      asset: "WETH",
      vaultAddress: "0x4626000000000000000000000000000000001960",
      chain: "Ethereum",
      chainId: 84532,
      strategySummary:
        "Liquid staking & restaking WETH vault with automated depeg circuit-breakers across Morpho Blue, Euler v2, and sETH reserve buffers.",
      idleLiquidityUsd: 3_200_000,
      totalShares: 18_455_743.88,
      performanceFeePct: 10,
      managementFeePct: 0.4,
      timelockSeconds: 43_200,
      roles: {
        owner: SANDBOX_ACCOUNTS.principal,
        curator: SANDBOX_ACCOUNTS.curator,
        allocator: SANDBOX_ACCOUNTS.agentBeta,
        sentinel: SANDBOX_ACCOUNTS.sentinel,
      },
      markets: ethMarkets,
      feeSplits: [
        {
          id: "fee-eth-curator",
          party: "Curator",
          entityName: "CuratorOS Institutional Labs",
          wallet: SANDBOX_ACCOUNTS.curator,
          shareOfFeePct: 45,
        },
        {
          id: "fee-eth-distributor",
          party: "Distributor Fintech",
          entityName: "Coinbase Prime Custody",
          wallet: SANDBOX_ACCOUNTS.principal,
          shareOfFeePct: 40,
        },
        {
          id: "fee-eth-protocol",
          party: "Protocol",
          entityName: "Morpho / Euler DAO",
          wallet: SANDBOX_ACCOUNTS.verifier,
          shareOfFeePct: 15,
        },
      ],
    },
  ];
}

export function createSeedAuditEntries(): AuditEntry[] {
  const chain = new AuditChain("curator-os");
  chain.append(
    {
      actor: "CuratorOS Bootstrap",
      action: "VAULT_REGISTRY_INITIALIZED",
      target: "vault-usdc-prime,vault-eth-yield",
      severity: "info",
      outcome: "recorded",
      summary:
        "Hydrated 2 institutional ERC-4626 vaults totaling $67.80M TVL across Morpho Blue, Euler v2, Pendle, and Superstate USTB.",
      metadata: {
        usdcPrimeTvlUsd: 48_200_000,
        ethYieldTvlUsd: 19_600_000,
        guardrails: DEFAULT_GUARDRAILS,
      },
    },
    "2026-12-26T04:00:00.000Z",
    "audit-seed-001"
  );
  chain.append(
    {
      actor: "Governance & Depeg Sentinel",
      action: "BLACK_SWAN_STRESS_EVALUATED",
      target: "vault-usdc-prime",
      severity: "critical",
      outcome: "recorded",
      summary:
        "Initial Black-Swan stress test flagged PT-USDe/USDC bad-debt exposure and instant withdrawal queue freeze risk.",
      metadata: {
        scenarioId: "scen-usdc-black-swan",
        collateralDepegPct: 25,
        dexLiquidityDropPct: 65,
        oracleFreeze: true,
      },
    },
    "2026-12-26T04:05:00.000Z",
    "audit-seed-002"
  );
  return chain.getRawEntries();
}

export function createSeedState(): CuratorState {
  const vaults = createSeedVaults();
  const guardrails = structuredClone(DEFAULT_GUARDRAILS);
  const seedTs = "2026-12-26T04:05:00.000Z";

  const usdcVault = vaults[0]!;
  const ethVault = vaults[1]!;

  const usdcBlackSwan = runStressScenario({
    id: "scen-usdc-black-swan",
    vault: usdcVault,
    scenarioName: "Black-Swan (PT-USDe / ezETH -25% + Liq -65% + Oracle Freeze)",
    presetKey: "black-swan",
    shock: DEFAULT_BLACK_SWAN_SHOCK,
    guardrails,
    timestamp: seedTs,
  });

  const ethBlackSwan = runStressScenario({
    id: "scen-eth-black-swan",
    vault: ethVault,
    scenarioName: "Black-Swan (ezETH -25% + Liq -65% + Oracle Freeze)",
    presetKey: "black-swan",
    shock: DEFAULT_BLACK_SWAN_SHOCK,
    guardrails,
    timestamp: seedTs,
  });

  const alerts = [
    ...generateAgentAlertsForVault(usdcVault, usdcBlackSwan, guardrails, seedTs),
    ...generateAgentAlertsForVault(ethVault, ethBlackSwan, guardrails, seedTs),
  ];

  const proposals = synthesizeProposalsForVault({
    vault: usdcVault,
    scenario: usdcBlackSwan,
    guardrails,
    nextProposalId: (idx) => `prop-seed-${idx + 1}`,
    timestamp: seedTs,
  });

  return {
    vaults,
    guardrails,
    stressScenarios: [usdcBlackSwan, ethBlackSwan],
    alerts,
    proposals,
    timelocks: [],
    proofs: [],
    auditEntries: [],
  };
}

export async function createHistoricalProofCard(
  state: CuratorState
): Promise<LpRiskProofCard> {
  const vault = state.vaults[0]!;
  const scenario = state.stressScenarios[0]!;
  const proposal = state.proposals[0]!;
  return signLpRiskProofCard({
    proofId: "proof-seed-001",
    vault,
    scenario,
    proposal: {
      ...proposal,
      badDebtBeforeUsd: 4_120_000,
      badDebtAfterUsd: 0,
      instantLiquidityPctBefore: 11.4,
      instantLiquidityPctAfter: 17.2,
    },
    actionSummary:
      "Q4 Historical Rebalance: Capped leveraged basis sleeve & restored 17.2% instant USDC buffer prior to volatility regime.",
    timestamp: "2026-12-20T16:30:00.000Z",
  });
}
