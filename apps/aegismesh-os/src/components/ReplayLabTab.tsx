import { useState } from "react";
import { GitCompareArrows, Radar } from "lucide-react";
import type { PolicyRule7579 } from "@hackathon/web3-core";
import type { ReplayDiffResult, WorkflowRunRecord } from "../shared/types.js";
import { decisionBadgeClass, formatUsdc, shortAddr, shortHex } from "../client/format.js";

interface ReplayLabTabProps {
  runs: WorkflowRunRecord[];
  policies: PolicyRule7579[];
  replayResult: ReplayDiffResult | null;
  busy: boolean;
  onReplay: (runId: string, targetPolicyId: string) => Promise<void>;
}

export function ReplayLabTab({
  runs,
  policies,
  replayResult,
  busy,
  onReplay,
}: ReplayLabTabProps) {
  const [selectedRunId, setSelectedRunId] = useState<string>(runs[0]?.id ?? "");
  const [targetPolicyId, setTargetPolicyId] = useState<string>(
    policies[1]?.id ?? policies[0]?.id ?? ""
  );

  const selectedRun = runs.find((r) => r.id === selectedRunId) ?? runs[0];

  return (
    <div className="panel-grid">
      <div className="grid-2" style={{ display: "grid", gap: 14 }}>
        <div className="panel stack">
          <div className="panel-header" style={{ marginBottom: 4 }}>
            <div>
              <h2 className="panel-title">
                <GitCompareArrows size={16} color="var(--cyan)" /> Time-Travel Policy Replay
              </h2>
              <p className="panel-subtitle">
                Re-evaluate any historical execution trace against a candidate ERC-7579 policy to quantify verdict drift before deployment.
              </p>
            </div>
          </div>

          <div className="field-grid">
            <div className="field">
              <label>Recorded Run Trace</label>
              <select
                className="select"
                value={selectedRunId}
                onChange={(e) => setSelectedRunId(e.target.value)}
              >
                {runs.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.id} · {r.mode} · {r.status}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label>Target Policy to Test</label>
              <select
                className="select"
                value={targetPolicyId}
                onChange={(e) => setTargetPolicyId(e.target.value)}
              >
                {policies.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.active ? "ACTIVE" : "REVOKED"})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <button
            className="btn btn-cyan"
            disabled={busy || !selectedRunId || !targetPolicyId}
            onClick={() => onReplay(selectedRunId, targetPolicyId)}
          >
            <GitCompareArrows size={14} /> Run Deterministic Policy Replay
          </button>

          {selectedRun && (
            <div className="panel-raised">
              <div className="metric-label">Selected Trace Overview</div>
              <div className="row between" style={{ marginTop: 6 }}>
                <strong>{selectedRun.workflowName}</strong>
                <span className={`badge ${decisionBadgeClass(selectedRun.status)}`}>
                  {selectedRun.status}
                </span>
              </div>
              <div className="muted mono" style={{ fontSize: "0.7rem", marginTop: 5 }}>
                Original Policy: {selectedRun.policyName} · {selectedRun.steps.length} steps · Loss Prevented:{" "}
                {formatUsdc(selectedRun.lossPreventedUsdc)}
              </div>
            </div>
          )}
        </div>

        <div className="panel stack">
          <div className="panel-header" style={{ marginBottom: 4 }}>
            <div>
              <h2 className="panel-title">
                <Radar size={16} color="var(--amber)" /> Deterministic EVM Fork Pre-Flight
              </h2>
              <p className="panel-subtitle">
                State root, simulated calldata target, and projected token balance diffs.
              </p>
            </div>
            {selectedRun && (
              <span className={`badge ${selectedRun.preflight.passed ? "badge-emerald" : "badge-crimson"}`}>
                {selectedRun.preflight.threatType ?? "NONE"}
              </span>
            )}
          </div>

          {selectedRun && (
            <>
              <div className="panel-raised mono" style={{ fontSize: "0.72rem" }}>
                <div>Function: {selectedRun.preflight.functionSignature}</div>
                <div className="muted" style={{ marginTop: 4 }}>
                  Target: {shortAddr(selectedRun.preflight.target)} · Selector:{" "}
                  {selectedRun.preflight.selector} · Latency: {selectedRun.preflight.latencyMs}ms
                </div>
                <div className="muted" style={{ marginTop: 4 }}>
                  State Root: {shortHex(selectedRun.preflight.stateRootHash)}
                </div>
              </div>
              <div className="table-wrap">
                <table className="ledger-table">
                  <thead>
                    <tr>
                      <th>Label</th>
                      <th>Before</th>
                      <th>After</th>
                      <th>Delta</th>
                    </tr>
                  </thead>
                  <tbody>
                    {selectedRun.preflight.balanceDiffs.map((d, i) => (
                      <tr key={i}>
                        <td>{d.label}</td>
                        <td className="mono">{d.before.toLocaleString()}</td>
                        <td className="mono">{d.after.toLocaleString()}</td>
                        <td
                          className="mono"
                          style={{
                            color:
                              d.riskFlag === "critical"
                                ? "var(--crimson)"
                                : d.riskFlag === "warning"
                                ? "var(--amber)"
                                : "var(--emerald)",
                          }}
                        >
                          {d.delta >= 0 ? "+" : ""}
                          {d.delta.toLocaleString()} {d.asset}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      </div>

      {replayResult && (
        <div className="panel">
          <div className="panel-header">
            <div>
              <h3 className="panel-title">
                Replay Diff: {replayResult.originalPolicyName} → {replayResult.targetPolicyName}
              </h3>
              <p className="panel-subtitle">
                Run {replayResult.runId} · {replayResult.changedStepCount} step verdict(s) changed
              </p>
            </div>
            <div className="row">
              <span className="badge badge-emerald">
                ALLOW {replayResult.originalCounts.allow} → {replayResult.replayedCounts.allow}
              </span>
              <span className="badge badge-amber">
                ESCALATE {replayResult.originalCounts.escalate} → {replayResult.replayedCounts.escalate}
              </span>
              <span className="badge badge-crimson">
                BLOCK {replayResult.originalCounts.block} → {replayResult.replayedCounts.block}
              </span>
            </div>
          </div>

          <div className="table-wrap">
            <table className="ledger-table">
              <thead>
                <tr>
                  <th>Step</th>
                  <th>Selector / Amount</th>
                  <th>Original Verdict</th>
                  <th>Replayed Verdict</th>
                  <th>Drift</th>
                  <th>Replayed Reasons / Violated Rules</th>
                </tr>
              </thead>
              <tbody>
                {replayResult.steps.map((s) => (
                  <tr key={s.stepIndex}>
                    <td>
                      <strong>{s.nodeLabel}</strong>
                      <div className="mono muted" style={{ fontSize: "0.68rem" }}>
                        #{s.stepIndex + 1} · {shortAddr(s.target)}
                      </div>
                    </td>
                    <td className="mono" style={{ fontSize: "0.72rem" }}>
                      <div>{s.selector}</div>
                      <div className="muted">{formatUsdc(s.amountUsdc)}</div>
                    </td>
                    <td>
                      <span className={`badge ${decisionBadgeClass(s.originalDecision)}`}>
                        {s.originalDecision}
                      </span>
                    </td>
                    <td>
                      <span className={`badge ${decisionBadgeClass(s.replayedDecision)}`}>
                        {s.replayedDecision}
                      </span>
                    </td>
                    <td>
                      {s.changed ? (
                        <span className="badge badge-cyan">CHANGED</span>
                      ) : (
                        <span className="badge badge-muted">UNCHANGED</span>
                      )}
                    </td>
                    <td style={{ fontSize: "0.74rem", maxWidth: 380 }}>
                      {s.replayedReasons.length > 0 ? (
                        s.replayedReasons.join(" ")
                      ) : (
                        <span className="muted">Passed all ERC-7579 policy rules ({s.latencyMs}ms).</span>
                      )}
                      {s.replayedViolatedRules.length > 0 && (
                        <div className="mono" style={{ fontSize: "0.67rem", color: "var(--crimson)", marginTop: 4 }}>
                          {s.replayedViolatedRules.join(" · ")}
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
