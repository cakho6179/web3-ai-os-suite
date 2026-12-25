import { useState, type FormEvent } from "react";
import { Plus, ShieldOff, PauseCircle, PlayCircle, KeyRound } from "lucide-react";
import { crewApi } from "../api.js";
import type {
  Department,
  DigitalAgent,
  SopDocument,
  TrustTier,
} from "../../shared/types.js";

interface AgentDirectoryProps {
  agents: DigitalAgent[];
  sops: SopDocument[];
  onRefresh: (notice?: string) => Promise<void>;
  onError: (msg: string) => void;
}

const DEPARTMENTS: Department[] = [
  "Support",
  "Revenue Ops",
  "Finance",
  "Engineering",
  "Procurement",
];

const TRUST_TIERS: Array<{ value: TrustTier; label: string }> = [
  { value: "T1_supervised", label: "T1 Supervised" },
  { value: "T2_guarded", label: "T2 Guarded" },
  { value: "T3_autonomous", label: "T3 Autonomous" },
];

export function AgentDirectory({
  agents,
  sops,
  onRefresh,
  onError,
}: AgentDirectoryProps) {
  const [showForm, setShowForm] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [role, setRole] = useState("");
  const [department, setDepartment] = useState<Department>("Support");
  const [humanManager, setHumanManager] = useState("Elena Voss");
  const [trustTier, setTrustTier] = useState<TrustTier>("T1_supervised");
  const [mcpToolsRaw, setMcpToolsRaw] = useState("crm.read, email.read");
  const [ttl, setTtl] = useState(30);
  const [budget, setBudget] = useState(30);
  const [maxSteps, setMaxSteps] = useState(12);

  async function handleOnboard(e: FormEvent) {
    e.preventDefault();
    const mcpTools = mcpToolsRaw
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    if (mcpTools.length === 0) {
      onError("Provide at least one scoped MCP tool.");
      return;
    }
    setBusyId("create");
    try {
      await crewApi.createAgent({
        name: name.trim(),
        role: role.trim(),
        department,
        humanManager: humanManager.trim(),
        trustTier,
        mcpTools,
        credentialTtlMinutes: Number(ttl),
        dailyBudgetUsd: Number(budget),
        maxStepsPerMission: Number(maxSteps),
      });
      setName("");
      setRole("");
      setShowForm(false);
      await onRefresh(`Onboarded digital teammate with ${ttl}m ephemeral credential.`);
    } catch (err) {
      onError(err instanceof Error ? err.message : "Failed to onboard agent");
    } finally {
      setBusyId(null);
    }
  }

  async function handleToggleSuspend(agent: DigitalAgent) {
    setBusyId(agent.id);
    const nextStatus = agent.status === "active" ? "suspended" : "active";
    try {
      await crewApi.patchAgent(agent.id, { status: nextStatus });
      await onRefresh(
        `${agent.name} ${nextStatus === "active" ? "reactivated with fresh TTL" : "suspended and credential paused"}.`
      );
    } catch (err) {
      onError(err instanceof Error ? err.message : "Failed to update agent");
    } finally {
      setBusyId(null);
    }
  }

  async function handleOffboard(agent: DigitalAgent) {
    setBusyId(agent.id);
    try {
      await crewApi.offboardAgent(agent.id);
      await onRefresh(
        `Offboarded ${agent.name}: credentials revoked and MCP tools cleared.`
      );
    } catch (err) {
      onError(err instanceof Error ? err.message : "Failed to offboard agent");
    } finally {
      setBusyId(null);
    }
  }

  const activeCount = agents.filter((a) => a.status === "active").length;
  const totalBudget = agents.reduce((acc, a) => acc + a.dailyBudgetUsd, 0);
  const activeCreds = agents.filter((a) => a.credentialActive).length;

  return (
    <section>
      <div className="page-header">
        <div>
          <div className="page-eyebrow">Module 01 · NHI IAM</div>
          <h1 className="page-title">Agent HR & Identity Directory</h1>
          <p className="page-desc">
            Every digital teammate carries a named human manager, least-privilege MCP tool
            scopes, ephemeral credential TTL, and a hard daily USD spend cap.
          </p>
        </div>
        <button
          type="button"
          className="btn btn-primary"
          onClick={() => setShowForm((v) => !v)}
        >
          <Plus size={14} />
          {showForm ? "Cancel" : "Onboard Digital Teammate"}
        </button>
      </div>

      <div className="kpi-grid">
        <div className="kpi-card">
          <div className="kpi-label">Active Digital Staff</div>
          <div className="kpi-value">{activeCount}</div>
          <div className="kpi-sub">of {agents.length} total identities</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">Live Ephemeral Creds</div>
          <div className="kpi-value" style={{ color: "var(--verified)" }}>
            {activeCreds}
          </div>
          <div className="kpi-sub">short-lived scoped tokens</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">Total Daily Cap</div>
          <div className="kpi-value">${totalBudget.toFixed(0)}</div>
          <div className="kpi-sub">automated circuit-breaker limit</div>
        </div>
      </div>

      {showForm && (
        <form className="panel" onSubmit={handleOnboard}>
          <div className="panel-header">
            <h2 className="panel-title">Onboard New Digital Teammate</h2>
          </div>
          <div className="form-grid">
            <div className="field">
              <label htmlFor="agt-name">Agent Name</label>
              <input
                id="agt-name"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Compliance Evidence Reviewer"
              />
            </div>
            <div className="field">
              <label htmlFor="agt-role">Role Description</label>
              <input
                id="agt-role"
                required
                value={role}
                onChange={(e) => setRole(e.target.value)}
                placeholder="ISO 42001 artifact triage"
              />
            </div>
            <div className="field">
              <label htmlFor="agt-dept">Department</label>
              <select
                id="agt-dept"
                value={department}
                onChange={(e) => setDepartment(e.target.value as Department)}
              >
                {DEPARTMENTS.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="agt-mgr">Human Manager</label>
              <input
                id="agt-mgr"
                required
                value={humanManager}
                onChange={(e) => setHumanManager(e.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor="agt-tier">Trust Tier</label>
              <select
                id="agt-tier"
                value={trustTier}
                onChange={(e) => setTrustTier(e.target.value as TrustTier)}
              >
                {TRUST_TIERS.map((t) => (
                  <option key={t.value} value={t.value}>
                    {t.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="agt-ttl">Credential TTL (min)</label>
              <input
                id="agt-ttl"
                type="number"
                min={5}
                max={480}
                value={ttl}
                onChange={(e) => setTtl(Number(e.target.value))}
              />
            </div>
            <div className="field">
              <label htmlFor="agt-budget">Daily Budget (USD)</label>
              <input
                id="agt-budget"
                type="number"
                min={1}
                max={10000}
                value={budget}
                onChange={(e) => setBudget(Number(e.target.value))}
              />
            </div>
            <div className="field">
              <label htmlFor="agt-steps">Max Steps / Mission</label>
              <input
                id="agt-steps"
                type="number"
                min={1}
                max={100}
                value={maxSteps}
                onChange={(e) => setMaxSteps(Number(e.target.value))}
              />
            </div>
          </div>
          <div className="field" style={{ marginTop: 12 }}>
            <label htmlFor="agt-tools">Scoped MCP Tools (comma-separated)</label>
            <input
              id="agt-tools"
              value={mcpToolsRaw}
              onChange={(e) => setMcpToolsRaw(e.target.value)}
              placeholder="crm.read, email.read, stripe.refund"
            />
          </div>
          <div style={{ marginTop: 14, display: "flex", gap: 8 }}>
            <button
              type="submit"
              className="btn btn-primary"
              disabled={busyId === "create"}
            >
              {busyId === "create" ? "Provisioning..." : "Issue NHI & Onboard"}
            </button>
          </div>
        </form>
      )}

      <div className="panel">
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Identity / Role</th>
                <th>Manager & Dept</th>
                <th>Status / Tier</th>
                <th>Scoped MCP Tools</th>
                <th>Cred TTL</th>
                <th>Daily Budget</th>
                <th>Lifecycle</th>
              </tr>
            </thead>
            <tbody>
              {agents.map((agent) => {
                const pct =
                  agent.dailyBudgetUsd > 0
                    ? Math.min(100, (agent.dailySpendUsd / agent.dailyBudgetUsd) * 100)
                    : 0;
                const boundSops = sops.filter((s) =>
                  agent.boundSopIds.includes(s.id)
                );
                return (
                  <tr key={agent.id}>
                    <td>
                      <div style={{ fontWeight: 600 }}>{agent.name}</div>
                      <div className="mono" style={{ fontSize: 11, color: "var(--ink-secondary)" }}>
                        {agent.handle}
                      </div>
                      <div style={{ fontSize: 11.5, color: "var(--ink-muted)", marginTop: 2 }}>
                        {agent.role}
                      </div>
                      {boundSops.length > 0 && (
                        <div className="tag-row" style={{ marginTop: 4 }}>
                          {boundSops.map((s) => (
                            <span key={s.id} className="tag">
                              {s.code}@v{s.currentVersion}
                            </span>
                          ))}
                        </div>
                      )}
                    </td>
                    <td>
                      <div>{agent.humanManager}</div>
                      <div className="mono" style={{ fontSize: 11, color: "var(--ink-muted)" }}>
                        {agent.department}
                      </div>
                    </td>
                    <td>
                      <div className="tag-row" style={{ marginBottom: 4 }}>
                        <span className={`tag ${agent.status}`}>{agent.status}</span>
                      </div>
                      <div className="mono" style={{ fontSize: 10.5, color: "var(--ink-secondary)" }}>
                        {agent.trustTier}
                      </div>
                    </td>
                    <td>
                      {agent.mcpTools.length === 0 ? (
                        <span className="mono" style={{ fontSize: 11, color: "var(--accent-ink)" }}>
                          revoked
                        </span>
                      ) : (
                        <div className="tag-row">
                          {agent.mcpTools.map((t) => (
                            <span key={t} className="tag">
                              {t}
                            </span>
                          ))}
                        </div>
                      )}
                    </td>
                    <td>
                      <div className="mono" style={{ fontSize: 11.5, display: "flex", alignItems: "center", gap: 4 }}>
                        <KeyRound size={12} />
                        {agent.credentialActive ? `${agent.credentialTtlMinutes}m active` : "revoked"}
                      </div>
                      {agent.credentialExpiresAt && (
                        <div className="mono" style={{ fontSize: 10, color: "var(--ink-muted)" }}>
                          exp {agent.credentialExpiresAt.slice(11, 16)}Z
                        </div>
                      )}
                    </td>
                    <td style={{ minWidth: 130 }}>
                      <div className="mono" style={{ fontSize: 11.5, marginBottom: 4 }}>
                        ${agent.dailySpendUsd.toFixed(2)} / ${agent.dailyBudgetUsd.toFixed(2)}
                      </div>
                      <div className="meter-track">
                        <div
                          className={`meter-fill ${pct >= 90 ? "danger" : pct >= 65 ? "warn" : ""}`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </td>
                    <td>
                      <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                        {agent.status !== "offboarded" && (
                          <button
                            type="button"
                            className="btn btn-sm"
                            disabled={busyId === agent.id}
                            onClick={() => void handleToggleSuspend(agent)}
                          >
                            {agent.status === "active" ? (
                              <>
                                <PauseCircle size={12} /> Suspend
                              </>
                            ) : (
                              <>
                                <PlayCircle size={12} /> Restore
                              </>
                            )}
                          </button>
                        )}
                        {agent.status !== "offboarded" && (
                          <button
                            type="button"
                            className="btn btn-sm btn-danger-outline"
                            disabled={busyId === agent.id}
                            onClick={() => void handleOffboard(agent)}
                          >
                            <ShieldOff size={12} /> Offboard
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}
