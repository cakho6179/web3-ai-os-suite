import type {
  AddressHex,
  AgentCard8004,
  CompiledContractArtifact,
  ComputedSplitPayout,
  Eip712SignatureEnvelope,
  EvmDeploymentReceipt,
  EvmExecutionReceipt,
  EvmStatusSnapshot,
  LiveRpcSnapshot,
  PayoutSplitSpec,
  PolicyDecision,
  PolicyEvalResult,
  PolicyRule7579,
  X402EscrowRecord,
  X402PaymentHeader,
} from "@hackathon/web3-core";
import type { AuditEntry, AuditVerificationResult } from "@hackathon/core";

export type DagNodeKind = "mcp_tool" | "erc8004_agent" | "onchain_action" | "human_gate";

export type WorkflowRunMode = "normal" | "rogue_subagent" | "prompt_injection";

export type VerifierType = X402PaymentHeader["verifierType"];

export interface DagNode {
  id: string;
  label: string;
  kind: DagNodeKind;
  agentId?: string;
  toolName?: string;
  target?: AddressHex;
  selector?: string;
  amountUsdc: number;
  slippageBps: number;
  description: string;
  position: { x: number; y: number };
}

export interface DagEdge {
  id: string;
  from: string;
  to: string;
  condition?: string;
}

export interface ComposableWorkflow {
  id: string;
  name: string;
  description: string;
  category: string;
  budgetMicroUsdc: number;
  budgetUsdc: number;
  verifierType: VerifierType;
  deliverableSpec: string;
  splits: PayoutSplitSpec[];
  nodes: DagNode[];
  edges: DagEdge[];
  createdAt: string;
}

export interface BalanceDiffEntry {
  asset: string;
  account: string;
  label: string;
  before: number;
  after: number;
  delta: number;
  riskFlag: "safe" | "warning" | "critical";
}

export interface PreflightSimulationResult {
  simId: string;
  passed: boolean;
  blockReason?: string;
  threatType?: "NONE" | "PROMPT_INJECTION_UNLIMITED_APPROVAL" | "SLIPPAGE_EXPLOIT" | "UNAUTHORIZED_TARGET";
  injectedPayload?: string;
  target: AddressHex;
  selector: string;
  functionSignature: string;
  balanceDiffs: BalanceDiffEntry[];
  gasEstimate: number;
  latencyMs: number;
  simulatedBlockNumber: number;
  stateRootHash: string;
}

export interface TraceStep {
  stepIndex: number;
  nodeId: string;
  nodeLabel: string;
  nodeKind: DagNodeKind;
  agentId?: string;
  target: AddressHex;
  selector: string;
  functionLabel: string;
  calldata: string;
  amountUsdc: number;
  slippageBps: number;
  currentDrawdownBps: number;
  policyDecision: PolicyDecision;
  policyEval: PolicyEvalResult;
  preflight?: PreflightSimulationResult;
  status: "executed" | "blocked" | "escalated" | "failed_verification" | "skipped";
  note: string;
  untrustedInput?: string;
  timestamp: string;
}

export interface ReputationDelta {
  agentId: string;
  agentName: string;
  previousScore: number;
  newScore: number;
  delta: number;
  reason: string;
}

export type RunStatus =
  | "VERIFIED_RELEASED"
  | "REFUNDED"
  | "BLOCKED_FIREWALL"
  | "ESCALATED_APPROVAL";

export interface WorkflowRunRecord {
  id: string;
  workflowId: string;
  workflowName: string;
  policyId: string;
  policyName: string;
  mode: WorkflowRunMode;
  verifierType: VerifierType;
  status: RunStatus;
  escrowId: string;
  amountMicroUsdc: number;
  amountUsdc: number;
  lossPreventedUsdc: number;
  actualLossUsdc: number;
  steps: TraceStep[];
  escrowReceipt?: Eip712SignatureEnvelope;
  preflight: PreflightSimulationResult;
  splits: ComputedSplitPayout[];
  reputationDeltas: ReputationDelta[];
  evmReceipts?: EvmExecutionReceipt[];
  summary: string;
  totalLatencyMs: number;
  startedAt: string;
  completedAt: string;
}

export interface SessionGrant7715 {
  id: string;
  policyId: string;
  policyName: string;
  principal: AddressHex;
  sessionKey: AddressHex;
  status: "active" | "revoked" | "expired";
  scopeSummary: string;
  expiresAt: string;
  grantCalldata: string;
  revokeCalldata?: string;
  revokeEvmReceipt?: EvmExecutionReceipt;
  signatureEnvelope: Eip712SignatureEnvelope;
  createdAt: string;
  revokedAt?: string;
}

export interface EscalationApproval {
  id: string;
  runId: string;
  workflowId: string;
  workflowName: string;
  policyId: string;
  nodeId: string;
  nodeLabel: string;
  target: AddressHex;
  selector: string;
  amountUsdc: number;
  reason: string;
  status: "pending" | "approved" | "rejected";
  reviewer?: string;
  decisionReceipt?: Eip712SignatureEnvelope;
  createdAt: string;
  decidedAt?: string;
}

export interface ReplayStepDiff {
  stepIndex: number;
  nodeId: string;
  nodeLabel: string;
  target: AddressHex;
  selector: string;
  amountUsdc: number;
  originalDecision: PolicyDecision;
  replayedDecision: PolicyDecision;
  changed: boolean;
  originalReasons: string[];
  replayedReasons: string[];
  replayedViolatedRules: string[];
  latencyMs: number;
}

export interface ReplayDiffResult {
  runId: string;
  workflowName: string;
  originalPolicyId: string;
  originalPolicyName: string;
  targetPolicyId: string;
  targetPolicyName: string;
  originalCounts: { allow: number; block: number; escalate: number };
  replayedCounts: { allow: number; block: number; escalate: number };
  changedStepCount: number;
  steps: ReplayStepDiff[];
  replayedAt: string;
}

export interface AegisMeshMetrics {
  totalRuns: number;
  verifiedReleasedCount: number;
  refundedCount: number;
  blockedAttackCount: number;
  pendingApprovalsCount: number;
  activeSessionsCount: number;
  totalEscrowedUsdc: number;
  totalRefundedUsdc: number;
  totalLossPreventedUsdc: number;
  avgFirewallLatencyMs: number;
  auditIntegrity: boolean;
  auditEntries: number;
}

export interface AegisMeshState {
  version: string;
  workflows: ComposableWorkflow[];
  agents: AgentCard8004[];
  policies: PolicyRule7579[];
  sessions: SessionGrant7715[];
  runs: WorkflowRunRecord[];
  escrows: X402EscrowRecord[];
  approvals: EscalationApproval[];
}

export interface AegisMeshSnapshot extends AegisMeshState {
  metrics: AegisMeshMetrics;
  auditVerification: AuditVerificationResult;
  recentAudit: AuditEntry[];
}

export interface ContractsBundleResponse {
  compilerVersion: string;
  contracts: CompiledContractArtifact[];
}

export interface CreateWorkflowInput {
  name: string;
  description: string;
  category: string;
  budgetUsdc: number;
  verifierType: VerifierType;
  deliverableSpec: string;
  splits: PayoutSplitSpec[];
  nodes: DagNode[];
  edges: DagEdge[];
}

export interface RunWorkflowInput {
  mode?: WorkflowRunMode;
  policyId?: string;
  verifierType?: VerifierType;
}

export interface CreatePolicyInput {
  name: string;
  maxPerTxUsdc: number;
  maxDailyUsdc: number;
  maxSlippageBps: number;
  maxDrawdownBps: number;
  humanApprovalThresholdUsdc: number;
  allowedTargets: AddressHex[];
  allowedSelectors: string[];
  expiresAt?: string;
}

export interface PatchPolicyInput {
  name?: string;
  active?: boolean;
  maxPerTxUsdc?: number;
  maxDailyUsdc?: number;
  maxSlippageBps?: number;
  maxDrawdownBps?: number;
  humanApprovalThresholdUsdc?: number;
  allowedTargets?: AddressHex[];
  allowedSelectors?: string[];
  expiresAt?: string;
}

export interface RegisterAgentInput {
  name: string;
  role: string;
  operator: AddressHex;
  principal: AddressHex;
  endpoint: string;
  mcpTools: string[];
  rateMicroUsdc: number;
}

export interface EvmReputationEntry {
  agentId: string;
  onChainId: number;
  name: string;
  completedTasks: number;
  failedTasks: number;
  cumulativeScore: number;
  lastUpdated: number;
}

export interface AegisEvmStatusResponse extends EvmStatusSnapshot {
  addresses: {
    policyGuard: AddressHex;
    conditionalEscrow: AddressHex;
    agentRegistry: AddressHex;
  };
  principalUsdcBalance: string;
  agentUsdcBalances: Record<string, string>;
  agentReputations: EvmReputationEntry[];
  deployments: EvmDeploymentReceipt[];
}

export interface AiArchitectResponse {
  workflow: ComposableWorkflow;
  aiMode: "live" | "deterministic-fallback";
  provider: "gemini" | "openai" | "local-engine";
  note?: string;
}

export interface CrossOsAuthorizeResponse {
  authorized: boolean;
  decision: PolicyDecision;
  originOs: string;
  policyId: string;
  policyName: string;
  policyHash: string;
  violatedRules: string[];
  reasons: string[];
  evmReceipt: EvmExecutionReceipt;
}

export interface X402ChallengeInvoice {
  version: "x402-v2-conditional";
  escrowId: string;
  workflowId: string;
  agentId: string;
  payer: AddressHex;
  payee: AddressHex;
  escrowContract: AddressHex;
  verifier: AddressHex;
  amountMicroUsdc: number;
  asset: "USDC";
  chainId: number;
  verifierType: VerifierType;
  deliverableSpecHash: `0x${string}`;
  deadline: number;
  nonce: string;
}

export interface X402HandshakeResponse {
  challengeStatus: number;
  challengeHeader: string;
  invoice: X402ChallengeInvoice;
  settlementStatus: number;
  settlementHeader: string;
  escrow: X402EscrowRecord;
  evmReceipts: EvmExecutionReceipt[];
}

export type LiveNetworkResponse = LiveRpcSnapshot;
