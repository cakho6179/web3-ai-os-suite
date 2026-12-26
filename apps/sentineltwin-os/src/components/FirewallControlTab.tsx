import { Shield, ShieldCheck, Zap } from "lucide-react";
import { formatUsd, shortAddr } from "../shared/format.js";
import type {
  EnforcementMode,
  FirewallTelemetrySnapshot,
  SentinelEvmStatus,
  SynthesizedInvariant,
} from "../shared/types.js";

interface FirewallControlTabProps {
  invariants: SynthesizedInvariant[];
  telemetryHistory: FirewallTelemetrySnapshot[];
  totalTvlUsd: number;
  evmStatus?: SentinelEvmStatus | null;
  busy: boolean;
  onPatchInvariant: (
    id: string,
    patch: { enforcementMode?: EnforcementMode; active?: boolean }
  ) => void;
  onReAttack: () => void;
}

const MODES: EnforcementMode[] = ["SHADOW", "RATE_LIMIT", "HARD_REVERT"];

export function FirewallControlTab({
  invariants,
  telemetryHistory,
  totalTvlUsd,
  evmStatus,
  busy,
  onPatchInvariant,
  onReAttack,
}: FirewallControlTabProps) {
  const totalProtected = invariants.reduce((sum, inv) => sum + inv.totalProtectedUsd, 0);
  const hardRevertCount = invariants.filter((i) => i.active && i.enforcementMode === "HARD_REVERT").length;

  const chartData = telemetryHistory.slice(-8);
  const maxDrain = Math.max(
    10_000_000,
    ...chartData.map((d) => Math.max(d.potentialDrainUsd, d.actualDrainUsd))
  );

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      {/* Header */}
      <div className="panel" style={{ padding: "14px 16px" }}>
        <div className="panel-header" style={{ marginBottom: 0 }}>
          <div>
            <h3 className="panel-title">
              <Shield size={16} color="var(--emerald)" />
              Runtime Circuit-Breaker Firewall Control
            </h3>
            <p className="panel-sub">
              Toggle enforcement modes live (`SHADOW` warns, `RATE_LIMIT` throttles drain ≥90%, `HARD_REVERT` halts offending tx at $0 loss).
            </p>
          </div>
          <button className="btn btn-emerald" disabled={busy} onClick={onReAttack}>
            <Zap size={14} />
            Verify with Red-Team Re-Attack
          </button>
        </div>
      </div>

      {/* Live TVL Protected vs Potential Drain SVG Chart */}
      <div className="grid-main-side">
        <div className="panel">
          <div className="panel-header">
            <div>
              <h3 className="panel-title">TVL Protected vs Potential Exploit Drain</h3>
              <p className="panel-sub">
                Per-run telemetry across Red-Team Swarm executions ({chartData.length} run(s) plotted)
              </p>
            </div>
            <div className="mono" style={{ fontSize: 10.5, display: "flex", gap: 12 }}>
              <span style={{ color: "var(--steel)" }}>■ Potential Drain</span>
              <span style={{ color: "var(--red)" }}>■ Actual Drained</span>
              <span style={{ color: "var(--emerald)" }}>■ Mitigated / Protected</span>
            </div>
          </div>

          {chartData.length === 0 ? (
            <div
              className="panel-raised mono"
              style={{
                height: 220,
                display: "grid",
                placeItems: "center",
                color: "var(--muted)",
                fontSize: 12,
              }}
            >
              Launch a Red-Team Swarm attack to populate live Firewall telemetry bars.
            </div>
          ) : (
            <div style={{ background: "#090b0e", border: "1px solid var(--border)", padding: 12 }}>
              <svg viewBox="0 0 680 230" width="100%" style={{ display: "block" }}>
                {/* Horizontal gridlines */}
                {[0, 0.25, 0.5, 0.75, 1].map((t) => {
                  const y = 185 - t * 155;
                  return (
                    <g key={t}>
                      <line x1={52} y1={y} x2={662} y2={y} stroke="#1f2733" strokeWidth="1" />
                      <text
                        x={46}
                        y={y + 3}
                        textAnchor="end"
                        fill="#64748b"
                        fontSize="9.5"
                        fontFamily="JetBrains Mono, monospace"
                      >
                        ${((maxDrain * t) / 1e6).toFixed(0)}M
                      </text>
                    </g>
                  );
                })}

                {chartData.map((d, idx) => {
                  const groupW = 600 / Math.max(chartData.length, 1);
                  const baseX = 60 + idx * groupW + groupW * 0.14;
                  const barW = Math.min(20, groupW * 0.22);

                  const hPot = Math.max(2, (d.potentialDrainUsd / maxDrain) * 155);
                  const hAct = Math.max(d.actualDrainUsd > 0 ? 3 : 0, (d.actualDrainUsd / maxDrain) * 155);
                  const hPro = Math.max(d.protectedUsd > 0 ? 3 : 0, (d.protectedUsd / maxDrain) * 155);

                  return (
                    <g key={d.runId}>
                      {/* Potential */}
                      <rect
                        x={baseX}
                        y={185 - hPot}
                        width={barW}
                        height={hPot}
                        fill="rgba(96,165,250,0.45)"
                        stroke="#60a5fa"
                        strokeWidth="1"
                      />
                      {/* Actual Drained */}
                      <rect
                        x={baseX + barW + 3}
                        y={185 - hAct}
                        width={barW}
                        height={hAct}
                        fill="#ff3b30"
                      />
                      {/* Protected */}
                      <rect
                        x={baseX + (barW + 3) * 2}
                        y={185 - hPro}
                        width={barW}
                        height={hPro}
                        fill="#10b981"
                      />
                      <text
                        x={baseX + barW * 1.5 + 3}
                        y={202}
                        textAnchor="middle"
                        fill="#cbd5e1"
                        fontSize="9.5"
                        fontFamily="JetBrains Mono, monospace"
                      >
                        {d.runId}
                      </text>
                      <text
                        x={baseX + barW * 1.5 + 3}
                        y={215}
                        textAnchor="middle"
                        fill={
                          d.verdict === "IMMUNIZED"
                            ? "#10b981"
                            : d.verdict === "THROTTLED"
                            ? "#f59e0b"
                            : "#ff6b63"
                        }
                        fontSize="8.5"
                        fontFamily="JetBrains Mono, monospace"
                      >
                        {d.verdict}
                      </text>
                    </g>
                  );
                })}
              </svg>
            </div>
          )}
        </div>

        {/* Firewall Posture Card */}
        <div className="panel" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <div className="panel-title">Firewall Posture Summary</div>
          <div className="panel-raised">
            <div className="kpi-label">Cumulative Exploits Blocked</div>
            <div className="display" style={{ fontSize: 26, fontWeight: 700, color: "var(--emerald)" }}>
              {formatUsd(totalProtected, true)}
            </div>
            <div className="kpi-sub">Total capital saved across re-attacks</div>
          </div>
          <div className="grid-2" style={{ gap: 8 }}>
            <div className="panel-raised" style={{ padding: 10 }}>
              <div className="kpi-label">Monitored TVL</div>
              <div className="display" style={{ fontSize: 18 }}>{formatUsd(totalTvlUsd, true)}</div>
            </div>
            <div className="panel-raised" style={{ padding: 10 }}>
              <div className="kpi-label">Hard-Revert Rules</div>
              <div className="display" style={{ fontSize: 18, color: hardRevertCount > 0 ? "var(--emerald)" : "var(--amber)" }}>
                {hardRevertCount}/{invariants.length}
              </div>
            </div>
          </div>
          <div className="panel-raised mono" style={{ fontSize: 11, color: "var(--muted)", lineHeight: 1.7 }}>
            <div>
              Hook Contract: <strong style={{ color: "var(--ink)" }}>InvariantCircuitBreakerHook</strong>
            </div>
            {evmStatus ? (
              <>
                <div>
                  Address: <strong style={{ color: "var(--steel)" }} title={evmStatus.hookAddress}>{shortAddr(evmStatus.hookAddress)}</strong>
                  {" · "}Blk #{evmStatus.blockNumber}
                </div>
                <div>
                  On-Chain Mode:{" "}
                  <strong
                    style={{
                      color:
                        evmStatus.config.enforcementModeLabel === "HARD_REVERT"
                          ? "var(--emerald)"
                          : evmStatus.config.enforcementModeLabel === "RATE_LIMIT"
                          ? "var(--amber)"
                          : "var(--steel)",
                    }}
                  >
                    {evmStatus.config.enforcementModeLabel}
                  </strong>
                  {" · "}Paused:{" "}
                  <strong style={{ color: evmStatus.config.paused ? "var(--red)" : "var(--emerald)" }}>
                    {evmStatus.config.paused ? "TRUE" : "FALSE"}
                  </strong>
                </div>
                <div>
                  Bounds: outflow {evmStatus.config.maxBlockOutflowBps}bps · oracle {evmStatus.config.maxOracleDeviationBps}bps · minCR {evmStatus.config.minCollateralRatioBps}bps
                </div>
              </>
            ) : (
              <div>Modes: 0=SHADOW · 1=RATE_LIMIT · 2=HARD_REVERT</div>
            )}
          </div>
        </div>
      </div>

      {/* Mode Toggle Table */}
      <div className="panel">
        <div className="panel-header">
          <h3 className="panel-title">Active Invariant Hook Rules</h3>
          <span className="mono" style={{ fontSize: 11, color: "var(--muted)" }}>
            Changes re-encode Solidity calldata immediately
          </span>
        </div>

        {invariants.length === 0 ? (
          <div className="panel-raised mono" style={{ fontSize: 12, color: "var(--muted)" }}>
            No invariant rules deployed yet. Synthesize a rule from confirmed findings in Tab 2 or Tab 3.
          </div>
        ) : (
          <div style={{ overflowX: "auto" }}>
            <table className="war-table">
              <thead>
                <tr>
                  <th>Rule ID</th>
                  <th>Expression &amp; Threshold</th>
                  <th>FP Rate</th>
                  <th>Blocked / Saved</th>
                  <th>Enforcement Mode</th>
                  <th>Active</th>
                </tr>
              </thead>
              <tbody>
                {invariants.map((inv) => (
                  <tr key={inv.id}>
                    <td>
                      <div className="mono" style={{ fontWeight: 700, color: "var(--steel)" }}>
                        {inv.id}
                      </div>
                      <div style={{ fontSize: 11.5, color: "var(--muted)" }}>{inv.name}</div>
                    </td>
                    <td>
                      <div className="mono" style={{ fontSize: 11 }}>{inv.expression}</div>
                      <div className="mono" style={{ fontSize: 10, color: "var(--muted)", marginTop: 2 }}>
                        {inv.thresholdLabel}
                      </div>
                    </td>
                    <td className="mono" style={{ color: "var(--emerald)" }}>
                      {inv.falsePositiveRatePct.toFixed(1)}%
                      <div style={{ fontSize: 9.5, color: "var(--muted)" }}>{inv.benignReplayCount} tx</div>
                    </td>
                    <td className="mono">
                      <strong>{inv.blockedCount}</strong> hit(s)
                      <div style={{ fontSize: 10, color: "var(--emerald)" }}>
                        {formatUsd(inv.totalProtectedUsd, true)}
                      </div>
                    </td>
                    <td>
                      <div className="seg-group">
                        {MODES.map((m) => (
                          <button
                            key={m}
                            disabled={busy}
                            className={`seg-btn ${inv.enforcementMode === m ? `active-${m}` : ""}`}
                            onClick={() => onPatchInvariant(inv.id, { enforcementMode: m })}
                          >
                            {m === "HARD_REVERT" ? "HARD REVERT" : m === "RATE_LIMIT" ? "RATE LIMIT" : "SHADOW"}
                          </button>
                        ))}
                      </div>
                    </td>
                    <td>
                      <button
                        disabled={busy}
                        className={`btn btn-sm ${inv.active ? "btn-emerald" : ""}`}
                        onClick={() => onPatchInvariant(inv.id, { active: !inv.active })}
                      >
                        <ShieldCheck size={12} />
                        {inv.active ? "ON" : "OFF"}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
