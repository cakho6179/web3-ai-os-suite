import { ArrowRight, CheckCircle2, Flame, Shield, ShieldCheck, Sparkles } from "lucide-react";
import { formatUsd } from "../shared/format.js";
import type {
  ExploitFinding,
  RedTeamAttackRun,
  SentinelEvmStatus,
  SynthesizedInvariant,
} from "../shared/types.js";

export type TourTargetTab = "twin" | "redteam" | "invariants" | "firewall";

interface ImmunityTourStripProps {
  twinStatus: string;
  attackRuns: RedTeamAttackRun[];
  findings: ExploitFinding[];
  invariants: SynthesizedInvariant[];
  evmStatus: SentinelEvmStatus | null;
  onNavigate: (tab: TourTargetTab) => void;
}

export function ImmunityTourStrip({
  twinStatus,
  attackRuns,
  findings,
  invariants,
  evmStatus,
  onNavigate,
}: ImmunityTourStripProps) {
  const breachRun = attackRuns.find((r) => r.exploitedCount > 0 || r.totalDrainedUsd > 0) ?? null;
  const exploitedFinding = findings.find((f) => f.outcome === "EXPLOITED") ?? null;
  const step1Done = Boolean(breachRun || exploitedFinding || twinStatus === "BREACHED");

  const fpVerified = invariants.some((i) => i.falsePositiveRatePct === 0);
  const step2Done = invariants.length > 0 && fpVerified;

  const hardRevertCount = invariants.filter(
    (i) => i.active && i.enforcementMode === "HARD_REVERT"
  ).length;
  const onChainHardRevert = evmStatus?.config.enforcementModeLabel === "HARD_REVERT";
  const step3Done = hardRevertCount > 0 || onChainHardRevert;

  const latestRun = attackRuns[0] ?? null;
  const step4Done = Boolean(latestRun && latestRun.verdict === "IMMUNIZED");

  const steps: Array<{
    num: string;
    label: string;
    detail: string;
    done: boolean;
    active: boolean;
    tone: "red" | "emerald" | "amber" | "steel";
    target: TourTargetTab;
    icon: typeof Flame;
  }> = [
    {
      num: "01",
      label: "Breach Discovered",
      detail: breachRun
        ? `${formatUsd(breachRun.totalDrainedUsd, true)} drained`
        : twinStatus === "BREACHED"
        ? "Shock active · Run Swarm"
        : "Inject shock or launch swarm",
      done: step1Done,
      active: !step1Done,
      tone: step1Done ? "red" : "steel",
      target: "redteam",
      icon: Flame,
    },
    {
      num: "02",
      label: "Invariant Synthesized [0% FP]",
      detail: step2Done
        ? `${invariants.length} rule(s) · 0.0% FP (200 tx)`
        : "Compile from exploit trace",
      done: step2Done,
      active: step1Done && !step2Done,
      tone: step2Done ? "emerald" : step1Done ? "amber" : "steel",
      target: "invariants",
      icon: Sparkles,
    },
    {
      num: "03",
      label: "EVM HARD_REVERT Active",
      detail: step3Done
        ? `${hardRevertCount} guard(s) live on Cancun EVM`
        : "Promote rule to HARD_REVERT",
      done: step3Done,
      active: step2Done && !step3Done,
      tone: step3Done ? "emerald" : step2Done ? "amber" : "steel",
      target: "firewall",
      icon: Shield,
    },
    {
      num: "04",
      label: "Re-Attack Blocked $0",
      detail: step4Done
        ? `${latestRun?.evmRevertCount ?? 0} revert(s) · $0 stolen`
        : "Re-run swarm to prove immunity",
      done: step4Done,
      active: step3Done && !step4Done,
      tone: step4Done ? "emerald" : step3Done ? "amber" : "steel",
      target: "redteam",
      icon: ShieldCheck,
    },
  ];

  const completedCount = steps.filter((s) => s.done).length;

  return (
    <section className="tour-strip" aria-label="Closed-Loop Immunity Progression">
      <div className="tour-strip-inner">
        <div className="tour-header">
          <span className="mono tour-kicker">CLOSED-LOOP IMMUNITY</span>
          <span className={`badge ${completedCount === 4 ? "emerald" : completedCount >= 2 ? "amber" : "steel"}`}>
            {completedCount}/4 COMPLETE
          </span>
        </div>

        <ol className="tour-steps">
          {steps.map((step, idx) => {
            const Icon = step.icon;
            return (
              <li key={step.num} className="tour-step-wrap">
                <button
                  type="button"
                  onClick={() => onNavigate(step.target)}
                  className={`tour-step ${step.done ? "done" : ""} ${step.active ? "current" : ""} tone-${step.tone}`}
                >
                  <span className="tour-step-index mono">{step.num}</span>
                  <span className="tour-step-icon" aria-hidden="true">
                    {step.done && step.num !== "01" ? (
                      <CheckCircle2 size={14} />
                    ) : (
                      <Icon size={14} />
                    )}
                  </span>
                  <span className="tour-step-text">
                    <span className="tour-step-label">{step.label}</span>
                    <span className="tour-step-detail mono">{step.detail}</span>
                  </span>
                </button>
                {idx < steps.length - 1 && (
                  <ArrowRight
                    size={13}
                    className={`tour-arrow ${step.done ? "lit" : ""}`}
                    aria-hidden="true"
                  />
                )}
              </li>
            );
          })}
        </ol>
      </div>
    </section>
  );
}
