import type { Hex } from "viem";

export type AddressHex = `0x${string}`;

export interface Eip712SignatureEnvelope {
  domainName: string;
  domainVersion: string;
  chainId: number;
  primaryType: string;
  signer: AddressHex;
  signerRole: string;
  payloadHash: Hex;
  signature: Hex;
  signedAt: string;
  types: Record<string, Array<{ name: string; type: string }>>;
  message: Record<string, string | number | boolean>;
}

export interface CompiledContractArtifact {
  name: string;
  filename: string;
  compilerVersion: string;
  source: string;
  abi: unknown[];
  bytecode: string;
  bytecodeSizeBytes: number;
  selectors: Record<string, string>;
  warnings: string[];
  errors: string[];
}

export interface PolicyRule7579 {
  id: string;
  name: string;
  principal: AddressHex;
  sessionKey: AddressHex;
  active: boolean;
  expiresAt: string;
  maxPerTxUsdc: number;
  maxDailyUsdc: number;
  spentTodayUsdc: number;
  maxSlippageBps: number;
  maxDrawdownBps: number;
  humanApprovalThresholdUsdc: number;
  allowedTargets: AddressHex[];
  allowedSelectors: string[];
}

export interface PolicyEvalRequest {
  target: AddressHex;
  selector: string;
  amountUsdc: number;
  slippageBps: number;
  currentDrawdownBps: number;
  nowIso?: string;
}

export type PolicyDecision = "ALLOW" | "BLOCK" | "ESCALATE";

export interface PolicyEvalResult {
  decision: PolicyDecision;
  allowed: boolean;
  violatedRules: string[];
  reasons: string[];
  evaluationHash: Hex;
  latencyMs: number;
}

export interface X402PaymentHeader {
  version: "x402-v2-conditional";
  escrowId: string;
  workflowId: string;
  payer: AddressHex;
  amountMicroUsdc: number;
  asset: "USDC";
  chainId: number;
  verifierType: "schema_deterministic" | "fork_sim_proof" | "zktls_proof" | "optimistic_jury";
  deliverableSpecHash: Hex;
  deadline: number;
  nonce: string;
}

export interface PayoutSplitSpec {
  agentId: string;
  recipient: AddressHex;
  bps: number;
  role: string;
}

export interface ComputedSplitPayout extends PayoutSplitSpec {
  amountMicroUsdc: number;
  amountUsdc: number;
}

export type EscrowLifecycleStatus = "LOCKED" | "VERIFIED_RELEASED" | "REFUNDED" | "DISPUTED";

export interface X402EscrowRecord {
  escrowId: string;
  workflowId: string;
  runId: string;
  amountMicroUsdc: number;
  amountUsdc: number;
  status: EscrowLifecycleStatus;
  headerEncoded: string;
  bindingHash: Hex;
  verifierType: X402PaymentHeader["verifierType"];
  proofHash: Hex;
  failureReason?: string;
  splits: ComputedSplitPayout[];
  createdAt: string;
  settledAt?: string;
}

export interface AgentCard8004 {
  id: string;
  onChainId: number;
  name: string;
  role: string;
  operator: AddressHex;
  principal: AddressHex;
  kyaHash: Hex;
  endpoint: string;
  mcpTools: string[];
  rateMicroUsdc: number;
  completedTasks: number;
  failedTasks: number;
  reputationScore: number;
  active: boolean;
  createdAt: string;
}

export interface CompiledInvariantRule {
  id: string;
  name: string;
  expression: string;
  thresholdLabel: string;
  enforcementMode: "SHADOW" | "RATE_LIMIT" | "HARD_REVERT";
  active: boolean;
  falsePositiveRatePct: number;
  benignReplayCount: number;
  foundrySnippet: string;
  firewallRuleJson: string;
  hookCalldata: Hex;
}

export interface VaultRiskProofPayload {
  proofId: string;
  vaultId: string;
  scenarioId: string;
  proposalId: string;
  projectedBadDebtBeforeUsd: number;
  projectedBadDebtAfterUsd: number;
  instantLiquidityPctAfter: number;
  stressScenarioHash: Hex;
  summary: string;
}

export interface CrossOsProtocolMessage {
  protocol: "aegismesh-x402" | "sentineltwin-guard" | "curator-erc4626";
  version: "1.0";
  originOs: string;
  targetStandard: "ERC-7579" | "ERC-7715" | "x402" | "ERC-8004" | "ERC-4626" | "EIP-712";
  payloadHash: Hex;
  timestamp: string;
  metadata: Record<string, unknown>;
}

export interface EvmDecodedEvent {
  eventName: string;
  args: Record<string, string>;
  address: AddressHex;
}

export interface EvmDeploymentReceipt {
  contractName: string;
  contractAddress: AddressHex;
  deployer: AddressHex;
  txHash: Hex;
  blockNumber: number;
  blockTimestamp: number;
  gasUsed: string;
  bytecodeSizeBytes: number;
}

export interface EvmExecutionReceipt {
  status: "SUCCESS" | "REVERTED";
  contractName: string;
  contractAddress: AddressHex;
  caller: AddressHex;
  functionName: string;
  selector: Hex;
  calldata: Hex;
  txHash: Hex;
  blockNumber: number;
  blockTimestamp: number;
  gasUsed: string;
  staticCall: boolean;
  returnData?: unknown;
  decodedError?: string;
  decodedErrorArgs?: string[];
  events: EvmDecodedEvent[];
}

export interface EvmStatusSnapshot {
  engine: "@ethereumjs/vm";
  hardfork: string;
  blockNumber: number;
  blockTimestamp: number;
  txCount: number;
  totalGasUsed: string;
  deployedContracts: Record<string, AddressHex>;
}

export interface LiveRpcSnapshot {
  connected: boolean;
  mode: "live-rpc" | "embedded-evm-local";
  rpcUrl: string;
  chainId?: number;
  blockNumber?: string;
  gasPriceGwei?: string;
  checkedAt: string;
  error?: string;
}

export interface BytecodeInspectionReport {
  address: AddressHex;
  rpcUrl: string;
  connected: boolean;
  bytecodeSizeBytes: number;
  hasCode: boolean;
  isEip1967ProxyHint: boolean;
  opcodesDetected: {
    delegatecall: boolean;
    selfdestruct: boolean;
    origin: boolean;
    create2: boolean;
  };
  riskFlags: string[];
  error?: string;
}

export interface LiveEventEnvelope {
  id: string;
  service: string;
  topic: string;
  severity: "info" | "warn" | "critical";
  summary: string;
  timestamp: string;
  payload?: Record<string, unknown>;
}

