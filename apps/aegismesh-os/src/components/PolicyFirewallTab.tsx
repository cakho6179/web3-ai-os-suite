import { useEffect, useState, type FormEvent } from "react";
import { Check, ExternalLink, KeyRound, ShieldOff, X } from "lucide-react";
import type { EvmExecutionReceipt, PolicyRule7579 } from "@hackathon/web3-core";
import type { EscalationApproval, PatchPolicyInput, SessionGrant7715 } from "../shared/types.js";
import { decisionBadgeClass, formatTime, formatUsdc, shortAddr, shortHex } from "../client/format.js";

interface PolicyFirewallTabProps {
  policies: PolicyRule7579[];
  sessions: SessionGrant7715[];
  approvals: EscalationApproval[];
  busy: boolean;
  onPatchPolicy: (policyId: string, patch: PatchPolicyInput) => Promise<void>;
  onRevokeSession: (sessionId: string) => Promise<void>;
  onDecideApproval: (approvalId: string, decision: "approve" | "reject") => Promise<void>;
  onInspectReceipt: (receipt: EvmExecutionReceipt) => void;
}

export function PolicyFirewallTab({
  policies,
  sessions,
  approvals,
  busy,
  onPatchPolicy,
  onRevokeSession,
  onDecideApproval,
  onInspectReceipt,
}: PolicyFirewallTabProps) {
  const [editingId, setEditingId] = useState<string>(policies[0]?.id ?? "");
  const policy = policies.find((p) => p.id === editingId) ?? policies[0];

  const [maxPerTx, setMaxPerTx] = useState(String(policy?.maxPerTxUsdc ?? 500));
  const [maxDaily, setMaxDaily] = useState(String(policy?.maxDailyUsdc ?? 2500));
  const [maxSlippage, setMaxSlippage] = useState(String(policy?.maxSlippageBps ?? 60));
  const [maxDrawdown, setMaxDrawdown] = useState(String(policy?.maxDrawdownBps ?? 200));
  const [threshold, setThreshold] = useState(String(policy?.humanApprovalThresholdUsdc ?? 250));
  const [selectorsText, setSelectorsText] = useState((policy?.allowedSelectors ?? []).join(", "));

  useEffect(() => {
    if (policies.length > 0 && !policies.some((p) => p.id === editingId)) {
      setEditingId(policies[0]!.id);
    }
  }, [policies, editingId]);

  const selectPolicy = (p: PolicyRule7579) => {
    setEditingId(p.id);
    setMaxPerTx(String(p.maxPerTxUsdc));
    setMaxDaily(String(p.maxDailyUsdc));
    setMaxSlippage(String(p.maxSlippageBps));
    setMaxDrawdown(String(p.maxDrawdownBps));
    setThreshold(String(p.humanApprovalThresholdUsdc));
    setSelectorsText(p.allowedSelectors.join(", "));
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    if (!policy) return;
    const selectors = selectorsText
      .split(",")
      .map((s) => s.trim())
      .filter((s) => /^0x[0-9a-fA-F]{8}$/.test(s));
    await onPatchPolicy(policy.id, {
      maxPerTxUsdc: Number(maxPerTx),
      maxDailyUsdc: Number(maxDaily),
      maxSlippageBps: Number(maxSlippage),
      maxDrawdownBps: Number(maxDrawdown),
      humanApprovalThresholdUsdc: Number(threshold),
      allowedSelectors: selectors.length > 0 ? selectors : undefined,
    });
  };

  return (
    <div className="panel-grid">
      <div className="grid-2" style={{ display: "grid", gap: 14 }}>
        <div className="panel">
          <div className="panel-header">
            <div>
              <h2 className="panel-title">ERC-7579 Policy Stack Editor</h2>
              <p className="panel-subtitle">
                Deterministic off-LLM rules enforced before any wallet signature or mempool submission.
              </p>
            </div>
            {policy && (
              <span className={`badge ${policy.active ? "badge-emerald" : "badge-crimson"}`}>
                {policy.active ? "ACTIVE" : "REVOKED"}
              </span>
            )}
          </div>

          <div className="row" style={{ marginBottom: 12 }}>
            {policies.map((p) => (
              <button
                key={p.id}
                className={`btn btn-sm ${p.id === policy?.id ? "btn-cyan" : ""}`}
                onClick={() => selectPolicy(p)}
              >
                {p.name}
              </button>
            ))}
          </div>

          {policy && (
            <form className="stack" onSubmit={handleSave}>
              <div className="field-grid">
                <div className="field">
                  <label>Max Per-Tx Cap (USDC)</label>
                  <input
                    className="input"
                    type="number"
                    value={maxPerTx}
                    onChange={(e) => setMaxPerTx(e.target.value)}
                  />
                </div>
                <div className="field">
                  <label>Daily Velocity Cap (USDC)</label>
                  <input
                    className="input"
                    type="number"
                    value={maxDaily}
                    onChange={(e) => setMaxDaily(e.target.value)}
                  />
                </div>
                <div className="field">
                  <label>Max Slippage (bps)</label>
                  <input
                    className="input"
                    type="number"
                    value={maxSlippage}
                    onChange={(e) => setMaxSlippage(e.target.value)}
                  />
                </div>
                <div className="field">
                  <label>Drawdown Breaker (bps)</label>
                  <input
                    className="input"
                    type="number"
                    value={maxDrawdown}
                    onChange={(e) => setMaxDrawdown(e.target.value)}
                  />
                </div>
                <div className="field">
                  <label>Human Approval Threshold ($)</label>
                  <input
                    className="input"
                    type="number"
                    value={threshold}
                    onChange={(e) => setThreshold(e.target.value)}
                  />
                </div>
                <div className="field">
                  <label>Spent Today</label>
                  <div className="input muted">
                    {formatUsdc(policy.spentTodayUsdc)} / {formatUsdc(policy.maxDailyUsdc)}
                  </div>
                </div>
              </div>

              <div className="field">
                <label>Allowed 4-Byte Selectors (comma-separated)</label>
                <input
                  className="input"
                  value={selectorsText}
                  onChange={(e) => setSelectorsText(e.target.value)}
                />
              </div>

              <div className="row between">
                <button className="btn btn-cyan" type="submit" disabled={busy}>
                  Update Policy Rules
                </button>
                <button
                  className={`btn btn-sm ${policy.active ? "btn-crimson" : "btn-emerald"}`}
                  type="button"
                  disabled={busy}
                  onClick={() => onPatchPolicy(policy.id, { active: !policy.active })}
                >
                  {policy.active ? "Pause Policy" : "Re-Enable Policy"}
                </button>
              </div>
            </form>
          )}
        </div>

        <div className="panel">
          <div className="panel-header">
            <div>
              <h2 className="panel-title">
                <KeyRound size={16} color="var(--cyan)" /> EIP-712 ERC-7715 Session Grants
              </h2>
              <p className="panel-subtitle">
                Scoped principal delegations with 1-click emergency Kill Switch revocation.
              </p>
            </div>
          </div>

          <div className="stack">
            {sessions.map((s) => (
              <div key={s.id} className="panel-raised">
                <div className="row between">
                  <div>
                    <strong className="mono" style={{ fontSize: "0.8rem" }}>
                      {s.policyName}
                    </strong>{" "}
                    <span className="muted mono" style={{ fontSize: "0.7rem" }}>
                      ({s.id})
                    </span>
                  </div>
                  <span className={`badge ${decisionBadgeClass(s.status)}`}>{s.status}</span>
                </div>
                <div className="muted mono" style={{ fontSize: "0.7rem", marginTop: 6 }}>
                  {s.scopeSummary}
                </div>
                <div className="muted mono" style={{ fontSize: "0.68rem", marginTop: 5 }}>
                  Session Key: {shortAddr(s.sessionKey)} · Sig: {shortHex(s.signatureEnvelope.signature)}
                </div>
                <div className="row between" style={{ marginTop: 9 }}>
                  <span className="muted mono" style={{ fontSize: "0.67rem" }}>
                    Expires: {formatTime(s.expiresAt)}
                  </span>
                  <div className="row" style={{ gap: 6 }}>
                    {s.revokeEvmReceipt && (
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={() => onInspectReceipt(s.revokeEvmReceipt!)}
                      >
                        Revoke Tx <ExternalLink size={11} aria-hidden="true" />
                      </button>
                    )}
                    <button
                      type="button"
                      className="btn btn-crimson btn-sm"
                      disabled={busy || s.status === "revoked"}
                      onClick={() => onRevokeSession(s.id)}
                    >
                      <ShieldOff size={13} /> {s.status === "revoked" ? "Revoked" : "Kill Switch"}
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="panel">
        <div className="panel-header">
          <div>
            <h2 className="panel-title">Escalation Approval Queue (Human Gate)</h2>
            <p className="panel-subtitle">
              Actions exceeding the human-approval threshold pause safely until a guardian signs an EIP-712 receipt.
            </p>
          </div>
          <span className="badge badge-amber">
            {approvals.filter((a) => a.status === "pending").length} pending
          </span>
        </div>

        <div className="table-wrap">
          <table className="ledger-table">
            <thead>
              <tr>
                <th>Approval / Workflow</th>
                <th>Target / Selector</th>
                <th>Value</th>
                <th>Reason</th>
                <th>Status</th>
                <th>Action / Receipt</th>
              </tr>
            </thead>
            <tbody>
              {approvals.map((a) => (
                <tr key={a.id}>
                  <td>
                    <div style={{ fontWeight: 600 }}>{a.workflowName}</div>
                    <div className="mono muted" style={{ fontSize: "0.68rem" }}>
                      {a.id} · {a.nodeLabel}
                    </div>
                  </td>
                  <td className="mono" style={{ fontSize: "0.72rem" }}>
                    <div>{shortAddr(a.target)}</div>
                    <div className="muted">{a.selector}</div>
                  </td>
                  <td className="mono" style={{ color: "var(--amber)", fontWeight: 700 }}>
                    {formatUsdc(a.amountUsdc)}
                  </td>
                  <td style={{ maxWidth: 320, fontSize: "0.74rem" }}>{a.reason}</td>
                  <td>
                    <span className={`badge ${decisionBadgeClass(a.status)}`}>{a.status}</span>
                  </td>
                  <td>
                    {a.status === "pending" ? (
                      <div className="row">
                        <button
                          className="btn btn-emerald btn-sm"
                          disabled={busy}
                          onClick={() => onDecideApproval(a.id, "approve")}
                        >
                          <Check size={13} /> Approve
                        </button>
                        <button
                          className="btn btn-crimson btn-sm"
                          disabled={busy}
                          onClick={() => onDecideApproval(a.id, "reject")}
                        >
                          <X size={13} /> Reject
                        </button>
                      </div>
                    ) : (
                      <div className="mono muted" style={{ fontSize: "0.68rem" }}>
                        {a.reviewer}
                        {a.decisionReceipt && (
                          <div>EIP-712: {shortHex(a.decisionReceipt.signature)}</div>
                        )}
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
