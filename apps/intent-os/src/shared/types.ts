import type { AuditEntry, Severity } from "@hackathon/core";

export type ServiceKind = "gateway" | "api" | "domain" | "ledger" | "agent" | "datastore";

export type InvariantRuleId =
  | "pricing_non_negative"
  | "tenant_cache_isolation"
  | "idempotent_refund"
  | "agent_token_budget"
  | "custom_expression";

export interface ServiceContract {
  id: string;
  name: string;
  protocol: "HTTPS/JSON" | "gRPC" | "RESP/Redis" | "SQL/Postgres" | "Kafka";
  schemaSummary: string;
  slaLatencyMs: number;
  lastUpdatedByPr: string;
  endpoints: string[];
}

export interface ServiceNode {
  id: string;
  name: string;
  kind: ServiceKind;
  owner: string;
  language: string;
  description: string;
  uptimePct: number;
  avgLatencyMs: number;
  monthlyAiCostUsd: number;
  x: number;
  y: number;
  contracts: ServiceContract[];
  docsSummary: string;
}

export interface DependencyEdge {
  id: string;
  from: string;
  to: string;
  protocol: ServiceContract["protocol"];
  label: string;
  criticality: "standard" | "high" | "critical";
}

export interface SpecInvariant {
  id: string;
  ruleId: InvariantRuleId;
  expression: string;
  description: string;
  severity: Severity;
  threshold?: number;
}

export interface ExecutableSpec {
  id: string;
  title: string;
  signalSource: "customer-support" | "production-trace" | "finops-alert" | "security-audit" | "pm-brief";
  signalSummary: string;
  intentStatement: string;
  priority: "P0" | "P1" | "P2";
  status: "draft" | "ready" | "in_execution" | "verified" | "shipped";
  linkedServices: string[];
  invariants: SpecInvariant[];
  createdAt: string;
  updatedAt: string;
  owner: string;
}

export type AgentRole =
  | "Backend Agent"
  | "Frontend Agent"
  | "DB Migration Agent"
  | "Security Verifier";

export interface AgentSubtask {
  id: string;
  agent: AgentRole;
  title: string;
  stage: 0 | 1 | 2;
  dependsOn: string[];
  targetService: string;
  targetFiles: string[];
  invariantTargets: string[];
  status: "queued" | "running" | "completed" | "failed";
  reasoningTrace: string[];
  diffSnippet: string;
  tokensUsed: number;
  costUsd: number;
  durationMs: number;
}

export interface AgentExecutionRun {
  id: string;
  specId: string;
  status: "planned" | "executing" | "completed" | "failed";
  startedAt: string;
  completedAt?: string;
  totalTokens: number;
  totalCostUsd: number;
  totalDurationMs: number;
  subtasks: AgentSubtask[];
  draftPrId?: string;
  summary: string;
}

export interface BehaviorDefectProfile {
  stackedDiscountBug?: boolean;
  tenantCacheLeak?: boolean;
  duplicateRefundBug?: boolean;
  agentTokenSpikeMultiplier?: number;
}

export interface InvariantTraceComparison {
  invariantId: string;
  ruleId: InvariantRuleId;
  expression: string;
  severity: Severity;
  passed: boolean;
  title: string;
  failingInput?: Record<string, unknown>;
  mainOutput?: Record<string, unknown>;
  prOutput?: Record<string, unknown>;
  explanation: string;
  reproducerTest?: string;
  tokenDelta?: {
    mainTokens: number;
    prTokens: number;
    mainCostUsd: number;
    prCostUsd: number;
    budgetUsd: number;
    multiplier: number;
  };
  verifiedFixSummary?: string;
  verifiedFixDiff?: string;
}

export interface BehavioralDiffReport {
  id: string;
  prId: string;
  runAt: string;
  latencyMs: number;
  tracesReplayed: number;
  adversarialMutations: number;
  overallStatus: "pass" | "fail";
  passedInvariants: number;
  failedInvariants: number;
  tokenCostDeltaUsd: number;
  tokenMultiplier: number;
  estimatedSavingsUsd: number;
  comparisons: InvariantTraceComparison[];
  summary: string;
}

export interface PullRequestRecord {
  id: string;
  title: string;
  author: string;
  authorType: "ai-agent" | "human" | "self-heal-agent";
  specId: string;
  runId?: string;
  branch: string;
  status: "open" | "verified" | "merged";
  linkedServices: string[];
  changedFiles: string[];
  diff: string;
  unitTestsPassed: number;
  unitTestsTotal: number;
  aiCostUsd: number;
  linesAdded: number;
  linesRemoved: number;
  duplicationPct: number;
  createdAt: string;
  mergedAt?: string;
  defectProfile: BehaviorDefectProfile;
  fixApplied: boolean;
  latestReport?: BehavioralDiffReport;
}

export interface ProductionIncident {
  id: string;
  title: string;
  severity: Severity;
  status: "open" | "correlated" | "healed";
  serviceId: string;
  detectedAt: string;
  errorClass: string;
  message: string;
  traceId: string;
  samplePayload: Record<string, unknown>;
  latencyMs: number;
  impactedRequests: number;
  stackTrace: string[];
  correlatedPrId?: string;
  correlatedSpecId?: string;
  violatedRuleId?: InvariantRuleId;
  correlationConfidence?: number;
  correlationReason?: string;
  reproducerTest?: string;
  selfHealPrId?: string;
}

export interface TelemetryHistoryPoint {
  sprint: string;
  duplicationPct: number;
  aiCostPerFeatureUsd: number;
  verificationLatencyMs: number;
  invariantPassRatePct: number;
  escapedBugs: number;
}

export interface IntentState {
  workspaceName: string;
  environment: string;
  services: ServiceNode[];
  edges: DependencyEdge[];
  specs: ExecutableSpec[];
  runs: AgentExecutionRun[];
  prs: PullRequestRecord[];
  incidents: ProductionIncident[];
  telemetryHistory: TelemetryHistoryPoint[];
  auditEntries: AuditEntry[];
}

export interface BlastRadiusResult {
  focusType: "spec" | "pr";
  focusId: string;
  focusTitle: string;
  directServices: string[];
  upstreamServices: string[];
  downstreamServices: string[];
  impactedEdges: string[];
  riskScore: number;
  riskLevel: "low" | "medium" | "high" | "critical";
  summary: string;
}

export interface ArchitectureGraphResponse {
  services: ServiceNode[];
  edges: DependencyEdge[];
  blastRadius: BlastRadiusResult | null;
}

export interface TelemetrySnapshot {
  aiCostPerFeatureUsd: number;
  verificationLatencyMs: number;
  invariantPassRatePct: number;
  currentDuplicationPct: number;
  duplicationDeltaPct: number;
  preventedBugSavingsUsd: number;
  blockedTokenWasteUsd: number;
  openRegressionCount: number;
  shippedPrCount: number;
  healedIncidentCount: number;
  totalAgentRuns: number;
  history: TelemetryHistoryPoint[];
  serviceBreakdown: Array<{
    serviceId: string;
    name: string;
    openPrs: number;
    mergedPrs: number;
    openIncidents: number;
    monthlyAiCostUsd: number;
    avgLatencyMs: number;
  }>;
}
