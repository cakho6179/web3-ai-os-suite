import { useState } from "react";
import { Bot, CheckCircle2, Play, ShieldCheck, Wrench } from "lucide-react";
import type { AgentExecutionRun, ExecutableSpec, PullRequestRecord } from "../shared/types";

interface AgentCanvasProps {
  runs: AgentExecutionRun[];
  specs: ExecutableSpec[];
  prs: PullRequestRecord[];
  busy: boolean;
  onDecompose: (specId: string) => Promise<void>;
  onExecuteRun: (runId: string) => Promise<void>;
  onOpenPrGate: (prId: string) => void;
}

function renderDiffText(diff: string) {
  return diff.split("\n").map((line, i) => {
    const cls = line.startsWith("+") && !line.startsWith("+++")
      ? "diff-line-add"
      : line.startsWith("-") && !line.startsWith("---")
        ? "diff-line-rem"
        : line.startsWith("@@")
          ? "diff-line-hunk"
          : "";
    return (
      <div key={`${i}-${line.slice(0, 12)}`} className={cls}>
        {line || " "}
      </div>
    );
  });
}

export function AgentCanvas({
  runs,
  specs,
  prs,
  busy,
  onDecompose,
  onExecuteRun,
  onOpenPrGate,
}: AgentCanvasProps) {
  const [selectedRunId, setSelectedRunId] = useState<string>(runs[0]?.id ?? "");
  const [specToDecompose, setSpecToDecompose] = useState<string>(specs[0]?.id ?? "");
  const [activeTaskId, setActiveTaskId] = useState<string>("");

  const activeRun = runs.find((r) => r.id === selectedRunId) ?? runs[0];
  const activeTask =
    activeRun?.subtasks.find((t) => t.id === activeTaskId) ?? activeRun?.subtasks[0];
  const linkedPr = activeRun?.draftPrId
    ? prs.find((p) => p.id === activeRun.draftPrId)
    : undefined;

  const stages: Array<0 | 1 | 2> = [0, 1, 2];
  const stageLabels: Record<0 | 1 | 2, string> = {
    0: "Stage 0 · Parallel Roots",
    1: "Stage 1 · Integration",
    2: "Stage 2 · Security & Specs",
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <div className="panel" style={{ padding: "14px 18px" }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
          <div>
            <div style={{ fontWeight: 600, fontSize: 13.5 }}>
              Multi-Agent DAG Decomposition & Sandboxed Execution
            </div>
            <div style={{ fontSize: 12, color: "var(--text-muted)" }}>
              Backend, DB Migration, Frontend, and Security Verifier agents run in topological stages and open a draft PR automatically.
            </div>
          </div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
            <select
              className="select"
              style={{ width: 250, padding: "6px 10px", fontSize: 12 }}
              value={specToDecompose}
              onChange={(e) => setSpecToDecompose(e.target.value)}
            >
              {specs.map((spec) => (
                <option key={spec.id} value={spec.id}>
                  {spec.id} — {spec.title.slice(0, 34)}
                </option>
              ))}
            </select>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              disabled={busy || !specToDecompose}
              onClick={() => onDecompose(specToDecompose)}
            >
              <Bot size={14} /> Plan New DAG
            </button>
          </div>
        </div>
      </div>

      <div className="grid-split">
        <div className="panel">
          <div className="panel-header">
            <div>
              <h2 className="panel-title">Agent Execution Runs</h2>
              <p className="panel-subtitle">{runs.length} DAG run(s) tracked</p>
            </div>
          </div>
          <div className="item-list">
            {runs.map((run) => (
              <button
                type="button"
                key={run.id}
                className={`list-card ${activeRun?.id === run.id ? "selected" : ""}`}
                onClick={() => {
                  setSelectedRunId(run.id);
                  setActiveTaskId(run.subtasks[0]?.id ?? "");
                }}
              >
                <div className="list-card-top">
                  <span className="mono" style={{ fontSize: 11.5, color: "var(--accent-mint)" }}>
                    {run.id}
                  </span>
                  <span
                    className={`badge ${
                      run.status === "completed"
                        ? "mint"
                        : run.status === "planned"
                          ? "amber"
                          : "crimson"
                    }`}
                  >
                    {run.status}
                  </span>
                </div>
                <div className="list-card-title">{run.specId} DAG ({run.subtasks.length} agents)</div>
                <div className="list-card-meta">
                  <span>{run.totalTokens.toLocaleString()} tok</span>
                  <span>•</span>
                  <span>${run.totalCostUsd.toFixed(3)}</span>
                  {run.draftPrId && (
                    <>
                      <span>•</span>
                      <span style={{ color: "var(--accent-cyan)" }}>{run.draftPrId}</span>
                    </>
                  )}
                </div>
              </button>
            ))}
          </div>
        </div>

        <div className="panel">
          {!activeRun ? (
            <div className="empty-state">Plan a DAG from an Intent Spec to start execution.</div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 15 }}>
              <div className="panel-header" style={{ marginBottom: 0 }}>
                <div>
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <span className="mono" style={{ color: "var(--accent-mint)", fontSize: 12 }}>
                      {activeRun.id}
                    </span>
                    <span className="badge">{activeRun.specId}</span>
                    <span className={`badge ${activeRun.status === "completed" ? "mint" : "amber"}`}>
                      {activeRun.status}
                    </span>
                  </div>
                  <h2 className="panel-title" style={{ marginTop: 4 }}>{activeRun.summary}</h2>
                  <p className="panel-subtitle mono">
                    Tokens: {activeRun.totalTokens.toLocaleString()} · Cost: ${activeRun.totalCostUsd.toFixed(3)} · Duration: {activeRun.totalDurationMs}ms
                  </p>
                </div>
                <div style={{ display: "flex", gap: 8 }}>
                  {activeRun.status === "planned" && (
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      disabled={busy}
                      onClick={() => onExecuteRun(activeRun.id)}
                    >
                      <Play size={14} /> Execute Sandboxed Run
                    </button>
                  )}
                  {linkedPr && (
                    <button
                      type="button"
                      className="btn btn-amber btn-sm"
                      onClick={() => onOpenPrGate(linkedPr.id)}
                    >
                      <ShieldCheck size={14} /> Open {linkedPr.id} in Gate
                    </button>
                  )}
                </div>
              </div>

              <div className="dag-grid">
                {stages.map((stage) => {
                  const stageTasks = activeRun.subtasks.filter((t) => t.stage === stage);
                  return (
                    <div key={stage} className="dag-stage">
                      <div className="dag-stage-head">
                        <span>{stageLabels[stage]}</span>
                        <span>{stageTasks.length}</span>
                      </div>
                      {stageTasks.map((task) => (
                        <button
                          type="button"
                          key={task.id}
                          className={`agent-node ${task.status === "completed" ? "completed" : ""}`}
                          onClick={() => setActiveTaskId(task.id)}
                          style={{
                            textAlign: "left",
                            borderColor:
                              activeTask?.id === task.id
                                ? "var(--accent-mint)"
                                : undefined,
                          }}
                        >
                          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6, marginBottom: 4 }}>
                            <span className="badge cyan" style={{ fontSize: 10 }}>
                              {task.agent === "Security Verifier" ? <ShieldCheck size={10} /> : <Wrench size={10} />}
                              {task.agent}
                            </span>
                            {task.status === "completed" && (
                              <CheckCircle2 size={13} color="var(--accent-mint)" />
                            )}
                          </div>
                          <div style={{ fontWeight: 600, fontSize: 12.5 }}>{task.title}</div>
                          <div className="mono" style={{ fontSize: 10.5, color: "var(--text-muted)", marginTop: 6 }}>
                            {task.targetService} · {task.tokensUsed.toLocaleString()} tok · ${task.costUsd.toFixed(3)}
                          </div>
                        </button>
                      ))}
                    </div>
                  );
                })}
              </div>

              {activeTask && (
                <div className="grid-2">
                  <div className="inspector-card">
                    <div className="inspector-head" style={{ padding: "9px 12px" }}>
                      <span className="mono" style={{ fontSize: 11.5, color: "var(--accent-cyan)" }}>
                        Reasoning Trace · {activeTask.agent}
                      </span>
                      <span className="badge">{activeTask.durationMs}ms</span>
                    </div>
                    <div style={{ padding: 12, display: "flex", flexDirection: "column", gap: 7 }}>
                      {activeTask.reasoningTrace.length === 0 ? (
                        <div style={{ fontSize: 12.5, color: "var(--text-muted)" }}>
                          Queued — click &ldquo;Execute Sandboxed Run&rdquo; to generate traces and diffs.
                        </div>
                      ) : (
                        activeTask.reasoningTrace.map((line, i) => (
                          <div key={`${i}-${line.slice(0, 12)}`} style={{ fontSize: 12.5, color: "var(--text-secondary)", display: "flex", gap: 8 }}>
                            <span className="mono" style={{ color: "var(--accent-mint)" }}>0{i + 1}</span>
                            <span>{line}</span>
                          </div>
                        ))
                      )}
                      <div style={{ marginTop: 6, display: "flex", flexWrap: "wrap", gap: 5 }}>
                        {activeTask.targetFiles.map((file) => (
                          <span key={file} className="badge" style={{ fontSize: 10 }}>
                            {file}
                          </span>
                        ))}
                      </div>
                    </div>
                  </div>

                  <div className="inspector-card">
                    <div className="inspector-head" style={{ padding: "9px 12px" }}>
                      <span className="mono" style={{ fontSize: 11.5, color: "var(--accent-mint)" }}>
                        Generated Code Diff
                      </span>
                      <span className="badge">{activeTask.targetService}</span>
                    </div>
                    <div style={{ padding: 12 }}>
                      {activeTask.diffSnippet ? (
                        <pre className="code-well" style={{ fontSize: 11.2, maxHeight: 210 }}>
                          {renderDiffText(activeTask.diffSnippet)}
                        </pre>
                      ) : (
                        <div style={{ fontSize: 12.5, color: "var(--text-muted)" }}>
                          No diff generated yet.
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
