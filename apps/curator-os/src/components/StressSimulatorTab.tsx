import { useState } from "react";
import { Activity, AlertOctagon, Flame, Play, ShieldCheck } from "lucide-react";
import type { HydratedVaultView, StressScenarioRecord } from "../shared/types.js";
import { fmtBps, fmtPct, fmtUsd } from "../client/format.js";

interface Props {
  vault: HydratedVaultView;
  busy: boolean;
  onRunStress: (payload: {
    vaultId: string;
    scenarioName?: string;
    presetKey?: string;
    collateralDepegPct: number;
    ethCrashPct: number;
    dexLiquidityDropPct: number;
    oracleFreeze: boolean;
    whaleRedemptionPct: number;
  }) => Promise<void>;
  onGoAgents: () => void;
}

export function StressSimulatorTab({ vault, busy, onRunStress, onGoAgents }: Props) {
  const latest: StressScenarioRecord | null = vault.latestScenario;
  const [collateralDepegPct, setCollateralDepegPct] = useState(
    latest?.shock.collateralDepegPct ?? 25
  );
  const [ethCrashPct, setEthCrashPct] = useState(latest?.shock.ethCrashPct ?? 30);
  const [dexLiquidityDropPct, setDexLiquidityDropPct] = useState(
    latest?.shock.dexLiquidityDropPct ?? 65
  );
  const [oracleFreeze, setOracleFreeze] = useState(latest?.shock.oracleFreeze ?? true);
  const [whaleRedemptionPct, setWhaleRedemptionPct] = useState(
    latest?.shock.whaleRedemptionPct ?? 25
  );

  const runBlackSwan = async () => {
    setCollateralDepegPct(25);
    setEthCrashPct(30);
    setDexLiquidityDropPct(65);
    setOracleFreeze(true);
    setWhaleRedemptionPct(25);
    await onRunStress({
      vaultId: vault.id,
      scenarioName: "Black-Swan (PT-USDe / ezETH -25% + Liq -65% + Oracle Freeze)",
      presetKey: "black-swan",
      collateralDepegPct: 25,
      ethCrashPct: 30,
      dexLiquidityDropPct: 65,
      oracleFreeze: true,
      whaleRedemptionPct: 25,
    });
  };

  const runMildVol = async () => {
    setCollateralDepegPct(8);
    setEthCrashPct(12);
    setDexLiquidityDropPct(25);
    setOracleFreeze(false);
    setWhaleRedemptionPct(10);
    await onRunStress({
      vaultId: vault.id,
      scenarioName: "Mild Volatility (-8% Depeg / -25% Liq)",
      presetKey: "mild-vol",
      collateralDepegPct: 8,
      ethCrashPct: 12,
      dexLiquidityDropPct: 25,
      oracleFreeze: false,
      whaleRedemptionPct: 10,
    });
  };

  const res = latest?.result;
  const wfBefore = res?.totalAssetsBeforeUsd ?? vault.metrics.totalAssetsUsd;
  const wfBadDebt = res?.totalBadDebtUsd ?? 0;
  const wfAfter = res?.totalAssetsAfterUsd ?? wfBefore;
  const wfGap = res?.liquidityGapUsd ?? 0;
  const wfMax = Math.max(wfBefore, 1);

  return (
    <div className="stack-md">
      <div className="section-head">
        <div>
          <h2 className="section-title">Contagion &amp; Tail-Risk Simulator</h2>
          <p className="section-sub">
            Stack correlated collateral depegs, drained DEX liquidation depth, oracle stalls,
            and institutional redemption waves against{" "}
            <strong>{vault.name}</strong>.
          </p>
        </div>
        <div className="row-wrap">
          <button className="btn" disabled={busy} onClick={runMildVol}>
            Mild Volatility
          </button>
          <button className="btn btn-crimson" disabled={busy} onClick={runBlackSwan}>
            <Flame size={14} />
            Simulate Black-Swan (-25% Depeg + -65% Liquidity)
          </button>
        </div>
      </div>

      {/* Withdrawal Queue Status Banner */}
      {res && res.withdrawalQueueFrozen ? (
        <div className="warning-banner">
          <AlertOctagon size={20} color="#b91c1c" style={{ flexShrink: 0, marginTop: 1 }} />
          <div style={{ flex: 1 }}>
            <div style={{ fontWeight: 700, color: "var(--crimson)" }}>
              WITHDRAWAL QUEUE FREEZE WARNING — {fmtUsd(res.liquidityGapUsd, true)} Redemption Gap
            </div>
            <div style={{ fontSize: 12.5, marginTop: 2 }}>
              Instant redemption demand ({fmtUsd(res.redemptionDemandUsd, true)}) exceeds
              accessible liquidity ({fmtUsd(res.instantLiquidityBeforeUsd, true)} idle +
              unutilized reserves). Scenario projected{" "}
              <strong className="mono">{fmtUsd(res.totalBadDebtUsd, true)}</strong> bad debt (
              {fmtBps(res.badDebtBps)}).
            </div>
          </div>
          <button className="btn btn-primary btn-sm" onClick={onGoAgents}>
            Open Multi-Agent Fix →
          </button>
        </div>
      ) : res ? (
        <div className="ok-banner">
          <ShieldCheck size={20} color="#047857" style={{ flexShrink: 0, marginTop: 1 }} />
          <div>
            <div style={{ fontWeight: 700, color: "var(--emerald)" }}>
              Vault Solvency &amp; Withdrawal Queue Intact
            </div>
            <div style={{ fontSize: 12.5, marginTop: 2 }}>
              Under &ldquo;{latest.name}&rdquo;, projected bad debt is{" "}
              <strong className="mono">{fmtUsd(res.totalBadDebtUsd, true)}</strong> (
              {fmtBps(res.badDebtBps)}) with zero liquidity gap.
            </div>
          </div>
        </div>
      ) : null}

      <div className="grid-main-side">
        {/* Controls Panel */}
        <div className="panel">
          <div className="panel-header">
            <h3 className="panel-title">
              <Activity size={13} />
              Composable Shock Vector
            </h3>
            {latest && (
              <span className="pill pill-neutral mono">Active: {latest.id}</span>
            )}
          </div>
          <div className="panel-body stack-md">
            <div className="grid-2">
              <div className="control-group">
                <label className="control-label" htmlFor="shock-depeg">
                  <span>Depeg-Sensitive Collateral Shock</span>
                  <span className="mono" style={{ color: "var(--crimson)", fontWeight: 600 }}>
                    -{collateralDepegPct}%
                  </span>
                </label>
                <input
                  id="shock-depeg"
                  type="range"
                  min={0}
                  max={60}
                  step={1}
                  value={collateralDepegPct}
                  onChange={(e) => setCollateralDepegPct(Number(e.target.value))}
                  className="range-input"
                />
              </div>

              <div className="control-group">
                <label className="control-label" htmlFor="shock-eth">
                  <span>ETH / Blue-Chip Market Crash</span>
                  <span className="mono" style={{ color: "var(--amber)", fontWeight: 600 }}>
                    -{ethCrashPct}%
                  </span>
                </label>
                <input
                  id="shock-eth"
                  type="range"
                  min={0}
                  max={70}
                  step={1}
                  value={ethCrashPct}
                  onChange={(e) => setEthCrashPct(Number(e.target.value))}
                  className="range-input"
                />
              </div>

              <div className="control-group">
                <label className="control-label" htmlFor="shock-dex">
                  <span>DEX Liquidation Depth Drop</span>
                  <span className="mono" style={{ color: "var(--crimson)", fontWeight: 600 }}>
                    -{dexLiquidityDropPct}%
                  </span>
                </label>
                <input
                  id="shock-dex"
                  type="range"
                  min={0}
                  max={90}
                  step={1}
                  value={dexLiquidityDropPct}
                  onChange={(e) => setDexLiquidityDropPct(Number(e.target.value))}
                  className="range-input"
                />
              </div>

              <div className="control-group">
                <label className="control-label" htmlFor="shock-whale">
                  <span>Whale / Fintech Redemption Wave</span>
                  <span className="mono" style={{ color: "var(--cobalt)", fontWeight: 600 }}>
                    {whaleRedemptionPct}% TVL
                  </span>
                </label>
                <input
                  id="shock-whale"
                  type="range"
                  min={0}
                  max={60}
                  step={1}
                  value={whaleRedemptionPct}
                  onChange={(e) => setWhaleRedemptionPct(Number(e.target.value))}
                  className="range-input"
                />
              </div>
            </div>

            <div
              className="row-between"
              style={{
                padding: "10px 12px",
                border: "1px solid var(--border)",
                background: "#fbfaf7",
              }}
            >
              <label style={{ display: "flex", alignItems: "center", gap: 8, cursor: "pointer" }}>
                <input
                  type="checkbox"
                  checked={oracleFreeze}
                  onChange={(e) => setOracleFreeze(e.target.checked)}
                />
                <span style={{ fontWeight: 600 }}>Simulate Stale / Frozen Oracle (+9% liquidation lag penalty)</span>
              </label>
              <button
                className="btn btn-cobalt"
                disabled={busy}
                onClick={() =>
                  onRunStress({
                    vaultId: vault.id,
                    collateralDepegPct,
                    ethCrashPct,
                    dexLiquidityDropPct,
                    oracleFreeze,
                    whaleRedemptionPct,
                  })
                }
              >
                <Play size={13} />
                Run Custom Shock
              </button>
            </div>

            {/* Per-Market Stress Breakdown Table */}
            {res && (
              <div className="table-wrap">
                <table className="ledger-table">
                  <thead>
                    <tr>
                      <th>Isolated Market</th>
                      <th className="num-col">Collateral After</th>
                      <th className="num-col">Liq. Slippage</th>
                      <th className="num-col">Recoverable</th>
                      <th className="num-col">Bad Debt</th>
                      <th>Flag</th>
                    </tr>
                  </thead>
                  <tbody>
                    {res.markets.map((m) => (
                      <tr key={m.marketId}>
                        <td style={{ fontWeight: 600 }}>{m.label}</td>
                        <td className="num-col">{fmtUsd(m.collateralValueAfterUsd, true)}</td>
                        <td className="num-col">{fmtPct(m.liquidationSlippagePct, 1)}</td>
                        <td className="num-col">{fmtUsd(m.recoverableUsd, true)}</td>
                        <td
                          className="num-col"
                          style={{
                            color: m.badDebtUsd > 0 ? "var(--crimson)" : "var(--emerald)",
                            fontWeight: m.badDebtUsd > 0 ? 700 : 500,
                          }}
                        >
                          {fmtUsd(m.badDebtUsd, true)}
                        </td>
                        <td>
                          <span
                            className={`pill ${
                              m.badDebtUsd > 0
                                ? "pill-crimson"
                                : m.stressed
                                  ? "pill-amber"
                                  : "pill-emerald"
                            }`}
                          >
                            {m.badDebtUsd > 0
                              ? "Insolvent"
                              : m.stressed
                                ? "Elevated"
                                : "Resilient"}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>

        {/* Before / After Bad-Debt & Redemption-Gap Waterfall SVG */}
        <div className="panel">
          <div className="panel-header">
            <h3 className="panel-title">Asset &amp; Liquidity Waterfall</h3>
            {res && (
              <span className="mono" style={{ fontSize: 11, color: "var(--muted)" }}>
                Share Px: ${res.sharePriceBefore.toFixed(4)} → ${res.sharePriceAfter.toFixed(4)}
              </span>
            )}
          </div>
          <div className="panel-body stack-md">
            <svg
              viewBox="0 0 380 230"
              width="100%"
              role="img"
              aria-label="Stress test asset and bad debt waterfall chart"
              style={{ display: "block" }}
            >
              {/* Baseline */}
              <line x1={32} y1={182} x2={364} y2={182} stroke="#b9b09e" strokeWidth={1} />
              {[
                {
                  label: "Pre-Shock",
                  sub: "Assets",
                  bottom: 0,
                  height: (wfBefore / wfMax) * 145,
                  val: fmtUsd(wfBefore, true),
                  fill: "#0f2537",
                  x: 48,
                },
                {
                  label: "Bad Debt",
                  sub: "Shortfall",
                  bottom: (wfAfter / wfMax) * 145,
                  height: Math.max(wfBadDebt > 0 ? 4 : 1, (wfBadDebt / wfMax) * 145),
                  val: wfBadDebt > 0 ? `-${fmtUsd(wfBadDebt, true)}` : "$0",
                  fill: "#b91c1c",
                  x: 132,
                },
                {
                  label: "Post-Shock",
                  sub: "Recoverable",
                  bottom: 0,
                  height: (wfAfter / wfMax) * 145,
                  val: fmtUsd(wfAfter, true),
                  fill: "#047857",
                  x: 216,
                },
                {
                  label: "Queue Gap",
                  sub: "Unmet Exit",
                  bottom: 0,
                  height: Math.max(wfGap > 0 ? 4 : 1, (wfGap / wfMax) * 145),
                  val: wfGap > 0 ? fmtUsd(wfGap, true) : "$0",
                  fill: "#b45309",
                  x: 300,
                },
              ].map((bar) => {
                const y = 182 - bar.bottom - bar.height;
                return (
                  <g key={bar.label}>
                    <rect x={bar.x} y={y} width={52} height={bar.height} fill={bar.fill} rx={1} />
                    <text
                      x={bar.x + 26}
                      y={y - 6}
                      textAnchor="middle"
                      fontSize="10"
                      fontWeight={600}
                      fill={bar.fill}
                      fontFamily="IBM Plex Mono, monospace"
                    >
                      {bar.val}
                    </text>
                    <text
                      x={bar.x + 26}
                      y={198}
                      textAnchor="middle"
                      fontSize="10.5"
                      fontWeight={600}
                      fill="#0f2537"
                    >
                      {bar.label}
                    </text>
                    <text
                      x={bar.x + 26}
                      y={212}
                      textAnchor="middle"
                      fontSize="9.5"
                      fill="#52606d"
                    >
                      {bar.sub}
                    </text>
                  </g>
                );
              })}
            </svg>

            {res && (
              <div className="stack-sm">
                <hr className="divider" />
                <div className="row-between">
                  <span style={{ fontSize: 12, color: "var(--muted)" }}>Bad Debt Impact</span>
                  <span
                    className="mono"
                    style={{
                      fontWeight: 600,
                      color: res.totalBadDebtUsd > 0 ? "var(--crimson)" : "var(--emerald)",
                    }}
                  >
                    {fmtUsd(res.totalBadDebtUsd, true)} ({fmtBps(res.badDebtBps)})
                  </span>
                </div>
                <div className="row-between">
                  <span style={{ fontSize: 12, color: "var(--muted)" }}>
                    Redemption Wave ({whaleRedemptionPct}% TVL)
                  </span>
                  <span className="mono" style={{ fontWeight: 600 }}>
                    {fmtUsd(res.redemptionDemandUsd, true)}
                  </span>
                </div>
                <div className="row-between">
                  <span style={{ fontSize: 12, color: "var(--muted)" }}>
                    Unmet Queue Liquidity Gap
                  </span>
                  <span
                    className="mono"
                    style={{
                      fontWeight: 600,
                      color: res.liquidityGapUsd > 0 ? "var(--amber)" : "var(--emerald)",
                    }}
                  >
                    {fmtUsd(res.liquidityGapUsd, true)}
                  </span>
                </div>

                {/* Per-Market Contagion Slippage & Bad Debt SVG */}
                <hr className="divider" />
                <div className="kpi-label">Per-Market Contagion Exposure</div>
                <svg
                  viewBox="0 0 360 156"
                  width="100%"
                  role="img"
                  aria-label="Per-market bad debt and slippage contagion chart"
                  style={{ display: "block" }}
                >
                  {(() => {
                    const maxDebt = Math.max(
                      1,
                      ...res.markets.map((m) => m.badDebtUsd)
                    );
                    return res.markets.map((m, idx) => {
                      const y = 8 + idx * 29;
                      const debtBar = (m.badDebtUsd / maxDebt) * 165;
                      const shortName =
                        m.label.split("·")[1]?.trim().split("/")[0]?.trim() ??
                        m.label.slice(0, 12);
                      return (
                        <g key={m.marketId}>
                          <text
                            x={82}
                            y={y + 13}
                            textAnchor="end"
                            fontSize="10.5"
                            fontWeight={600}
                            fill="#0f2537"
                            fontFamily="IBM Plex Sans, sans-serif"
                          >
                            {shortName}
                          </text>
                          <rect
                            x={88}
                            y={y + 2}
                            width={165}
                            height={14}
                            fill="#edeae2"
                            rx={1}
                          />
                          <rect
                            x={88}
                            y={y + 2}
                            width={Math.max(m.badDebtUsd > 0 ? 4 : 0, debtBar)}
                            height={14}
                            fill={m.badDebtUsd > 0 ? "#b91c1c" : "#047857"}
                            rx={1}
                          />
                          <text
                            x={260}
                            y={y + 13}
                            fontSize="10"
                            fill={m.badDebtUsd > 0 ? "#b91c1c" : "#43515e"}
                            fontFamily="IBM Plex Mono, monospace"
                          >
                            {m.badDebtUsd > 0
                              ? `${fmtUsd(m.badDebtUsd, true)}`
                              : `${m.liquidationSlippagePct.toFixed(1)}% slip`}
                          </text>
                        </g>
                      );
                    });
                  })()}
                </svg>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
