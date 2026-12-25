export type Severity = "info" | "low" | "medium" | "high" | "critical";

export interface ApiResponse<T> {
  ok: boolean;
  data?: T;
  error?: string;
  timestamp: string;
}

export interface SystemHealth {
  service: string;
  version: string;
  status: "healthy" | "degraded";
  uptimeSeconds: number;
  aiMode: "live" | "deterministic-fallback";
  auditEntries: number;
  auditIntegrity: boolean;
  timestamp: string;
}

export interface AuditEntryInput {
  actor: string;
  action: string;
  target: string;
  severity?: Severity;
  outcome: "allowed" | "blocked" | "approved" | "rejected" | "rolled_back" | "recorded";
  summary: string;
  metadata?: Record<string, unknown>;
}

export interface AuditEntry {
  index: number;
  id: string;
  timestamp: string;
  actor: string;
  action: string;
  target: string;
  severity: Severity;
  outcome: "allowed" | "blocked" | "approved" | "rejected" | "rolled_back" | "recorded";
  summary: string;
  metadata: Record<string, unknown>;
  prevHash: string;
  hash: string;
}

export interface AuditVerificationResult {
  valid: boolean;
  count: number;
  brokenAtIndex?: number;
  reason?: string;
}

export interface AuditBundle {
  system: string;
  exportedAt: string;
  verification: AuditVerificationResult;
  entries: AuditEntry[];
}

export interface DomainEvent {
  id: string;
  type: string;
  source: string;
  timestamp: string;
  payload: Record<string, unknown>;
}

export function okResponse<T>(data: T): ApiResponse<T> {
  return {
    ok: true,
    data,
    timestamp: new Date().toISOString(),
  };
}

export function errResponse(error: string): ApiResponse<never> {
  return {
    ok: false,
    error,
    timestamp: new Date().toISOString(),
  };
}
