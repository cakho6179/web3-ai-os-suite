import { useState } from "react";
import { Check, X, RotateCcw, Database } from "lucide-react";
import { crewApi } from "../api.js";
import type {
  ApprovalItem,
  MissionSession,
  ProductionRecords,
  RollbackRecord,
} from "../../shared/types.js";

interface TrustGatePanelProps {
  approvals: ApprovalItem[];
  sessions: MissionSession[];
  rollbacks: RollbackRecord[];
  records: ProductionRecords;
  onRollback: (sessionId: string) => Promise<void>;
  onRefresh: (notice?: string) => Promise<void>;
  onError: (msg: string) => void;
  busyAction: string | null;
}

export function TrustGatePanel({
  approvals,
  sessions,
  rollbacks,
  records,
  onRollback,
  onRefresh,
  onError,
  busyAction,
}: TrustGatePanelProps) {
  const [reasons, setReasons] = useState<Record<string, string>>({});
  const [decidingId, setDecidingId] = useState<string | null>(null);

  const pendingApprovals = approvals.filter((a) => a.status === "pending");
  const decidedApprovals = approvals.filter((a) => a.status !== "pending");
  const reversibleSessions = sessions.filter((s) => s.canRollback);

  async function handleDecision(
    approval: ApprovalItem,
    decision: "approve" | "reject"
  ) {
    const reason =
      reasons[approval.id]?.trim() ||
      (decision === "approve"
        ? "Verified carrier proof and SOP compliance."
        : "Held for manual executive review.");
    setDecidingId(approval.id);
    try {
      await crewApi.decideApproval(approval.id, {
        decision,
        reason,
        decidedBy: "human:elena.voss",
      });
      await onRefresh(
        decision === "approve"
          ? `Approved ${approval.missionCode}: state mutated & pre-state snapshot saved for rollback.`
          : `Rejected ${approval.missionCode}: production state left untouched.`
      );
    } catch (err) {
      onError(err instanceof Error ? err.message : "Failed to submit decision");
    } finally {
      setDecidingId(null);
    }
  }

  return (
    <section>
      <div className="page-header">
        <div>
          <div className="page-eyebrow">Module 04 · Trust Gate & Undo</div>
          <h1 className="page-title">Action Trust Gate, Approvals & 1-Click Rollback</h1>
          <p className="page-desc">
            Inspect proposed write-path diffs before commit, decide approvals with rationale,
            and revert any committed session back to its exact pre-mutation snapshot.
          </p>
        </div>
      </div>

      <div className="panel">
        <div className="panel-header">
          <h2 className="panel-title">Approval Inbox ({pendingApprovals.length} Pending)</h2>
          <span className="tag amber">Write-path pause enabled</span>
        </div>
        {pendingApprovals.length === 0 ? (
          <div className="empty-state">
            No pending write-path approvals. Run a mission with a write step to populate this inbox.
          </div>
        ) : (
          <div style={{ display: "grid", gap: 12 }}>
            {pendingApprovals.map((apr) => (
              <div
                key={apr.id}
                style={{
                  border: "1px solid var(--border-strong)",
                  borderLeft: "4px solid var(--amber)",
                  borderRadius: "var(--radius-sm)",
                  padding: 13,
                  background: "var(--surface-subtle)",
                  display: "grid",
                  gap: 9,
                }}
              >
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    flexWrap: "wrap",
                    gap: 8,
                  }}
                >
                  <div>
                    <span className="mono" style={{ fontWeight: 600, fontSize: 12 }}>
                      {apr.missionCode} · {apr.tool}
                    </span>
                    <span style={{ marginLeft: 8, fontSize: 12, color: "var(--ink-secondary)" }}>
                      by {apr.agentName}
                    </span>
                  </div>
                  <span className={`tag ${apr.severity}`}>{apr.severity}</span>
                </div>
                <div style={{ fontWeight: 600 }}>{apr.summary}</div>
                <div style={{ fontSize: 12, color: "var(--ink-secondary)" }}>
                  {apr.riskRationale}
                </div>
                <div className="diff-box">
                  <div className="diff-row" style={{ fontWeight: 600, background: "var(--bg-paper-deep)" }}>
                    <span>Field ({apr.mutation.table}/{apr.mutation.recordId})</span>
                    <span>Before</span>
                    <span>Proposed After</span>
                  </div>
                  {apr.proposedDiff.map((diff) => (
                    <div key={`${apr.id}-${diff.field}`} className="diff-row">
                      <span>{diff.field}</span>
                      <span>
                        <span className="diff-before">{JSON.stringify(diff.before)}</span>
                      </span>
                      <span>
                        <span className="diff-after">{JSON.stringify(diff.after)}</span>
                      </span>
                    </div>
                  ))}
                </div>
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
                  <input
                    style={{
                      flex: "1 1 260px",
                      border: "1px solid var(--border-strong)",
                      borderRadius: "var(--radius-sm)",
                      padding: "6px 9px",
                      fontSize: 12.5,
                      background: "var(--surface)",
                    }}
                    placeholder="Decision rationale (recorded in audit chain)"
                    value={reasons[apr.id] ?? ""}
                    onChange={(e) =>
                      setReasons((prev) => ({ ...prev, [apr.id]: e.target.value }))
                    }
                  />
                  <button
                    type="button"
                    className="btn btn-verified"
                    disabled={decidingId === apr.id}
                    onClick={() => void handleDecision(apr, "approve")}
                  >
                    <Check size={14} /> Approve & Commit
                  </button>
                  <button
                    type="button"
                    className="btn btn-accent"
                    disabled={decidingId === apr.id}
                    onClick={() => void handleDecision(apr, "reject")}
                  >
                    <X size={14} /> Reject
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="split-2">
        <div className="panel">
          <div className="panel-header">
            <h2 className="panel-title">
              Reversible Sessions ({reversibleSessions.length})
            </h2>
          </div>
          {reversibleSessions.length === 0 ? (
            <div className="empty-state">
              No active committed snapshots ready for rollback.
            </div>
          ) : (
            <div style={{ display: "grid", gap: 8 }}>
              {reversibleSessions.map((ses) => (
                <div
                  key={ses.id}
                  style={{
                    border: "1px solid var(--border)",
                    borderRadius: "var(--radius-sm)",
                    padding: 10,
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    gap: 10,
                    flexWrap: "wrap",
                  }}
                >
                  <div>
                    <div className="mono" style={{ fontWeight: 600, fontSize: 12 }}>
                      {ses.missionCode} ({ses.id})
                    </div>
                    <div style={{ fontSize: 12, color: "var(--ink-secondary)" }}>
                      {ses.agentName} · {ses.snapshotCount} snapshot(s)
                    </div>
                  </div>
                  <button
                    type="button"
                    className="btn btn-accent btn-sm"
                    disabled={busyAction !== null}
                    onClick={() => void onRollback(ses.id)}
                  >
                    <RotateCcw size={12} /> 1-Click Rollback
                  </button>
                </div>
              ))}
            </div>
          )}

          {rollbacks.length > 0 && (
            <div style={{ marginTop: 14 }}>
              <div className="nav-section-label" style={{ paddingLeft: 0 }}>
                Rollback History & Restored Diffs
              </div>
              <div style={{ display: "grid", gap: 8 }}>
                {rollbacks.map((rbk) => (
                  <div
                    key={rbk.id}
                    style={{
                      border: "1px solid var(--border)",
                      borderLeft: "3px solid var(--accent)",
                      borderRadius: "var(--radius-sm)",
                      padding: 9,
                      background: "var(--surface-subtle)",
                      display: "grid",
                      gap: 5,
                    }}
                  >
                    <div
                      className="mono"
                      style={{
                        fontSize: 11,
                        display: "flex",
                        justifyContent: "space-between",
                      }}
                    >
                      <strong>
                        {rbk.missionCode} · restored {rbk.restoredCount} snapshot(s)
                      </strong>
                      <span style={{ color: "var(--ink-muted)" }}>{rbk.actor}</span>
                    </div>
                    <div style={{ fontSize: 11.5, color: "var(--ink-secondary)" }}>
                      {rbk.reason}
                    </div>
                    {rbk.diffs.length > 0 && (
                      <div className="diff-box">
                        {rbk.diffs.map((d, i) => (
                          <div key={`${rbk.id}-${i}`} className="diff-row">
                            <span>
                              {d.table}/{d.recordId}.{d.field}
                            </span>
                            <span className="diff-before">{JSON.stringify(d.before)}</span>
                            <span className="diff-after">{JSON.stringify(d.after)}</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="panel">
          <div className="panel-header">
            <h2 className="panel-title">
              <Database size={14} style={{ verticalAlign: "-2px" }} /> Live Production Tables
            </h2>
            <span className="mono" style={{ fontSize: 10.5, color: "var(--ink-muted)" }}>
              rollback targets
            </span>
          </div>
          <div style={{ display: "grid", gap: 12 }}>
            <div>
              <div className="nav-section-label" style={{ paddingLeft: 0 }}>
                Orders
              </div>
              <table className="data-table">
                <tbody>
                  {records.orders.map((o) => (
                    <tr key={o.id}>
                      <td className="mono">{o.id}</td>
                      <td>
                        <span className={`tag ${o.status === "refunded" ? "amber" : "active"}`}>
                          {o.status}
                        </span>
                      </td>
                      <td className="mono">${o.refundAmountUsd.toFixed(0)} refund</td>
                      <td className="mono" style={{ fontSize: 11, color: "var(--ink-muted)" }}>
                        {o.updatedBy}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div>
              <div className="nav-section-label" style={{ paddingLeft: 0 }}>
                Invoices
              </div>
              <table className="data-table">
                <tbody>
                  {records.invoices.map((inv) => (
                    <tr key={inv.id}>
                      <td className="mono">{inv.id}</td>
                      <td>{inv.vendor}</td>
                      <td>
                        <span className={`tag ${inv.status}`}>{inv.status}</span>
                      </td>
                      <td className="mono">${inv.amountUsd.toLocaleString()}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div>
              <div className="nav-section-label" style={{ paddingLeft: 0 }}>
                Customers & Repo State
              </div>
              <table className="data-table">
                <tbody>
                  {records.customers.map((c) => (
                    <tr key={c.id}>
                      <td className="mono">{c.id}</td>
                      <td>{c.name}</td>
                      <td>
                        <span className={`tag ${c.status}`}>{c.status}</span>
                      </td>
                    </tr>
                  ))}
                  {records.repoState.map((r) => (
                    <tr key={r.id}>
                      <td className="mono">{r.repo}</td>
                      <td className="mono">{r.releaseTag}</td>
                      <td>
                        <span className={`tag ${r.deployStatus}`}>{r.deployStatus}</span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>

      {decidedApprovals.length > 0 && (
        <div className="panel">
          <div className="panel-header">
            <h2 className="panel-title">Recent Approval Decisions ({decidedApprovals.length})</h2>
          </div>
          <table className="data-table">
            <thead>
              <tr>
                <th>Mission</th>
                <th>Tool</th>
                <th>Decision</th>
                <th>Decided By</th>
                <th>Reason</th>
              </tr>
            </thead>
            <tbody>
              {decidedApprovals.map((apr) => (
                <tr key={apr.id}>
                  <td className="mono">{apr.missionCode}</td>
                  <td className="mono">{apr.tool}</td>
                  <td>
                    <span className={`tag ${apr.status}`}>{apr.status}</span>
                  </td>
                  <td className="mono">{apr.decidedBy ?? "—"}</td>
                  <td>{apr.decisionReason ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
