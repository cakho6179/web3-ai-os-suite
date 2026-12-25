import { useState, type FormEvent } from "react";
import { Play, Plus, ShieldAlert, Flame } from "lucide-react";
import { crewApi } from "../api.js";
import type {
  Department,
  DigitalAgent,
  Mission,
  MissionStatus,
} from "../../shared/types.js";

interface MissionWorkspaceProps {
  missions: Mission[];
  agents: DigitalAgent[];
  onRunMission: (id: string) => Promise<void>;
  onSimulateAttack: () => Promise<void>;
  onSimulateRunaway: () => Promise<void>;
  onRefresh: (notice?: string) => Promise<void>;
  onError: (msg: string) => void;
  busyAction: string | null;
}

const COLUMNS: Array<{ key: string; title: string; statuses: MissionStatus[] }> = [
  { key: "active", title: "Queued / Running", statuses: ["queued", "running"] },
  {
    key: "review",
    title: "Awaiting Approval / Blocked",
    statuses: ["awaiting_approval", "blocked"],
  },
  {
    key: "done",
    title: "Completed / Rolled Back",
    statuses: ["completed", "rolled_back"],
  },
];

const DEPARTMENTS: Department[] = [
  "Support",
  "Revenue Ops",
  "Finance",
  "Engineering",
  "Procurement",
];

export function MissionWorkspace({
  missions,
  agents,
  onRunMission,
  onSimulateAttack,
  onSimulateRunaway,
  onRefresh,
  onError,
  busyAction,
}: MissionWorkspaceProps) {
  const [showNew, setShowNew] = useState(false);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [department, setDepartment] = useState<Department>("Engineering");
  const [agentId, setAgentId] = useState(agents[0]?.id ?? "");
  const [ownerHuman, setOwnerHuman] = useState("Tomasz Nowak");
  const [tool, setTool] = useState("ci.read");
  const [humanHours, setHumanHours] = useState(2);

  const awaiting = missions.filter((m) => m.status === "awaiting_approval").length;
  const blocked = missions.filter((m) => m.status === "blocked").length;
  const completed = missions.filter((m) => m.status === "completed").length;

  async function handleCreateMission(e: FormEvent) {
    e.preventDefault();
    try {
      const created = await crewApi.createMission({
        title: title.trim(),
        description: description.trim(),
        department,
        agentId: agentId || agents[0]?.id || "",
        ownerHuman: ownerHuman.trim(),
        priority: "normal",
        estimatedHumanHours: Number(humanHours),
        sopIds: [],
        tags: ["custom"],
        steps: [
          {
            label: `Execute ${tool} internal verification`,
            kind: "read",
            tool: tool.trim(),
            inputTaints: ["public"],
            outputTaints: ["public"],
            estimatedCostUsd: 0.95,
            targetSummary: "workspace/internal",
          },
        ],
      });
      setTitle("");
      setDescription("");
      setShowNew(false);
      await onRefresh(`Created mission ${created.code} in queue.`);
    } catch (err) {
      onError(err instanceof Error ? err.message : "Failed to create mission");
    }
  }

  return (
    <section>
      <div className="page-header">
        <div>
          <div className="page-eyebrow">Module 03 · Execution Plane</div>
          <h1 className="page-title">Multiplayer Mission Workspace</h1>
          <p className="page-desc">
            Dispatch hybrid human + AI missions through the deterministic CaMeL taint gate,
            FinOps circuit breaker, and pre-state snapshot capture pipeline.
          </p>
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <button
            type="button"
            className="btn btn-accent"
            disabled={busyAction !== null}
            onClick={() => void onSimulateAttack()}
          >
            <ShieldAlert size={14} /> Simulate Prompt-Injection Attack
          </button>
          <button
            type="button"
            className="btn"
            style={{
              borderColor: "var(--amber)",
              background: "var(--amber-soft)",
              color: "var(--amber)",
            }}
            disabled={busyAction !== null}
            onClick={() => void onSimulateRunaway()}
          >
            <Flame size={14} /> Simulate Runaway Cost Loop
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => setShowNew((v) => !v)}
          >
            <Plus size={14} /> New Mission
          </button>
        </div>
      </div>

      <div className="kpi-grid">
        <div className="kpi-card">
          <div className="kpi-label">Total Missions</div>
          <div className="kpi-value">{missions.length}</div>
          <div className="kpi-sub">across 5 departments</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">Awaiting Approval</div>
          <div className="kpi-value" style={{ color: "var(--amber)" }}>
            {awaiting}
          </div>
          <div className="kpi-sub">paused before write-path commit</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">Blocked by Policy</div>
          <div className="kpi-value" style={{ color: "var(--accent)" }}>
            {blocked}
          </div>
          <div className="kpi-sub">taint gate & circuit breakers</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">Completed Safely</div>
          <div className="kpi-value" style={{ color: "var(--verified)" }}>
            {completed}
          </div>
          <div className="kpi-sub">audited with chain hashes</div>
        </div>
      </div>

      {showNew && (
        <form className="panel" onSubmit={handleCreateMission}>
          <div className="panel-header">
            <h2 className="panel-title">Queue New Mission</h2>
          </div>
          <div className="form-grid">
            <div className="field">
              <label htmlFor="mis-title">Title</label>
              <input
                id="mis-title"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Audit Q1 canary telemetry"
              />
            </div>
            <div className="field">
              <label htmlFor="mis-dept">Department</label>
              <select
                id="mis-dept"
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
              <label htmlFor="mis-agent">Digital Teammate</label>
              <select
                id="mis-agent"
                value={agentId}
                onChange={(e) => setAgentId(e.target.value)}
              >
                {agents.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name} ({a.status})
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="mis-owner">Human Owner</label>
              <input
                id="mis-owner"
                required
                value={ownerHuman}
                onChange={(e) => setOwnerHuman(e.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor="mis-tool">Primary Tool</label>
              <input
                id="mis-tool"
                required
                value={tool}
                onChange={(e) => setTool(e.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor="mis-hours">Est. Human Hours Saved</label>
              <input
                id="mis-hours"
                type="number"
                step="0.5"
                min={0.5}
                value={humanHours}
                onChange={(e) => setHumanHours(Number(e.target.value))}
              />
            </div>
          </div>
          <div className="field" style={{ marginTop: 12 }}>
            <label htmlFor="mis-desc">Objective</label>
            <textarea
              id="mis-desc"
              rows={2}
              required
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </div>
          <button type="submit" className="btn btn-primary" style={{ marginTop: 12 }}>
            Add to Queue
          </button>
        </form>
      )}

      <div className="kanban-board">
        {COLUMNS.map((col) => {
          const items = missions.filter((m) => col.statuses.includes(m.status));
          return (
            <div key={col.key} className="kanban-col">
              <div className="kanban-col-head">
                <span>{col.title}</span>
                <span className="mono">{items.length}</span>
              </div>
              {items.length === 0 ? (
                <div className="empty-state">No missions in this lane.</div>
              ) : (
                items.map((mission) => {
                  const agent = agents.find((a) => a.id === mission.agentId);
                  const canRun =
                    mission.status === "queued" || mission.status === "running";
                  return (
                    <article
                      key={mission.id}
                      className={`mission-card ${mission.status}`}
                    >
                      <div
                        style={{
                          display: "flex",
                          justifyContent: "space-between",
                          alignItems: "center",
                          gap: 6,
                        }}
                      >
                        <span className="mission-code">{mission.code}</span>
                        <span className={`tag ${mission.status}`}>
                          {mission.status.replace("_", " ")}
                        </span>
                      </div>
                      <h3 className="mission-title">{mission.title}</h3>
                      <p className="mission-desc">{mission.description}</p>
                      <div className="tag-row">
                        <span className="tag">{mission.department}</span>
                        <span className="tag">{agent?.name ?? "Agent"}</span>
                      </div>
                      {mission.blockedReason && (
                        <div
                          style={{
                            fontSize: 11,
                            color: "var(--accent-ink)",
                            background: "var(--accent-soft)",
                            border: "1px solid rgba(217, 65, 38, 0.25)",
                            borderRadius: 3,
                            padding: "5px 7px",
                          }}
                        >
                          {mission.blockedReason}
                        </div>
                      )}
                      <div className="mission-foot">
                        <span>
                          ${mission.totalCostUsd.toFixed(2)} · {mission.steps.length} steps
                        </span>
                        {canRun ? (
                          <button
                            type="button"
                            className="btn btn-sm btn-primary"
                            disabled={busyAction !== null}
                            onClick={() => void onRunMission(mission.id)}
                          >
                            <Play size={11} /> Run
                          </button>
                        ) : (
                          <span>{mission.ownerHuman}</span>
                        )}
                      </div>
                    </article>
                  );
                })
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
