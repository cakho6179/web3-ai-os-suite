import type { ApiResponse, AuditBundle, AuditEntry, AuditVerificationResult, SystemHealth } from "@hackathon/core";
import {
  buildX402Header,
  type AddressHex,
  type AgentCard8004,
  type Eip712SignatureEnvelope,
  type EvmExecutionReceipt,
  type PolicyRule7579,
  type X402EscrowRecord,
} from "@hackathon/web3-core";
import type {
  AegisEvmStatusResponse,
  AegisMeshSnapshot,
  AiArchitectResponse,
  ComposableWorkflow,
  ContractsBundleResponse,
  CreatePolicyInput,
  CreateWorkflowInput,
  CrossOsAuthorizeResponse,
  EscalationApproval,
  LiveNetworkResponse,
  PatchPolicyInput,
  RegisterAgentInput,
  ReplayDiffResult,
  RunWorkflowInput,
  SessionGrant7715,
  WorkflowRunRecord,
  X402ChallengeInvoice,
  X402HandshakeResponse,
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
  evmReceipts?: EvmExecutionReceipt[];
}

export interface CrossOsAuthorizeInput {
  originOs: string;
  target: AddressHex;
  selector: string;
  amountUsdc: number;
  slippageBps?: number;
  currentDrawdownBps?: number;
  policyId?: string;
}

export interface ClientX402HandshakeResult extends X402HandshakeResponse {
  paymentHeader: string;
}

export const aegisApi = {
  getHealth: () =>
    apiRequest<SystemHealth & { contractsCompiled: number; evmReady?: boolean }>("/api/health"),

  getState: () => apiRequest<AegisMeshSnapshot>("/api/state"),

  getEvmStatus: () => apiRequest<AegisEvmStatusResponse>("/api/evm/status"),

  getLiveNetwork: (rpcUrl?: string) =>
    apiRequest<LiveNetworkResponse>(
      rpcUrl ? `/api/network/live?rpcUrl=${encodeURIComponent(rpcUrl)}` : "/api/network/live"
    ),

  getContracts: () => apiRequest<ContractsBundleResponse>("/api/contracts"),

  createWorkflow: (input: CreateWorkflowInput) =>
    apiRequest<ComposableWorkflow>("/api/workflows", {
      method: "POST",
      body: JSON.stringify(input),
    }),

  aiArchitectWorkflow: (prompt: string, policyId?: string) =>
    apiRequest<AiArchitectResponse>("/api/workflows/ai-architect", {
      method: "POST",
      body: JSON.stringify({ prompt, policyId }),
    }),

  runWorkflow: (workflowId: string, input: RunWorkflowInput) =>
    apiRequest<RunExecutionResponse>(`/api/workflows/${workflowId}/run`, {
      method: "POST",
      body: JSON.stringify(input),
    }),

  runX402ResourceHandshake: async (agentId: string): Promise<ClientX402HandshakeResult> => {
    const resourceUrl = `/api/x402/resource/${encodeURIComponent(agentId)}`;
    const challengeRes = await fetch(resourceUrl, { method: "GET" });
    const challengeHeader = challengeRes.headers.get("x-payment-required") ?? "";
    const challengeJson = (await challengeRes.json()) as {
      ok?: boolean;
      error?: string;
      invoice?: X402ChallengeInvoice;
    };

    if (challengeRes.status !== 402 || !challengeHeader || !challengeJson.invoice) {
      throw new Error(
        challengeJson.error ?? `Expected HTTP 402 challenge, received ${challengeRes.status}`
      );
    }

    const inv = challengeJson.invoice;
    const paymentHeader = buildX402Header({
      version: inv.version,
      escrowId: inv.escrowId,
      workflowId: inv.workflowId,
      payer: inv.payer,
      amountMicroUsdc: inv.amountMicroUsdc,
      asset: inv.asset,
      chainId: inv.chainId,
      verifierType: inv.verifierType,
      deliverableSpecHash: inv.deliverableSpecHash,
      deadline: inv.deadline,
      nonce: inv.nonce,
    });

    const settleRes = await fetch(resourceUrl, {
      method: "GET",
      headers: { "X-PAYMENT": paymentHeader },
    });
    const settlementHeader = settleRes.headers.get("x-payment-response") ?? "";
    const settleJson = (await settleRes.json()) as ApiResponse<{
      escrow: X402EscrowRecord;
      evmReceipts: EvmExecutionReceipt[];
    }>;

    if (!settleRes.ok || !settleJson.ok || !settleJson.data) {
      throw new Error(settleJson.error ?? `x402 settlement failed (${settleRes.status})`);
    }

    return {
      challengeStatus: challengeRes.status,
      challengeHeader,
      invoice: inv,
      paymentHeader,
      settlementStatus: settleRes.status,
      settlementHeader,
      escrow: settleJson.data.escrow,
      evmReceipts: settleJson.data.evmReceipts,
    };
  },

  crossOsAuthorize: (input: CrossOsAuthorizeInput) =>
    apiRequest<CrossOsAuthorizeResponse>("/api/cross-os/authorize", {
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
