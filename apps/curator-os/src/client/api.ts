import type {
  ApiResponse,
  AuditBundle,
  AuditEntry,
  AuditVerificationResult,
  SystemHealth,
} from "@hackathon/core";
import type {
  CompiledContractArtifact,
  LiveRpcSnapshot,
  VaultGuardrailConfig,
} from "@hackathon/web3-core";
import type {
  CrossOsVerificationReport,
  CuratorEvmStatus,
  EvmTxReceipt,
  HydratedCuratorState,
  LiveYieldSyncReport,
  LpRiskMemo,
  LpRiskProofCard,
  ProofCoSigner,
  RebalanceProposal,
  RiskAgentAlert,
  StressScenarioRecord,
  TimelockQueueEntry,
} from "../shared/types.js";

async function parseJson<T>(res: Response): Promise<ApiResponse<T>> {
  const payload = (await res.json()) as ApiResponse<T>;
  return payload;
}

export class ApiError extends Error {
  status: number;
  data?: unknown;

  constructor(message: string, status: number, data?: unknown) {
    super(message);
    this.status = status;
    this.data = data;
  }
}

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    headers: {
      "Content-Type": "application/json",
      ...(init?.headers ?? {}),
    },
    ...init,
  });
  const body = await parseJson<T>(res);
  if (!res.ok || !body.ok || body.data === undefined) {
    throw new ApiError(
      body.error ?? `Request failed with status ${res.status}`,
      res.status,
      body.data
    );
  }
  return body.data;
}

export const curatorApi = {
  getHealth: () =>
    request<SystemHealth & { contractsCompiled: number }>("/api/health"),

  getState: () => request<HydratedCuratorState>("/api/state"),

  getEvmStatus: () => request<CuratorEvmStatus>("/api/evm/status"),

  getLiveNetwork: () => request<LiveRpcSnapshot>("/api/network/live"),

  getContracts: () =>
    request<{
      contracts: CompiledContractArtifact[];
      totalCompiled: number;
      totalErrors: number;
    }>("/api/contracts"),

  syncLiveYields: () =>
    request<{
      report: LiveYieldSyncReport;
      state: HydratedCuratorState;
    }>("/api/markets/sync-live", {
      method: "POST",
    }),

  runStressTest: (input: {
    vaultId: string;
    scenarioName?: string;
    presetKey?: string;
    collateralDepegPct: number;
    ethCrashPct: number;
    dexLiquidityDropPct: number;
    oracleFreeze: boolean;
    whaleRedemptionPct: number;
  }) =>
    request<{
      scenario: StressScenarioRecord;
      alerts: RiskAgentAlert[];
      state: HydratedCuratorState;
    }>("/api/stress-test", {
      method: "POST",
      body: JSON.stringify(input),
    }),

  synthesizeProposals: (input: { vaultId: string; scenarioId?: string }) =>
    request<{
      proposals: RebalanceProposal[];
      alerts: RiskAgentAlert[];
      state: HydratedCuratorState;
    }>("/api/proposals/synthesize", {
      method: "POST",
      body: JSON.stringify(input),
    }),

  submitCustomProposal: (input: {
    vaultId: string;
    scenarioId?: string;
    title?: string;
    targetMarketId: string;
    targetAllocationPct: number;
    rolePath?: "SENTINEL_FAST_PATH" | "CURATOR_TIMELOCK_PATH";
  }) =>
    request<{
      proposal: RebalanceProposal;
      state: HydratedCuratorState;
    }>("/api/proposals/custom", {
      method: "POST",
      body: JSON.stringify(input),
    }),

  crossVerifyProposal: (id: string) =>
    request<{
      report: CrossOsVerificationReport;
      state: HydratedCuratorState;
    }>(`/api/proposals/${encodeURIComponent(id)}/cross-verify`, {
      method: "POST",
    }),

  executeProposal: (id: string) =>
    request<{
      proposal: RebalanceProposal;
      timelock: TimelockQueueEntry | null;
      proof: LpRiskProofCard | null;
      evmReceipts?: EvmTxReceipt[];
      state: HydratedCuratorState;
    }>(`/api/proposals/${encodeURIComponent(id)}/execute`, {
      method: "POST",
    }),

  acceptTimelock: (id: string, advanceEvmClock = true) =>
    request<{
      timelock: TimelockQueueEntry;
      proposal: RebalanceProposal | null;
      receipt?: EvmTxReceipt;
      state: HydratedCuratorState;
    }>(`/api/timelocks/${encodeURIComponent(id)}/accept`, {
      method: "POST",
      body: JSON.stringify({ advanceEvmClock }),
    }),

  updateGuardrails: (patch: Partial<VaultGuardrailConfig>) =>
    request<{
      guardrails: VaultGuardrailConfig;
      state: HydratedCuratorState;
    }>("/api/guardrails", {
      method: "PATCH",
      body: JSON.stringify(patch),
    }),

  getProofs: () => request<LpRiskProofCard[]>("/api/proofs"),

  verifyProof: (id: string) =>
    request<{
      proofId: string;
      valid: boolean;
      evmAnchoredVerified?: boolean;
      signer: string;
      signerRole: string;
      payloadHash: string;
      verifiedAt: string;
    }>(`/api/proofs/${encodeURIComponent(id)}/verify`, {
      method: "POST",
    }),

  generateProofMemo: (id: string) =>
    request<{
      memo: LpRiskMemo;
      state: HydratedCuratorState;
    }>(`/api/proofs/${encodeURIComponent(id)}/memo`, {
      method: "POST",
    }),

  coSignProof: (id: string, input: { signer: string; signature: string }) =>
    request<{
      proofId: string;
      coSigner: ProofCoSigner;
      state: HydratedCuratorState;
    }>(`/api/proofs/${encodeURIComponent(id)}/cosign`, {
      method: "POST",
      body: JSON.stringify(input),
    }),

  getAudit: () =>
    request<{
      verification: AuditVerificationResult;
      entries: AuditEntry[];
    }>("/api/audit"),

  exportAudit: () => request<AuditBundle>("/api/audit/export"),
};
