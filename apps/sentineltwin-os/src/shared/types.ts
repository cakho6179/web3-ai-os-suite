import type { AuditEntry, AuditVerificationResult } from "@hackathon/core";
import type {
  AddressHex,
  BytecodeInspectionReport,
  CompiledContractArtifact,
  CompiledInvariantRule,
  Eip712SignatureEnvelope,
  EvmExecutionReceipt,
  EvmStatusSnapshot,
  LiveRpcSnapshot,
} from "@hackathon/web3-core";

export type ShockType =
  | "none"
  | "oracle_stale"
  | "lst_depeg_18pct"
  | "proxy_upgrade_pr94"
  | "flash_liquidity_drop";

export type ProtocolStatus = "NOMINAL" | "AT_RISK" | "BREACHED" | "IMMUNIZED";

export type NodeCategory =
  | "vault"
  | "oracle"
  | "dex_pool"
  | "lending_market"
  | "governance"
  | "bridge_router";

export interface TwinGraphNode {
  id: string;
  label: string;
  shortLabel: string;
  category: NodeCategory;
  address: AddressHex;
  tvlUsd: number;
  baseHealthScore: number;
  healthScore: number;
  contagionRiskPct: number;
  tvlAtRiskUsd: number;
  status: ProtocolStatus;
  shockDirect: boolean;
  shockNote?: string;
  x: number;
  y: number;
  metrics: {
    utilizationPct: number;
    oracleDeviationBps: number;
    collateralRatioBps: number;
    blockOutflowBps: number;
  };
}

export interface TwinGraphEdge {
  id: string;
  source: string;
  target: string;
  label: string;
  dependencyType: "price_feed" | "liquidity" | "collateral" | "admin_control" | "rehypothecation";
  weight: number; // 0..1 contagion transmission factor
  amplified: boolean;
  flowUsd: number;
}

export interface ShockDefinition {
  id: ShockType;
  label: string;
  shortLabel: string;
  description: string;
  originNodeId: string | null;
  severity: "info" | "medium" | "high" | "critical";
  deltas: {
    oracleDeviationBps: number;
    collateralRatioDeltaBps: number;
    liquidityDropPct: number;
    flashCapacityMultiplier: number;
    adminRiskBoost: number;
  };
}

export interface DigitalTwinState {
  protocolName: string;
  forkBlockNumber: number;
  forkChainId: number;
  forkNetwork: string;
  lastSyncedAt: string;
  activeShock: ShockType;
  shockAppliedAt: string | null;
  shockSummary: string;
  totalTvlUsd: number;
  totalTvlAtRiskUsd: number;
  overallHealthScore: number;
  status: ProtocolStatus;
  nodes: TwinGraphNode[];
  edges: TwinGraphEdge[];
}

export type RedTeamAgentId =
  | "flash_loan_arb"
  | "oracle_manipulator"
  | "rounding_reentrancy"
  | "governance_raider";

export type EnforcementMode = "SHADOW" | "RATE_LIMIT" | "HARD_REVERT";

export type FindingOutcome =
  | "EXPLOITED"
  | "RATE_LIMITED"
  | "BLOCKED_BY_FIREWALL";

export interface RedTeamAgentProfile {
  id: RedTeamAgentId;
  name: string;
  codename: string;
  specialty: string;
  severityFocus: "high" | "critical";
  targetNodeId: string;
  attackVector: string;
  mappedInvariantKind: InvariantKind;
  estimatedGasUnits: number;
  description: string;
}

export interface EvmCallStep {
  step: number;
  depth: number;
  caller: string;
  target: string;
  functionSig: string;
  selector: string;
  valueEth: string;
  gasUsed: number;
  deltaSummary: string;
  status: "OK" | "WARN" | "REVERT";
  revertReason?: string;
}

export interface ExploitFinding {
  id: string;
  runId: string;
  agentId: RedTeamAgentId;
  agentName: string;
  title: string;
  severity: "medium" | "high" | "critical";
  targetNodeId: string;
  targetAddress: AddressHex;
  shockContext: ShockType;
  outcome: FindingOutcome;
  potentialDrainUsd: number;
  stolenUsd: number;
  mitigatedUsd: number;
  invariantKind: InvariantKind;
  matchedRuleId: string | null;
  matchedRuleMode: EnforcementMode | null;
  revertError: string | null;
  violatedStep: number;
  summary: string;
  callTrace: EvmCallStep[];
  foundryPoc: string;
  discoveredAt: string;
  evmReceipt?: EvmExecutionReceipt;
}

export interface RedTeamAttackRun {
  id: string;
  executedAt: string;
  shockContext: ShockType;
  agentIds: RedTeamAgentId[];
  activeRuleCount: number;
  hardRevertRuleCount: number;
  totalPotentialDrainUsd: number;
  totalDrainedUsd: number;
  totalMitigatedUsd: number;
  exploitedCount: number;
  rateLimitedCount: number;
  blockedCount: number;
  verdict: "BREACHED" | "THROTTLED" | "IMMUNIZED";
  findingIds: string[];
  durationMs: number;
  evmRevertCount?: number;
  evmTotalGasUsed?: string;
}

export type InvariantKind =
  | "max_block_outflow"
  | "max_oracle_deviation"
  | "min_collateral_ratio"
  | "share_inflation_guard"
  | "governance_delay_guard";

export interface BenignReplaySample {
  checked: number;
  passed: number;
  falsePositives: number;
  falsePositiveRatePct: number;
  categoriesTested: string[];
  maxObservedOutflowBps: number;
  maxObservedOracleDevBps: number;
  minObservedCollateralBps: number;
  replayDurationMs: number;
}

export interface SynthesizedInvariant extends CompiledInvariantRule {
  kind: InvariantKind;
  sourceFindingId: string;
  ruleIdBytes32: `0x${string}`;
  thresholdValue: number;
  thresholdUnit: "bps" | "seconds" | "ratio_bps";
  configureCalldata: `0x${string}`;
  configureSelector: `0x${string}`;
  registerSelector: `0x${string}`;
  hookContractName: "InvariantCircuitBreakerHook";
  hookContractAddress: AddressHex;
  customErrorSignature: string;
  benignReplay: BenignReplaySample;
  createdAt: string;
  updatedAt: string;
  blockedCount: number;
  totalProtectedUsd: number;
  evmReceipts?: EvmExecutionReceipt[];
}

export type UpgradeRiskProfile = "unsafe" | "safe";

export interface UpgradeProposal {
  id: string;
  code: string;
  title: string;
  author: string;
  branch: string;
  commitSha: string;
  targetNodeId: string;
  riskProfile: UpgradeRiskProfile;
  summary: string;
  diffHighlights: string[];
  shockSimulated: ShockType;
  status: "PENDING" | "APPROVED" | "BLOCKED";
  lastEvaluatedAt: string | null;
  clearanceCertificate: UpgradeClearanceCertificate | null;
}

export interface UpgradeClearanceCertificate {
  certificateId: string;
  upgradeId: string;
  upgradeCode: string;
  decision: "APPROVED" | "BLOCKED";
  evaluatedAt: string;
  forkBlockNumber: number;
  invariantCountChecked: number;
  exploitsFound: number;
  blockedByFirewall: number;
  totalDrainedUsd: number;
  totalPotentialDrainUsd: number;
  reasons: string[];
  failedChecks: string[];
  eip712Envelope: Eip712SignatureEnvelope;
}

export interface SafeCallStep {
  to: AddressHex;
  value: string;
  operation: 0 | 1;
  data: `0x${string}`;
  selector: `0x${string}`;
  label: string;
  description: string;
}

export interface EmergencyPlaybook {
  id: string;
  code: string;
  name: string;
  severity: "high" | "critical";
  triggerCondition: string;
  targetContract: AddressHex;
  whitehatRescueUsd: number;
  stepsTemplate: Array<{
    action: "emergencyPause" | "configureInvariants" | "revokeCapEmergency" | "whitehatRescue";
    label: string;
    description: string;
  }>;
  status: "READY" | "EXECUTED";
  executedAt: string | null;
  executedForShock: ShockType | null;
  executedForRunId: string | null;
  safeBatchTxHash: `0x${string}` | null;
  safeBatchCalls: SafeCallStep[];
  rescueSimulationSummary: string | null;
  evmReceipt?: EvmExecutionReceipt;
  onChainPaused?: boolean;
}

export interface FirewallTelemetrySnapshot {
  runId: string;
  label: string;
  timestamp: string;
  potentialDrainUsd: number;
  actualDrainUsd: number;
  protectedUsd: number;
  verdict: RedTeamAttackRun["verdict"];
}

export interface SentinelTwinState {
  twin: DigitalTwinState;
  agents: RedTeamAgentProfile[];
  attackRuns: RedTeamAttackRun[];
  findings: ExploitFinding[];
  invariants: SynthesizedInvariant[];
  upgrades: UpgradeProposal[];
  playbooks: EmergencyPlaybook[];
  telemetryHistory: FirewallTelemetrySnapshot[];
  auditSummary: AuditVerificationResult;
}

export interface PersistedSentinelState {
  twin: DigitalTwinState;
  agents: RedTeamAgentProfile[];
  attackRuns: RedTeamAttackRun[];
  findings: ExploitFinding[];
  invariants: SynthesizedInvariant[];
  upgrades: UpgradeProposal[];
  playbooks: EmergencyPlaybook[];
  telemetryHistory: FirewallTelemetrySnapshot[];
}

export interface AuditExportResponse {
  system: string;
  exportedAt: string;
  verification: AuditVerificationResult;
  entries: AuditEntry[];
}

export interface ContractsApiPayload {
  compilerVersion: string;
  contracts: CompiledContractArtifact[];
}

export interface HookOnChainConfig {
  maxBlockOutflowBps: number;
  maxOracleDeviationBps: number;
  minCollateralRatioBps: number;
  enforcementMode: number;
  enforcementModeLabel: EnforcementMode;
  paused: boolean;
}

export interface SentinelEvmStatus extends EvmStatusSnapshot {
  guardianAddress: AddressHex;
  hookAddress: AddressHex;
  policyGuardAddress: AddressHex;
  config: HookOnChainConfig;
}

export interface SolidityVulnerabilityFinding {
  id: string;
  title: string;
  severity: "low" | "medium" | "high" | "critical";
  source: "source" | "bytecode" | "source+bytecode";
  line?: number;
  detail: string;
  recommendation: string;
}

export interface SolidityAnalysisReport {
  contractName: string;
  compilerVersion: string;
  compileErrors: string[];
  warnings: string[];
  bytecodeSizeBytes: number;
  selectors: Record<string, string>;
  findings: SolidityVulnerabilityFinding[];
  recommendedInvariants: string[];
  riskScore: number;
  aiSummary: string;
  aiMode: "live" | "deterministic-fallback";
}

export interface CrossOsVerifyTxResult {
  safe: boolean;
  blocked: boolean;
  originOs: string;
  target?: string;
  reason: string;
  hookAddress: AddressHex;
  evmReceipt: EvmExecutionReceipt;
}

export type { BytecodeInspectionReport, EvmExecutionReceipt, LiveRpcSnapshot };
