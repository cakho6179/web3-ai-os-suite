import { useEffect, useState } from "react";
import { Activity, GitCommitHorizontal } from "lucide-react";
import type { DigitalThreadSnapshot } from "../types/domain";
import { formatEur, formatSigned, formatUsd } from "../lib/format";

interface Props {
  snapshot: DigitalThreadSnapshot;
}

function deltaTone(value: number): "good" | "bad" | "flat" {
  if (Math.abs(value) < 0.005) return "flat";
  return value < 0 ? "good" : "bad";
}

export function DigitalThreadBar({ snapshot }: Props) {
  const [pulse, setPulse] = useState(false);

  useEffect(() => {
    setPulse(true);
    const timer = window.setTimeout(() => setPulse(false), 700);
    return () => window.clearTimeout(timer);
  }, [
    snapshot.revisionId,
    snapshot.unitCostUsd,
    snapshot.criticalLeadTimeDays,
    snapshot.weightedTariffPct,
    snapshot.cbamEurPerUnit,
    snapshot.lastUpdatedAt,
  ]);

  return (
    <div className={`digital-thread-bar ${pulse ? "pulse" : ""}`} role="region" aria-label="Digital-Thread Ripple Metrics">
      <div className="dt-metrics">
        <div className="dt-cell">
          <div className="dt-label">Active Revision</div>
          <div className="dt-value-row">
            <span className="dt-value" style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
              <GitCommitHorizontal size={15} color="#C86D00" />
              {snapshot.revisionCode}
            </span>
            <span className="dt-delta flat">vs {snapshot.baselineRevisionCode}</span>
          </div>
        </div>

        <div className="dt-cell">
          <div className="dt-label">Unit BOM Cost</div>
          <div className="dt-value-row">
            <span className="dt-value">{formatUsd(snapshot.unitCostUsd)}</span>
            <span className={`dt-delta ${deltaTone(snapshot.deltas.unitCostUsd)}`}>
              {formatSigned(snapshot.deltas.unitCostUsd, "$")}
            </span>
          </div>
        </div>

        <div className="dt-cell">
          <div className="dt-label">Critical Lead Time</div>
          <div className="dt-value-row">
            <span className="dt-value">{snapshot.criticalLeadTimeDays}d</span>
            <span className={`dt-delta ${deltaTone(snapshot.deltas.criticalLeadTimeDays)}`}>
              {formatSigned(snapshot.deltas.criticalLeadTimeDays, "", "d", 0)}
            </span>
          </div>
        </div>

        <div className="dt-cell">
          <div className="dt-label">Weighted Tariff</div>
          <div className="dt-value-row">
            <span className="dt-value">{snapshot.weightedTariffPct.toFixed(2)}%</span>
            <span className={`dt-delta ${deltaTone(snapshot.deltas.weightedTariffPct)}`}>
              {formatSigned(snapshot.deltas.weightedTariffPct, "", "%")}
            </span>
          </div>
        </div>

        <div className="dt-cell">
          <div className="dt-label">EU CBAM Exposure</div>
          <div className="dt-value-row">
            <span className="dt-value">{formatEur(snapshot.cbamEurPerUnit)}/u</span>
            <span className={`dt-delta ${deltaTone(snapshot.deltas.cbamEurPerUnit)}`}>
              {formatSigned(snapshot.deltas.cbamEurPerUnit, "€")}
            </span>
          </div>
        </div>
      </div>

      <div className="dt-event">
        <Activity size={14} color="#C86D00" style={{ flexShrink: 0 }} />
        <span>
          <strong>RIPPLE:</strong> {snapshot.lastEventLabel}
        </span>
      </div>
    </div>
  );
}
