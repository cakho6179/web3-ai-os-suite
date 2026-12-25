import { useState } from "react";
import { FileCode2, GitBranchPlus, Network, Plus, Sparkles } from "lucide-react";
import type { ExecutableSpec, ServiceNode } from "../shared/types";

interface SpecStudioProps {
  specs: ExecutableSpec[];
  services: ServiceNode[];
  busy: boolean;
  onCreateSpec: (payload: {
    title: string;
    signalSource: ExecutableSpec["signalSource"];
    signalSummary: string;
    intentStatement: string;
    priority: ExecutableSpec["priority"];
    linkedServices: string[];
    invariants: Array<{
      expression: string;
      description?: string;
      severity?: "info" | "low" | "medium" | "high" | "critical";
    }>;
  }) => Promise<void>;
  onUpdateSpecStatus: (id: string, status: ExecutableSpec["status"]) => Promise<void>;
  onDecompose: (specId: string) => Promise<void>;
  onInspectBlastRadius: (specId: string) => void;
}

const SIGNAL_TEMPLATES = [
  {
    label: "Coupon Floor Signal",
    title: "Enforce floor clamp on partner affiliate promo stacks",
    signalSource: "customer-support" as const,
    signalSummary: "Support flagged 14 merchant tickets where stacked affiliate + loyalty vouchers nearly dropped cart totals below $0.",
    intentStatement: "Clamp all net checkout calculations >= 0 cents and block negative settlements prior to billing-ledger writes.",
    priority: "P0" as const,
    linkedServices: ["checkout-svc", "discount-engine"],
    invariantText: "pricing_non_negative(cart.totalCents >= 0)",
  },
  {
    label: "Token Spike Signal",
    title: "Cap AI support retry loop under tool timeout",
    signalSource: "finops-alert" as const,
    signalSummary: "FinOps monitor detected intermittent 4.2x token spikes when ticket threads exceed 8 turns.",
    intentStatement: "Summarize history past 3 turns and cap retries at 2 attempts so resolution cost remains <= $0.15.",
    priority: "P1" as const,
    linkedServices: ["ai-support-agent", "tenant-cache"],
    invariantText: "agent_token_budget <= 0.15",
  },
];

export function SpecStudio({
  specs,
  services,
  busy,
  onCreateSpec,
  onUpdateSpecStatus,
  onDecompose,
  onInspectBlastRadius,
}: SpecStudioProps) {
  const [selectedId, setSelectedId] = useState<string>(specs[0]?.id ?? "");
  const [title, setTitle] = useState("");
  const [signalSource, setSignalSource] = useState<ExecutableSpec["signalSource"]>("customer-support");
  const [signalSummary, setSignalSummary] = useState("");
  const [intentStatement, setIntentStatement] = useState("");
  const [priority, setPriority] = useState<ExecutableSpec["priority"]>("P1");
  const [selectedServices, setSelectedServices] = useState<string[]>(["checkout-svc", "discount-engine"]);
  const [invariantText, setInvariantText] = useState("pricing_non_negative(cart.totalCents >= 0)");
  const [formOpen, setFormOpen] = useState(false);

  const activeSpec = specs.find((s) => s.id === selectedId) ?? specs[0];

  const toggleService = (serviceId: string) => {
    setSelectedServices((prev) =>
      prev.includes(serviceId)
        ? prev.length > 1
          ? prev.filter((id) => id !== serviceId)
          : prev
        : [...prev, serviceId]
    );
  };

  const applyTemplate = (idx: number) => {
    const tpl = SIGNAL_TEMPLATES[idx];
    if (!tpl) return;
    setFormOpen(true);
    setTitle(tpl.title);
    setSignalSource(tpl.signalSource);
    setSignalSummary(tpl.signalSummary);
    setIntentStatement(tpl.intentStatement);
    setPriority(tpl.priority);
    setSelectedServices(tpl.linkedServices);
    setInvariantText(tpl.invariantText);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const lines = invariantText
      .split("\n")
      .map((l) => l.trim())
      .filter(Boolean);
    if (!title.trim() || !signalSummary.trim() || !intentStatement.trim() || lines.length === 0) {
      return;
    }
    await onCreateSpec({
      title: title.trim(),
      signalSource,
      signalSummary: signalSummary.trim(),
      intentStatement: intentStatement.trim(),
      priority,
      linkedServices: selectedServices,
      invariants: lines.map((expression) => ({
        expression,
        severity: priority === "P0" ? "critical" : "high",
      })),
    });
    setTitle("");
    setSignalSummary("");
    setIntentStatement("");
    setFormOpen(false);
  };

  const priorityBadge = (p: ExecutableSpec["priority"]) =>
    p === "P0" ? "crimson" : p === "P1" ? "amber" : "cyan";

  const statusBadge = (s: ExecutableSpec["status"]) =>
    s === "shipped" || s === "verified" ? "mint" : s === "in_execution" ? "amber" : "";

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <div className="panel" style={{ padding: "14px 18px" }}>
        <div className="inline-banner" style={{ background: "transparent", border: "none", padding: 0 }}>
          <div>
            <div style={{ fontWeight: 600, fontSize: 13.5 }}>
              Ingest Customer or Production Signal into an Executable Intent Spec
            </div>
            <div style={{ fontSize: 12, color: "var(--text-muted)" }}>
              Every spec compiles into machine-checkable invariants enforced automatically by the Behavioral Verification Gate.
            </div>
          </div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button type="button" className="btn btn-sm" onClick={() => applyTemplate(0)}>
              <Sparkles size={13} /> Coupon Signal
            </button>
            <button type="button" className="btn btn-sm" onClick={() => applyTemplate(1)}>
              <Sparkles size={13} /> Token Signal
            </button>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => setFormOpen((open) => !open)}
            >
              <Plus size={14} /> {formOpen ? "Close Composer" : "New Intent Spec"}
            </button>
          </div>
        </div>

        {formOpen && (
          <form onSubmit={handleSubmit} style={{ marginTop: 14, paddingTop: 14, borderTop: "1px solid var(--border-hairline)" }}>
            <div className="grid-2">
              <div className="field">
                <label>Spec Title</label>
                <input
                  className="input"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g., Enforce idempotent retry window on refunds"
                  required
                />
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 110px", gap: 10 }}>
                <div className="field">
                  <label>Signal Source</label>
                  <select
                    className="select"
                    value={signalSource}
                    onChange={(e) => setSignalSource(e.target.value as ExecutableSpec["signalSource"])}
                  >
                    <option value="customer-support">customer-support</option>
                    <option value="production-trace">production-trace</option>
                    <option value="finops-alert">finops-alert</option>
                    <option value="security-audit">security-audit</option>
                    <option value="pm-brief">pm-brief</option>
                  </select>
                </div>
                <div className="field">
                  <label>Priority</label>
                  <select
                    className="select"
                    value={priority}
                    onChange={(e) => setPriority(e.target.value as ExecutableSpec["priority"])}
                  >
                    <option value="P0">P0</option>
                    <option value="P1">P1</option>
                    <option value="P2">P2</option>
                  </select>
                </div>
              </div>
            </div>

            <div className="grid-2">
              <div className="field">
                <label>Signal Summary</label>
                <textarea
                  className="textarea"
                  value={signalSummary}
                  onChange={(e) => setSignalSummary(e.target.value)}
                  placeholder="Raw customer escalation, trace anomaly, or FinOps alert summary..."
                  required
                />
              </div>
              <div className="field">
                <label>Executable Intent Statement</label>
                <textarea
                  className="textarea"
                  value={intentStatement}
                  onChange={(e) => setIntentStatement(e.target.value)}
                  placeholder="What deterministic system contract must hold after shipping?"
                  required
                />
              </div>
            </div>

            <div className="grid-2">
              <div className="field">
                <label>Machine-Checkable Invariants (one per line)</label>
                <textarea
                  className="textarea mono"
                  value={invariantText}
                  onChange={(e) => setInvariantText(e.target.value)}
                  style={{ fontSize: 12 }}
                  required
                />
              </div>
              <div className="field">
                <label>Linked Services</label>
                <div className="chip-row" style={{ marginTop: 4 }}>
                  {services.map((svc) => (
                    <button
                      type="button"
                      key={svc.id}
                      className={`chip-toggle ${selectedServices.includes(svc.id) ? "active" : ""}`}
                      onClick={() => toggleService(svc.id)}
                    >
                      {svc.id}
                    </button>
                  ))}
                </div>
                <div style={{ marginTop: "auto", display: "flex", justifyContent: "flex-end", paddingTop: 12 }}>
                  <button type="submit" className="btn btn-primary" disabled={busy}>
                    <FileCode2 size={14} /> Compile & Save Spec
                  </button>
                </div>
              </div>
            </div>
          </form>
        )}
      </div>

      <div className="grid-split">
        <div className="panel">
          <div className="panel-header">
            <div>
              <h2 className="panel-title">Executable Spec Queue</h2>
              <p className="panel-subtitle">{specs.length} active intent specs</p>
            </div>
          </div>
          <div className="item-list">
            {specs.map((spec) => (
              <button
                type="button"
                key={spec.id}
                className={`list-card ${activeSpec?.id === spec.id ? "selected" : ""}`}
                onClick={() => setSelectedId(spec.id)}
              >
                <div className="list-card-top">
                  <span className="mono" style={{ fontSize: 11, color: "var(--accent-mint)" }}>
                    {spec.id}
                  </span>
                  <div style={{ display: "flex", gap: 5 }}>
                    <span className={`badge ${priorityBadge(spec.priority)}`}>{spec.priority}</span>
                    <span className={`badge ${statusBadge(spec.status)}`}>{spec.status}</span>
                  </div>
                </div>
                <div className="list-card-title">{spec.title}</div>
                <div className="list-card-meta">
                  <span>{spec.signalSource}</span>
                  <span>•</span>
                  <span>{spec.invariants.length} invariant(s)</span>
                  <span>•</span>
                  <span>{spec.linkedServices.length} svc</span>
                </div>
              </button>
            ))}
          </div>
        </div>

        <div className="panel">
          {!activeSpec ? (
            <div className="empty-state">Select a spec to inspect compiled invariants and actions.</div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 15 }}>
              <div className="panel-header" style={{ marginBottom: 0 }}>
                <div>
                  <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 4 }}>
                    <span className="mono" style={{ color: "var(--accent-mint)", fontSize: 12 }}>
                      {activeSpec.id}
                    </span>
                    <span className={`badge ${priorityBadge(activeSpec.priority)}`}>{activeSpec.priority}</span>
                    <span className={`badge ${statusBadge(activeSpec.status)}`}>{activeSpec.status}</span>
                  </div>
                  <h2 className="panel-title" style={{ fontSize: 18 }}>{activeSpec.title}</h2>
                  <p className="panel-subtitle">Owner: {activeSpec.owner} · Source: {activeSpec.signalSource}</p>
                </div>
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => onInspectBlastRadius(activeSpec.id)}
                  >
                    <Network size={14} /> Blast Radius
                  </button>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    disabled={busy}
                    onClick={() => onDecompose(activeSpec.id)}
                  >
                    <GitBranchPlus size={14} /> Decompose to Agent DAG
                  </button>
                </div>
              </div>

              <div className="grid-2">
                <div className="token-meter">
                  <div className="kpi-label" style={{ marginBottom: 6 }}>Origin Signal</div>
                  <div style={{ fontSize: 13, color: "var(--text-secondary)" }}>
                    {activeSpec.signalSummary}
                  </div>
                </div>
                <div className="token-meter">
                  <div className="kpi-label" style={{ marginBottom: 6 }}>Executable Intent Statement</div>
                  <div style={{ fontSize: 13, color: "var(--text-primary)" }}>
                    {activeSpec.intentStatement}
                  </div>
                </div>
              </div>

              <div>
                <div className="kpi-label" style={{ marginBottom: 8 }}>Linked Services & Lifecycle</div>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                  <div className="chip-row">
                    {activeSpec.linkedServices.map((svc) => (
                      <span key={svc} className="badge cyan">{svc}</span>
                    ))}
                  </div>
                  <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                    <span className="mono" style={{ fontSize: 11, color: "var(--text-muted)" }}>Status:</span>
                    <select
                      className="select"
                      style={{ width: 150, padding: "5px 8px", fontSize: 12 }}
                      value={activeSpec.status}
                      disabled={busy}
                      onChange={(e) =>
                        onUpdateSpecStatus(activeSpec.id, e.target.value as ExecutableSpec["status"])
                      }
                    >
                      <option value="draft">draft</option>
                      <option value="ready">ready</option>
                      <option value="in_execution">in_execution</option>
                      <option value="verified">verified</option>
                      <option value="shipped">shipped</option>
                    </select>
                  </div>
                </div>
              </div>

              <div>
                <div className="kpi-label" style={{ marginBottom: 8 }}>
                  Compiled Machine-Checkable Invariants ({activeSpec.invariants.length})
                </div>
                <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                  {activeSpec.invariants.map((inv) => (
                    <div key={inv.id} className="inspector-card">
                      <div className="inspector-head" style={{ padding: "8px 12px" }}>
                        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                          <span className="mono" style={{ fontSize: 11, color: "var(--accent-cyan)" }}>
                            {inv.id}
                          </span>
                          <span className="badge">{inv.ruleId}</span>
                        </div>
                        <span
                          className={`badge ${
                            inv.severity === "critical"
                              ? "crimson"
                              : inv.severity === "high"
                                ? "amber"
                                : "cyan"
                          }`}
                        >
                          {inv.severity}
                        </span>
                      </div>
                      <div style={{ padding: "10px 12px" }}>
                        <pre className="code-well" style={{ padding: "7px 10px", marginBottom: 6 }}>
                          {inv.expression}
                        </pre>
                        <div style={{ fontSize: 12, color: "var(--text-muted)" }}>{inv.description}</div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
