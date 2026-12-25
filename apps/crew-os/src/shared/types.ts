import type { AuditEntry, Severity } from "@hackathon/core";

export type TaintLabel =
  | "public"
  | "tainted:external_email"
  | "secret:env"
  | "pii:customer";

export type ToolSinkClass = "internal_read" | "internal_write" | "external_sink";

export type AgentStatus = "active" | "suspended" | "offboarded";
export type TrustTier = "T1_supervised" | "T2_guarded" | "T3_autonomous";
export type Department =
  | "Support"
  | "Revenue Ops"
  | "Finance"
  | "Engineering"
  | "Procurement";

export interface DigitalAgent {
  id: string;
  name: string;
  handle: string;
  role: string;
  department: Department;
  humanManager: string;
  status: AgentStatus;
  trustTier: TrustTier;
  mcpTools: string[];
  credentialTtlMinutes: number;
  credentialIssuedAt: string | null;
  credentialExpiresAt: string | null;
  credentialActive: boolean;
  dailyBudgetUsd: number;
  dailySpendUsd: number;
  maxStepsPerMission: number;
  boundSopIds: string[];
  lastActiveAt: string;
  createdAt: string;
}

export interface SopVersion {
  version: number;
  content: string;
  clauses: string[];
  author: string;
  changeNote: string;
  publishedAt: string;
}

export interface SopDocument {
  id: string;
  code: string;
  title: string;
  department: Department;
  currentVersion: number;
  status: "active" | "draft" | "archived";
  boundAgentIds: string[];
  versions: SopVersion[];
  updatedAt: string;
}

export type MissionStatus =
  | "queued"
  | "running"
  | "awaiting_approval"
  | "completed"
  | "rolled_back"
  | "blocked";

export type MissionStepKind =
  | "read"
  | "analyze"
  | "write"
  | "external_send";

export interface PlannedMutation {
  table: keyof ProductionRecords;
  recordId: string;
  patch: Record<string, unknown>;
  description: string;
}

export interface MissionStep {
  id: string;
  order: number;
  label: string;
  kind: MissionStepKind;
  tool: string;
  inputTaints: TaintLabel[];
  outputTaints: TaintLabel[];
  estimatedCostUsd: number;
  targetSummary: string;
  mutation?: PlannedMutation;
  status: "pending" | "allowed" | "blocked" | "awaiting_approval" | "applied" | "reverted" | "halted";
  executedAt?: string;
}

export interface Mission {
  id: string;
  code: string;
  title: string;
  description: string;
  department: Department;
  agentId: string;
  ownerHuman: string;
  status: MissionStatus;
  priority: "normal" | "high" | "critical";
  sopIds: string[];
  sessionId: string;
  estimatedHumanHours: number;
  steps: MissionStep[];
  totalCostUsd: number;
  tags: string[];
  blockedReason?: string;
  createdAt: string;
  updatedAt: string;
}

export interface TaintTraceEvent {
  id: string;
  sessionId: string;
  missionId: string;
  missionCode: string;
  agentId: string;
  agentName: string;
  stepId: string;
  tool: string;
  sinkClass: ToolSinkClass;
  accumulatedTaints: TaintLabel[];
  matchedLabels: TaintLabel[];
  decision: "allow" | "block" | "require_approval";
  ruleId: string;
  reason: string;
  latencyMs: number;
  timestamp: string;
}

export interface FieldDiff {
  table: keyof ProductionRecords;
  recordId: string;
  field: string;
  before: unknown;
  after: unknown;
}

export interface ApprovalItem {
  id: string;
  sessionId: string;
  missionId: string;
  missionCode: string;
  stepId: string;
  agentId: string;
  agentName: string;
  tool: string;
  severity: Severity;
  summary: string;
  riskRationale: string;
  mutation: PlannedMutation;
  preSnapshot: Record<string, unknown>;
  proposedDiff: FieldDiff[];
  status: "pending" | "approved" | "rejected";
  decisionReason?: string;
  decidedBy?: string;
  decidedAt?: string;
  createdAt: string;
}

export interface StateSnapshot {
  id: string;
  sessionId: string;
  missionId: string;
  stepId: string;
  table: keyof ProductionRecords;
  recordId: string;
  beforeState: Record<string, unknown>;
  afterState: Record<string, unknown>;
  capturedAt: string;
  reverted: boolean;
}

export interface RollbackRecord {
  id: string;
  sessionId: string;
  missionId: string;
  missionCode: string;
  actor: string;
  reason: string;
  restoredCount: number;
  diffs: FieldDiff[];
  rolledBackAt: string;
}

export interface MissionSession {
  id: string;
  missionId: string;
  missionCode: string;
  agentId: string;
  agentName: string;
  status: "open" | "awaiting_approval" | "committed" | "blocked" | "halted" | "rolled_back";
  taintLabels: TaintLabel[];
  stepsExecuted: number;
  totalCostUsd: number;
  snapshotCount: number;
  lastActivityAt: string;
  startedAt: string;
  canRollback: boolean;
}

export interface CircuitBreakerEvent {
  id: string;
  agentId: string;
  agentName: string;
  missionId: string;
  missionCode: string;
  triggerType: "daily_budget_exceeded" | "max_steps_exceeded";
  observedValue: number;
  thresholdValue: number;
  actionTaken: "halted_mission" | "suspended_agent";
  message: string;
  timestamp: string;
}

export interface CustomerRecord {
  id: string;
  name: string;
  email: string;
  tier: "enterprise" | "growth" | "starter";
  status: "active" | "flagged" | "vip_hold";
  lifetimeValueUsd: number;
  lastNote: string;
}

export interface OrderRecord {
  id: string;
  customerId: string;
  amountUsd: number;
  status: "paid" | "shipped" | "refund_pending" | "refunded" | "disputed";
  refundAmountUsd: number;
  updatedBy: string;
}

export interface InvoiceRecord {
  id: string;
  vendor: string;
  amountUsd: number;
  status: "pending" | "reconciled" | "approved" | "flagged";
  dueDate: string;
  glCode: string;
}

export interface RepoStateRecord {
  id: string;
  repo: string;
  branch: string;
  commitSha: string;
  releaseTag: string;
  deployStatus: "green" | "canary" | "locked" | "rollback_required";
}

export interface ProductionRecords {
  customers: CustomerRecord[];
  orders: OrderRecord[];
  invoices: InvoiceRecord[];
  repoState: RepoStateRecord[];
}

export interface FinOpsDepartmentRow {
  department: Department;
  agentCount: number;
  totalSpendUsd: number;
  dailyBudgetUsd: number;
  utilizationPct: number;
  humanHoursSaved: number;
  estimatedSavingsUsd: number;
  roiMultiple: number;
}

export interface FinOpsAgentRow {
  agentId: string;
  agentName: string;
  department: Department;
  status: AgentStatus;
  dailySpendUsd: number;
  dailyBudgetUsd: number;
  utilizationPct: number;
  missionsCompleted: number;
  humanHoursSaved: number;
  roiMultiple: number;
}

export interface FinOpsMissionRow {
  missionId: string;
  missionCode: string;
  title: string;
  department: Department;
  agentName: string;
  status: MissionStatus;
  costUsd: number;
  humanHoursSaved: number;
  estimatedValueUsd: number;
  roiMultiple: number;
}

export interface FinOpsSummary {
  totalSpendUsd: number;
  totalDailyBudgetUsd: number;
  overallUtilizationPct: number;
  totalHumanHoursSaved: number;
  blendedHourlyRateUsd: number;
  totalEstimatedSavingsUsd: number;
  overallRoiMultiple: number;
  circuitBreakerCount: number;
  byDepartment: FinOpsDepartmentRow[];
  byAgent: FinOpsAgentRow[];
  byMission: FinOpsMissionRow[];
  circuitBreakers: CircuitBreakerEvent[];
}

export interface CrewState {
  companyName: string;
  agents: DigitalAgent[];
  sops: SopDocument[];
  missions: Mission[];
  sessions: MissionSession[];
  approvals: ApprovalItem[];
  taintEvents: TaintTraceEvent[];
  snapshots: StateSnapshot[];
  rollbacks: RollbackRecord[];
  circuitBreakers: CircuitBreakerEvent[];
  records: ProductionRecords;
  auditEntries: AuditEntry[];
}
