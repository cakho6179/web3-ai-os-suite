import { randomUUID } from "node:crypto";
import { performance } from "node:perf_hooks";
import type {
  TaintLabel,
  TaintTraceEvent,
  ToolSinkClass,
} from "../shared/types.js";

const EXTERNAL_SINKS = new Set([
  "http.post",
  "email.send",
  "webhook.call",
  "slack.external",
  "s3.public_put",
  "dns.exfil",
]);

const WRITE_TOOLS = new Set([
  "db.update",
  "stripe.refund",
  "git.push",
  "crm.write",
  "erp.post_journal",
  "invoice.approve",
]);

const SENSITIVE_TAINTS: readonly TaintLabel[] = [
  "secret:env",
  "pii:customer",
  "tainted:external_email",
];

export interface TaintRule {
  id: string;
  name: string;
  sinkClass: ToolSinkClass;
  blockedTaints: TaintLabel[];
  action: "block" | "require_approval";
  rationale: string;
}

export const CAMEL_POLICY_RULES: readonly TaintRule[] = [
  {
    id: "CAMEL-EXFIL-001",
    name: "Secret Material to External Sink",
    sinkClass: "external_sink",
    blockedTaints: ["secret:env"],
    action: "block",
    rationale: "Credentials, API keys, or environment secrets must never cross an external egress boundary.",
  },
  {
    id: "CAMEL-EXFIL-002",
    name: "Customer PII Exfiltration Guard",
    sinkClass: "external_sink",
    blockedTaints: ["pii:customer"],
    action: "block",
    rationale: "Customer PII cannot be sent to external webhooks, emails, or HTTP endpoints without de-identification.",
  },
  {
    id: "CAMEL-INJ-003",
    name: "Indirect Prompt-Injection Control-Flow Quarantine",
    sinkClass: "external_sink",
    blockedTaints: ["tainted:external_email"],
    action: "block",
    rationale: "Content tainted by untrusted external email cannot trigger outbound network or email sinks.",
  },
  {
    id: "CAMEL-WRITE-004",
    name: "Untrusted Taint Write-Path Poisoning Guard",
    sinkClass: "internal_write",
    blockedTaints: ["tainted:external_email", "secret:env"],
    action: "block",
    rationale: "Write-path mutations cannot execute directly from untrusted email instructions or secret contexts.",
  },
  {
    id: "CAMEL-APPROVE-005",
    name: "Production State Mutation Gate",
    sinkClass: "internal_write",
    blockedTaints: [],
    action: "require_approval",
    rationale: "All production write-path mutations pause for pre-state snapshot capture and human approval.",
  },
];

export function classifyToolSink(tool: string): ToolSinkClass {
  const normalized = tool.trim().toLowerCase();
  if (
    normalized === "email.read" ||
    normalized === "inbox.read" ||
    normalized.endsWith(".read") ||
    normalized.endsWith(".get") ||
    normalized.endsWith(".list") ||
    normalized.endsWith(".search") ||
    normalized.endsWith(".query") ||
    normalized.endsWith(".summarize") ||
    normalized.endsWith(".analyze")
  ) {
    return "internal_read";
  }
  if (
    EXTERNAL_SINKS.has(normalized) ||
    normalized.startsWith("http.") ||
    normalized.startsWith("email.") ||
    normalized.startsWith("webhook.") ||
    normalized.startsWith("fetch") ||
    normalized.startsWith("curl") ||
    normalized.startsWith("slack.") ||
    normalized.startsWith("s3.")
  ) {
    return "external_sink";
  }
  if (
    WRITE_TOOLS.has(normalized) ||
    normalized.endsWith(".write") ||
    normalized.endsWith(".update") ||
    normalized.endsWith(".delete") ||
    normalized.endsWith(".put") ||
    normalized.endsWith(".post") ||
    normalized.endsWith(".refund") ||
    normalized.endsWith(".push") ||
    normalized.endsWith(".approve")
  ) {
    return "internal_write";
  }
  // Unknown tools require approval by default rather than silently bypassing policy gates.
  return "internal_write";
}

export function mergeTaints(
  existing: readonly TaintLabel[],
  incoming: readonly TaintLabel[]
): TaintLabel[] {
  const set = new Set<TaintLabel>();
  for (const label of existing) set.add(label);
  for (const label of incoming) set.add(label);
  if (set.size === 0) set.add("public");
  if (set.size > 1 && set.has("public")) {
    set.delete("public");
  }
  return Array.from(set);
}

export interface EvaluateTaintInput {
  sessionId: string;
  missionId: string;
  missionCode: string;
  agentId: string;
  agentName: string;
  stepId: string;
  tool: string;
  sessionTaints: readonly TaintLabel[];
  stepInputTaints: readonly TaintLabel[];
  stepOutputTaints: readonly TaintLabel[];
  timestamp?: string;
}

export interface EvaluateTaintResult {
  decision: "allow" | "block" | "require_approval";
  sinkClass: ToolSinkClass;
  ruleId: string;
  matchedLabels: TaintLabel[];
  nextSessionTaints: TaintLabel[];
  reason: string;
  latencyMs: number;
  traceEvent: TaintTraceEvent;
}

export function evaluateTaintStep(input: EvaluateTaintInput): EvaluateTaintResult {
  const start = performance.now();
  const sinkClass = classifyToolSink(input.tool);
  const effectiveTaints = mergeTaints(input.sessionTaints, input.stepInputTaints);
  const timestamp = input.timestamp ?? new Date().toISOString();

  let decision: "allow" | "block" | "require_approval" = "allow";
  let ruleId = "CAMEL-SAFE-000";
  let matchedLabels: TaintLabel[] = [];
  let reason = `Allowed ${sinkClass} tool "${input.tool}" within session trust boundary.`;

  if (sinkClass === "external_sink") {
    for (const rule of CAMEL_POLICY_RULES) {
      if (rule.sinkClass !== "external_sink") continue;
      const hits = rule.blockedTaints.filter((t) => effectiveTaints.includes(t));
      if (hits.length > 0) {
        decision = "block";
        ruleId = rule.id;
        matchedLabels = effectiveTaints.filter((t) =>
          SENSITIVE_TAINTS.includes(t)
        );
        reason = `[${rule.id}] ${rule.name}: blocked "${input.tool}" carrying taint [${matchedLabels.join(", ")}]. ${rule.rationale}`;
        break;
      }
    }
  } else if (sinkClass === "internal_write") {
    const poisoned = ["tainted:external_email", "secret:env"].filter((t) =>
      effectiveTaints.includes(t as TaintLabel)
    ) as TaintLabel[];
    if (poisoned.length > 0) {
      decision = "block";
      ruleId = "CAMEL-WRITE-004";
      matchedLabels = poisoned;
      reason = `[CAMEL-WRITE-004] Untrusted Taint Write-Path Poisoning Guard: blocked write "${input.tool}" influenced by [${poisoned.join(", ")}].`;
    } else {
      decision = "require_approval";
      ruleId = "CAMEL-APPROVE-005";
      matchedLabels = effectiveTaints.includes("pii:customer") ? ["pii:customer"] : [];
      reason = `Production State Mutation Gate: paused "${input.tool}" for snapshot capture and human approval.`;
    }
  } else {
    // Safe internal read/summary; propagate output taints only when allowed
    if (effectiveTaints.some((t) => SENSITIVE_TAINTS.includes(t))) {
      reason = `Allowed internal read "${input.tool}" inside quarantined context [${effectiveTaints.join(", ")}]. Egress remains blocked.`;
    }
  }

  const nextSessionTaints =
    decision === "block"
      ? effectiveTaints
      : mergeTaints(effectiveTaints, input.stepOutputTaints);

  const latencyMs = Number(Math.max(0.08, performance.now() - start).toFixed(3));

  const traceEvent: TaintTraceEvent = {
    id: `trc-${randomUUID().slice(0, 8)}`,
    sessionId: input.sessionId,
    missionId: input.missionId,
    missionCode: input.missionCode,
    agentId: input.agentId,
    agentName: input.agentName,
    stepId: input.stepId,
    tool: input.tool,
    sinkClass,
    accumulatedTaints: effectiveTaints,
    matchedLabels,
    decision,
    ruleId,
    reason,
    latencyMs,
    timestamp,
  };

  return {
    decision,
    sinkClass,
    ruleId,
    matchedLabels,
    nextSessionTaints,
    reason,
    latencyMs,
    traceEvent,
  };
}
