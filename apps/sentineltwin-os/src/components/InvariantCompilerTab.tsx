import { useState } from "react";
import { Check, CheckCircle2, Code2, Copy, ExternalLink, ShieldCheck, Sparkles } from "lucide-react";
import { formatUsd, shortHex } from "../shared/format.js";
import type { EnforcementMode, ExploitFinding, SynthesizedInvariant } from "../shared/types.js";
import type { TraceInspectorPayload } from "./TraceInspectorDrawer.js";

interface InvariantCompilerTabProps {
  findings: ExploitFinding[];
  invariants: SynthesizedInvariant[];
  busy: boolean;
  onSynthesize: (findingId: string, mode?: EnforcementMode) => void;
  onInspectTrace?: (payload: TraceInspectorPayload) => void;
}

type CompilerOutputTab = "foundry" | "calldata" | "mempool";

export function InvariantCompilerTab({
  findings,
  invariants,
  busy,
  onSynthesize,
  onInspectTrace,
}: InvariantCompilerTabProps) {
  const [selectedRuleId, setSelectedRuleId] = useState<string | null>(null);
  const [outputTab, setOutputTab] = useState<CompilerOutputTab>("foundry");
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const activeRule =
    invariants.find((inv) => inv.id === selectedRuleId) ?? invariants[0] ?? null;

  // Show latest unique finding per agent/kind for easy 1-click synthesis
  const unguardedFindings = findings.filter((f) => {
    const alreadyExists = invariants.some(
      (inv) => inv.kind === f.invariantKind && inv.enforcementMode === "HARD_REVERT" && inv.active
    );
    return f.outcome !== "BLOCKED_BY_FIREWALL" && !alreadyExists;
  });

  // Deduplicate by invariantKind
  const uniqueFindingsByKind: ExploitFinding[] = [];
  const seenKinds = new Set<string>();
  for (const f of unguardedFindings) {
    if (!seenKinds.has(f.invariantKind)) {
      seenKinds.add(f.invariantKind);
      uniqueFindingsByKind.push(f);
    }
  }

  const copyText = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      // Optional clipboard
    }
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      {/* Synthesize from Findings Queue */}
      <div className="panel">
        <div className="panel-header">
          <div>
            <h3 className="panel-title">
              <Sparkles size={16} color="var(--emerald)" />
              Invariant Synthesizer &amp; Multi-Target Compiler
            </h3>
            <p className="panel-sub">
              Convert confirmed Red-Team exploit traces into mathematically proven on-chain invariants, validated against 200 historical benign transactions (0.0% FP).
            </p>
          </div>
          <span className="badge emerald">
            {invariants.length} COMPILED RULE(S)
          </span>
        </div>

        {uniqueFindingsByKind.length > 0 ? (
          <div className="grid-2">
            {uniqueFindingsByKind.map((finding) => (
              <div
                key={finding.id}
                className="panel-raised"
                style={{
                  borderColor: "rgba(255,59,48,0.45)",
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  gap: 12,
                  flexWrap: "wrap",
                }}
              >
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div className="mono" style={{ fontSize: 10, color: "#ff736b" }}>
                    {finding.id} · {finding.agentName} · Potential Drain {formatUsd(finding.potentialDrainUsd, true)}
                  </div>
                  <div style={{ fontWeight: 600, fontSize: 13, marginTop: 2 }}>{finding.title}</div>
                  <div className="mono" style={{ fontSize: 10.5, color: "var(--muted)", marginTop: 2 }}>
                    Target Invariant: {finding.invariantKind}
                  </div>
                </div>
                <button
                  className="btn btn-emerald btn-sm"
                  disabled={busy}
                  onClick={() => onSynthesize(finding.id, "HARD_REVERT")}
                >
                  <ShieldCheck size={13} />
                  Synthesize &amp; Deploy HARD_REVERT
                </button>
              </div>
            ))}
          </div>
        ) : (
          <div className="panel-raised mono" style={{ fontSize: 11.5, color: "var(--muted)" }}>
            {findings.length === 0
              ? "Run the Red-Team Swarm first to discover exploit findings and unlock 1-click invariant synthesis."
              : "All discovered exploit classes already have active HARD_REVERT invariant guards compiled."}
          </div>
        )}
      </div>

      {/* Compiled Rules + 3-Tab Output */}
      {invariants.length > 0 && (
        <div className="grid-main-side">
          {/* Active Rule Inspector */}
          <div className="panel" style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            {activeRule && (
              <>
                <div className="panel-header" style={{ marginBottom: 0 }}>
                  <div>
                    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                      <span className="mono" style={{ fontSize: 11, color: "var(--steel)" }}>
                        {activeRule.id} · Source {activeRule.sourceFindingId}
                      </span>
                      <span
                        className={`badge ${
                          activeRule.enforcementMode === "HARD_REVERT"
                            ? "emerald"
                            : activeRule.enforcementMode === "RATE_LIMIT"
                            ? "amber"
                            : "steel"
                        }`}
                      >
                        {activeRule.enforcementMode}
                      </span>
                    </div>
                    <h3 className="display" style={{ margin: "4px 0 0", fontSize: 18 }}>
                      {activeRule.name}
                    </h3>
                    <div
                      className="mono"
                      style={{
                        marginTop: 6,
                        fontSize: 12,
                        color: "var(--emerald)",
                        background: "#0a0c0f",
                        border: "1px solid rgba(16,185,129,0.35)",
                        padding: "6px 10px",
                      }}
                    >
                      assert( {activeRule.expression} )
                    </div>
                  </div>
                </div>

                {/* 200-tx Benign Replay Scorecard */}
                <div className="panel-raised" style={{ borderColor: "rgba(16,185,129,0.4)" }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                      <CheckCircle2 size={18} color="var(--emerald)" />
                      <div>
                        <div className="display" style={{ fontSize: 13, fontWeight: 700, textTransform: "uppercase" }}>
                          200-TX Historical Benign Replay Scorecard
                        </div>
                        <div className="mono" style={{ fontSize: 10.5, color: "var(--muted)" }}>
                          {activeRule.benignReplay.categoriesTested.join(" · ")}
                        </div>
                      </div>
                    </div>
                    <div style={{ display: "flex", gap: 14 }}>
                      <div style={{ textAlign: "right" }}>
                        <div className="kpi-label">Passed</div>
                        <div className="display" style={{ fontSize: 18, color: "var(--emerald)" }}>
                          {activeRule.benignReplay.passed}/{activeRule.benignReplay.checked}
                        </div>
                      </div>
                      <div style={{ textAlign: "right" }}>
                        <div className="kpi-label">False Positives</div>
                        <div className="display" style={{ fontSize: 18, color: "var(--emerald)" }}>
                          {activeRule.falsePositiveRatePct.toFixed(1)}% FP
                        </div>
                      </div>
                    </div>
                  </div>
                </div>

                {/* 3-Tab Compiled Code Output */}
                <div>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8, marginBottom: 8 }}>
                    <div className="seg-group">
                      <button
                        className={`seg-btn ${outputTab === "foundry" ? "active-HARD_REVERT" : ""}`}
                        onClick={() => setOutputTab("foundry")}
                      >
                        <Code2 size={11} style={{ verticalAlign: "middle", marginRight: 4 }} />
                        Foundry Test (.t.sol)
                      </button>
                      <button
                        className={`seg-btn ${outputTab === "calldata" ? "active-HARD_REVERT" : ""}`}
                        onClick={() => setOutputTab("calldata")}
                      >
                        Solidity Hook Calldata
                      </button>
                      <button
                        className={`seg-btn ${outputTab === "mempool" ? "active-HARD_REVERT" : ""}`}
                        onClick={() => setOutputTab("mempool")}
                      >
                        Mempool Firewall JSON
                      </button>
                    </div>
                    <button
                      className="btn btn-sm"
                      onClick={() =>
                        copyText(
                          outputTab,
                          outputTab === "foundry"
                            ? activeRule.foundrySnippet
                            : outputTab === "calldata"
                            ? activeRule.configureCalldata
                            : activeRule.firewallRuleJson
                        )
                      }
                    >
                      {copiedKey === outputTab ? <Check size={12} /> : <Copy size={12} />}
                      {copiedKey === outputTab ? "Copied" : "Copy Artifact"}
                    </button>
                  </div>

                  {outputTab === "foundry" && (
                    <pre className="code-box">{activeRule.foundrySnippet}</pre>
                  )}

                  {outputTab === "calldata" && (
                    <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                      <div className="panel-raised">
                        <div className="mono" style={{ fontSize: 10.5, color: "var(--muted)", marginBottom: 4 }}>
                          InvariantCircuitBreakerHook.configureInvariants · Selector{" "}
                          <strong style={{ color: "var(--steel)" }}>{activeRule.configureSelector}</strong>
                        </div>
                        <pre className="code-box" style={{ maxHeight: 110, whiteSpace: "pre-wrap", wordBreak: "break-all" }}>
                          {activeRule.configureCalldata}
                        </pre>
                      </div>
                      <div className="panel-raised">
                        <div className="mono" style={{ fontSize: 10.5, color: "var(--muted)", marginBottom: 4 }}>
                          InvariantCircuitBreakerHook.registerInvariantRule · Selector{" "}
                          <strong style={{ color: "var(--steel)" }}>{activeRule.registerSelector}</strong>
                        </div>
                        <pre className="code-box" style={{ maxHeight: 110, whiteSpace: "pre-wrap", wordBreak: "break-all" }}>
                          {activeRule.hookCalldata}
                        </pre>
                      </div>
                      <div className="mono" style={{ fontSize: 11, color: "var(--muted)" }}>
                        Rule ID (bytes32): {shortHex(activeRule.ruleIdBytes32)} · Custom Error:{" "}
                        <span style={{ color: "var(--red)" }}>{activeRule.customErrorSignature}</span>
                      </div>
                      {activeRule.evmReceipts && activeRule.evmReceipts.length > 0 && (
                        <div
                          className="panel-raised mono"
                          style={{ fontSize: 10.5, borderColor: "rgba(16,185,129,0.45)", color: "var(--emerald)" }}
                        >
                          Live Embedded EVM Sync Receipts:
                          {activeRule.evmReceipts.map((r, i) => (
                            <div
                              key={`${r.txHash}-${i}`}
                              style={{
                                color: "var(--ink)",
                                marginTop: 4,
                                display: "flex",
                                justifyContent: "space-between",
                                alignItems: "center",
                                gap: 8,
                                flexWrap: "wrap",
                              }}
                            >
                              <span>
                                ✔ {r.functionName}() →{" "}
                                <span style={{ color: "var(--steel)" }}>{shortHex(r.txHash)}</span>{" "}
                                · {Number(r.gasUsed).toLocaleString()} gas · blk #{r.blockNumber}
                              </span>
                              {onInspectTrace && (
                                <button
                                  type="button"
                                  className="btn btn-sm"
                                  onClick={() =>
                                    onInspectTrace({
                                      kind: "receipt",
                                      title: `${activeRule.id} · ${r.functionName}()`,
                                      subtitle: `Hook ${activeRule.hookContractAddress}`,
                                      receipt: r,
                                      calldata: activeRule.configureCalldata,
                                      foundryPoc: activeRule.foundrySnippet,
                                    })
                                  }
                                >
                                  <ExternalLink size={11} />
                                  Inspect
                                </button>
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  {outputTab === "mempool" && (
                    <pre className="code-box">{activeRule.firewallRuleJson}</pre>
                  )}
                </div>
              </>
            )}
          </div>

          {/* Sidebar Rule List */}
          <div className="panel" style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            <div className="panel-title" style={{ marginBottom: 4 }}>
              Synthesized Rules ({invariants.length})
            </div>
            {invariants.map((rule) => {
              const selected = activeRule?.id === rule.id;
              return (
                <button
                  key={rule.id}
                  onClick={() => setSelectedRuleId(rule.id)}
                  style={{
                    textAlign: "left",
                    background: selected ? "#1e2733" : "var(--surface-raised)",
                    border: `1px solid ${selected ? "var(--emerald)" : "var(--border)"}`,
                    padding: "10px 12px",
                    color: "var(--ink)",
                    cursor: "pointer",
                  }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <span className="mono" style={{ fontSize: 10.5, color: "var(--steel)" }}>
                      {rule.id}
                    </span>
                    <span className="mono" style={{ fontSize: 10, color: "var(--emerald)" }}>
                      {rule.falsePositiveRatePct.toFixed(1)}% FP
                    </span>
                  </div>
                  <div style={{ fontWeight: 600, fontSize: 12.5, marginTop: 3 }}>{rule.name}</div>
                  <div className="mono" style={{ fontSize: 10, color: "var(--muted)", marginTop: 2 }}>
                    {rule.thresholdLabel} · {rule.enforcementMode}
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
