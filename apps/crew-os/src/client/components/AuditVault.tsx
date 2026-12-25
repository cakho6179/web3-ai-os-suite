import { useMemo, useState } from "react";
import { ShieldCheck, Download, Search, AlertOctagon } from "lucide-react";
import type { AuditEntry, AuditVerificationResult } from "@hackathon/core";
import { crewApi } from "../api.js";

interface AuditVaultProps {
  entries: AuditEntry[];
  verification: AuditVerificationResult | null;
  onVerificationUpdate: (result: AuditVerificationResult) => void;
  onNotice: (msg: string) => void;
  onError: (msg: string) => void;
}

export function AuditVault({
  entries,
  verification,
  onVerificationUpdate,
  onNotice,
  onError,
}: AuditVaultProps) {
  const [query, setQuery] = useState("");
  const [outcome, setOutcome] = useState("all");
  const [verifying, setVerifying] = useState(false);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return [...entries]
      .reverse()
      .filter((entry) => {
        if (outcome !== "all" && entry.outcome !== outcome) return false;
        if (!q) return true;
        return (
          entry.summary.toLowerCase().includes(q) ||
          entry.actor.toLowerCase().includes(q) ||
          entry.action.toLowerCase().includes(q) ||
          entry.target.toLowerCase().includes(q) ||
          entry.hash.toLowerCase().includes(q)
        );
      });
  }, [entries, query, outcome]);

  async function handleVerify() {
    setVerifying(true);
    try {
      const result = await crewApi.verifyAudit();
      onVerificationUpdate(result);
      onNotice(
        result.valid
          ? `SHA-256 hash chain verified across ${result.count} immutable entries.`
          : `Integrity break detected at index ${result.brokenAtIndex}: ${result.reason}`
      );
    } catch (err) {
      onError(err instanceof Error ? err.message : "Verification failed");
    } finally {
      setVerifying(false);
    }
  }

  function handleExport() {
    window.open("/api/audit/export", "_blank", "noopener,noreferrer");
  }

  return (
    <section>
      <div className="page-header">
        <div>
          <div className="page-eyebrow">Module 06 · EU AI Act / ISO 42001</div>
          <h1 className="page-title">Compliance & Audit Vault</h1>
          <p className="page-desc">
            Tamper-evident SHA-256 hash-chained log linking every agent action, taint-gate block,
            approval rationale, SOP version bump, and session rollback.
          </p>
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <button
            type="button"
            className="btn btn-verified"
            disabled={verifying}
            onClick={() => void handleVerify()}
          >
            <ShieldCheck size={14} />
            {verifying ? "Verifying..." : "Verify Chain Integrity"}
          </button>
          <button type="button" className="btn btn-primary" onClick={handleExport}>
            <Download size={14} /> Export JSON Bundle
          </button>
        </div>
      </div>

      {verification && (
        <div
          className="panel"
          style={{
            borderColor: verification.valid ? "rgba(26, 127, 90, 0.4)" : "var(--accent)",
            background: verification.valid ? "var(--verified-soft)" : "var(--accent-soft)",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 12,
            flexWrap: "wrap",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            {verification.valid ? (
              <ShieldCheck size={18} color="#1A7F5A" />
            ) : (
              <AlertOctagon size={18} color="#D94126" />
            )}
            <div>
              <strong style={{ color: verification.valid ? "var(--verified)" : "var(--accent-ink)" }}>
                {verification.valid
                  ? "Chain Integrity Verified (0 Tampered Blocks)"
                  : `Integrity Violation at #${verification.brokenAtIndex}`}
              </strong>
              <div className="mono" style={{ fontSize: 11, color: "var(--ink-secondary)" }}>
                {verification.count} immutable entries validated from genesis hash 0000…0000
              </div>
            </div>
          </div>
          <span className={`tag ${verification.valid ? "verified" : "block"}`}>
            {verification.valid ? "SHA-256 VALID" : "BROKEN"}
          </span>
        </div>
      )}

      <div className="panel">
        <div className="panel-header">
          <div style={{ display: "flex", gap: 8, alignItems: "center", flex: "1 1 280px" }}>
            <Search size={14} color="var(--ink-muted)" />
            <input
              aria-label="Search audit log"
              style={{
                flex: 1,
                border: "1px solid var(--border-strong)",
                borderRadius: "var(--radius-sm)",
                padding: "6px 10px",
                fontSize: 12.5,
                background: "var(--surface)",
              }}
              placeholder="Filter by actor, action, target, summary, or hash..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
          <select
            aria-label="Filter outcome"
            style={{
              border: "1px solid var(--border-strong)",
              borderRadius: "var(--radius-sm)",
              padding: "6px 9px",
              fontSize: 12.5,
              background: "var(--surface)",
            }}
            value={outcome}
            onChange={(e) => setOutcome(e.target.value)}
          >
            <option value="all">All Outcomes</option>
            <option value="blocked">Blocked</option>
            <option value="approved">Approved</option>
            <option value="rejected">Rejected</option>
            <option value="rolled_back">Rolled Back</option>
            <option value="allowed">Allowed</option>
            <option value="recorded">Recorded</option>
          </select>
        </div>

        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>#</th>
                <th>Actor / Action</th>
                <th>Target</th>
                <th>Outcome</th>
                <th>Summary</th>
                <th>SHA-256 Hash</th>
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={6}>
                    <div className="empty-state">No audit entries match your filter.</div>
                  </td>
                </tr>
              ) : (
                filtered.map((entry) => (
                  <tr key={entry.id}>
                    <td className="mono">{entry.index}</td>
                    <td>
                      <div className="mono" style={{ fontSize: 11.5, fontWeight: 600 }}>
                        {entry.action}
                      </div>
                      <div className="mono" style={{ fontSize: 10.5, color: "var(--ink-muted)" }}>
                        {entry.actor}
                      </div>
                    </td>
                    <td className="mono" style={{ fontSize: 11.5 }}>
                      {entry.target}
                    </td>
                    <td>
                      <span
                        className={`tag ${
                          entry.outcome === "blocked" || entry.outcome === "rejected"
                            ? "block"
                            : entry.outcome === "approved" || entry.outcome === "allowed"
                              ? "allow"
                              : entry.outcome === "rolled_back"
                                ? "amber"
                                : ""
                        }`}
                      >
                        {entry.outcome}
                      </span>
                    </td>
                    <td style={{ maxWidth: 340, fontSize: 12 }}>{entry.summary}</td>
                    <td className="mono" style={{ fontSize: 10.5, color: "var(--ink-secondary)" }}>
                      {entry.hash.slice(0, 12)}…
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}
