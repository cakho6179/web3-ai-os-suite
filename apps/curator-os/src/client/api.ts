import type {
  ApiResponse,
  AuditBundle,
  AuditEntry,
  AuditVerificationResult,
  SystemHealth,
} from "@hackathon/core";
import type {
  CompiledContractArtifact,
  VaultGuardrailConfig,
} from "@hackathon/web3-core";
import type {
  HydratedCuratorState,
  LpRiskProofCard,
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

  getContracts: () =>
    request<{
      contracts: CompiledContractArtifact[];
      totalCompiled: number;
      totalErrors: number;
    }>("/api/contracts"),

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

  executeProposal: (id: string) =>
    request<{
      proposal: RebalanceProposal;
      timelock: TimelockQueueEntry | null;
      proof: LpRiskProofCard | null;
      state: HydratedCuratorState;
    }>(`/api/proposals/${encodeURIComponent(id)}/execute`, {
      method: "POST",
    }),

  acceptTimelock: (id: string) =>
    request<{
      timelock: TimelockQueueEntry;
      proposal: RebalanceProposal | null;
      state: HydratedCuratorState;
    }>(`/api/timelocks/${encodeURIComponent(id)}/accept`, {
      method: "POST",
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
      signer: string;
      signerRole: string;
      payloadHash: string;
      verifiedAt: string;
    }>(`/api/proofs/${encodeURIComponent(id)}/verify`, {
      method: "POST",
    }),

  getAudit: () =>
    request<{
      verification: AuditVerificationResult;
      entries: AuditEntry[];
    }>("/api/audit"),

  exportAudit: () => request<AuditBundle>("/api/audit/export"),
};
