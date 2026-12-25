import { useState } from "react";
import type { AuditEntry, AuditVerificationResult } from "@hackathon/core";
import {
  Activity,
  CheckCircle2,
  Download,
  Lock,
  Search,
  ShieldCheck,
  Sparkles,
  Wrench,
} from "lucide-react";
import type { ProductionIncident, ServiceNode } from "../shared/types";

interface IncidentHealerProps {
  incidents: ProductionIncident[];
  services: ServiceNode[];
  auditEntries: AuditEntry[];
  auditStatus: AuditVerificationResult | null;
  busy: boolean;
  onIngestIncident: (payload: {
    title: string;
    severity: ProductionIncident["severity"];
    serviceId: string;
    errorClass: string;
    message: string;
    samplePayload: Record<string, unknown>;
    latencyMs: number;
    impactedRequests: number;
  }) => Promise<void>;
  onSelfHeal: (incidentId: string) => Promise<void>;
  onOpenPrGate: (prId: string) => void;
  onVerifyAudit: () => Promise<void>;
  onExportAudit: () => Promise<void>;
}

export function IncidentHealer({
  incidents,
  services,
  auditEntries,
  auditStatus,
  busy,
  onIngestIncident,
  onSelfHeal,
  onOpenPrGate,
  onVerifyAudit,
  onExportAudit,
}: IncidentHealerProps) {
  const [selectedId, setSelectedId] = useState<string>(incidents[0]?.id ?? "");
  const [searchTerm, setSearchTerm] = useState("");
  const [composerOpen, setComposerOpen] = useState(false);

  const [title, setTitle] = useState("Duplicate refund debit detected under webhook retry storm");
  const [serviceId, setServiceId] = useState("billing-ledger");
  const [errorClass, setErrorClass] = useState("DuplicateRefundError");
  const [message, setMessage] = useState("Order ORD-81209 emitted 2 ledger debits for idempotencyKey idem-retry-44.");
  const [severity, setSeverity] = useState<ProductionIncident["severity"]>("critical");

  const activeIncident = incidents.find((i) => i.id === selectedId) ?? incidents[0];

  const filteredAudit = auditEntries.filter((entry) => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return true;
    return (
      entry.action.toLowerCase().includes(q) ||
      entry.target.toLowerCase().includes(q) ||
      entry.summary.toLowerCase().includes(q) ||
      entry.actor.toLowerCase().includes(q)
    );
  });

  const handleIngest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !errorClass.trim() || !message.trim()) return;
    await onIngestIncident({
      title: title.trim(),
      severity,
      serviceId,
      errorClass: errorClass.trim(),
      message: message.trim(),
      samplePayload: {
        orderId: "ORD-81209",
        idempotencyKey: "idem-retry-44",
        refundAmountUsd: 89.0,
        retryAttempts: 2,
      },
      latencyMs: 63,
      impactedRequests: 27,
    });
    setComposerOpen(false);
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <div className="panel" style={{ padding: "14px 18px" }}>
        <div className="inline-banner" style={{ background: "transparent", border: "none", padding: 0 }}>
          <div>
            <div style={{ fontWeight: 600, fontSize: 13.5 }}>
              Autonomous Incident Triage & Closed-Loop Self-Healing
            </div>
            <div style={{ fontSize: 12, color: "var(--text-muted)" }}>
              Correlates production traces back to merged PRs &amp; violated Intent Spec invariants, then opens a verified self-heal PR.
            </div>
          </div>
          <button
            type="button"
            className="btn btn-danger btn-sm"
            onClick={() => setComposerOpen((open) => !open)}
          >
            <Activity size={14} /> {composerOpen ? "Close Simulator" : "Trigger Prod Incident Trace"}
          </button>
        </div>

        {composerOpen && (
          <form onSubmit={handleIngest} style={{ marginTop: 14, paddingTop: 14, borderTop: "1px solid var(--border-hairline)" }}>
            <div className="grid-2">
              <div className="field">
                <label>Incident Title</label>
                <input className="input" value={title} onChange={(e) => setTitle(e.target.value)} required />
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 120px", gap: 8 }}>
                <div className="field">
                  <label>Service</label>
                  <select className="select" value={serviceId} onChange={(e) => setServiceId(e.target.value)}>
                    {services.map((s) => (
                      <option key={s.id} value={s.id}>{s.id}</option>
                    ))}
                  </select>
                </div>
                <div className="field">
                  <label>Error Class</label>
                  <input className="input mono" value={errorClass} onChange={(e) => setErrorClass(e.target.value)} required />
                </div>
                <div className="field">
                  <label>Severity</label>
                  <select className="select" value={severity} onChange={(e) => setSeverity(e.target.value as ProductionIncident["severity"])}>
                    <option value="critical">critical</option>
                    <option value="high">high</option>
                    <option value="medium">medium</option>
                    <option value="low">low</option>
                  </select>
                </div>
              </div>
            </div>
            <div className="field">
              <label>Trace Error Message</label>
              <input className="input" value={message} onChange={(e) => setMessage(e.target.value)} required />
            </div>
            <div style={{ display: "flex", justifyContent: "flex-end" }}>
              <button type="submit" className="btn btn-primary btn-sm" disabled={busy}>
                <Sparkles size={14} /> Ingest & Correlate Root Cause
              </button>
            </div>
          </form>
        )}
      </div>

      <div className="grid-split">
        <div className="panel">
          <div className="panel-header">
            <div>
              <h2 className="panel-title">Incident Stream</h2>
              <p className="panel-subtitle">{incidents.length} tracked production incident(s)</p>
            </div>
          </div>
          <div className="item-list">
            {incidents.map((inc) => (
              <button
                type="button"
                key={inc.id}
                className={`list-card ${activeIncident?.id === inc.id ? "selected" : ""}`}
                onClick={() => setSelectedId(inc.id)}
              >
                <div className="list-card-top">
                  <span className="mono" style={{ fontSize: 11.5, color: inc.status === "healed" ? "var(--accent-mint)" : "var(--accent-crimson)" }}>
                    {inc.id}
                  </span>
                  <span className={`badge ${inc.status === "healed" ? "mint" : "crimson"}`}>
                    {inc.status}
                  </span>
                </div>
                <div className="list-card-title">{inc.title}</div>
                <div className="list-card-meta">
                  <span>{inc.serviceId}</span>
                  <span>•</span>
                  <span>{inc.impactedRequests} req</span>
                  {inc.correlatedPrId && (
                    <>
                      <span>•</span>
                      <span style={{ color: "var(--accent-amber)" }}>{inc.correlatedPrId}</span>
                    </>
                  )}
                </div>
              </button>
            ))}
          </div>
        </div>

        <div className="panel" style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          {!activeIncident ? (
            <div className="empty-state">Select an incident to inspect correlation and self-heal.</div>
          ) : (
            <>
              <div className="panel-header" style={{ marginBottom: 0 }}>
                <div>
                  <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 4 }}>
                    <span className="mono" style={{ fontSize: 12, color: "var(--accent-crimson)" }}>
                      {activeIncident.id}
                    </span>
                    <span className={`badge ${activeIncident.severity === "critical" ? "crimson" : "amber"}`}>
                      {activeIncident.severity}
                    </span>
                    <span className={`badge ${activeIncident.status === "healed" ? "mint" : "amber"}`}>
                      {activeIncident.status}
                    </span>
                  </div>
                  <h2 className="panel-title" style={{ fontSize: 17 }}>{activeIncident.title}</h2>
                  <p className="panel-subtitle mono">
                    traceId: {activeIncident.traceId} · service: {activeIncident.serviceId} · {activeIncident.impactedRequests} impacted req
                  </p>
                </div>
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                  {activeIncident.status !== "healed" && (
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      disabled={busy}
                      onClick={() => onSelfHeal(activeIncident.id)}
                    >
                      <Wrench size={14} /> Generate & Verify Self-Heal PR
                    </button>
                  )}
                  {activeIncident.selfHealPrId && (
                    <button
                      type="button"
                      className="btn btn-amber btn-sm"
                      onClick={() => onOpenPrGate(activeIncident.selfHealPrId ?? "")}
                    >
                      <ShieldCheck size={14} /> Review {activeIncident.selfHealPrId}
                    </button>
                  )}
                </div>
              </div>

              {activeIncident.correlationReason && (
                <div className={`inline-banner ${activeIncident.status === "healed" ? "mint" : "amber"}`}>
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    {activeIncident.status === "healed" ? <CheckCircle2 size={16} /> : <Activity size={16} />}
                    <span>{activeIncident.correlationReason}</span>
                  </div>
                  {activeIncident.violatedRuleId && (
                    <span className="badge">{activeIncident.violatedRuleId}</span>
                  )}
                </div>
              )}

              <div className="grid-2">
                <div>
                  <div className="kpi-label" style={{ marginBottom: 5 }}>Production Stack Trace</div>
                  <pre className="code-well" style={{ fontSize: 11.2 }}>
                    {activeIncident.stackTrace.join("\n")}
                  </pre>
                </div>
                <div>
                  <div className="kpi-label" style={{ marginBottom: 5 }}>Captured Sample Payload</div>
                  <pre className="code-well" style={{ fontSize: 11.2 }}>
                    {JSON.stringify(activeIncident.samplePayload, null, 2)}
                  </pre>
                </div>
              </div>

              {activeIncident.reproducerTest && (
                <div>
                  <div className="kpi-label" style={{ marginBottom: 5 }}>Generated Regression Reproducer</div>
                  <pre className="code-well" style={{ fontSize: 11.2 }}>
                    {activeIncident.reproducerTest}
                  </pre>
                </div>
              )}
            </>
          )}
        </div>
      </div>

      {/* Cryptographic AuditChain Vault */}
      <div className="panel">
        <div className="panel-header">
          <div>
            <h2 className="panel-title" style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <Lock size={15} color="var(--accent-mint)" /> Cryptographic AuditChain Vault
            </h2>
            <p className="panel-subtitle">
              Tamper-evident SHA-256 chain recording every spec, DAG run, gate decision, patch, merge, and self-heal event.
            </p>
          </div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
            <div style={{ position: "relative", width: 220 }}>
              <Search size={13} style={{ position: "absolute", left: 9, top: 9, color: "var(--text-muted)" }} />
              <input
                className="input"
                style={{ paddingLeft: 28, paddingTop: 6, paddingBottom: 6, fontSize: 12 }}
                placeholder="Search audit events..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
              />
            </div>
            {auditStatus && (
              <span className={`badge ${auditStatus.valid ? "mint" : "crimson"}`}>
                {auditStatus.valid ? `Integrity OK (${auditStatus.count})` : "Chain Tampered"}
              </span>
            )}
            <button type="button" className="btn btn-sm" onClick={onVerifyAudit}>
              <ShieldCheck size={14} /> Verify Integrity
            </button>
            <button type="button" className="btn btn-sm" onClick={onExportAudit}>
              <Download size={14} /> Export JSON
            </button>
          </div>
        </div>

        <div style={{ overflowX: "auto" }}>
          <table className="data-table">
            <thead>
              <tr>
                <th>#</th>
                <th>Action</th>
                <th>Target</th>
                <th>Actor</th>
                <th>Outcome</th>
                <th>Summary</th>
                <th>Hash</th>
              </tr>
            </thead>
            <tbody>
              {filteredAudit.slice(0, 14).map((entry) => (
                <tr key={entry.id}>
                  <td className="mono">{entry.index}</td>
                  <td className="mono" style={{ color: "var(--accent-cyan)" }}>{entry.action}</td>
                  <td className="mono" style={{ color: "var(--text-primary)" }}>{entry.target}</td>
                  <td className="mono">{entry.actor}</td>
                  <td>
                    <span
                      className={`badge ${
                        entry.outcome === "blocked" || entry.outcome === "rejected"
                          ? "crimson"
                          : entry.outcome === "approved" || entry.outcome === "allowed"
                            ? "mint"
                            : ""
                      }`}
                    >
                      {entry.outcome}
                    </span>
                  </td>
                  <td>{entry.summary}</td>
                  <td className="mono" style={{ fontSize: 11 }}>{entry.hash.slice(0, 12)}…</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
