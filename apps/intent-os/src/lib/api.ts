import type { ApiResponse, AuditBundle, AuditEntry, AuditVerificationResult, SystemHealth } from "@hackathon/core";
import type {
  AgentExecutionRun,
  ArchitectureGraphResponse,
  BehavioralDiffReport,
  ExecutableSpec,
  IntentState,
  ProductionIncident,
  PullRequestRecord,
  TelemetrySnapshot,
} from "../shared/types";

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, {
    headers: {
      "Content-Type": "application/json",
      ...(init?.headers ?? {}),
    },
    ...init,
  });
  const raw = await res.text();
  let json: ApiResponse<T>;
  try {
    json = JSON.parse(raw) as ApiResponse<T>;
  } catch {
    throw new Error(`Invalid JSON response (${res.status})`);
  }
  if (!res.ok || !json.ok || json.data === undefined) {
    throw new Error(json.error ?? `HTTP ${res.status}`);
  }
  return json.data;
}

export const intentApi = {
  getHealth: () => request<SystemHealth>("/api/health"),
  getState: () => request<IntentState>("/api/state"),
  createSpec: (payload: {
    title: string;
    signalSource: ExecutableSpec["signalSource"];
    signalSummary: string;
    intentStatement: string;
    priority: ExecutableSpec["priority"];
    linkedServices: string[];
    invariants: Array<{
      expression: string;
      description?: string;
      severity?: "info" | "low" | "medium" | "high" | "critical";
    }>;
  }) =>
    request<ExecutableSpec>("/api/specs", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  patchSpec: (id: string, payload: Partial<ExecutableSpec>) =>
    request<ExecutableSpec>(`/api/specs/${encodeURIComponent(id)}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),
  getArchitecture: (params?: { specId?: string; prId?: string }) => {
    const query = new URLSearchParams();
    if (params?.specId) query.set("specId", params.specId);
    if (params?.prId) query.set("prId", params.prId);
    const qs = query.toString();
    return request<ArchitectureGraphResponse>(`/api/architecture${qs ? `?${qs}` : ""}`);
  },
  decomposeSpec: (specId: string) =>
    request<AgentExecutionRun>(`/api/specs/${encodeURIComponent(specId)}/decompose`, {
      method: "POST",
    }),
  executeRun: (runId: string) =>
    request<{ run: AgentExecutionRun; draftPr: PullRequestRecord }>(
      `/api/runs/${encodeURIComponent(runId)}/execute`,
      { method: "POST" }
    ),
  verifyPr: (prId: string) =>
    request<{ pr: PullRequestRecord; report: BehavioralDiffReport }>(
      `/api/prs/${encodeURIComponent(prId)}/verify`,
      { method: "POST" }
    ),
  applyFixPr: (prId: string) =>
    request<{ pr: PullRequestRecord; report: BehavioralDiffReport }>(
      `/api/prs/${encodeURIComponent(prId)}/apply-fix`,
      { method: "POST" }
    ),
  mergePr: (prId: string) =>
    request<PullRequestRecord>(`/api/prs/${encodeURIComponent(prId)}/merge`, {
      method: "POST",
    }),
  getTelemetry: () => request<TelemetrySnapshot>("/api/telemetry"),
  ingestIncident: (payload: {
    title: string;
    severity: ProductionIncident["severity"];
    serviceId: string;
    errorClass: string;
    message: string;
    samplePayload: Record<string, unknown>;
    latencyMs: number;
    impactedRequests: number;
  }) =>
    request<ProductionIncident>("/api/incidents/ingest", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  selfHealIncident: (incidentId: string) =>
    request<{ incident: ProductionIncident; selfHealPr: PullRequestRecord }>(
      `/api/incidents/${encodeURIComponent(incidentId)}/self-heal`,
      { method: "POST" }
    ),
  getAudit: () => request<AuditEntry[]>("/api/audit"),
  verifyAudit: () => request<AuditVerificationResult>("/api/audit/verify"),
  exportAudit: () => request<AuditBundle>("/api/audit/export"),
};
