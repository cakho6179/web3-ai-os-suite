import { useState } from "react";
import { Check, Copy, Cpu, ExternalLink, Flame, ShieldAlert, ShieldCheck, Zap } from "lucide-react";
import { formatUsd, shortHex } from "../shared/format.js";
import type {
  ExploitFinding,
  RedTeamAgentId,
  RedTeamAgentProfile,
  RedTeamAttackRun,
  SynthesizedInvariant,
} from "../shared/types.js";
import type { TraceInspectorPayload } from "./TraceInspectorDrawer.js";

interface RedTeamSwarmTabProps {
  agents: RedTeamAgentProfile[];
  runs: RedTeamAttackRun[];
  findings: ExploitFinding[];
  invariants: SynthesizedInvariant[];
  busy: boolean;
  onRunSwarm: (agentIds?: RedTeamAgentId[]) => void;
  onSynthesize: (findingId: string) => void;
  onInspectTrace?: (payload: TraceInspectorPayload) => void;
}

export function RedTeamSwarmTab({
  agents,
  runs,
  findings,
  invariants,
  busy,
  onRunSwarm,
  onSynthesize,
  onInspectTrace,
}: RedTeamSwarmTabProps) {
  const [selectedFindingId, setSelectedFindingId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const activeFinding =
    findings.find((f) => f.id === selectedFindingId) ?? findings[0] ?? null;
  const latestRun = runs[0] ?? null;
  const hasHardRevert = invariants.some((i) => i.active && i.enforcementMode === "HARD_REVERT");

  const copyPoc = async (finding: ExploitFinding) => {
    try {
      await navigator.clipboard.writeText(finding.foundryPoc);
      setCopiedId(finding.id);
      setTimeout(() => setCopiedId(null), 1800);
    } catch {
      // Clipboard optional in sandboxed contexts
    }
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      {/* Action Header */}
      <div className="panel" style={{ padding: "14px 16px" }}>
        <div className="panel-header" style={{ marginBottom: 0 }}>
          <div>
            <h3 className="panel-title">
              <Flame size={16} color="var(--red)" />
              Composable AI Red-Team Swarm Lab
            </h3>
            <p className="panel-sub">
              4 adversarial exploit agents replay deterministic EVM call traces against the live Digital Twin and active Firewall Hooks.
            </p>
          </div>
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
            <button
              className="btn btn-red"
              disabled={busy}
              onClick={() => onRunSwarm()}
            >
              <Zap size={14} />
              Launch Swarm Attack (4 Agents)
            </button>
            <button
              className={`btn ${hasHardRevert ? "btn-emerald" : "btn-amber"}`}
              disabled={busy}
              onClick={() => onRunSwarm()}
            >
              <ShieldCheck size={14} />
              Re-Attack Guarded Twin
            </button>
          </div>
        </div>
      </div>

      {/* Latest Run Summary */}
      {latestRun && (
        <div className={`status-banner ${latestRun.verdict === "IMMUNIZED" ? "IMMUNIZED" : latestRun.verdict === "THROTTLED" ? "AT_RISK" : "BREACHED"}`}>
          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <span className={`badge ${latestRun.verdict === "IMMUNIZED" ? "emerald" : latestRun.verdict === "THROTTLED" ? "amber" : "red"}`}>
              {latestRun.id} · {latestRun.verdict}
            </span>
            <span className="mono" style={{ fontSize: 12 }}>
              Drained: <strong style={{ color: latestRun.totalDrainedUsd > 0 ? "var(--red)" : "var(--emerald)" }}>{formatUsd(latestRun.totalDrainedUsd, true)}</strong>
              {"  "}|{"  "}Mitigated: <strong style={{ color: "var(--emerald)" }}>{formatUsd(latestRun.totalMitigatedUsd, true)}</strong>
              {"  "}|{"  "}Blocked: <strong>{latestRun.blockedCount}/{latestRun.agentIds.length}</strong>
              {"  "}|{"  "}EVM Gas: <strong>{latestRun.evmTotalGasUsed ? Number(latestRun.evmTotalGasUsed).toLocaleString() : "—"}</strong>
              {"  "}|{"  "}EVM Reverts: <strong style={{ color: (latestRun.evmRevertCount ?? 0) > 0 ? "var(--emerald)" : "var(--muted)" }}>{latestRun.evmRevertCount ?? 0}</strong>
              {"  "}|{"  "}Duration: {latestRun.durationMs}ms
            </span>
          </div>
          <span className="mono" style={{ fontSize: 11, color: "var(--muted)" }}>
            Active Guards: {latestRun.activeRuleCount} ({latestRun.hardRevertRuleCount} HARD_REVERT)
          </span>
        </div>
      )}

      {/* 4 Agent Cards */}
      <div className="grid-4">
        {agents.map((agent) => {
          const matchingRule = invariants.find(
            (inv) => inv.active && inv.kind === agent.mappedInvariantKind
          );
          const latestFinding = findings.find((f) => f.agentId === agent.id);
          return (
            <div key={agent.id} className="panel" style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 6 }}>
                <div>
                  <div className="mono" style={{ fontSize: 10, color: "var(--steel)" }}>
                    {agent.codename}
                  </div>
                  <div className="display" style={{ fontSize: 15, fontWeight: 700 }}>
                    {agent.name}
                  </div>
                </div>
                <span
                  className={`badge ${
                    latestFinding?.outcome === "BLOCKED_BY_FIREWALL"
                      ? "emerald"
                      : latestFinding?.outcome === "RATE_LIMITED"
                      ? "amber"
                      : latestFinding?.outcome === "EXPLOITED"
                      ? "red"
                      : "steel"
                  }`}
                >
                  {latestFinding ? latestFinding.outcome.replace(/_/g, " ") : "ARMED"}
                </span>
              </div>
              <div style={{ fontSize: 12, color: "var(--muted)", flex: 1 }}>{agent.description}</div>
              <div className="mono" style={{ fontSize: 10, color: "#cbd5e1", background: "#0a0c0f", border: "1px solid var(--border)", padding: "6px 8px" }}>
                {agent.attackVector}
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", paddingTop: 4 }}>
                <span className="mono" style={{ fontSize: 10, color: matchingRule ? "var(--emerald)" : "var(--amber)" }}>
                  <Cpu size={11} style={{ verticalAlign: "middle", marginRight: 4 }} />
                  {matchingRule ? matchingRule.enforcementMode : "NO GUARD"}
                </span>
                <button
                  className="btn btn-sm"
                  disabled={busy}
                  onClick={() => onRunSwarm([agent.id])}
                >
                  Run Solo
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {/* Findings + EVM Trace Waterfall + Foundry PoC */}
      {findings.length === 0 ? (
        <div className="panel" style={{ textAlign: "center", padding: "36px 20px" }}>
          <ShieldAlert size={28} color="var(--muted)" style={{ marginBottom: 8 }} />
          <div className="display" style={{ fontSize: 15, fontWeight: 600 }}>
            No Exploit Traces Recorded Yet
          </div>
          <p style={{ color: "var(--muted)", fontSize: 12.5, maxWidth: 480, margin: "6px auto 14px" }}>
            Click <strong>Launch Swarm Attack</strong> to execute all 4 AI Red-Team agents against the unguarded NexusLend Digital Twin and generate runnable Foundry PoCs.
          </p>
        </div>
      ) : (
        <div className="grid-main-side">
          {/* Trace & PoC Viewer */}
          <div className="panel" style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            {activeFinding && (
              <>
                <div className="panel-header" style={{ marginBottom: 0 }}>
                  <div>
                    <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                      <span className="mono" style={{ fontSize: 11, color: "var(--steel)" }}>
                        {activeFinding.id} · {activeFinding.runId}
                      </span>
                      <span
                        className={`badge ${
                          activeFinding.outcome === "BLOCKED_BY_FIREWALL"
                            ? "emerald"
                            : activeFinding.outcome === "RATE_LIMITED"
                            ? "amber"
                            : "red"
                        }`}
                      >
                        {activeFinding.outcome}
                      </span>
                    </div>
                    <h3 className="display" style={{ margin: "4px 0 0", fontSize: 17 }}>
                      {activeFinding.title}
                    </h3>
                    <p className="panel-sub">{activeFinding.summary}</p>
                  </div>
                  <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                    {onInspectTrace && (
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={() =>
                          onInspectTrace({
                            kind: "finding",
                            title: activeFinding.title,
                            subtitle: `${activeFinding.id} · ${activeFinding.runId} · ${activeFinding.agentName}`,
                            finding: activeFinding,
                            receipt: activeFinding.evmReceipt,
                            foundryPoc: activeFinding.foundryPoc,
                            revertError: activeFinding.revertError,
                          })
                        }
                      >
                        <ExternalLink size={12} />
                        Inspect Drawer
                      </button>
                    )}
                    <button
                      className="btn btn-emerald btn-sm"
                      disabled={busy}
                      onClick={() => onSynthesize(activeFinding.id)}
                    >
                      <ShieldCheck size={13} />
                      Synthesize HARD_REVERT
                    </button>
                  </div>
                </div>

                {/* Revert banner when blocked */}
                {(activeFinding.revertError || activeFinding.evmReceipt) && (
                  <div
                    className="panel-raised mono"
                    style={{
                      fontSize: 11.5,
                      borderColor:
                        activeFinding.evmReceipt?.status === "REVERTED" || activeFinding.revertError
                          ? "rgba(16,185,129,0.6)"
                          : "var(--border-strong)",
                      background:
                        activeFinding.evmReceipt?.status === "REVERTED" || activeFinding.revertError
                          ? "rgba(16,185,129,0.08)"
                          : "#0c1016",
                      color:
                        activeFinding.evmReceipt?.status === "REVERTED" || activeFinding.revertError
                          ? "var(--emerald)"
                          : "var(--ink)",
                      display: "flex",
                      justifyContent: "space-between",
                      flexWrap: "wrap",
                      gap: 8,
                    }}
                  >
                    <span>
                      {activeFinding.evmReceipt?.status === "REVERTED" ? (
                        <>
                          ✔ EVM REVERT:{" "}
                          <strong>{activeFinding.evmReceipt.decodedError ?? "InvariantViolated"}</strong>
                          {activeFinding.evmReceipt.decodedErrorArgs?.[0]
                            ? `(${shortHex(activeFinding.evmReceipt.decodedErrorArgs[0])})`
                            : ""}
                        </>
                      ) : activeFinding.revertError ? (
                        <>
                          ✔ BLOCKED AT STEP #{activeFinding.violatedStep} · Solidity Revert:{" "}
                          <strong>{activeFinding.revertError}</strong>
                        </>
                      ) : (
                        <>
                          EVM Receipt: <strong>{activeFinding.evmReceipt?.status}</strong> ·{" "}
                          {activeFinding.evmReceipt?.events.map((e) => e.eventName).join(", ") || "no events"}
                        </>
                      )}
                    </span>
                    {activeFinding.evmReceipt && (
                      <span style={{ color: "var(--steel)" }}>
                        tx {shortHex(activeFinding.evmReceipt.txHash)} ·{" "}
                        {Number(activeFinding.evmReceipt.gasUsed).toLocaleString()} gas · blk #
                        {activeFinding.evmReceipt.blockNumber}
                      </span>
                    )}
                  </div>
                )}

                {/* EVM Call-Trace Waterfall */}
                <div>
                  <div className="mono" style={{ fontSize: 10.5, color: "var(--muted)", textTransform: "uppercase", marginBottom: 8 }}>
                    EVM Call-Trace Waterfall
                  </div>
                  <div className="trace-list">
                    {activeFinding.callTrace.map((step) => (
                      <div
                        key={step.step}
                        className={`trace-row ${step.status}`}
                        style={{ marginLeft: step.depth * 18 }}
                      >
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                          <span className="mono" style={{ fontSize: 11.5 }}>
                            <strong style={{ color: "var(--steel)" }}>#{step.step}</strong>{" "}
                            {step.caller} → <strong>{step.target}</strong>.
                            <span style={{ color: "#e2e8f0" }}>{step.functionSig}</span>
                          </span>
                          <span style={{ display: "inline-flex", gap: 8, alignItems: "center" }}>
                            <span className="mono" style={{ fontSize: 10, color: "var(--muted)" }}>
                              {step.selector} · {step.gasUsed.toLocaleString()} gas
                            </span>
                            <span
                              className={`badge ${
                                step.status === "REVERT"
                                  ? "red"
                                  : step.status === "WARN"
                                  ? "amber"
                                  : "emerald"
                              }`}
                            >
                              {step.status}
                            </span>
                          </span>
                        </div>
                        <div className="mono" style={{ fontSize: 11, color: step.status === "REVERT" ? "#ff8e88" : "var(--muted)" }}>
                          {step.deltaSummary}
                          {step.revertReason ? ` — ${step.revertReason}` : ""}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Runnable Foundry PoC */}
                <div>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
                    <span className="mono" style={{ fontSize: 10.5, color: "var(--muted)", textTransform: "uppercase" }}>
                      Runnable Foundry PoC (testExploit_{activeFinding.agentId}.t.sol)
                    </span>
                    <button className="btn btn-sm" onClick={() => copyPoc(activeFinding)}>
                      {copiedId === activeFinding.id ? <Check size={12} /> : <Copy size={12} />}
                      {copiedId === activeFinding.id ? "Copied" : "Copy PoC"}
                    </button>
                  </div>
                  <pre className="code-box">{activeFinding.foundryPoc}</pre>
                </div>
              </>
            )}
          </div>

          {/* Findings List Sidebar */}
          <div className="panel" style={{ display: "flex", flexDirection: "column", gap: 8, maxHeight: 740, overflowY: "auto" }}>
            <div className="panel-title" style={{ marginBottom: 4 }}>
              Finding History ({findings.length})
            </div>
            {findings.slice(0, 20).map((f) => {
              const selected = activeFinding?.id === f.id;
              return (
                <button
                  key={f.id}
                  onClick={() => setSelectedFindingId(f.id)}
                  style={{
                    textAlign: "left",
                    background: selected ? "#1e2733" : "var(--surface-raised)",
                    border: `1px solid ${
                      selected
                        ? "var(--steel)"
                        : f.outcome === "BLOCKED_BY_FIREWALL"
                        ? "rgba(16,185,129,0.4)"
                        : f.outcome === "EXPLOITED"
                        ? "rgba(255,59,48,0.4)"
                        : "var(--border)"
                    }`,
                    padding: "9px 11px",
                    cursor: "pointer",
                    color: "var(--ink)",
                  }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", gap: 6 }}>
                    <span className="mono" style={{ fontSize: 10.5, color: "var(--muted)" }}>
                      {f.id} · {f.agentName}
                    </span>
                    <span
                      className="mono"
                      style={{
                        fontSize: 10.5,
                        fontWeight: 700,
                        color:
                          f.outcome === "BLOCKED_BY_FIREWALL"
                            ? "var(--emerald)"
                            : f.outcome === "RATE_LIMITED"
                            ? "var(--amber)"
                            : "var(--red)",
                      }}
                    >
                      {f.outcome === "BLOCKED_BY_FIREWALL" ? "$0" : formatUsd(f.stolenUsd, true)}
                    </span>
                  </div>
                  <div style={{ fontSize: 12, fontWeight: 600, marginTop: 3 }}>{f.title}</div>
                  <div className="mono" style={{ fontSize: 10, color: "var(--muted)", marginTop: 2, display: "flex", justifyContent: "space-between", gap: 6 }}>
                    <span>{f.runId} · {f.outcome}</span>
                    {f.evmReceipt && (
                      <span style={{ color: f.evmReceipt.status === "REVERTED" ? "var(--emerald)" : "var(--steel)" }}>
                        {f.evmReceipt.status === "REVERTED"
                          ? `REV: ${f.evmReceipt.decodedError ?? "Revert"}`
                          : `${Number(f.evmReceipt.gasUsed).toLocaleString()}g`}
                      </span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
