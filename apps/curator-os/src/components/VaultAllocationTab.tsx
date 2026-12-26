import {
  AlertTriangle,
  CheckCircle2,
  Layers,
  RefreshCw,
  ShieldAlert,
} from "lucide-react";
import type { VaultGuardrailConfig } from "@hackathon/web3-core";
import type { HydratedVaultView, LiveYieldSyncReport } from "../shared/types.js";
import { fmtPct, fmtTime, fmtUsd, shortHex } from "../client/format.js";
import { CopyButton } from "./CopyButton.js";

interface Props {
  vault: HydratedVaultView;
  guardrails: VaultGuardrailConfig;
  lastYieldSync: LiveYieldSyncReport | null;
  busy: boolean;
  onSyncYields: () => Promise<void>;
  onGoStress: () => void;
}

const BAR_COLORS = ["#0f2537", "#1d4ed8", "#335c81", "#b45309", "#047857", "#64748b"];

export function VaultAllocationTab({
  vault,
  guardrails,
  lastYieldSync,
  busy,
  onSyncYields,
  onGoStress,
}: Props) {
  const { metrics } = vault;
  const liquidityBelowFloor = metrics.instantLiquidityPct < guardrails.minInstantLiquidityPct;
  const collateralAboveCap = metrics.maxSingleCollateralPct > guardrails.maxSingleCollateralPct;
  const depegExposureUsd = vault.markets
    .filter((m) => m.collateralDepegSensitive)
    .reduce((sum, m) => sum + m.allocatedUsd, 0);
  const depegPct =
    metrics.totalAssetsUsd > 0 ? (depegExposureUsd / metrics.totalAssetsUsd) * 100 : 0;

  const syncSource = lastYieldSync?.source ?? vault.lastLiveYieldSyncSource;
  const syncTime = lastYieldSync?.checkedAt ?? vault.lastLiveYieldSyncAt;

  return (
    <div className="stack-md">
      <div className="section-head">
        <div>
          <h2 className="section-title">{vault.name}</h2>
          <p className="section-sub">
            {vault.strategySummary} Contract{" "}
            <span className="mono">{shortHex(vault.vaultAddress)}</span>{" "}
            <CopyButton
              value={vault.vaultAddress}
              compact
              label="Copy"
              ariaLabel="Copy vault contract address"
            />{" "}
            · {vault.chain} · {vault.timelockSeconds / 3600}h timelock
          </p>
        </div>
        <div className="row-wrap">
          <button className="btn" disabled={busy} onClick={() => void onSyncYields()}>
            <RefreshCw size={14} />
            Sync Live DeFiLlama Yields
          </button>
          <button className="btn btn-primary" onClick={onGoStress}>
            <ShieldAlert size={14} />
            Run Black-Swan Stress Test
          </button>
        </div>
      </div>

      {syncSource && (
        <div className="evm-strip" style={{ borderLeft: `3px solid ${syncSource === "live-defillama" ? "var(--emerald)" : "var(--amber)"}` }}>
          <div className="row-wrap">
            <span className={`pill ${syncSource === "live-defillama" ? "pill-emerald" : "pill-amber"}`}>
              {syncSource === "live-defillama" ? "LIVE DEFILLAMA" : "CACHED FALLBACK"}
            </span>
            <span style={{ fontSize: 12 }}>
              Benchmark APY curve synced{" "}
              {syncTime ? `at ${fmtTime(syncTime)}` : "recently"}
              {lastYieldSync ? ` · ${lastYieldSync.matchedPoolsCount} live pool match(es)` : ""}
            </span>
          </div>
          {lastYieldSync?.note && (
            <span className="mono" style={{ fontSize: 11, color: "var(--muted)" }}>
              {lastYieldSync.note}
            </span>
          )}
        </div>
      )}

      {/* KPI Strip */}
      <div className="kpi-strip">
        <div className="kpi-cell">
          <span className="kpi-label">Total Value Locked</span>
          <span className="kpi-value">{fmtUsd(metrics.totalAssetsUsd, true)}</span>
          <span className="kpi-note mono">
            {vault.markets.length} isolated markets + idle {vault.asset}
          </span>
        </div>
        <div className="kpi-cell">
          <span className="kpi-label">ERC-4626 Share Price</span>
          <span className="kpi-value">${metrics.sharePrice.toFixed(6)}</span>
          <span className="kpi-note mono">
            {(metrics.totalShares / 1_000_000).toFixed(2)}M {vault.symbol}
          </span>
        </div>
        <div className="kpi-cell">
          <span className="kpi-label">Gross / Net APY</span>
          <span className="kpi-value emerald">{fmtPct(metrics.netLenderApyPct)}</span>
          <span className="kpi-note mono">
            {fmtPct(metrics.weightedApyPct)} gross · {vault.performanceFeePct}% perf
          </span>
        </div>
        <div className="kpi-cell">
          <span className="kpi-label">Instant Liquidity Buffer</span>
          <span className={`kpi-value ${liquidityBelowFloor ? "crimson" : "emerald"}`}>
            {fmtPct(metrics.instantLiquidityPct)}
          </span>
          <span className="kpi-note mono">
            {fmtUsd(metrics.idleLiquidityUsd, true)} idle vs {guardrails.minInstantLiquidityPct}% floor
          </span>
        </div>
        <div className="kpi-cell">
          <span className="kpi-label">Top Single Collateral</span>
          <span className={`kpi-value ${collateralAboveCap ? "crimson" : "amber"}`}>
            {fmtPct(metrics.maxSingleCollateralPct, 1)}
          </span>
          <span className="kpi-note mono">
            {metrics.maxSingleCollateralLabel} (cap {guardrails.maxSingleCollateralPct}%)
          </span>
        </div>
      </div>

      {/* Stacked Portfolio Allocation Ribbon SVG */}
      <div className="panel">
        <div className="panel-header">
          <h3 className="panel-title">Portfolio Allocation Composition</h3>
          <span className="mono" style={{ fontSize: 11, color: "var(--muted)" }}>
            100.0% = {fmtUsd(metrics.totalAssetsUsd, true)}
          </span>
        </div>
        <div className="panel-body stack-sm">
          <svg
            viewBox="0 0 720 38"
            width="100%"
            role="img"
            aria-label="Stacked allocation composition across markets and idle liquidity"
            style={{ display: "block" }}
          >
            {(() => {
              const segments = [
                ...vault.markets.map((m, idx) => ({
                  id: m.id,
                  label: m.collateral,
                  pct: m.allocationPct,
                  fill: m.collateralDepegSensitive
                    ? "#b45309"
                    : BAR_COLORS[idx % BAR_COLORS.length]!,
                })),
                {
                  id: "idle",
                  label: `Idle ${vault.asset}`,
                  pct: metrics.instantLiquidityPct,
                  fill: "#047857",
                },
              ];
              let xCursor = 0;
              return segments.map((seg) => {
                const w = Math.max(0, (seg.pct / 100) * 720);
                const x = xCursor;
                xCursor += w;
                return (
                  <g key={seg.id}>
                    <rect
                      x={x}
                      y={4}
                      width={Math.max(1, w - 1)}
                      height={28}
                      fill={seg.fill}
                      rx={1}
                    >
                      <title>
                        {seg.label}: {seg.pct.toFixed(1)}%
                      </title>
                    </rect>
                    {w >= 58 && (
                      <text
                        x={x + w / 2}
                        y={22}
                        textAnchor="middle"
                        fontSize="10"
                        fontWeight={600}
                        fill="#ffffff"
                        fontFamily="IBM Plex Mono, monospace"
                      >
                        {seg.pct.toFixed(1)}%
                      </text>
                    )}
                  </g>
                );
              });
            })()}
          </svg>
          <div className="alloc-legend">
            {vault.markets.map((m, idx) => {
              const color = m.collateralDepegSensitive
                ? "#b45309"
                : BAR_COLORS[idx % BAR_COLORS.length]!;
              return (
                <span className="alloc-legend-item" key={m.id}>
                  <span
                    className="alloc-swatch"
                    style={{ background: color }}
                    aria-hidden="true"
                  />
                  <span>{m.collateral}</span>
                  <span className="mono" style={{ color: "var(--muted)" }}>
                    {m.allocationPct.toFixed(1)}%
                  </span>
                </span>
              );
            })}
            <span className="alloc-legend-item">
              <span
                className="alloc-swatch"
                style={{ background: "#047857" }}
                aria-hidden="true"
              />
              <span>Idle {vault.asset}</span>
              <span className="mono" style={{ color: "var(--muted)" }}>
                {metrics.instantLiquidityPct.toFixed(1)}%
              </span>
            </span>
          </div>
        </div>
      </div>

      {/* Main Allocation Canvas */}
      <div className="grid-main-side">
        <div className="panel">
          <div className="panel-header">
            <h3 className="panel-title">
              <Layers size={13} />
              Multi-Protocol Isolated Market Ledger
            </h3>
            <span className="pill pill-neutral mono">
              Depeg-Sensitive: {fmtPct(depegPct, 1)}
            </span>
          </div>
          <div className="table-wrap">
            <table className="ledger-table">
              <thead>
                <tr>
                  <th>Market / Protocol</th>
                  <th>Collateral</th>
                  <th className="num-col">Allocated</th>
                  <th className="num-col">Share</th>
                  <th className="num-col">Supply Cap</th>
                  <th className="num-col">Util %</th>
                  <th className="num-col">LLTV</th>
                  <th className="num-col">APY</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {vault.markets.map((m) => {
                  const capUsedPct =
                    m.supplyCapUsd > 0 ? (m.allocatedUsd / m.supplyCapUsd) * 100 : 0;
                  const nearEdge = m.collateralDepegSensitive && m.utilizationPct >= 88;
                  return (
                    <tr key={m.id}>
                      <td>
                        <div style={{ fontWeight: 600 }}>{m.label}</div>
                        <div style={{ fontSize: 11, color: "var(--muted)" }}>
                          {m.protocol} · {m.chain}
                          {m.lastActionNote ? ` — ${m.lastActionNote}` : ""}
                        </div>
                        {m.liveYieldSource && (
                          <div style={{ fontSize: 10.5, color: m.liveYieldSource === "live-defillama" ? "var(--emerald)" : "var(--amber)" }}>
                            [{m.liveYieldSource}] bench {fmtPct(m.benchmarkApyPct ?? m.apyPct, 2)}
                            {m.liveYieldPool ? ` · ${m.liveYieldPool}` : ""}
                          </div>
                        )}
                      </td>
                      <td>
                        <span
                          className={`pill ${
                            m.collateralDepegSensitive ? "pill-amber" : "pill-neutral"
                          }`}
                        >
                          {m.collateral}
                        </span>
                      </td>
                      <td className="num-col">{fmtUsd(m.allocatedUsd, true)}</td>
                      <td className="num-col">{fmtPct(m.allocationPct, 1)}</td>
                      <td className="num-col">
                        {fmtUsd(m.supplyCapUsd, true)}
                        <div style={{ fontSize: 10, color: "var(--muted)" }}>
                          {capUsedPct.toFixed(0)}% used
                        </div>
                      </td>
                      <td
                        className="num-col"
                        style={{
                          color: m.utilizationPct >= 90 ? "var(--crimson)" : undefined,
                          fontWeight: m.utilizationPct >= 90 ? 600 : 400,
                        }}
                      >
                        {fmtPct(m.utilizationPct, 1)}
                      </td>
                      <td className="num-col">{fmtPct(m.lltvPct, 1)}</td>
                      <td className="num-col" style={{ color: "var(--emerald)" }}>
                        {fmtPct(m.apyPct, 2)}
                      </td>
                      <td>
                        {m.supplyCapUsd === 0 && m.allocatedUsd === 0 ? (
                          <span className="pill pill-neutral">Revoked</span>
                        ) : m.pendingCapUsd !== undefined ? (
                          <span className="pill pill-cobalt">Timelock Pending</span>
                        ) : nearEdge ? (
                          <span className="pill pill-crimson">
                            <AlertTriangle size={10} /> Risk Edge
                          </span>
                        ) : (
                          <span className="pill pill-emerald">
                            <CheckCircle2 size={10} /> Healthy
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
                <tr style={{ background: "#f8f7f3" }}>
                  <td>
                    <div style={{ fontWeight: 600 }}>Idle Liquidity Buffer ({vault.asset})</div>
                    <div style={{ fontSize: 11, color: "var(--muted)" }}>
                      Instant ERC-4626 redemption reserve
                    </div>
                  </td>
                  <td>
                    <span className="pill pill-cobalt">{vault.asset}</span>
                  </td>
                  <td className="num-col">{fmtUsd(metrics.idleLiquidityUsd, true)}</td>
                  <td className="num-col">{fmtPct(metrics.instantLiquidityPct, 1)}</td>
                  <td className="num-col">Unbounded</td>
                  <td className="num-col">0.0%</td>
                  <td className="num-col">—</td>
                  <td className="num-col">0.0%</td>
                  <td>
                    <span
                      className={`pill ${
                        liquidityBelowFloor ? "pill-crimson" : "pill-emerald"
                      }`}
                    >
                      {liquidityBelowFloor ? "Below Floor" : "Buffered"}
                    </span>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          {/* Distributor Fee Split Attribution Strip */}
          <div className="fee-strip">
            {metrics.feeAttribution.map((split) => (
              <div className="fee-cell" key={split.id}>
                <div className="row-between">
                  <span className="kpi-label">{split.party} Fee Split</span>
                  <span className="pill pill-neutral mono">{split.shareOfFeePct}%</span>
                </div>
                <div style={{ fontWeight: 600, marginTop: 4 }}>{split.entityName}</div>
                <div className="row-between" style={{ marginTop: 2 }}>
                  <span className="mono" style={{ fontSize: 12.5, color: "var(--emerald)" }}>
                    {fmtUsd(split.annualizedRevenueUsd)}/yr
                  </span>
                  <span className="mono" style={{ fontSize: 10.5, color: "var(--muted)" }}>
                    {shortHex(split.wallet, 6, 4)}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Collateral Concentration SVG Chart */}
        <div className="panel">
          <div className="panel-header">
            <h3 className="panel-title">Collateral Concentration vs Cap</h3>
            <span className="mono" style={{ fontSize: 11, color: "var(--muted)" }}>
              Limit: {guardrails.maxSingleCollateralPct}%
            </span>
          </div>
          <div className="panel-body stack-md">
            <svg
              viewBox="0 0 360 220"
              width="100%"
              role="img"
              aria-label="Collateral concentration bar chart"
              style={{ display: "block" }}
            >
              {(() => {
                const maxScale = Math.max(40, guardrails.maxSingleCollateralPct + 10);
                const capX = 95 + (guardrails.maxSingleCollateralPct / maxScale) * 215;
                return (
                  <>
                    <line
                      x1={capX}
                      y1={10}
                      x2={capX}
                      y2={198}
                      stroke="#b91c1c"
                      strokeWidth="1.2"
                      strokeDasharray="4 3"
                    />
                    <text
                      x={capX}
                      y={212}
                      textAnchor="middle"
                      fontSize="9.5"
                      fill="#b91c1c"
                      fontFamily="IBM Plex Mono, monospace"
                    >
                      CAP {guardrails.maxSingleCollateralPct}%
                    </text>
                    {metrics.collateralBreakdown.map((item, idx) => {
                      const y = 20 + idx * 34;
                      const barW = Math.max(
                        2,
                        Math.min(215, (item.pctOfVault / maxScale) * 215)
                      );
                      const fill = item.depegSensitive
                        ? "#b45309"
                        : BAR_COLORS[idx % BAR_COLORS.length]!;
                      return (
                        <g key={item.collateral}>
                          <text
                            x={88}
                            y={y + 14}
                            textAnchor="end"
                            fontSize="11"
                            fill="#0f2537"
                            fontWeight={600}
                            fontFamily="IBM Plex Sans, sans-serif"
                          >
                            {item.collateral}
                          </text>
                          <rect
                            x={95}
                            y={y}
                            width={215}
                            height={20}
                            fill="#edeae2"
                            rx={1}
                          />
                          <rect
                            x={95}
                            y={y}
                            width={barW}
                            height={20}
                            fill={
                              item.pctOfVault > guardrails.maxSingleCollateralPct
                                ? "#b91c1c"
                                : fill
                            }
                            rx={1}
                          />
                          <text
                            x={316}
                            y={y + 14}
                            fontSize="10.5"
                            fill="#0f2537"
                            fontFamily="IBM Plex Mono, monospace"
                          >
                            {item.pctOfVault.toFixed(1)}%
                          </text>
                        </g>
                      );
                    })}
                  </>
                );
              })()}
            </svg>

            <hr className="divider" />
            <div className="stack-sm">
              <div className="row-between">
                <span style={{ fontSize: 12, color: "var(--muted)" }}>
                  Gross Annualized Yield
                </span>
                <span className="mono" style={{ fontWeight: 600 }}>
                  {fmtUsd(metrics.grossAnnualYieldUsd)}
                </span>
              </div>
              <div className="row-between">
                <span style={{ fontSize: 12, color: "var(--muted)" }}>
                  Total Annual Fee Pool ({vault.performanceFeePct}% perf +{" "}
                  {vault.managementFeePct}% mgmt)
                </span>
                <span className="mono" style={{ fontWeight: 600, color: "var(--cobalt)" }}>
                  {fmtUsd(metrics.totalAnnualFeeUsd)}
                </span>
              </div>
              <div className="row-between">
                <span style={{ fontSize: 12, color: "var(--muted)" }}>
                  Vault Utilization
                </span>
                <span className="mono" style={{ fontWeight: 600 }}>
                  {fmtPct(metrics.utilizationPct, 1)}
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
