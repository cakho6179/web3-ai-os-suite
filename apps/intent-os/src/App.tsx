import { useCallback, useEffect, useState } from "react";
import type { AuditEntry, AuditVerificationResult, SystemHealth } from "@hackathon/core";
import {
  Activity,
  BarChart3,
  Bot,
  FileCode2,
  Network,
  RefreshCw,
  ShieldCheck,
  Terminal,
} from "lucide-react";
import { AgentCanvas } from "./components/AgentCanvas";
import { ArchitectureGraph } from "./components/ArchitectureGraph";
import { IncidentHealer } from "./components/IncidentHealer";
import { SpecStudio } from "./components/SpecStudio";
import { TelemetryDashboard } from "./components/TelemetryDashboard";
import { VerificationGate } from "./components/VerificationGate";
import { intentApi } from "./lib/api";
import type {
  ArchitectureGraphResponse,
  ExecutableSpec,
  IntentState,
  ProductionIncident,
  TelemetrySnapshot,
} from "./shared/types";

type TabId = "specs" | "architecture" | "agents" | "gate" | "telemetry" | "incidents";

const TAB_META: Record<TabId, { title: string; subtitle: string }> = {
  specs: {
    title: "Signal-to-Executable Spec Studio",
    subtitle: "Compile customer & production signals into machine-checkable invariants",
  },
  architecture: {
    title: "Living Architecture & Blast-Radius Graph",
    subtitle: "Transitive upstream & downstream impact analysis with auto-synced contracts",
  },
  agents: {
    title: "Multi-Agent Execution Canvas",
    subtitle: "Parallel DAG orchestration across Backend, DB, Frontend & Security agents",
  },
  gate: {
    title: "Autonomous Behavioral & FinOps Gate",
    subtitle: "Shadow-traffic replay inspector catching silent regressions & token-cost spikes",
  },
  telemetry: {
    title: "Engineering & AI Economics Telemetry",
    subtitle: "Real cost-per-feature, latency, duplication entropy, and prevented bug savings",
  },
  incidents: {
    title: "Incident Triage, Self-Healing & Audit Vault",
    subtitle: "Root-cause correlation, verified self-heal PRs, and SHA-256 AuditChain integrity",
  },
};

export function App() {
  const [activeTab, setActiveTab] = useState<TabId>("gate");
  const [state, setState] = useState<IntentState | null>(null);
  const [health, setHealth] = useState<SystemHealth | null>(null);
  const [graph, setGraph] = useState<ArchitectureGraphResponse | null>(null);
  const [telemetry, setTelemetry] = useState<TelemetrySnapshot | null>(null);
  const [auditEntries, setAuditEntries] = useState<AuditEntry[]>([]);
  const [auditStatus, setAuditStatus] = useState<AuditVerificationResult | null>(null);
  const [selectedPrId, setSelectedPrId] = useState<string | null>("PR-418");
  const [archFocus, setArchFocus] = useState<{ type: "spec" | "pr"; id: string } | null>({
    type: "pr",
    id: "PR-418",
  });
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [toast, setToast] = useState<{ message: string; isError?: boolean } | null>(null);

  const showToast = useCallback((message: string, isError = false) => {
    setToast({ message, isError });
    window.setTimeout(() => {
      setToast((current) => (current?.message === message ? null : current));
    }, 3600);
  }, []);

  const refreshAll = useCallback(
    async (focusOverride?: { specId?: string; prId?: string }) => {
      try {
        const [h, s, t, a, v] = await Promise.all([
          intentApi.getHealth(),
          intentApi.getState(),
          intentApi.getTelemetry(),
          intentApi.getAudit(),
          intentApi.verifyAudit(),
        ]);
        const targetFocus =
          focusOverride ??
          (archFocus?.type === "spec"
            ? { specId: archFocus.id }
            : archFocus?.type === "pr"
              ? { prId: archFocus.id }
              : { prId: s.prs[0]?.id });
        const g = await intentApi.getArchitecture(targetFocus);
        setHealth(h);
        setState(s);
        setTelemetry(t);
        setAuditEntries(a);
        setAuditStatus(v);
        setGraph(g);
        setLoadError(null);
      } catch (err) {
        setLoadError(err instanceof Error ? err.message : "Failed to reach IntentOS API");
      } finally {
        setLoading(false);
      }
    },
    [archFocus]
  );

  useEffect(() => {
    void refreshAll({ prId: "PR-418" });
  }, []);

  const runAction = async (fn: () => Promise<string>, focusOverride?: { specId?: string; prId?: string }) => {
    setBusy(true);
    try {
      const message = await fn();
      await refreshAll(focusOverride);
      showToast(message);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Operation failed", true);
    } finally {
      setBusy(false);
    }
  };

  const handleCreateSpec = async (payload: Parameters<typeof intentApi.createSpec>[0]) => {
    await runAction(async () => {
      const created = await intentApi.createSpec(payload);
      return `Compiled ${created.id} with ${created.invariants.length} executable invariant(s).`;
    });
  };

  const handleUpdateSpecStatus = async (id: string, status: ExecutableSpec["status"]) => {
    await runAction(async () => {
      await intentApi.patchSpec(id, { status });
      return `Updated ${id} status to ${status}.`;
    });
  };

  const handleDecomposeSpec = async (specId: string) => {
    await runAction(async () => {
      const run = await intentApi.decomposeSpec(specId);
      setActiveTab("agents");
      return `Planned ${run.id} (${run.subtasks.length} parallel agent subtasks) for ${specId}.`;
    });
  };

  const handleExecuteRun = async (runId: string) => {
    await runAction(async () => {
      const res = await intentApi.executeRun(runId);
      setSelectedPrId(res.draftPr.id);
      return `Executed ${res.run.id} and opened draft ${res.draftPr.id}.`;
    });
  };

  const handleVerifyPr = async (prId: string) => {
    await runAction(
      async () => {
        const res = await intentApi.verifyPr(prId);
        return res.report.overallStatus === "pass"
          ? `${prId} passed Behavioral Gate (${res.report.passedInvariants} invariants green).`
          : `${prId} blocked: caught ${res.report.failedInvariants} behavioral/FinOps failure(s).`;
      },
      { prId }
    );
  };

  const handleApplyFix = async (prId: string) => {
    await runAction(
      async () => {
        const res = await intentApi.applyFixPr(prId);
        return `Applied verified fix to ${prId}. Gate is now ${res.report.overallStatus.toUpperCase()}.`;
      },
      { prId }
    );
  };

  const handleMergePr = async (prId: string) => {
    await runAction(
      async () => {
        await intentApi.mergePr(prId);
        return `Merged ${prId} and auto-synced service architecture documentation.`;
      },
      { prId }
    );
  };

  const handleIngestIncident = async (payload: {
    title: string;
    severity: ProductionIncident["severity"];
    serviceId: string;
    errorClass: string;
    message: string;
    samplePayload: Record<string, unknown>;
    latencyMs: number;
    impactedRequests: number;
  }) => {
    await runAction(async () => {
      const created = await intentApi.ingestIncident(payload);
      return `Ingested ${created.id} and correlated to ${created.correlatedPrId ?? "rule"} (${created.correlationConfidence ?? 0}%).`;
    });
  };

  const handleSelfHeal = async (incidentId: string) => {
    await runAction(async () => {
      const res = await intentApi.selfHealIncident(incidentId);
      setSelectedPrId(res.selfHealPr.id);
      return `Self-heal ${res.selfHealPr.id} opened and verified green for ${incidentId}.`;
    });
  };

  const handleInspectBlastRadius = (type: "spec" | "pr", id: string) => {
    setArchFocus({ type, id });
    setActiveTab("architecture");
    void intentApi
      .getArchitecture(type === "spec" ? { specId: id } : { prId: id })
      .then((g) => setGraph(g))
      .catch((err) => showToast(err instanceof Error ? err.message : "Failed to load graph", true));
  };

  const handleQueryGraph = async (params: { specId?: string; prId?: string }) => {
    if (params.specId) setArchFocus({ type: "spec", id: params.specId });
    else if (params.prId) setArchFocus({ type: "pr", id: params.prId });
    else setArchFocus(null);
    const g = await intentApi.getArchitecture(params);
    setGraph(g);
  };

  const handleVerifyAudit = async () => {
    const res = await intentApi.verifyAudit();
    setAuditStatus(res);
    showToast(
      res.valid
        ? `AuditChain integrity verified (${res.count} tamper-free entries).`
        : `AuditChain integrity broken at index ${res.brokenAtIndex ?? "?"}.`,
      !res.valid
    );
  };

  const handleExportAudit = async () => {
    const bundle = await intentApi.exportAudit();
    const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `intent-os-audit-${new Date().toISOString().slice(0, 10)}.json`;
    anchor.click();
    URL.revokeObjectURL(url);
    showToast(`Exported ${bundle.entries.length} signed AuditChain entries.`);
  };

  const openIncidentsCount =
    state?.incidents.filter((inc) => inc.status !== "healed").length ?? 0;
  const blockedPrCount =
    state?.prs.filter(
      (pr) => pr.status !== "merged" && pr.latestReport?.overallStatus === "fail"
    ).length ?? 0;
  const unverifiedPrCount =
    state?.prs.filter((pr) => pr.status !== "merged" && !pr.latestReport).length ?? 0;

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-mark">
            <Terminal size={18} />
          </div>
          <div>
            <div className="brand-title">IntentOS</div>
            <div className="brand-sub">Engineering OS</div>
          </div>
        </div>

        <div className="workspace-pill">
          <div className="workspace-pill-label">Active Workspace</div>
          <div className="workspace-pill-name">
            {state?.workspaceName ?? "PulseCart Commerce Platform"}
          </div>
          <div className="workspace-pill-env">
            <span className="pulse-dot" />
            {state?.environment ?? "staging-shadow-replay"}
          </div>
        </div>

        <div className="nav-section-label">Verification Loop</div>
        <nav className="nav-list">
          <button
            type="button"
            className={`nav-btn ${activeTab === "specs" ? "active" : ""}`}
            onClick={() => setActiveTab("specs")}
          >
            <FileCode2 size={16} />
            <span>Spec Studio</span>
            <span className="nav-badge">{state?.specs.length ?? 0}</span>
          </button>
          <button
            type="button"
            className={`nav-btn ${activeTab === "architecture" ? "active" : ""}`}
            onClick={() => setActiveTab("architecture")}
          >
            <Network size={16} />
            <span>Living Graph</span>
            <span className="nav-badge">{state?.services.length ?? 0}</span>
          </button>
          <button
            type="button"
            className={`nav-btn ${activeTab === "agents" ? "active" : ""}`}
            onClick={() => setActiveTab("agents")}
          >
            <Bot size={16} />
            <span>Agent DAG</span>
            <span className="nav-badge">{state?.runs.length ?? 0}</span>
          </button>
          <button
            type="button"
            className={`nav-btn ${activeTab === "gate" ? "active" : ""}`}
            onClick={() => setActiveTab("gate")}
          >
            <ShieldCheck size={16} />
            <span>Behavioral Gate</span>
            {blockedPrCount > 0 ? (
              <span className="nav-badge alert">{blockedPrCount} fail</span>
            ) : unverifiedPrCount > 0 ? (
              <span className="nav-badge warn">{unverifiedPrCount}</span>
            ) : (
              <span className="nav-badge">ok</span>
            )}
          </button>
        </nav>

        <div className="nav-section-label" style={{ marginTop: 12 }}>
          Operations & Governance
        </div>
        <nav className="nav-list">
          <button
            type="button"
            className={`nav-btn ${activeTab === "telemetry" ? "active" : ""}`}
            onClick={() => setActiveTab("telemetry")}
          >
            <BarChart3 size={16} />
            <span>Telemetry</span>
          </button>
          <button
            type="button"
            className={`nav-btn ${activeTab === "incidents" ? "active" : ""}`}
            onClick={() => setActiveTab("incidents")}
          >
            <Activity size={16} />
            <span>Self-Heal & Audit</span>
            {openIncidentsCount > 0 ? (
              <span className="nav-badge alert">{openIncidentsCount}</span>
            ) : (
              <span className="nav-badge">0</span>
            )}
          </button>
        </nav>

        <div className="sidebar-footer">
          <div className="status-mini">
            <span>AI Runtime</span>
            <span style={{ color: health?.aiMode === "live" ? "var(--accent-mint)" : "var(--accent-cyan)" }}>
              {health?.aiMode === "live" ? "LIVE" : "DETERMINISTIC"}
            </span>
          </div>
          <div className="status-mini">
            <span>AuditChain</span>
            <span style={{ color: auditStatus?.valid !== false ? "var(--accent-mint)" : "var(--accent-crimson)" }}>
              {auditStatus?.valid !== false ? `OK · ${auditStatus?.count ?? 0}` : "BROKEN"}
            </span>
          </div>
        </div>
      </aside>

      <main className="main-area">
        <header className="topbar">
          <div className="topbar-title-wrap">
            <h1>{TAB_META[activeTab].title}</h1>
            <div className="topbar-subtitle">{TAB_META[activeTab].subtitle}</div>
          </div>
          <div className="topbar-actions">
            <span className="badge mint">
              <span className="pulse-dot" />
              Gate Engine Active
            </span>
            <button
              type="button"
              className="btn btn-sm"
              disabled={busy}
              onClick={() => void refreshAll()}
            >
              <RefreshCw size={13} /> Refresh
            </button>
          </div>
        </header>

        <div className="content-wrap">
          {loadError ? (
            <div className="inline-banner crimson">
              <span>API Connection Error: {loadError}</span>
              <button type="button" className="btn btn-sm" onClick={() => void refreshAll()}>
                Retry
              </button>
            </div>
          ) : loading || !state ? (
            <div className="empty-state">Booting IntentOS telemetry cockpit...</div>
          ) : (
            <>
              <div className="kpi-strip">
                <div className="kpi-card">
                  <div className="kpi-label">Executable Specs</div>
                  <div className="kpi-value">{state.specs.length}</div>
                  <div className="kpi-delta">
                    {state.specs.reduce((sum, s) => sum + s.invariants.length, 0)} compiled invariants
                  </div>
                </div>
                <div className="kpi-card">
                  <div className="kpi-label">Gate Pass Rate</div>
                  <div className={`kpi-value ${(telemetry?.invariantPassRatePct ?? 100) >= 85 ? "mint" : "amber"}`}>
                    {telemetry?.invariantPassRatePct ?? 100}%
                  </div>
                  <div className="kpi-delta">
                    {blockedPrCount} blocked · {unverifiedPrCount} pending replay
                  </div>
                </div>
                <div className="kpi-card">
                  <div className="kpi-label">Prevented Savings</div>
                  <div className="kpi-value amber">
                    ${(telemetry?.preventedBugSavingsUsd ?? 0).toLocaleString()}
                  </div>
                  <div className="kpi-delta">
                    Cost/feature: ${(telemetry?.aiCostPerFeatureUsd ?? 0).toFixed(3)}
                  </div>
                </div>
                <div className="kpi-card">
                  <div className="kpi-label">Active Prod Incidents</div>
                  <div className={`kpi-value ${openIncidentsCount > 0 ? "crimson" : "mint"}`}>
                    {openIncidentsCount}
                  </div>
                  <div className="kpi-delta">
                    {telemetry?.healedIncidentCount ?? 0} auto-healed via PR
                  </div>
                </div>
              </div>

              {activeTab === "specs" && (
                <SpecStudio
                  specs={state.specs}
                  services={state.services}
                  busy={busy}
                  onCreateSpec={handleCreateSpec}
                  onUpdateSpecStatus={handleUpdateSpecStatus}
                  onDecompose={handleDecomposeSpec}
                  onInspectBlastRadius={(specId) => handleInspectBlastRadius("spec", specId)}
                />
              )}

              {activeTab === "architecture" && (
                <ArchitectureGraph
                  graph={graph}
                  specs={state.specs}
                  prs={state.prs}
                  initialFocus={archFocus}
                  onQueryFocus={handleQueryGraph}
                />
              )}

              {activeTab === "agents" && (
                <AgentCanvas
                  runs={state.runs}
                  specs={state.specs}
                  prs={state.prs}
                  busy={busy}
                  onDecompose={handleDecomposeSpec}
                  onExecuteRun={handleExecuteRun}
                  onOpenPrGate={(prId) => {
                    setSelectedPrId(prId);
                    setActiveTab("gate");
                  }}
                />
              )}

              {activeTab === "gate" && (
                <VerificationGate
                  prs={state.prs}
                  selectedPrId={selectedPrId}
                  busy={busy}
                  onSelectPr={(prId) => setSelectedPrId(prId)}
                  onVerify={handleVerifyPr}
                  onApplyFix={handleApplyFix}
                  onMerge={handleMergePr}
                  onInspectBlastRadius={(prId) => handleInspectBlastRadius("pr", prId)}
                />
              )}

              {activeTab === "telemetry" && (
                <TelemetryDashboard telemetry={telemetry} />
              )}

              {activeTab === "incidents" && (
                <IncidentHealer
                  incidents={state.incidents}
                  services={state.services}
                  auditEntries={auditEntries}
                  auditStatus={auditStatus}
                  busy={busy}
                  onIngestIncident={handleIngestIncident}
                  onSelfHeal={handleSelfHeal}
                  onOpenPrGate={(prId) => {
                    setSelectedPrId(prId);
                    setActiveTab("gate");
                  }}
                  onVerifyAudit={handleVerifyAudit}
                  onExportAudit={handleExportAudit}
                />
              )}
            </>
          )}
        </div>
      </main>

      {toast && (
        <div className={`toast ${toast.isError ? "error" : ""}`} role="status">
          <span className={`pulse-dot ${toast.isError ? "crimson" : ""}`} />
          <span>{toast.message}</span>
        </div>
      )}
    </div>
  );
}
