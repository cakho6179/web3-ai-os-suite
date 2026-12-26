import { CheckCircle2, ChevronRight, CircleDot } from "lucide-react";
import type { FiduciaryWorkflowProgress } from "../client/workflow.js";
import type { CuratorTabId } from "../shared/types.js";

interface Props {
  progress: FiduciaryWorkflowProgress;
  vaultSymbol: string;
  onNavigate: (tab: CuratorTabId) => void;
}

export function FiduciaryWorkflowRibbon({
  progress,
  vaultSymbol,
  onNavigate,
}: Props) {
  return (
    <section
      className={`fiduciary-ribbon ${progress.allComplete ? "complete" : ""}`}
      aria-label="4-Step Fiduciary Workflow Progress"
    >
      <div className="fiduciary-ribbon-head">
        <div className="row-wrap" style={{ gap: 8 }}>
          <span className="kpi-label" style={{ color: "var(--ink)" }}>
            Fiduciary Workflow
          </span>
          <span className="mono" style={{ fontSize: 11, color: "var(--muted)" }}>
            {vaultSymbol}
          </span>
        </div>
        <div className="row-wrap" style={{ gap: 10 }}>
          <div
            className="fiduciary-meter"
            role="progressbar"
            aria-valuenow={progress.completedCount}
            aria-valuemin={0}
            aria-valuemax={progress.totalCount}
            aria-label="Fiduciary workflow completion"
          >
            <div
              className="fiduciary-meter-fill"
              style={{ width: `${progress.pctComplete}%` }}
            />
          </div>
          <span className="mono fiduciary-count">
            {progress.completedCount} / {progress.totalCount}
          </span>
        </div>
      </div>

      <ol className="fiduciary-steps">
        {progress.steps.map((step, idx) => (
          <li key={step.id} className="fiduciary-step-wrap">
            <button
              type="button"
              className={`fiduciary-step ${step.status}`}
              onClick={() => onNavigate(step.targetTab)}
            >
              <span className="fiduciary-step-icon" aria-hidden="true">
                {step.status === "done" ? (
                  <CheckCircle2 size={14} />
                ) : step.status === "active" ? (
                  <CircleDot size={14} />
                ) : (
                  <span className="fiduciary-step-num">{step.index}</span>
                )}
              </span>
              <span className="fiduciary-step-body">
                <span className="fiduciary-step-label">{step.label}</span>
                <span className="fiduciary-step-detail mono">{step.detail}</span>
              </span>
            </button>
            {idx < progress.steps.length - 1 && (
              <ChevronRight
                size={13}
                className="fiduciary-connector"
                aria-hidden="true"
              />
            )}
          </li>
        ))}
      </ol>
    </section>
  );
}
