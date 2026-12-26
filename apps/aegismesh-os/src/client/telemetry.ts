import type { X402EscrowRecord } from "@hackathon/web3-core";
import type { WorkflowRunRecord } from "../shared/types.js";

export type MissionStepId = "verified_dag" | "rogue_refund" | "prompt_injection" | "x402_handshake";

export interface MissionStepState {
  id: MissionStepId;
  index: number;
  title: string;
  subtitle: string;
  badge: string;
  done: boolean;
  tone: "emerald" | "amber" | "crimson" | "cyan";
}

export interface MissionTourSummary {
  steps: MissionStepState[];
  completedCount: number;
  totalCount: number;
  percent: number;
}

export function computeMissionTour(params: {
  runs: WorkflowRunRecord[];
  escrows: X402EscrowRecord[];
  sessionCompleted: ReadonlySet<MissionStepId>;
}): MissionTourSummary {
  const { runs, escrows, sessionCompleted } = params;

  const SEEDED_RUN_IDS = new Set(["run-seed-rel-01", "run-seed-ref-01", "run-inj-001"]);
  const liveRuns = runs.filter((r) => !SEEDED_RUN_IDS.has(r.id));

  const hasVerifiedDag =
    sessionCompleted.has("verified_dag") ||
    liveRuns.some((r) => r.mode === "normal" && r.status === "VERIFIED_RELEASED");

  const hasRogueRefund =
    sessionCompleted.has("rogue_refund") ||
    liveRuns.some((r) => r.mode === "rogue_subagent" && r.status === "REFUNDED");

  const hasPromptInjection =
    sessionCompleted.has("prompt_injection") ||
    liveRuns.some((r) => r.mode === "prompt_injection" && r.status === "BLOCKED_FIREWALL");

  const hasX402Handshake =
    sessionCompleted.has("x402_handshake") ||
    escrows.some((e) => e.runId.startsWith("x402-http-") && e.status === "VERIFIED_RELEASED");

  const steps: MissionStepState[] = [
    {
      id: "verified_dag",
      index: 1,
      title: "Verified DAG Settlement",
      subtitle: "Run normal flow & split micro-USDC on EVM",
      badge: hasVerifiedDag ? "SETTLED" : "RUN",
      done: hasVerifiedDag,
      tone: "emerald",
    },
    {
      id: "rogue_refund",
      index: 2,
      title: "Rogue Sub-Agent Refund",
      subtitle: "100% escrow refund + ERC-8004 slash",
      badge: hasRogueRefund ? "REFUNDED" : "SIMULATE",
      done: hasRogueRefund,
      tone: "amber",
    },
    {
      id: "prompt_injection",
      index: 3,
      title: "Prompt-Injection Revert",
      subtitle: "Block 0x095ea7b3 & SelectorNotAllowed",
      badge: hasPromptInjection ? "BLOCKED $0" : "TRIGGER",
      done: hasPromptInjection,
      tone: "crimson",
    },
    {
      id: "x402_handshake",
      index: 4,
      title: "Live HTTP 402 → 200",
      subtitle: "Challenge invoice, sign X-PAYMENT, settle",
      badge: hasX402Handshake ? "HTTP 200" : "HANDSHAKE",
      done: hasX402Handshake,
      tone: "cyan",
    },
  ];

  const completedCount = steps.filter((s) => s.done).length;
  return {
    steps,
    completedCount,
    totalCount: steps.length,
    percent: Math.round((completedCount / steps.length) * 100),
  };
}

export function formatGas(gasUsed: string): string {
  const n = Number(gasUsed);
  return Number.isFinite(n) ? n.toLocaleString("en-US") : gasUsed;
}

export function formatUnixTimestamp(ts: number): string {
  if (!Number.isFinite(ts) || ts <= 0) return "n/a";
  return new Date(ts * 1000).toISOString().replace("T", " ").slice(0, 19) + "Z";
}

export function summarizeReceiptOutcome(status: "SUCCESS" | "REVERTED", decodedError?: string): string {
  if (status === "SUCCESS") return "MINED · SUCCESS";
  return decodedError ? `REVERTED · ${decodedError}` : "REVERTED";
}
