import type { ApiResponse, AuditBundle, AuditEntry, AuditVerificationResult, SystemHealth } from "@hackathon/core";
import type {
  AgentCard8004,
  Eip712SignatureEnvelope,
  PolicyRule7579,
  X402EscrowRecord,
} from "@hackathon/web3-core";
import type {
  AegisMeshSnapshot,
  ComposableWorkflow,
  ContractsBundleResponse,
  CreatePolicyInput,
  CreateWorkflowInput,
  EscalationApproval,
  PatchPolicyInput,
  RegisterAgentInput,
  ReplayDiffResult,
  RunWorkflowInput,
  SessionGrant7715,
  WorkflowRunRecord,
} from "../shared/types.js";

async function apiRequest<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(init?.headers ?? {}),
    },
  });
  const json = (await res.json()) as ApiResponse<T>;
  if (!res.ok || !json.ok || json.data === undefined) {
    throw new Error(json.error ?? `Request failed (${res.status})`);
  }
  return json.data;
}

export interface RunExecutionResponse {
  run: WorkflowRunRecord;
  escrow: X402EscrowRecord;
  updatedAgents: AgentCard8004[];
  newApproval?: EscalationApproval;
  updatedSpentTodayUsdc: number;
}

export const aegisApi = {
  getHealth: () =>
    apiRequest<SystemHealth & { contractsCompiled: number }>("/api/health"),

  getState: () => apiRequest<AegisMeshSnapshot>("/api/state"),

  getContracts: () => apiRequest<ContractsBundleResponse>("/api/contracts"),

  createWorkflow: (input: CreateWorkflowInput) =>
    apiRequest<ComposableWorkflow>("/api/workflows", {
      method: "POST",
      body: JSON.stringify(input),
    }),

  runWorkflow: (workflowId: string, input: RunWorkflowInput) =>
    apiRequest<RunExecutionResponse>(`/api/workflows/${workflowId}/run`, {
      method: "POST",
      body: JSON.stringify(input),
    }),

  createPolicy: (input: CreatePolicyInput) =>
    apiRequest<{ policy: PolicyRule7579; session: SessionGrant7715 }>("/api/policies", {
      method: "POST",
      body: JSON.stringify(input),
    }),

  patchPolicy: (policyId: string, input: PatchPolicyInput) =>
    apiRequest<PolicyRule7579>(`/api/policies/${policyId}`, {
      method: "PATCH",
      body: JSON.stringify(input),
    }),

  revokeSession: (sessionId: string) =>
    apiRequest<{ session: SessionGrant7715; policy?: PolicyRule7579 }>(
      `/api/sessions/${sessionId}/revoke`,
      { method: "POST" }
    ),

  decideApproval: (approvalId: string, decision: "approve" | "reject", reviewer?: string) =>
    apiRequest<{ approval: EscalationApproval; receipt: Eip712SignatureEnvelope }>(
      `/api/approvals/${approvalId}/decide`,
      {
        method: "POST",
        body: JSON.stringify({ decision, reviewer: reviewer ?? "guardian-multisig" }),
      }
    ),

  replayPolicy: (runId: string, targetPolicyId: string) =>
    apiRequest<ReplayDiffResult>("/api/replay", {
      method: "POST",
      body: JSON.stringify({ runId, targetPolicyId }),
    }),

  registerAgent: (input: RegisterAgentInput) =>
    apiRequest<AgentCard8004>("/api/agents", {
      method: "POST",
      body: JSON.stringify(input),
    }),

  getAudit: (limit = 100) =>
    apiRequest<{ verification: AuditVerificationResult; entries: AuditEntry[] }>(
      `/api/audit?limit=${limit}`
    ),

  exportAudit: async (): Promise<AuditBundle> => {
    const res = await fetch("/api/audit/export");
    if (!res.ok) throw new Error(`Export failed (${res.status})`);
    return (await res.json()) as AuditBundle;
  },
};
