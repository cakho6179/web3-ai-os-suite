import { CheckCircle2, Circle, Compass, Play } from "lucide-react";
import type { MissionStepId, MissionTourSummary } from "../client/telemetry.js";

interface MissionTourStripProps {
  tour: MissionTourSummary;
  busy: boolean;
  onTriggerStep: (stepId: MissionStepId) => void;
}

export function MissionTourStrip({ tour, busy, onTriggerStep }: MissionTourStripProps) {
  return (
    <section className="mission-strip" aria-label="Guided 4-step mission tour">
      <div className="mission-head">
        <div className="row" style={{ gap: 8 }}>
          <Compass size={14} color="var(--cyan)" aria-hidden="true" />
          <span className="mission-title">GUIDED MISSION TOUR</span>
          <span className="badge badge-cyan">
            {tour.completedCount}/{tour.totalCount} COMPLETE
          </span>
        </div>
        <div className="mission-progress-wrap" aria-label={`Mission progress ${tour.percent}%`}>
          <div className="mission-progress-track">
            <div
              className={`mission-progress-fill ${tour.completedCount === tour.totalCount ? "done" : ""}`}
              style={{ width: `${tour.percent}%` }}
            />
          </div>
          <span className="mono muted" style={{ fontSize: "0.66rem" }}>
            {tour.percent}%
          </span>
        </div>
      </div>

      <div className="mission-grid">
        {tour.steps.map((step) => (
          <button
            key={step.id}
            type="button"
            disabled={busy}
            className={`mission-step tone-${step.tone} ${step.done ? "done" : ""}`}
            onClick={() => onTriggerStep(step.id)}
            aria-label={`Step ${step.index}: ${step.title}. ${step.done ? "Completed" : "Not started"}. Click to execute.`}
          >
            <div className="mission-step-top">
              <span className="mission-step-index">
                {step.done ? (
                  <CheckCircle2 size={13} aria-hidden="true" />
                ) : (
                  <Circle size={13} aria-hidden="true" />
                )}
                <span>0{step.index}</span>
              </span>
              <span className={`mission-step-badge tone-${step.tone}`}>
                {!step.done && <Play size={9} aria-hidden="true" />}
                {step.badge}
              </span>
            </div>
            <div className="mission-step-title">{step.title}</div>
            <div className="mission-step-sub">{step.subtitle}</div>
          </button>
        ))}
      </div>
    </section>
  );
}
