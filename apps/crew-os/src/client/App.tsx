import { useCallback, useEffect, useState } from "react";
import {
  Activity,
  BookOpen,
  DollarSign,
  Flame,
  History,
  KanbanSquare,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Users,
  Lock,
} from "lucide-react";
import type { AuditVerificationResult, SystemHealth } from "@hackathon/core";
import { crewApi } from "./api.js";
import { AgentDirectory } from "./components/AgentDirectory.js";
import { SopStudio } from "./components/SopStudio.js";
import { MissionWorkspace } from "./components/MissionWorkspace.js";
import { TrustGatePanel } from "./components/TrustGatePanel.js";
import { FinOpsLedger } from "./components/FinOpsLedger.js";
import { AuditVault } from "./components/AuditVault.js";
import type { CrewState, FinOpsSummary, TaintLabel } from "../shared/types.js";

type ModuleKey =
  | "missions"
  | "agents"
  | "sops"
  | "trust"
  | "finops"
  | "audit";

function taintPillClass(label: TaintLabel): string {
  if (label === "secret:env" || label === "tainted:external_email") return "tainted";
  if (label === "pii:customer") return "pii";
  return "";
}

export function App() {
  const [activeTab, setActiveTab] = useState<ModuleKey>("missions");
  const [state, setState] = useState<CrewState | null>(null);
  const [health, setHealth] = useState<SystemHealth | null>(null);
  const [finops, setFinops] = useState<FinOpsSummary | null>(null);
  const [verification, setVerification] = useState<AuditVerificationResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [toast, setToast] = useState<{ kind: "ok" | "error"; message: string } | null>(null);

  const showNotice = useCallback((message: string) => {
    setToast({ kind: "ok", message });
  }, []);

  const showError = useCallback((message: string) => {
    setToast({ kind: "error", message });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 5000);
    return () => window.clearTimeout(t);
  }, [toast]);

  const refreshAll = useCallback(
    async (notice?: string) => {
      try {
        const [nextState, nextHealth, nextFinops] = await Promise.all([
          crewApi.state(),
          crewApi.health(),
          crewApi.finops(),
        ]);
        setState(nextState);
        setHealth(nextHealth);
        setFinops(nextFinops);
        setLoadError(null);
        if (notice) showNotice(notice);
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Failed to connect to CrewOS API";
        setLoadError(msg);
        showError(msg);
      } finally {
        setLoading(false);
      }
    },
    [showNotice, showError]
  );

  useEffect(() => {
    void refreshAll();
  }, [refreshAll]);

  async function handleRunMission(id: string) {
    setBusyAction(`run-${id}`);
    try {
      const res = await crewApi.runMission(id);
      await refreshAll(
        `${res.mission.code} → ${res.mission.status.replace("_", " ")} (taints: ${res.session.taintLabels.join(", ")})`
      );
    } catch (err) {
      showError(err instanceof Error ? err.message : "Mission execution failed");
    } finally {
      setBusyAction(null);
    }
  }

  async function handleSimulateAttack() {
    setBusyAction("attack");
    try {
      const res = await crewApi.simulateAttack();
      await refreshAll(
        `Blocked prompt-injection exfiltration in ${res.mission.code} via CaMeL taint gate.`
      );
    } catch (err) {
      showError(err instanceof Error ? err.message : "Attack simulation failed");
    } finally {
      setBusyAction(null);
    }
  }

  async function handleSimulateRunaway() {
    setBusyAction("runaway");
    try {
      const res = await crewApi.simulateRunaway();
      setActiveTab("finops");
      await refreshAll(
        res.circuitBreaker
          ? res.circuitBreaker.message
          : `Circuit breaker halted runaway loop in ${res.mission.code}.`
      );
    } catch (err) {
      showError(err instanceof Error ? err.message : "Runaway simulation failed");
    } finally {
      setBusyAction(null);
    }
  }

  async function handleRollback(sessionId: string) {
    setBusyAction(`rbk-${sessionId}`);
    try {
      const record = await crewApi.rollbackSession(sessionId);
      setActiveTab("trust");
      await refreshAll(
        `Rolled back ${record.missionCode}: restored ${record.restoredCount} snapshot(s) (${record.diffs.length} field diff(s)).`
      );
    } catch (err) {
      showError(err instanceof Error ? err.message : "Rollback failed");
    } finally {
      setBusyAction(null);
    }
  }

  const pendingApprovals =
    state?.approvals.filter((a) => a.status === "pending").length ?? 0;
  const reversibleSessions =
    state?.sessions.filter((s) => s.canRollback) ?? [];
  const blockedTraceCount =
    state?.taintEvents.filter((t) => t.decision === "block").length ?? 0;
  const approvalTraceCount =
    state?.taintEvents.filter((t) => t.decision === "require_approval").length ?? 0;
  const allowTraceCount =
    state?.taintEvents.filter((t) => t.decision === "allow").length ?? 0;

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand-group">
          <div className="brand-mark" aria-hidden="true">
            CO
          </div>
          <div>
            <div className="brand-title">CrewOS</div>
            <div className="brand-sub">
              {state?.companyName ?? "Meridian Commerce"} · Hybrid Human + AI Control Plane
            </div>
          </div>
        </div>
        <div className="topbar-meta">
          <span className={`status-chip ${health?.auditIntegrity ? "verified" : "alert"}`}>
            <ShieldCheck size={12} />
            {health
              ? `Chain ${health.auditIntegrity ? "Verified" : "Broken"} · ${health.auditEntries}`
              : "Connecting..."}
          </span>
          <span className="status-chip">
            <Activity size={12} />
            {health?.aiMode ?? "deterministic-fallback"}
          </span>
          {pendingApprovals > 0 && (
            <button
              type="button"
              className="status-chip amber"
              style={{ cursor: "pointer" }}
              onClick={() => setActiveTab("trust")}
            >
              <Lock size={12} /> {pendingApprovals} Approval{pendingApprovals > 1 ? "s" : ""} Pending
            </button>
          )}
        </div>
      </header>

      {/* Differentiation Anchor: Persistent Session Rollback Time-Machine Bar */}
      <div className="timemachine-bar" role="region" aria-label="Session Rollback Time-Machine">
        <div className="tm-left">
          <span className="tm-label">
            <History size={13} /> Time-Machine Rollback
          </span>
          {reversibleSessions.length === 0 ? (
            <span className="mono" style={{ fontSize: 11, color: "#A7A297" }}>
              No committed write snapshots pending undo
            </span>
          ) : (
            reversibleSessions.slice(0, 3).map((ses) => (
              <span key={ses.id} className="tm-pill">
                <span>
                  {ses.missionCode} ({ses.snapshotCount} snap)
                </span>
                <button
                  type="button"
                  className="tm-btn"
                  disabled={busyAction !== null}
                  onClick={() => void handleRollback(ses.id)}
                >
                  <RotateCcw size={11} /> Undo
                </button>
              </span>
            ))
          )}
        </div>
        <div className="tm-actions">
          <button
            type="button"
            className="sim-btn attack"
            disabled={busyAction !== null}
            onClick={() => void handleSimulateAttack()}
          >
            <ShieldAlert size={12} /> Simulate Prompt-Injection
          </button>
          <button
            type="button"
            className="sim-btn runaway"
            disabled={busyAction !== null}
            onClick={() => void handleSimulateRunaway()}
          >
            <Flame size={12} /> Simulate Runaway Loop
          </button>
        </div>
      </div>

      <div className="workspace-grid">
        <nav className="sidebar" aria-label="CrewOS Modules">
          <div>
            <div className="nav-section-label">Control Plane</div>
            <div className="nav-list">
              <button
                type="button"
                className={`nav-item ${activeTab === "missions" ? "active" : ""}`}
                onClick={() => setActiveTab("missions")}
              >
                <span className="nav-item-left">
                  <KanbanSquare size={15} />
                  <span className="nav-item-label">Missions</span>
                </span>
                <span className="nav-badge">{state?.missions.length ?? 0}</span>
              </button>
              <button
                type="button"
                className={`nav-item ${activeTab === "trust" ? "active" : ""}`}
                onClick={() => setActiveTab("trust")}
              >
                <span className="nav-item-left">
                  <Lock size={15} />
                  <span className="nav-item-label">Trust Gate & Undo</span>
                </span>
                <span className={`nav-badge ${pendingApprovals > 0 ? "urgent" : ""}`}>
                  {pendingApprovals}
                </span>
              </button>
              <button
                type="button"
                className={`nav-item ${activeTab === "agents" ? "active" : ""}`}
                onClick={() => setActiveTab("agents")}
              >
                <span className="nav-item-left">
                  <Users size={15} />
                  <span className="nav-item-label">Agent HR / IAM</span>
                </span>
                <span className="nav-badge">{state?.agents.length ?? 0}</span>
              </button>
              <button
                type="button"
                className={`nav-item ${activeTab === "sops" ? "active" : ""}`}
                onClick={() => setActiveTab("sops")}
              >
                <span className="nav-item-left">
                  <BookOpen size={15} />
                  <span className="nav-item-label">SOP Studio</span>
                </span>
                <span className="nav-badge">{state?.sops.length ?? 0}</span>
              </button>
              <button
                type="button"
                className={`nav-item ${activeTab === "finops" ? "active" : ""}`}
                onClick={() => setActiveTab("finops")}
              >
                <span className="nav-item-left">
                  <DollarSign size={15} />
                  <span className="nav-item-label">FinOps & ROI</span>
                </span>
                <span
                  className={`nav-badge ${(finops?.circuitBreakerCount ?? 0) > 0 ? "crit" : ""}`}
                >
                  {finops ? `${finops.overallRoiMultiple.toFixed(1)}x` : "—"}
                </span>
              </button>
              <button
                type="button"
                className={`nav-item ${activeTab === "audit" ? "active" : ""}`}
                onClick={() => setActiveTab("audit")}
              >
                <span className="nav-item-left">
                  <ShieldCheck size={15} />
                  <span className="nav-item-label">Audit Vault</span>
                </span>
                <span className="nav-badge">{state?.auditEntries.length ?? 0}</span>
              </button>
            </div>
          </div>

          <div className="sidebar-footer">
            <div className="mono" style={{ fontSize: 10, textTransform: "uppercase", color: "var(--ink-muted)" }}>
              Policy Engine
            </div>
            <div>CaMeL deterministic taint tracking (&lt;5ms egress gate).</div>
            <div className="mono" style={{ fontSize: 10.5, color: "var(--ink-muted)" }}>
              ISO 42001 · EU AI Act Ready
            </div>
          </div>
        </nav>

        <main className="main-content">
          {loading ? (
            <div className="empty-state">Bootstrapping CrewOS control plane...</div>
          ) : loadError && !state ? (
            <div className="panel" style={{ borderColor: "var(--accent)", background: "var(--accent-soft)" }}>
              <h2 className="panel-title" style={{ color: "var(--accent-ink)" }}>
                API Connection Unavailable
              </h2>
              <p style={{ marginTop: 6 }}>{loadError}</p>
              <button
                type="button"
                className="btn btn-primary"
                style={{ marginTop: 10 }}
                onClick={() => void refreshAll()}
              >
                Retry Connection
              </button>
            </div>
          ) : state ? (
            <>
              {activeTab === "missions" && (
                <MissionWorkspace
                  missions={state.missions}
                  agents={state.agents}
                  onRunMission={handleRunMission}
                  onSimulateAttack={handleSimulateAttack}
                  onSimulateRunaway={handleSimulateRunaway}
                  onRefresh={refreshAll}
                  onError={showError}
                  busyAction={busyAction}
                />
              )}
              {activeTab === "agents" && (
                <AgentDirectory
                  agents={state.agents}
                  sops={state.sops}
                  onRefresh={refreshAll}
                  onError={showError}
                />
              )}
              {activeTab === "sops" && (
                <SopStudio
                  sops={state.sops}
                  agents={state.agents}
                  onRefresh={refreshAll}
                  onError={showError}
                />
              )}
              {activeTab === "trust" && (
                <TrustGatePanel
                  approvals={state.approvals}
                  sessions={state.sessions}
                  rollbacks={state.rollbacks}
                  records={state.records}
                  onRollback={handleRollback}
                  onRefresh={refreshAll}
                  onError={showError}
                  busyAction={busyAction}
                />
              )}
              {activeTab === "finops" && <FinOpsLedger finops={finops} />}
              {activeTab === "audit" && (
                <AuditVault
                  entries={state.auditEntries}
                  verification={verification}
                  onVerificationUpdate={setVerification}
                  onNotice={showNotice}
                  onError={showError}
                />
              )}
            </>
          ) : null}
        </main>

        {/* Differentiation Anchor: Persistent Live Taint-Flow Policy Trace Rail */}
        <aside className="trace-rail" aria-label="Live Taint-Flow Policy Trace Rail">
          <div className="rail-header">
            <span className="rail-title">
              <ShieldAlert size={14} color="#D94126" />
              Taint-Flow Trace Rail
            </span>
            <span className="tag verified">CaMeL Live</span>
          </div>

          <div className="rail-stats">
            <div className="rail-stat">
              <div className="rail-stat-val" style={{ color: "var(--accent)" }}>
                {blockedTraceCount}
              </div>
              <div className="rail-stat-lbl">Blocked</div>
            </div>
            <div className="rail-stat">
              <div className="rail-stat-val" style={{ color: "var(--amber)" }}>
                {approvalTraceCount}
              </div>
              <div className="rail-stat-lbl">Paused</div>
            </div>
            <div className="rail-stat">
              <div className="rail-stat-val" style={{ color: "var(--verified)" }}>
                {allowTraceCount}
              </div>
              <div className="rail-stat-lbl">Allowed</div>
            </div>
          </div>

          <div className="trace-list">
            {(state?.taintEvents ?? []).length === 0 ? (
              <div className="empty-state">No policy evaluations recorded yet.</div>
            ) : (
              (state?.taintEvents ?? []).slice(0, 18).map((ev) => (
                <div key={ev.id} className={`trace-card ${ev.decision}`}>
                  <div className="trace-top">
                    <span className="trace-tool">{ev.tool}</span>
                    <span className={`tag ${ev.decision}`}>
                      {ev.decision === "require_approval" ? "pause" : ev.decision}
                    </span>
                  </div>
                  <div className="tag-row">
                    {ev.accumulatedTaints.map((label) => (
                      <span key={`${ev.id}-${label}`} className={`tag ${taintPillClass(label)}`}>
                        {label}
                      </span>
                    ))}
                  </div>
                  <div className="trace-reason">{ev.reason}</div>
                  <div className="trace-meta">
                    <span>
                      {ev.missionCode} · {ev.ruleId}
                    </span>
                    <span>{ev.latencyMs.toFixed(2)}ms</span>
                  </div>
                </div>
              ))
            )}
          </div>
        </aside>
      </div>

      {toast && (
        <div
          className={`toast-banner ${toast.kind === "error" ? "error" : ""}`}
          role="status"
        >
          <span>{toast.message}</span>
          <button
            type="button"
            style={{
              border: "none",
              background: "transparent",
              color: "inherit",
              cursor: "pointer",
              fontFamily: "var(--font-mono)",
              fontSize: 11,
            }}
            onClick={() => setToast(null)}
          >
            [x]
          </button>
        </div>
      )}
    </div>
  );
}
