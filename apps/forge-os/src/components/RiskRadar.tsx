import { useState } from "react";
import { ArrowRightLeft, Radar, ShieldAlert } from "lucide-react";
import { forgeApi, type ForgeApiState } from "../lib/api";
import { formatEur, formatSigned, riskBadgeClass } from "../lib/format";

interface Props {
  data: ForgeApiState;
  onStateUpdate: (next: ForgeApiState, message: string) => void;
  onError: (msg: string) => void;
}

export function RiskRadar({ data, onStateUpdate, onError }: Props) {
  const [swappingKey, setSwappingKey] = useState<string | null>(null);

  const criticalCount = data.riskRadar.filter((r) => r.band === "critical").length;
  const singleSourceCount = data.riskRadar.filter((r) => r.singleSourceFlag).length;
  const avgScore =
    data.riskRadar.length > 0
      ? Math.round(data.riskRadar.reduce((sum, r) => sum + r.riskScore, 0) / data.riskRadar.length)
      : 0;

  const handleSwap = async (itemId: string, alternatePartNumber: string, fromPart: string) => {
    const key = `${itemId}:${alternatePartNumber}`;
    setSwappingKey(key);
    try {
      const res = await forgeApi.swapAlternate(itemId, alternatePartNumber, data.activeRevisionId);
      onStateUpdate(
        res.state,
        `Swapped ${fromPart} → ${res.swap.swappedToPartNumber}. Digital-Thread bar updated.`
      );
    } catch (err) {
      onError(err instanceof Error ? err.message : "Alternate swap failed.");
    } finally {
      setSwappingKey(null);
    }
  };

  return (
    <div>
      <div className="section-header">
        <div>
          <h2 className="section-title">02 / Supply Chain Risk &amp; Alternate Parts Radar</h2>
          <p className="section-desc">
            Deterministic 0–100 risk matrix across single-source dependencies, lead-time bottlenecks, and {data.product.defaultDestination} tariff corridors.
          </p>
        </div>
        <span className="spec-chip warn">
          <Radar size={13} /> Corridor Target: {data.product.defaultDestination} ({data.product.exportPorts[0]})
        </span>
      </div>

      <div className="kpi-grid">
        <div className="kpi-card crimson">
          <div className="kpi-label">Critical-Risk Parts</div>
          <div className="kpi-value">{criticalCount}</div>
          <div className="kpi-sub">Score ≥ 70 / 100</div>
        </div>
        <div className="kpi-card amber">
          <div className="kpi-label">Single-Source Alerts</div>
          <div className="kpi-value">{singleSourceCount}</div>
          <div className="kpi-sub">Zero backup allocation</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">Portfolio Avg Risk</div>
          <div className="kpi-value">{avgScore}/100</div>
          <div className="kpi-sub">Across {data.riskRadar.length} leaf parts</div>
        </div>
        <div className="kpi-card emerald">
          <div className="kpi-label">Alternates Ready</div>
          <div className="kpi-value">
            {data.riskRadar.reduce((acc, item) => acc + item.alternates.length, 0)}
          </div>
          <div className="kpi-sub">1-click swap ripple enabled</div>
        </div>
      </div>

      <div className="card-stack">
        {data.riskRadar.map((row) => (
          <div key={row.itemId} className={`panel sub-card ${row.band}`}>
            <div style={{ display: "flex", justifyContent: "space-between", gap: 16, flexWrap: "wrap", alignItems: "flex-start" }}>
              <div>
                <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                  <span className="code-pill">{row.partNumber}</span>
                  <strong>{row.name}</strong>
                  <span className={`badge ${riskBadgeClass(row.band)}`}>
                    Score {row.riskScore} ({row.band})
                  </span>
                </div>
                <div style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 4 }}>
                  Supplier: <strong>{row.supplierName}</strong> ({row.country}) • HS{" "}
                  <span className="mono">{row.hsCode}</span> • Corridor Index:{" "}
                  <span className="mono">{row.corridorFactor}/100</span>
                </div>
                <div className="btn-row mt-12" style={{ gap: 6 }}>
                  {row.flags.length === 0 ? (
                    <span className="badge emerald">Dual-Sourced &amp; Low Friction</span>
                  ) : (
                    row.flags.map((flag) => (
                      <span key={flag} className="badge amber">
                        <ShieldAlert size={11} /> {flag}
                      </span>
                    ))
                  )}
                </div>
              </div>

              <div style={{ textAlign: "right" }}>
                <div className="mono" style={{ fontSize: 22, fontWeight: 700, color: row.riskScore >= 70 ? "var(--status-crimson)" : row.riskScore >= 50 ? "var(--accent-amber)" : "var(--text-primary)" }}>
                  {row.riskScore}
                  <span style={{ fontSize: 12, color: "var(--text-subtle)" }}>/100</span>
                </div>
                <div className="risk-meter" style={{ marginLeft: "auto", marginTop: 4 }}>
                  <div
                    className="risk-meter-fill"
                    style={{
                      width: `${row.riskScore}%`,
                      background:
                        row.riskScore >= 70
                          ? "var(--status-crimson)"
                          : row.riskScore >= 50
                            ? "var(--accent-amber)"
                            : row.riskScore >= 30
                              ? "var(--status-slate)"
                              : "var(--status-emerald)",
                    }}
                  />
                </div>
                <div className="mono" style={{ fontSize: 10.5, color: "var(--text-subtle)", marginTop: 4 }}>
                  SS:{row.breakdown.singleSourcePoints} • LT:{row.breakdown.leadTimePoints} • COR:{row.breakdown.corridorPoints} • TAR:{row.breakdown.tariffPoints}
                </div>
              </div>
            </div>

            {row.alternates.length > 0 && (
              <div className="mt-12" style={{ borderTop: "1px dashed var(--border-grid)", paddingTop: 10 }}>
                <div style={{ fontSize: 11, fontWeight: 700, textTransform: "uppercase", color: "var(--text-muted)", marginBottom: 8 }}>
                  Qualified Alternate Options (1-Click Swap Ripples into BOM &amp; Digital-Thread Bar)
                </div>
                <div className="table-wrap">
                  <table className="tech-table">
                    <thead>
                      <tr>
                        <th>Alternate Part</th>
                        <th>Supplier / Origin</th>
                        <th>Status</th>
                        <th>FOB Δ</th>
                        <th>Lead Time Δ</th>
                        <th>Tariff Δ</th>
                        <th>CBAM Δ</th>
                        <th>Risk Drop</th>
                        <th>Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {row.alternates.map((alt) => {
                        const key = `${row.itemId}:${alt.alternate.partNumber}`;
                        return (
                          <tr key={alt.alternate.partNumber}>
                            <td>
                              <span className="code-pill">{alt.alternate.partNumber}</span>
                              <div style={{ fontSize: 11.5, color: "var(--text-muted)" }}>{alt.alternate.name}</div>
                            </td>
                            <td>
                              {alt.supplierName} <span className="badge slate">{alt.alternate.country}</span>
                            </td>
                            <td>
                              <span className={`badge ${alt.alternate.qualificationStatus === "Qualified" ? "emerald" : "amber"}`}>
                                {alt.alternate.qualificationStatus}
                              </span>
                            </td>
                            <td className="mono">{formatSigned(alt.costDeltaUsd, "$")}</td>
                            <td className="mono">{formatSigned(alt.leadTimeDeltaDays, "", "d", 0)}</td>
                            <td className="mono">{formatSigned(alt.tariffDeltaPct, "", "%")}</td>
                            <td className="mono">{formatEur(alt.cbamDeltaEur)}</td>
                            <td className="mono" style={{ color: "var(--status-emerald)", fontWeight: 600 }}>
                              -{alt.estimatedRiskReduction} pts
                            </td>
                            <td>
                              <button
                                type="button"
                                className="btn btn-amber btn-sm"
                                disabled={swappingKey === key}
                                onClick={() => handleSwap(row.itemId, alt.alternate.partNumber, row.partNumber)}
                              >
                                <ArrowRightLeft size={12} />
                                {swappingKey === key ? "Swapping..." : "Swap to Alternate"}
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
