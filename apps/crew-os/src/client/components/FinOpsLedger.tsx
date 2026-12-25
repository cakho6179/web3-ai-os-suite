import { AlertTriangle, TrendingUp } from "lucide-react";
import type { FinOpsSummary } from "../../shared/types.js";

interface FinOpsLedgerProps {
  finops: FinOpsSummary | null;
}

export function FinOpsLedger({ finops }: FinOpsLedgerProps) {
  if (!finops) {
    return (
      <section>
        <div className="page-header">
          <div>
            <div className="page-eyebrow">Module 05 · Unit Economics</div>
            <h1 className="page-title">Agentic FinOps & Outcome ROI Ledger</h1>
          </div>
        </div>
        <div className="empty-state">Loading FinOps ledger...</div>
      </section>
    );
  }

  return (
    <section>
      <div className="page-header">
        <div>
          <div className="page-eyebrow">Module 05 · Unit Economics</div>
          <h1 className="page-title">Agentic FinOps & Outcome ROI Ledger</h1>
          <p className="page-desc">
            Live spend attribution by department, agent, and mission against a blended{" "}
            <span className="mono">${finops.blendedHourlyRateUsd}/hr</span> human labor benchmark,
            protected by automatic runaway-loop circuit breakers.
          </p>
        </div>
      </div>

      <div className="kpi-grid">
        <div className="kpi-card">
          <div className="kpi-label">Daily Spend / Cap</div>
          <div className="kpi-value">
            ${finops.totalSpendUsd.toFixed(2)}
          </div>
          <div className="kpi-sub">
            {finops.overallUtilizationPct.toFixed(1)}% of ${finops.totalDailyBudgetUsd.toFixed(0)} cap
          </div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">Human-Hours Saved</div>
          <div className="kpi-value">{finops.totalHumanHoursSaved.toFixed(1)}h</div>
          <div className="kpi-sub">
            ${finops.totalEstimatedSavingsUsd.toFixed(0)} gross labor value
          </div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">Outcome ROI Multiple</div>
          <div className="kpi-value" style={{ color: "var(--verified)" }}>
            <TrendingUp size={18} style={{ verticalAlign: "-2px", marginRight: 4 }} />
            {finops.overallRoiMultiple.toFixed(2)}x
          </div>
          <div className="kpi-sub">value delivered vs agent spend</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">Circuit Breakers</div>
          <div className="kpi-value" style={{ color: finops.circuitBreakerCount > 0 ? "var(--accent)" : "var(--ink)" }}>
            {finops.circuitBreakerCount}
          </div>
          <div className="kpi-sub">runaway loops halted automatically</div>
        </div>
      </div>

      <div className="panel">
        <div className="panel-header">
          <h2 className="panel-title">Department Spend & Budget Utilization</h2>
        </div>
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Department</th>
                <th>Agents</th>
                <th>Spend / Cap</th>
                <th style={{ minWidth: 160 }}>Utilization</th>
                <th>Hours Saved</th>
                <th>Est. Savings</th>
                <th>ROI</th>
              </tr>
            </thead>
            <tbody>
              {finops.byDepartment.map((row) => (
                <tr key={row.department}>
                  <td style={{ fontWeight: 600 }}>{row.department}</td>
                  <td className="mono">{row.agentCount}</td>
                  <td className="mono">
                    ${row.totalSpendUsd.toFixed(2)} / ${row.dailyBudgetUsd.toFixed(0)}
                  </td>
                  <td>
                    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                      <div className="meter-track" style={{ flex: 1 }}>
                        <div
                          className={`meter-fill ${row.utilizationPct >= 90 ? "danger" : row.utilizationPct >= 65 ? "warn" : ""}`}
                          style={{ width: `${Math.min(100, row.utilizationPct)}%` }}
                        />
                      </div>
                      <span className="mono" style={{ fontSize: 11, minWidth: 42 }}>
                        {row.utilizationPct.toFixed(0)}%
                      </span>
                    </div>
                  </td>
                  <td className="mono">{row.humanHoursSaved.toFixed(1)}h</td>
                  <td className="mono">${row.estimatedSavingsUsd.toFixed(0)}</td>
                  <td className="mono" style={{ color: "var(--verified)", fontWeight: 600 }}>
                    {row.roiMultiple.toFixed(2)}x
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="split-2">
        <div className="panel">
          <div className="panel-header">
            <h2 className="panel-title">Per-Agent Ledger</h2>
          </div>
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Agent</th>
                  <th>Status</th>
                  <th>Spend / Cap</th>
                  <th>Hours</th>
                  <th>ROI</th>
                </tr>
              </thead>
              <tbody>
                {finops.byAgent.map((row) => (
                  <tr key={row.agentId}>
                    <td>
                      <div style={{ fontWeight: 600 }}>{row.agentName}</div>
                      <div className="mono" style={{ fontSize: 10.5, color: "var(--ink-muted)" }}>
                        {row.department}
                      </div>
                    </td>
                    <td>
                      <span className={`tag ${row.status}`}>{row.status}</span>
                    </td>
                    <td className="mono">
                      ${row.dailySpendUsd.toFixed(2)} / ${row.dailyBudgetUsd.toFixed(0)}
                    </td>
                    <td className="mono">{row.humanHoursSaved.toFixed(1)}h</td>
                    <td className="mono">{row.roiMultiple.toFixed(2)}x</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="panel">
          <div className="panel-header">
            <h2 className="panel-title">
              <AlertTriangle size={14} style={{ verticalAlign: "-2px", color: "var(--accent)" }} /> Circuit-Breaker Events
            </h2>
          </div>
          {finops.circuitBreakers.length === 0 ? (
            <div className="empty-state">No runaway loops detected.</div>
          ) : (
            <div style={{ display: "grid", gap: 8 }}>
              {finops.circuitBreakers.map((ev) => (
                <div
                  key={ev.id}
                  style={{
                    border: "1px solid rgba(217, 65, 38, 0.35)",
                    borderLeft: "4px solid var(--accent)",
                    borderRadius: "var(--radius-sm)",
                    padding: 10,
                    background: "#FFF9F8",
                    display: "grid",
                    gap: 4,
                  }}
                >
                  <div className="mono" style={{ fontSize: 11, display: "flex", justifyContent: "space-between", gap: 8 }}>
                    <strong>{ev.missionCode} · {ev.triggerType}</strong>
                    <span className="tag block">{ev.actionTaken}</span>
                  </div>
                  <div style={{ fontSize: 12 }}>{ev.message}</div>
                  <div className="mono" style={{ fontSize: 10.5, color: "var(--ink-muted)" }}>
                    observed: {ev.observedValue} · threshold: {ev.thresholdValue} · {ev.timestamp.slice(11, 19)}Z
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="panel">
        <div className="panel-header">
          <h2 className="panel-title">Per-Mission Unit Economics</h2>
        </div>
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Mission</th>
                <th>Agent</th>
                <th>Status</th>
                <th>Cost</th>
                <th>Hours Saved</th>
                <th>Value</th>
                <th>ROI</th>
              </tr>
            </thead>
            <tbody>
              {finops.byMission.map((m) => (
                <tr key={m.missionId}>
                  <td>
                    <span className="mono" style={{ fontWeight: 600 }}>{m.missionCode}</span>{" "}
                    <span>{m.title}</span>
                  </td>
                  <td>{m.agentName}</td>
                  <td>
                    <span className={`tag ${m.status}`}>{m.status.replace("_", " ")}</span>
                  </td>
                  <td className="mono">${m.costUsd.toFixed(2)}</td>
                  <td className="mono">{m.humanHoursSaved.toFixed(1)}h</td>
                  <td className="mono">${m.estimatedValueUsd.toFixed(0)}</td>
                  <td className="mono">{m.roiMultiple.toFixed(1)}x</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}
