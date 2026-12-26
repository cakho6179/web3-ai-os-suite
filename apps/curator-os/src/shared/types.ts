import type { AuditEntry } from "@hackathon/core";
import type {
  AddressHex,
  ContagionShockInput,
  Eip712SignatureEnvelope,
  VaultContagionSummary,
  VaultGuardrailCheck,
  VaultGuardrailConfig,
  VaultMarketInput,
} from "@hackathon/web3-core";

export type CuratorTabId =
  | "allocation"
  | "stress"
  | "agents"
  | "timelock"
  | "proofs"
  | "governance";

export type ProposalRolePath = "SENTINEL_FAST_PATH" | "CURATOR_TIMELOCK_PATH";

export type ProposalStatus =
  | "PROPOSED"
  | "BLOCKED"
  | "PENDING_TIMELOCK"
  | "EXECUTED";

export type TimelockStatus = "PENDING_TIMELOCK" | "ACCEPTED";

export type YieldSyncSource = "live-defillama" | "cached-fallback";

export interface EvmTxReceipt {
  status: "SUCCESS" | "REVERTED";
  contractName: string;
  contractAddress: AddressHex;
  caller: AddressHex;
  functionName: string;
  selector: `0x${string}`;
  calldata: `0x${string}`;
  txHash: `0x${string}`;
  blockNumber: number;
  blockTimestamp: number;
  gasUsed: string;
  staticCall: boolean;
  returnData?: unknown;
  decodedError?: string;
  decodedErrorArgs?: string[];
  events: Array<{
    eventName: string;
    args: Record<string, string>;
    address: AddressHex;
  }>;
}

export interface EvmMarketSnapshot {
  marketId: string;
  marketKey: `0x${string}`;
  supplyCapUsd: number;
  allocatedUsd: number;
  pendingCapUsd: number;
  pendingCapValidAt: number;
  active: boolean;
}

export interface CuratorEvmStatus {
  engine: "@ethereumjs/vm";
  hardfork: string;
  deployedAddress: AddressHex;
  blockNumber: number;
  blockTimestamp: number;
  txCount: number;
  totalGasUsed: string;
  timelockSeconds: number;
  minInstantLiquidityBps: number;
  markets: EvmMarketSnapshot[];
  anchoredProofsCount: number;
  anchoredProofHashes: Array<{
    proofHash: `0x${string}`;
    stressScenarioHash: `0x${string}`;
  }>;
}

export interface LiveYieldMarketUpdate {
  marketId: string;
  label: string;
  previousApyPct: number;
  updatedApyPct: number;
  benchmarkApyPct: number;
  source: YieldSyncSource;
  matchedPool?: string;
  tvlUsd?: number;
}

export interface LiveYieldSyncReport {
  source: YieldSyncSource;
  checkedAt: string;
  matchedPoolsCount: number;
  updatedMarkets: LiveYieldMarketUpdate[];
  note?: string;
}

export interface LpRiskMemo {
  proofId: string;
  mode: "live" | "deterministic-fallback";
  provider: "gemini" | "openai" | "local-engine";
  summary: string;
  riskFindings: string[];
  actionsTaken: string[];
  cryptographicAttestation: string;
  nextMonitoringTriggers: string[];
  generatedAt: string;
  note?: string;
}

export interface CrossOsPeerCheck {
  service: "sentineltwin-os" | "aegismesh-os";
  url: string;
  reachable: boolean;
  approved: boolean;
  httpStatus?: number;
  latencyMs: number;
  summary: string;
  error?: string;
  raw?: unknown;
}

export interface CrossOsVerificationReport {
  proposalId: string;
  overallApproved: boolean;
  sentinelCheck: CrossOsPeerCheck;
  aegisCheck: CrossOsPeerCheck;
  checkedAt: string;
}

export interface ProofCoSigner {
  signer: AddressHex;
  signature: `0x${string}`;
  signedAt: string;
  verified: true;
}

export interface DistributorFeeSplit {
  id: string;
  party: "Curator" | "Distributor Fintech" | "Protocol";
  entityName: string;
  wallet: AddressHex;
  shareOfFeePct: number; // sums to 100
  annualizedRevenueUsd?: number;
}

export interface VaultMarket extends VaultMarketInput {
  chain: string;
  utilizationPct: number;
  allocationPct: number;
  pendingCapUsd?: number;
  pendingCapValidAt?: string;
  lastActionNote?: string;
  benchmarkApyPct?: number;
  liveYieldSource?: YieldSyncSource;
  liveYieldPool?: string;
  liveYieldUpdatedAt?: string;
}

export interface CuratedVault {
  id: string;
  name: string;
  symbol: string;
  asset: "USDC" | "WETH";
  vaultAddress: AddressHex;
  chain: string;
  chainId: number;
  strategySummary: string;
  idleLiquidityUsd: number;
  totalShares: number;
  performanceFeePct: number;
  managementFeePct: number;
  timelockSeconds: number;
  roles: {
    owner: AddressHex;
    curator: AddressHex;
    allocator: AddressHex;
    sentinel: AddressHex;
  };
  markets: VaultMarket[];
  feeSplits: DistributorFeeSplit[];
  lastRebalancedAt?: string;
  lastLiveYieldSyncAt?: string;
  lastLiveYieldSyncSource?: YieldSyncSource;
}

export interface VaultAccountingMetrics {
  vaultId: string;
  totalAssetsUsd: number;
  totalAllocatedUsd: number;
  totalBorrowedUsd: number;
  idleLiquidityUsd: number;
  instantLiquidityPct: number;
  totalShares: number;
  sharePrice: number;
  weightedApyPct: number;
  netLenderApyPct: number;
  utilizationPct: number;
  maxSingleCollateralLabel: string;
  maxSingleCollateralPct: number;
  collateralBreakdown: Array<{
    collateral: string;
    allocatedUsd: number;
    pctOfVault: number;
    marketCount: number;
    depegSensitive: boolean;
  }>;
  grossAnnualYieldUsd: number;
  totalAnnualFeeUsd: number;
  feeAttribution: Array<DistributorFeeSplit & { annualizedRevenueUsd: number }>;
}

export interface StressScenarioRecord {
  id: string;
  vaultId: string;
  name: string;
  presetKey?: string;
  shock: ContagionShockInput;
  result: VaultContagionSummary;
  guardrailCheck: VaultGuardrailCheck;
  createdAt: string;
}

export type AgentName =
  | "Liquidity Depth Agent"
  | "Governance & Depeg Sentinel"
  | "Yield-Risk Allocator";

export interface RiskAgentAlert {
  id: string;
  vaultId: string;
  agent: AgentName;
  severity: "info" | "low" | "medium" | "high" | "critical";
  title: string;
  finding: string;
  metricLabel: string;
  metricValue: string;
  recommendedAction: string;
  createdAt: string;
}

export interface MarketAllocationDelta {
  marketId: string;
  label: string;
  collateral: string;
  currentAllocatedUsd: number;
  proposedAllocatedUsd: number;
  currentSupplyCapUsd: number;
  proposedSupplyCapUsd: number;
  deltaUsd: number;
}

export interface EncodedCallStep {
  label: string;
  contract: "GuardedERC4626Vault";
  functionName: string;
  selector: `0x${string}`;
  calldata: `0x${string}`;
  argsSummary: string;
}

export interface RebalanceProposal {
  id: string;
  vaultId: string;
  scenarioId: string;
  title: string;
  agentSource: AgentName | "Manual Operator";
  rolePath: ProposalRolePath;
  status: ProposalStatus;
  rationale: string[];
  allocations: MarketAllocationDelta[];
  idleLiquidityBeforeUsd: number;
  idleLiquidityAfterUsd: number;
  badDebtBeforeUsd: number;
  badDebtAfterUsd: number;
  badDebtBeforeBps: number;
  badDebtAfterBps: number;
  instantLiquidityPctBefore: number;
  instantLiquidityPctAfter: number;
  apyDeltaPct: number;
  guardrailCheck: VaultGuardrailCheck;
  encodedCalls: EncodedCallStep[];
  evmReceipts?: EvmTxReceipt[];
  crossOsVerification?: CrossOsVerificationReport;
  proofId?: string;
  timelockId?: string;
  createdAt: string;
  executedAt?: string;
}

export interface TimelockQueueEntry {
  id: string;
  proposalId: string;
  vaultId: string;
  vaultName: string;
  marketId: string;
  marketLabel: string;
  previousCapUsd: number;
  proposedCapUsd: number;
  status: TimelockStatus;
  timelockSeconds: number;
  submittedAt: string;
  validAt: string;
  acceptedAt?: string;
  submitCall: EncodedCallStep;
  acceptCall?: EncodedCallStep;
  evmSubmitReceipt?: EvmTxReceipt;
  evmAcceptReceipt?: EvmTxReceipt;
  lastRevertReceipt?: EvmTxReceipt;
}

export interface LpRiskProofCard {
  id: string;
  vaultId: string;
  vaultName: string;
  scenarioId: string;
  scenarioName: string;
  proposalId: string;
  actionSummary: string;
  projectedBadDebtBeforeUsd: number;
  projectedBadDebtAfterUsd: number;
  badDebtReductionUsd: number;
  badDebtReductionPct: number;
  instantLiquidityPctBefore: number;
  instantLiquidityPctAfter: number;
  maxCollateralAfterPct: number;
  stressScenarioHash: `0x${string}`;
  anchorCall?: EncodedCallStep;
  evmAnchorReceipt?: EvmTxReceipt;
  evmAnchoredOnChain?: boolean;
  memo?: LpRiskMemo;
  coSigners?: ProofCoSigner[];
  envelope: Eip712SignatureEnvelope;
  createdAt: string;
}

export interface CuratorState {
  vaults: CuratedVault[];
  guardrails: VaultGuardrailConfig;
  stressScenarios: StressScenarioRecord[];
  alerts: RiskAgentAlert[];
  proposals: RebalanceProposal[];
  timelocks: TimelockQueueEntry[];
  proofs: LpRiskProofCard[];
  auditEntries: AuditEntry[];
}

export interface HydratedVaultView extends CuratedVault {
  metrics: VaultAccountingMetrics;
  latestScenario: StressScenarioRecord | null;
}

export interface HydratedCuratorState {
  vaults: HydratedVaultView[];
  guardrails: VaultGuardrailConfig;
  stressScenarios: StressScenarioRecord[];
  alerts: RiskAgentAlert[];
  proposals: RebalanceProposal[];
  timelocks: TimelockQueueEntry[];
  proofs: LpRiskProofCard[];
  auditCount: number;
  auditIntegrity: boolean;
}
