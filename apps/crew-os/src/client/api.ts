import type {
  ApiResponse,
  AuditEntry,
  AuditVerificationResult,
  SystemHealth,
} from "@hackathon/core";
import type {
  ApprovalItem,
  CircuitBreakerEvent,
  CrewState,
  Department,
  DigitalAgent,
  FinOpsSummary,
  Mission,
  MissionSession,
  MissionStepKind,
  RollbackRecord,
  SopDocument,
  StateSnapshot,
  TaintLabel,
  TrustTier,
} from "../shared/types.js";

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) },
    ...init,
  });
  const raw = await res.text();
  let payload: ApiResponse<T>;
  try {
    payload = JSON.parse(raw) as ApiResponse<T>;
  } catch {
    throw new Error(`Invalid JSON response (${res.status})`);
  }
  if (!res.ok || !payload.ok || payload.data === undefined) {
    throw new Error(payload.error || `Request failed (${res.status})`);
  }
  return payload.data;
}

export const crewApi = {
  health: () => requestJson<SystemHealth>("/api/health"),
  state: () => requestJson<CrewState>("/api/state"),
  finops: () => requestJson<FinOpsSummary>("/api/finops"),
  audit: (q = "", outcome = "all") =>
    requestJson<{ entries: AuditEntry[]; total: number }>(
      `/api/audit?q=${encodeURIComponent(q)}&outcome=${encodeURIComponent(outcome)}`
    ),
  verifyAudit: () => requestJson<AuditVerificationResult>("/api/audit/verify"),

  createAgent: (input: {
    name: string;
    role: string;
    department: Department;
    humanManager: string;
    trustTier: TrustTier;
    mcpTools: string[];
    credentialTtlMinutes: number;
    dailyBudgetUsd: number;
    maxStepsPerMission: number;
  }) =>
    requestJson<DigitalAgent>("/api/agents", {
      method: "POST",
      body: JSON.stringify(input),
    }),

  patchAgent: (
    id: string,
    input: Partial<
      Pick<
        DigitalAgent,
        | "name"
        | "role"
        | "humanManager"
        | "status"
        | "trustTier"
        | "mcpTools"
        | "credentialTtlMinutes"
        | "dailyBudgetUsd"
        | "maxStepsPerMission"
        | "boundSopIds"
      >
    >
  ) =>
    requestJson<DigitalAgent>(`/api/agents/${encodeURIComponent(id)}`, {
      method: "PATCH",
      body: JSON.stringify(input),
    }),

  offboardAgent: (id: string) =>
    requestJson<DigitalAgent>(`/api/agents/${encodeURIComponent(id)}/offboard`, {
      method: "POST",
    }),

  createSop: (input: {
    code: string;
    title: string;
    department: Department;
    content: string;
    clauses: string[];
    author: string;
    boundAgentIds: string[];
  }) =>
    requestJson<SopDocument>("/api/sops", {
      method: "POST",
      body: JSON.stringify(input),
    }),

  publishSopVersion: (
    id: string,
    input: {
      title?: string;
      content: string;
      clauses: string[];
      author: string;
      changeNote: string;
      boundAgentIds?: string[];
    }
  ) =>
    requestJson<SopDocument>(`/api/sops/${encodeURIComponent(id)}`, {
      method: "PATCH",
      body: JSON.stringify(input),
    }),

  createMission: (input: {
    title: string;
    description: string;
    department: Department;
    agentId: string;
    ownerHuman: string;
    priority: "normal" | "high" | "critical";
    estimatedHumanHours: number;
    sopIds: string[];
    tags: string[];
    steps: Array<{
      label: string;
      kind: MissionStepKind;
      tool: string;
      inputTaints: TaintLabel[];
      outputTaints: TaintLabel[];
      estimatedCostUsd: number;
      targetSummary: string;
    }>;
  }) =>
    requestJson<Mission>("/api/missions", {
      method: "POST",
      body: JSON.stringify(input),
    }),

  runMission: (id: string) =>
    requestJson<{ mission: Mission; session: MissionSession }>(
      `/api/missions/${encodeURIComponent(id)}/run`,
      { method: "POST" }
    ),

  simulateAttack: () =>
    requestJson<{ mission: Mission; session: MissionSession }>(
      "/api/missions/simulate-attack",
      { method: "POST" }
    ),

  simulateRunaway: () =>
    requestJson<{
      mission: Mission;
      session: MissionSession;
      circuitBreaker?: CircuitBreakerEvent;
    }>("/api/missions/simulate-runaway", { method: "POST" }),

  decideApproval: (
    id: string,
    input: { decision: "approve" | "reject"; reason: string; decidedBy: string }
  ) =>
    requestJson<{ approval: ApprovalItem; snapshot: StateSnapshot | null }>(
      `/api/approvals/${encodeURIComponent(id)}/decide`,
      { method: "POST", body: JSON.stringify(input) }
    ),

  rollbackSession: (id: string, actor = "human:executive", reason?: string) =>
    requestJson<RollbackRecord>(
      `/api/sessions/${encodeURIComponent(id)}/rollback`,
      {
        method: "POST",
        body: JSON.stringify({
          actor,
          reason:
            reason ?? "1-click Time-Machine rollback triggered from control plane",
        }),
      }
    ),
};
