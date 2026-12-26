import { useMemo, useState } from "react";
import { Activity, AlertTriangle, ArrowRight, RefreshCw, ShieldCheck, Zap } from "lucide-react";
import { formatBps, formatUsd, shortAddr } from "../shared/format.js";
import type { DigitalTwinState, RedTeamAttackRun, ShockType, TwinGraphEdge, TwinGraphNode } from "../shared/types.js";

const SHOCK_BUTTONS: Array<{ id: ShockType; label: string; tag: string }> = [
  { id: "none", label: "Reset Baseline", tag: "NOMINAL" },
  { id: "oracle_stale", label: "Stale Oracle Feed", tag: "+380 BPS" },
  { id: "lst_depeg_18pct", label: "stETH -18% Depeg", tag: "CRITICAL" },
  { id: "proxy_upgrade_pr94", label: "Proxy Upgrade PR-94", tag: "GOV RISK" },
  { id: "flash_liquidity_drop", label: "Flash Liquidity -60%", tag: "CRUNCH" },
];

function nodeAccent(status: TwinGraphNode["status"]): string {
  switch (status) {
    case "BREACHED":
      return "#ff3b30";
    case "AT_RISK":
      return "#f59e0b";
    case "IMMUNIZED":
      return "#10b981";
    default:
      return "#60a5fa";
  }
}

function statusBadgeClass(status: string): string {
  if (status === "BREACHED") return "red";
  if (status === "AT_RISK") return "amber";
  if (status === "IMMUNIZED" || status === "NOMINAL") return "emerald";
  return "steel";
}

interface ContagionGraphTabProps {
  twin: DigitalTwinState;
  attackRuns?: RedTeamAttackRun[];
  hardRevertCount?: number;
  busy: boolean;
  onApplyShock: (shock: ShockType) => void;
  onLaunchSwarm: () => void;
}

function collectTransitiveBlastEdges(
  startNodeId: string,
  edges: TwinGraphEdge[]
): { blastNodeIds: Set<string>; blastEdgeIds: Set<string> } {
  const blastNodeIds = new Set<string>([startNodeId]);
  const blastEdgeIds = new Set<string>();

  // Downstream BFS
  const downQueue = [startNodeId];
  while (downQueue.length > 0) {
    const cur = downQueue.shift()!;
    for (const edge of edges) {
      if (edge.source === cur) {
        blastEdgeIds.add(edge.id);
        if (!blastNodeIds.has(edge.target)) {
          blastNodeIds.add(edge.target);
          downQueue.push(edge.target);
        }
      }
    }
  }

  // Direct upstream feeders into selected node so operator sees full dependency context
  for (const edge of edges) {
    if (edge.target === startNodeId) {
      blastEdgeIds.add(edge.id);
      blastNodeIds.add(edge.source);
    }
  }

  return { blastNodeIds, blastEdgeIds };
}

export function ContagionGraphTab({
  twin,
  attackRuns = [],
  hardRevertCount = 0,
  busy,
  onApplyShock,
  onLaunchSwarm,
}: ContagionGraphTabProps) {
  const [selectedNodeId, setSelectedNodeId] = useState<string>("node-nexus");
  const [isolateBlast, setIsolateBlast] = useState<boolean>(false);
  const selectedNode = twin.nodes.find((n) => n.id === selectedNodeId) ?? twin.nodes[0];

  const nodeMap = new Map(twin.nodes.map((n) => [n.id, n]));

  const { blastNodeIds, blastEdgeIds } = useMemo(() => {
    if (!selectedNode) return { blastNodeIds: new Set<string>(), blastEdgeIds: new Set<string>() };
    return collectTransitiveBlastEdges(selectedNode.id, twin.edges);
  }, [selectedNode, twin.edges]);

  const worstBreachRun = useMemo(() => {
    return (
      attackRuns
        .filter((r) => r.totalDrainedUsd > 0)
        .sort((a, b) => b.totalDrainedUsd - a.totalDrainedUsd)[0] ?? null
    );
  }, [attackRuns]);
  const latestImmunizedRun = useMemo(() => {
    return attackRuns.find((r) => r.verdict === "IMMUNIZED") ?? null;
  }, [attackRuns]);

  const showDeltaBanner = Boolean(worstBreachRun || latestImmunizedRun || hardRevertCount > 0);
  const beforeDrain = worstBreachRun?.totalDrainedUsd ?? twin.totalTvlAtRiskUsd;
  const afterDrain = latestImmunizedRun?.totalDrainedUsd ?? (twin.status === "IMMUNIZED" ? 0 : beforeDrain);
  const deltaSaved = Math.max(0, beforeDrain - afterDrain);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      {/* Breach vs Immunized Status Banner */}
      <div className={`status-banner ${twin.status}`}>
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          {twin.status === "IMMUNIZED" ? (
            <ShieldCheck size={22} color="var(--emerald)" />
          ) : twin.status === "BREACHED" || twin.status === "AT_RISK" ? (
            <AlertTriangle
              size={22}
              color={twin.status === "BREACHED" ? "var(--red)" : "var(--amber)"}
            />
          ) : (
            <Activity size={22} color="var(--emerald)" />
          )}
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <span className="display" style={{ fontSize: 15, fontWeight: 700, textTransform: "uppercase" }}>
                Digital Twin State: {twin.status}
              </span>
              <span className={`badge ${statusBadgeClass(twin.status)}`}>
                <span
                  className={`led ${statusBadgeClass(twin.status)}`}
                />
                {twin.activeShock === "none" ? "UNPERTURBED FORK" : twin.activeShock.toUpperCase()}
              </span>
            </div>
            <div style={{ fontSize: 12, color: "var(--muted)", marginTop: 2 }}>{twin.shockSummary}</div>
          </div>
        </div>
        <div style={{ display: "flex", gap: 8 }}>
          <button className="btn btn-red" disabled={busy} onClick={onLaunchSwarm}>
            <Zap size={14} />
            Run Red-Team Against Twin
          </button>
        </div>
      </div>

      {/* Before (BREACHED) vs After (IMMUNIZED) Delta Banner */}
      {showDeltaBanner && (
        <div className="delta-banner" role="region" aria-label="Before and After Immunity Comparison">
          <div className="delta-card before">
            <div className="mono delta-tag" style={{ color: "#ff736b" }}>
              BEFORE · BREACHED ({worstBreachRun ? worstBreachRun.id : "UNGUARDED"})
            </div>
            <div className="display delta-value" style={{ color: beforeDrain > 0 ? "var(--red)" : "var(--muted)" }}>
              {beforeDrain > 0 ? `-${formatUsd(beforeDrain, true)}` : "$0"}
            </div>
            <div className="mono delta-sub">
              {worstBreachRun
                ? `${worstBreachRun.exploitedCount} exploit path(s) unguarded`
                : "Inject shock or launch swarm to measure drain"}
            </div>
          </div>

          <div className="delta-center">
            <ArrowRight size={18} color="var(--emerald)" aria-hidden="true" />
            <span className="mono" style={{ fontSize: 10.5, color: "var(--emerald)", fontWeight: 700 }}>
              {latestImmunizedRun
                ? `SAVED ${formatUsd(Math.max(deltaSaved, latestImmunizedRun.totalMitigatedUsd), true)}`
                : `${hardRevertCount} HARD_REVERT`}
            </span>
          </div>

          <div className="delta-card after">
            <div className="mono delta-tag" style={{ color: "var(--emerald)" }}>
              AFTER · IMMUNIZED ({latestImmunizedRun ? latestImmunizedRun.id : "READY"})
            </div>
            <div className="display delta-value" style={{ color: latestImmunizedRun ? "var(--emerald)" : "var(--amber)" }}>
              {latestImmunizedRun ? "$0 DRAINED" : hardRevertCount > 0 ? "ARMED" : "PENDING"}
            </div>
            <div className="mono delta-sub">
              {latestImmunizedRun
                ? `${latestImmunizedRun.evmRevertCount ?? 0} on-chain InvariantViolated revert(s)`
                : hardRevertCount > 0
                ? "Re-attack twin to prove $0 drain on-chain"
                : "Synthesize HARD_REVERT invariant rule"}
            </div>
          </div>
        </div>
      )}

      {/* Shock Injector Strip */}
      <div className="panel" style={{ padding: "12px 16px" }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 10 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <span className="mono" style={{ fontSize: 11, color: "var(--muted)", textTransform: "uppercase" }}>
              Upstream Shock Injector:
            </span>
          </div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
            {SHOCK_BUTTONS.map((btn) => {
              const active = twin.activeShock === btn.id;
              return (
                <button
                  key={btn.id}
                  disabled={busy}
                  onClick={() => onApplyShock(btn.id)}
                  className={`btn btn-sm ${
                    active
                      ? btn.id === "none"
                        ? "btn-emerald"
                        : "btn-red"
                      : ""
                  }`}
                >
                  {btn.id === "none" ? <RefreshCw size={12} /> : <AlertTriangle size={12} />}
                  {btn.label}
                  <span
                    className="mono"
                    style={{
                      fontSize: 9.5,
                      opacity: 0.78,
                      paddingLeft: 4,
                      borderLeft: "1px solid var(--border-strong)",
                    }}
                  >
                    {btn.tag}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Graph + Inspector */}
      <div className="grid-main-side">
        <div className="panel" style={{ padding: 14 }}>
          <div className="panel-header">
            <div>
              <h3 className="panel-title">Cross-Protocol Dependency &amp; Contagion Graph</h3>
              <p className="panel-sub">
                Live fork block #{twin.forkBlockNumber.toLocaleString()} · {twin.nodes.length} nodes ·{" "}
                {twin.edges.length} weighted dependency edges · Click any node to inspect risk telemetry
              </p>
            </div>
            <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap", fontSize: 10.5 }} className="mono">
              <button
                type="button"
                className={`btn btn-sm ${isolateBlast ? "btn-amber" : ""}`}
                onClick={() => setIsolateBlast((v) => !v)}
              >
                {isolateBlast ? "Showing Blast Path" : "Isolate Selected Blast"}
              </button>
              <span style={{ color: "var(--emerald)" }}>● NOMINAL / IMMUNIZED</span>
              <span style={{ color: "var(--amber)" }}>● AT RISK</span>
              <span style={{ color: "var(--red)" }}>● BREACHED</span>
            </div>
          </div>

          <div
            style={{
              background: "#090b0e",
              border: "1px solid var(--border)",
              overflow: "hidden",
            }}
          >
            <svg viewBox="0 0 840 430" width="100%" style={{ display: "block", maxHeight: 440 }}>
              <defs>
                <marker
                  id="arrow-normal"
                  viewBox="0 0 10 10"
                  refX="9"
                  refY="5"
                  markerWidth="6"
                  markerHeight="6"
                  orient="auto-start-reverse"
                >
                  <path d="M 0 1 L 10 5 L 0 9 z" fill="#475569" />
                </marker>
                <marker
                  id="arrow-hot"
                  viewBox="0 0 10 10"
                  refX="9"
                  refY="5"
                  markerWidth="6"
                  markerHeight="6"
                  orient="auto-start-reverse"
                >
                  <path d="M 0 1 L 10 5 L 0 9 z" fill="#ff3b30" />
                </marker>
                <marker
                  id="arrow-blast"
                  viewBox="0 0 10 10"
                  refX="9"
                  refY="5"
                  markerWidth="6"
                  markerHeight="6"
                  orient="auto-start-reverse"
                >
                  <path d="M 0 1 L 10 5 L 0 9 z" fill="#f59e0b" />
                </marker>
                <pattern id="twin-grid" width="24" height="24" patternUnits="userSpaceOnUse">
                  <path
                    d="M 24 0 L 0 0 0 24"
                    fill="none"
                    stroke="rgba(96,165,250,0.06)"
                    strokeWidth="0.7"
                  />
                </pattern>
              </defs>

              <rect width="840" height="430" fill="url(#twin-grid)" />

              {/* Edges drawn before nodes */}
              {twin.edges.map((edge) => {
                const src = nodeMap.get(edge.source);
                const dst = nodeMap.get(edge.target);
                if (!src || !dst) return null;

                const dx = dst.x - src.x;
                const dy = dst.y - src.y;
                const len = Math.hypot(dx, dy) || 1;
                const ux = dx / len;
                const uy = dy / len;
                const x1 = src.x + ux * 68;
                const y1 = src.y + uy * 34;
                const x2 = dst.x - ux * 74;
                const y2 = dst.y - uy * 38;
                const mx = (x1 + x2) / 2;
                const my = (y1 + y2) / 2;

                const inBlast = blastEdgeIds.has(edge.id);
                const dimmed = isolateBlast && !inBlast;
                const strokeColor = edge.amplified
                  ? "#ff3b30"
                  : inBlast && isolateBlast
                  ? "#f59e0b"
                  : inBlast
                  ? "#60a5fa"
                  : "#3a4659";
                const markerId = edge.amplified
                  ? "url(#arrow-hot)"
                  : inBlast && isolateBlast
                  ? "url(#arrow-blast)"
                  : "url(#arrow-normal)";

                return (
                  <g key={edge.id} style={{ opacity: dimmed ? 0.2 : 1, transition: "opacity 0.2s ease" }}>
                    <line
                      x1={x1}
                      y1={y1}
                      x2={x2}
                      y2={y2}
                      stroke={strokeColor}
                      strokeWidth={edge.amplified ? 2.6 : inBlast ? 2.1 : 1.4}
                      strokeDasharray={edge.amplified || (isolateBlast && inBlast) ? "6 4" : undefined}
                      className={edge.amplified || (isolateBlast && inBlast) ? "edge-flow" : undefined}
                      markerEnd={markerId}
                    />
                    <rect
                      x={mx - 46}
                      y={my - 9}
                      width={92}
                      height={18}
                      fill="#0d1117"
                      stroke={
                        edge.amplified
                          ? "rgba(255,59,48,0.55)"
                          : inBlast && isolateBlast
                          ? "rgba(245,158,11,0.65)"
                          : "#263040"
                      }
                      strokeWidth="1"
                    />
                    <text
                      x={mx}
                      y={my + 3}
                      textAnchor="middle"
                      fill={
                        edge.amplified
                          ? "#ff736b"
                          : inBlast && isolateBlast
                          ? "#fbbf24"
                          : "#94a3b8"
                      }
                      fontSize="9"
                      fontFamily="JetBrains Mono, monospace"
                    >
                      {edge.label}
                    </text>
                  </g>
                );
              })}

              {/* Nodes */}
              {twin.nodes.map((node) => {
                const accent = nodeAccent(node.status);
                const selected = selectedNode?.id === node.id;
                const isVault = node.id === "node-nexus";
                const w = isVault ? 174 : 158;
                const h = isVault ? 76 : 68;
                const shouldPulse = node.shockDirect || node.status === "BREACHED";
                const dimmed = isolateBlast && !blastNodeIds.has(node.id);

                return (
                  <g
                    key={node.id}
                    transform={`translate(${node.x - w / 2}, ${node.y - h / 2})`}
                    onClick={() => {
                      setSelectedNodeId(node.id);
                      setIsolateBlast(true);
                    }}
                    role="button"
                    tabIndex={0}
                    aria-label={`${node.label}, status ${node.status}, health ${node.healthScore}%`}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        setSelectedNodeId(node.id);
                        setIsolateBlast(true);
                      }
                    }}
                    style={{
                      cursor: "pointer",
                      opacity: dimmed ? 0.3 : 1,
                      transition: "opacity 0.2s ease",
                    }}
                  >
                    {shouldPulse && (
                      <>
                        <rect
                          x={-5}
                          y={-5}
                          width={w + 10}
                          height={h + 10}
                          fill="none"
                          stroke="#ff3b30"
                          strokeWidth="1.5"
                          className="node-pulse-ring"
                        />
                        <rect
                          x={-11}
                          y={-11}
                          width={w + 22}
                          height={h + 22}
                          fill="none"
                          stroke="#ff3b30"
                          strokeWidth="1"
                          className="node-pulse-ring delay"
                        />
                      </>
                    )}
                    <rect
                      width={w}
                      height={h}
                      fill={selected ? "#1c2430" : "#12171e"}
                      stroke={selected ? "#eef2f7" : accent}
                      strokeWidth={selected ? 2 : 1.4}
                    />
                    <rect width={w} height={3} fill={accent} />
                    <circle cx={14} cy={19} r={4} fill={accent} />
                    <text
                      x={25}
                      y={22}
                      fill="#eef2f7"
                      fontSize="11.5"
                      fontWeight="700"
                      fontFamily="Chakra Petch, sans-serif"
                    >
                      {node.shortLabel}
                    </text>
                    <text
                      x={w - 10}
                      y={22}
                      textAnchor="end"
                      fill={accent}
                      fontSize="9.5"
                      fontWeight="600"
                      fontFamily="JetBrains Mono, monospace"
                    >
                      {node.healthScore}%
                    </text>
                    <text
                      x={12}
                      y={42}
                      fill="#8b98ab"
                      fontSize="10"
                      fontFamily="JetBrains Mono, monospace"
                    >
                      TVL {formatUsd(node.tvlUsd, true)}
                    </text>
                    <text
                      x={w - 10}
                      y={42}
                      textAnchor="end"
                      fill={node.contagionRiskPct > 25 ? "#ff6b63" : "#64748b"}
                      fontSize="9.5"
                      fontFamily="JetBrains Mono, monospace"
                    >
                      RISK {node.contagionRiskPct}%
                    </text>
                    <rect x={12} y={51} width={w - 22} height={4} fill="#1f2733" />
                    <rect
                      x={12}
                      y={51}
                      width={Math.max(4, ((w - 22) * node.healthScore) / 100)}
                      height={4}
                      fill={accent}
                    />
                    {node.shockDirect && (
                      <text
                        x={w / 2}
                        y={h - 4}
                        textAnchor="middle"
                        fill="#ff6b63"
                        fontSize="8.5"
                        fontFamily="JetBrains Mono, monospace"
                        fontWeight="700"
                      >
                        ⚡ DIRECT SHOCK
                      </text>
                    )}
                  </g>
                );
              })}
            </svg>
          </div>
        </div>

        {/* Selected Node Inspector */}
        <div className="panel" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <div>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <span className="mono" style={{ fontSize: 10, color: "var(--muted)", textTransform: "uppercase" }}>
                Node Inspector
              </span>
              {selectedNode && (
                <span className={`badge ${statusBadgeClass(selectedNode.status)}`}>
                  {selectedNode.status}
                </span>
              )}
            </div>
            {selectedNode && (
              <>
                <h3 className="display" style={{ margin: "6px 0 2px", fontSize: 18 }}>
                  {selectedNode.label}
                </h3>
                <div className="mono" style={{ fontSize: 11, color: "var(--steel)" }}>
                  {shortAddr(selectedNode.address)} · {selectedNode.category.toUpperCase()}
                </div>
              </>
            )}
          </div>

          {selectedNode && (
            <>
              <div className="grid-2" style={{ gap: 8 }}>
                <div className="panel-raised" style={{ padding: 10 }}>
                  <div className="kpi-label">Node TVL</div>
                  <div className="display" style={{ fontSize: 18, fontWeight: 700 }}>
                    {formatUsd(selectedNode.tvlUsd, true)}
                  </div>
                </div>
                <div className="panel-raised" style={{ padding: 10 }}>
                  <div className="kpi-label">TVL at Risk</div>
                  <div
                    className="display"
                    style={{
                      fontSize: 18,
                      fontWeight: 700,
                      color: selectedNode.tvlAtRiskUsd > 0 ? "var(--red)" : "var(--emerald)",
                    }}
                  >
                    {formatUsd(selectedNode.tvlAtRiskUsd, true)}
                  </div>
                </div>
              </div>

              <table className="war-table">
                <tbody>
                  <tr>
                    <td className="mono" style={{ color: "var(--muted)" }}>Health Score</td>
                    <td className="mono" style={{ textAlign: "right", fontWeight: 600 }}>
                      {selectedNode.healthScore} / 100
                    </td>
                  </tr>
                  <tr>
                    <td className="mono" style={{ color: "var(--muted)" }}>Contagion Exposure</td>
                    <td className="mono" style={{ textAlign: "right", color: selectedNode.contagionRiskPct > 30 ? "var(--red)" : "var(--ink)" }}>
                      {selectedNode.contagionRiskPct}%
                    </td>
                  </tr>
                  <tr>
                    <td className="mono" style={{ color: "var(--muted)" }}>Utilization</td>
                    <td className="mono" style={{ textAlign: "right" }}>
                      {selectedNode.metrics.utilizationPct}%
                    </td>
                  </tr>
                  <tr>
                    <td className="mono" style={{ color: "var(--muted)" }}>Oracle Deviation</td>
                    <td
                      className="mono"
                      style={{
                        textAlign: "right",
                        color: selectedNode.metrics.oracleDeviationBps > 150 ? "var(--red)" : "var(--emerald)",
                      }}
                    >
                      {formatBps(selectedNode.metrics.oracleDeviationBps)}
                    </td>
                  </tr>
                  <tr>
                    <td className="mono" style={{ color: "var(--muted)" }}>Collateral Ratio</td>
                    <td
                      className="mono"
                      style={{
                        textAlign: "right",
                        color: selectedNode.metrics.collateralRatioBps < 11500 ? "var(--red)" : "var(--emerald)",
                      }}
                    >
                      {formatBps(selectedNode.metrics.collateralRatioBps)}
                    </td>
                  </tr>
                  <tr>
                    <td className="mono" style={{ color: "var(--muted)" }}>Block Outflow</td>
                    <td
                      className="mono"
                      style={{
                        textAlign: "right",
                        color: selectedNode.metrics.blockOutflowBps > 500 ? "var(--red)" : "var(--ink)",
                      }}
                    >
                      {selectedNode.metrics.blockOutflowBps} bps
                    </td>
                  </tr>
                </tbody>
              </table>

              {selectedNode.shockNote && (
                <div
                  className="panel-raised mono"
                  style={{
                    fontSize: 11,
                    borderColor: selectedNode.status === "IMMUNIZED" ? "rgba(16,185,129,0.5)" : "rgba(255,59,48,0.45)",
                    color: selectedNode.status === "IMMUNIZED" ? "var(--emerald)" : "#ff8e88",
                  }}
                >
                  {selectedNode.shockNote}
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
