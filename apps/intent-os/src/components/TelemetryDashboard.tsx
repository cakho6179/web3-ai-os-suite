import type { TelemetrySnapshot } from "../shared/types";

interface TelemetryDashboardProps {
  telemetry: TelemetrySnapshot | null;
}

export function TelemetryDashboard({ telemetry }: TelemetryDashboardProps) {
  if (!telemetry) {
    return <div className="empty-state">Aggregating engineering & AI economics telemetry...</div>;
  }

  const history = telemetry.history;
  const maxDup = Math.max(10, ...history.map((p) => p.duplicationPct));
  const maxCost = Math.max(0.7, ...history.map((p) => p.aiCostPerFeatureUsd));
  const chartW = 540;
  const chartH = 175;
  const padL = 36;
  const padR = 16;
  const padT = 18;
  const padB = 28;
  const plotW = chartW - padL - padR;
  const plotH = chartH - padT - padB;

  const toPoints = (getter: (p: (typeof history)[number]) => number, maxVal: number) =>
    history
      .map((pt, i) => {
        const x = padL + (history.length > 1 ? (i / (history.length - 1)) * plotW : plotW / 2);
        const y = padT + plotH - (getter(pt) / maxVal) * plotH;
        return { x, y, label: pt.sprint, val: getter(pt) };
      });

  const dupPts = toPoints((p) => p.duplicationPct, maxDup);
  const costPts = toPoints((p) => p.aiCostPerFeatureUsd, maxCost);

  const dupPath = dupPts.map((p, i) => `${i === 0 ? "M" : "L"} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(" ");
  const costPath = costPts.map((p, i) => `${i === 0 ? "M" : "L"} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(" ");

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <div className="kpi-strip">
        <div className="kpi-card">
          <div className="kpi-label">AI Cost / Shipped Feature</div>
          <div className="kpi-value mint">${telemetry.aiCostPerFeatureUsd.toFixed(3)}</div>
          <div className="kpi-delta">{telemetry.shippedPrCount} merged PR(s) · {telemetry.totalAgentRuns} DAG runs</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">Verification Latency</div>
          <div className="kpi-value">{telemetry.verificationLatencyMs}ms</div>
          <div className="kpi-delta">Shadow-traffic replay + adversarial fuzz</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">Invariant Pass Rate</div>
          <div className={`kpi-value ${telemetry.invariantPassRatePct >= 85 ? "mint" : "amber"}`}>
            {telemetry.invariantPassRatePct}%
          </div>
          <div className="kpi-delta">{telemetry.openRegressionCount} open blocked regression(s)</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">Prevented Bug-Escape Savings</div>
          <div className="kpi-value amber">${telemetry.preventedBugSavingsUsd.toLocaleString()}</div>
          <div className="kpi-delta">
            Token waste blocked: ${telemetry.blockedTokenWasteUsd.toLocaleString()}
          </div>
        </div>
      </div>

      <div className="grid-2">
        <div className="panel">
          <div className="panel-header">
            <div>
              <h2 className="panel-title">Code Duplication Trend (%)</h2>
              <p className="panel-subtitle">
                Current avg {telemetry.currentDuplicationPct}% ({telemetry.duplicationDeltaPct <= 0 ? "" : "+"}
                {telemetry.duplicationDeltaPct}% since {history[0]?.sprint ?? "W47"})
              </p>
            </div>
            <span className="badge mint">shrinking entropy</span>
          </div>
          <div className="graph-stage" style={{ padding: 10 }}>
            <svg viewBox={`0 0 ${chartW} ${chartH}`} className="graph-svg" role="img" aria-label="Code duplication trend chart">
              {[0, 0.25, 0.5, 0.75, 1].map((tick) => {
                const y = padT + plotH * (1 - tick);
                return (
                  <g key={tick}>
                    <line x1={padL} y1={y} x2={chartW - padR} y2={y} stroke="#1F2733" strokeWidth="1" />
                    <text x={padL - 6} y={y + 3.5} textAnchor="end" fill="#8D99A8" fontSize="9.5" fontFamily="JetBrains Mono, monospace">
                      {(maxDup * tick).toFixed(0)}%
                    </text>
                  </g>
                );
              })}
              <path d={dupPath} fill="none" stroke="#2CE5A7" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
              {dupPts.map((pt) => (
                <g key={pt.label}>
                  <circle cx={pt.x} cy={pt.y} r="4" fill="#0D1014" stroke="#2CE5A7" strokeWidth="2" />
                  <text x={pt.x} y={pt.y - 9} textAnchor="middle" fill="#ECEFF4" fontSize="9.5" fontFamily="JetBrains Mono, monospace">
                    {pt.val.toFixed(1)}%
                  </text>
                  <text x={pt.x} y={chartH - 9} textAnchor="middle" fill="#8D99A8" fontSize="10" fontFamily="JetBrains Mono, monospace">
                    {pt.label}
                  </text>
                </g>
              ))}
            </svg>
          </div>
        </div>

        <div className="panel">
          <div className="panel-header">
            <div>
              <h2 className="panel-title">AI Cost per Shipped Feature ($)</h2>
              <p className="panel-subtitle">FinOps trajectory across weekly engineering cycles</p>
            </div>
            <span className="badge amber">FinOps trend</span>
          </div>
          <div className="graph-stage" style={{ padding: 10 }}>
            <svg viewBox={`0 0 ${chartW} ${chartH}`} className="graph-svg" role="img" aria-label="AI cost per shipped feature trend chart">
              {[0, 0.25, 0.5, 0.75, 1].map((tick) => {
                const y = padT + plotH * (1 - tick);
                return (
                  <g key={tick}>
                    <line x1={padL} y1={y} x2={chartW - padR} y2={y} stroke="#1F2733" strokeWidth="1" />
                    <text x={padL - 6} y={y + 3.5} textAnchor="end" fill="#8D99A8" fontSize="9.5" fontFamily="JetBrains Mono, monospace">
                      ${(maxCost * tick).toFixed(2)}
                    </text>
                  </g>
                );
              })}
              <path d={costPath} fill="none" stroke="#F5A524" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
              {costPts.map((pt) => (
                <g key={pt.label}>
                  <circle cx={pt.x} cy={pt.y} r="4" fill="#0D1014" stroke="#F5A524" strokeWidth="2" />
                  <text x={pt.x} y={pt.y - 9} textAnchor="middle" fill="#ECEFF4" fontSize="9.5" fontFamily="JetBrains Mono, monospace">
                    ${pt.val.toFixed(2)}
                  </text>
                  <text x={pt.x} y={chartH - 9} textAnchor="middle" fill="#8D99A8" fontSize="10" fontFamily="JetBrains Mono, monospace">
                    {pt.label}
                  </text>
                </g>
              ))}
            </svg>
          </div>
        </div>
      </div>

      <div className="panel">
        <div className="panel-header">
          <div>
            <h2 className="panel-title">Service Economics & Risk Exposure Matrix</h2>
            <p className="panel-subtitle">Computed live from workspace PRs, agent runs, and production incidents</p>
          </div>
          <span className="badge">{telemetry.healedIncidentCount} incident(s) healed</span>
        </div>
        <div style={{ overflowX: "auto" }}>
          <table className="data-table">
            <thead>
              <tr>
                <th>Service</th>
                <th>Open PRs</th>
                <th>Merged PRs</th>
                <th>Active Incidents</th>
                <th>Avg Latency</th>
                <th>Monthly AI Spend</th>
              </tr>
            </thead>
            <tbody>
              {telemetry.serviceBreakdown.map((row) => (
                <tr key={row.serviceId}>
                  <td className="mono" style={{ color: "var(--text-primary)", fontWeight: 600 }}>
                    {row.name}
                  </td>
                  <td className="mono">{row.openPrs}</td>
                  <td className="mono">{row.mergedPrs}</td>
                  <td>
                    <span className={`badge ${row.openIncidents > 0 ? "crimson" : "mint"}`}>
                      {row.openIncidents > 0 ? `${row.openIncidents} open` : "clean"}
                    </span>
                  </td>
                  <td className="mono">{row.avgLatencyMs}ms</td>
                  <td className="mono" style={{ color: "var(--accent-amber)" }}>
                    ${row.monthlyAiCostUsd.toLocaleString()}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
