import {
  Bot,
  CheckCircle2,
  Network,
  ShieldBan,
  Sparkles,
  Zap,
} from "lucide-react";
import type {
  HydratedVaultView,
  RebalanceProposal,
  RiskAgentAlert,
} from "../shared/types.js";
import { fmtBps, fmtPct, fmtUsd, shortHex } from "../client/format.js";
import { CopyButton } from "./CopyButton.js";

interface Props {
  vault: HydratedVaultView;
  alerts: RiskAgentAlert[];
  proposals: RebalanceProposal[];
  busy: boolean;
  onSynthesize: () => Promise<void>;
  onTestUnsafe55: () => Promise<void>;
  onCrossVerify: (id: string) => Promise<void>;
  onExecuteProposal: (id: string) => Promise<void>;
}

const SEVERITY_PILL: Record<RiskAgentAlert["severity"], string> = {
  critical: "pill-crimson",
  high: "pill-amber",
  medium: "pill-cobalt",
  low: "pill-emerald",
  info: "pill-neutral",
};

export function MultiAgentRebalanceTab({
  vault,
  alerts,
  proposals,
  busy,
  onSynthesize,
  onTestUnsafe55,
  onCrossVerify,
  onExecuteProposal,
}: Props) {
  const vaultAlerts = alerts.filter((a) => a.vaultId === vault.id);
  const vaultProposals = proposals.filter((p) => p.vaultId === vault.id);

  return (
    <div className="stack-md">
      <div className="section-head">
        <div>
          <h2 className="section-title">Multi-Agent Risk &amp; Rebalance Synthesizer</h2>
          <p className="section-sub">
            Three specialized risk agents translate Black-Swan stress output into deterministic,
            guardrail-checked rebalance proposals routed to either{" "}
            <strong>Sentinel Fast-Path</strong> or <strong>Curator Timelock</strong>.
          </p>
        </div>
        <div className="row-wrap">
          <button className="btn btn-crimson" disabled={busy} onClick={onTestUnsafe55}>
            <ShieldBan size={14} />
            Test Unsafe 55% Concentration
          </button>
          <button className="btn btn-primary" disabled={busy} onClick={onSynthesize}>
            <Sparkles size={14} />
            Synthesize Optimal Rebalance
          </button>
        </div>
      </div>

      {/* 3 Agent Intelligence Cards */}
      <div className="grid-3">
        {vaultAlerts.map((alert) => (
          <div className="panel" key={alert.id}>
            <div className="panel-header">
              <h3 className="panel-title">
                <Bot size={13} />
                {alert.agent}
              </h3>
              <span className={`pill ${SEVERITY_PILL[alert.severity]}`}>
                {alert.severity}
              </span>
            </div>
            <div className="panel-body stack-sm">
              <div style={{ fontWeight: 700, fontSize: 13.5 }}>{alert.title}</div>
              <div style={{ fontSize: 12.5, color: "var(--muted)" }}>{alert.finding}</div>
              <div
                className="row-between"
                style={{
                  padding: "6px 10px",
                  background: "var(--bg)",
                  border: "1px solid var(--border)",
                }}
              >
                <span style={{ fontSize: 11, textTransform: "uppercase", color: "var(--muted)" }}>
                  {alert.metricLabel}
                </span>
                <span className="mono" style={{ fontWeight: 600, fontSize: 12.5 }}>
                  {alert.metricValue}
                </span>
              </div>
              <div style={{ fontSize: 11.5, color: "var(--ink)" }}>
                <strong>Recommendation:</strong> {alert.recommendedAction}
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* Proposals List */}
      <div className="panel">
        <div className="panel-header">
          <h3 className="panel-title">Synthesized &amp; Manual Rebalance Proposals</h3>
          <span className="pill pill-neutral mono">{vaultProposals.length} proposals</span>
        </div>
        <div className="panel-body stack-md">
          {vaultProposals.length === 0 ? (
            <div style={{ color: "var(--muted)", fontSize: 13 }}>
              No proposals yet for {vault.name}. Click &ldquo;Synthesize Optimal Rebalance&rdquo; above.
            </div>
          ) : (
            vaultProposals.map((prop) => {
              const isBlocked = prop.status === "BLOCKED";
              const isExecuted = prop.status === "EXECUTED";
              const isQueued = prop.status === "PENDING_TIMELOCK";
              const cross = prop.crossOsVerification;
              return (
                <div
                  key={prop.id}
                  style={{
                    border: `1px solid ${isBlocked ? "rgba(185,28,28,0.45)" : "var(--border-strong)"}`,
                    borderLeft: `4px solid ${
                      isBlocked
                        ? "var(--crimson)"
                        : isExecuted
                          ? "var(--emerald)"
                          : prop.rolePath === "SENTINEL_FAST_PATH"
                            ? "var(--amber)"
                            : "var(--cobalt)"
                    }`,
                    padding: 14,
                    background: isBlocked ? "#fdf6f6" : "#fff",
                  }}
                >
                  <div className="row-between">
                    <div className="stack-sm" style={{ gap: 4 }}>
                      <div className="row-wrap">
                        <span className="mono" style={{ fontSize: 11, color: "var(--muted)" }}>
                          {prop.id}
                        </span>
                        <span
                          className={`pill ${
                            prop.rolePath === "SENTINEL_FAST_PATH"
                              ? "pill-amber"
                              : "pill-cobalt"
                          }`}
                        >
                          {prop.rolePath}
                        </span>
                        <span
                          className={`pill ${
                            isBlocked
                              ? "pill-crimson"
                              : isExecuted
                                ? "pill-emerald"
                                : isQueued
                                  ? "pill-cobalt"
                                  : "pill-neutral"
                          }`}
                        >
                          {prop.status}
                        </span>
                        <span className="pill pill-neutral">{prop.agentSource}</span>
                        {prop.evmReceipts && prop.evmReceipts.length > 0 && (
                          <span className="pill pill-emerald mono">
                            EVM: {prop.evmReceipts.length} TX
                          </span>
                        )}
                      </div>
                      <div style={{ fontWeight: 700, fontSize: 14.5 }}>{prop.title}</div>
                    </div>

                    <div className="row-wrap">
                      <button
                        className="btn btn-sm"
                        disabled={busy}
                        onClick={() => void onCrossVerify(prop.id)}
                      >
                        <Network size={13} />
                        Cross-OS Verify (SentinelTwin + AegisMesh)
                      </button>
                      <button
                        className={`btn btn-sm ${
                          isBlocked
                            ? ""
                            : prop.rolePath === "SENTINEL_FAST_PATH"
                              ? "btn-emerald"
                              : "btn-cobalt"
                        }`}
                        disabled={busy || isBlocked || isExecuted || isQueued}
                        onClick={() => void onExecuteProposal(prop.id)}
                      >
                        {isExecuted ? (
                          <>
                            <CheckCircle2 size={13} /> Executed
                          </>
                        ) : isQueued ? (
                          "Queued in Timelock"
                        ) : isBlocked ? (
                          <>
                            <ShieldBan size={13} /> Blocked (422)
                          </>
                        ) : prop.rolePath === "SENTINEL_FAST_PATH" ? (
                          <>
                            <Zap size={13} /> Execute Sentinel Fast-Path
                          </>
                        ) : (
                          "Queue Curator Timelock"
                        )}
                      </button>
                    </div>
                  </div>

                  {/* Before / After Projections */}
                  <div
                    className="grid-3"
                    style={{
                      marginTop: 12,
                      padding: "10px 12px",
                      background: "var(--bg)",
                      border: "1px solid var(--border)",
                    }}
                  >
                    <div>
                      <div className="kpi-label">Projected Bad Debt</div>
                      <div className="mono" style={{ fontSize: 13.5, fontWeight: 600 }}>
                        {fmtUsd(prop.badDebtBeforeUsd, true)} →{" "}
                        <span
                          style={{
                            color:
                              prop.badDebtAfterUsd <= prop.badDebtBeforeUsd
                                ? "var(--emerald)"
                                : "var(--crimson)",
                          }}
                        >
                          {fmtUsd(prop.badDebtAfterUsd, true)}
                        </span>
                      </div>
                      <div className="mono" style={{ fontSize: 11, color: "var(--muted)" }}>
                        {fmtBps(prop.badDebtBeforeBps)} → {fmtBps(prop.badDebtAfterBps)}
                      </div>
                    </div>
                    <div>
                      <div className="kpi-label">Instant Liquidity Buffer</div>
                      <div className="mono" style={{ fontSize: 13.5, fontWeight: 600 }}>
                        {fmtPct(prop.instantLiquidityPctBefore, 1)} →{" "}
                        <span style={{ color: "var(--cobalt)" }}>
                          {fmtPct(prop.instantLiquidityPctAfter, 1)}
                        </span>
                      </div>
                      <div className="mono" style={{ fontSize: 11, color: "var(--muted)" }}>
                        APY Δ {prop.apyDeltaPct >= 0 ? "+" : ""}
                        {prop.apyDeltaPct.toFixed(2)}%
                      </div>
                    </div>
                    <div>
                      <div className="kpi-label">Guardrail Check</div>
                      <div className="mono" style={{ fontSize: 13.5, fontWeight: 600 }}>
                        {prop.guardrailCheck.passed ? (
                          <span style={{ color: "var(--emerald)" }}>PASSED</span>
                        ) : (
                          <span style={{ color: "var(--crimson)" }}>
                            BLOCKED ({prop.guardrailCheck.violations.length} violations)
                          </span>
                        )}
                      </div>
                      <div className="mono" style={{ fontSize: 11, color: "var(--muted)" }}>
                        Max col: {prop.guardrailCheck.maxCollateralLabel}{" "}
                        {prop.guardrailCheck.maxCollateralObservedPct.toFixed(1)}%
                      </div>
                    </div>
                  </div>

                  {/* Cross-OS Peer Verification Result */}
                  {cross && (
                    <div className="peer-strip" style={{ marginTop: 10 }}>
                      <div className="row-between">
                        <strong style={{ fontSize: 11.5 }}>
                          Cross-OS Verification Report
                        </strong>
                        <span
                          className={`pill ${
                            cross.overallApproved ? "pill-emerald" : "pill-amber"
                          }`}
                        >
                          {cross.overallApproved ? "ALL PEERS APPROVED" : "PARTIAL / OFFLINE"}
                        </span>
                      </div>
                      <div className="grid-2" style={{ gap: 8, marginTop: 6 }}>
                        {[cross.sentinelCheck, cross.aegisCheck].map((peer) => (
                          <div className="calldata-line" key={peer.service}>
                            <div className="row-between">
                              <span className="mono" style={{ fontSize: 11, fontWeight: 600 }}>
                                {peer.service}
                              </span>
                              <span
                                className={`pill ${
                                  !peer.reachable
                                    ? "pill-neutral"
                                    : peer.approved
                                      ? "pill-emerald"
                                      : "pill-crimson"
                                }`}
                              >
                                {!peer.reachable
                                  ? "OFFLINE"
                                  : peer.approved
                                    ? "APPROVED"
                                    : "REJECTED"}
                              </span>
                            </div>
                            <span style={{ fontSize: 11, color: "var(--muted)" }}>
                              {peer.summary} ({peer.latencyMs}ms)
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Real EVM Receipts */}
                  {prop.evmReceipts && prop.evmReceipts.length > 0 && (
                    <div className="row-wrap" style={{ marginTop: 8 }}>
                      {prop.evmReceipts.map((r, idx) => (
                        <span
                          key={`${prop.id}-rcpt-${idx}`}
                          className={`pill mono ${
                            r.status === "SUCCESS" ? "pill-emerald" : "pill-crimson"
                          }`}
                        >
                          {r.functionName}() · blk #{r.blockNumber} · {shortHex(r.txHash, 8, 4)} · {Number(r.gasUsed).toLocaleString()} gas
                          <CopyButton
                            value={r.txHash}
                            compact
                            label=""
                            ariaLabel={`Copy ${r.functionName} tx hash`}
                          />
                        </span>
                      ))}
                    </div>
                  )}

                  {/* Rationale */}
                  <ul
                    style={{
                      margin: "10px 0 0",
                      paddingLeft: 18,
                      fontSize: 12.5,
                      color: isBlocked ? "var(--crimson)" : "var(--ink)",
                    }}
                  >
                    {prop.rationale.map((line, i) => (
                      <li key={i} style={{ marginBottom: 2 }}>
                        {line}
                      </li>
                    ))}
                  </ul>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
