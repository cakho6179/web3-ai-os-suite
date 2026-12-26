import { useState, type FormEvent } from "react";
import { AlertTriangle, Play, Plus, ShieldAlert, ShieldCheck } from "lucide-react";
import type {
  ComposableWorkflow,
  CreateWorkflowInput,
  DagNode,
  VerifierType,
  WorkflowRunMode,
  WorkflowRunRecord,
} from "../shared/types.js";
import type { AgentCard8004, PolicyRule7579 } from "@hackathon/web3-core";
import { decisionBadgeClass, formatMicroUsdc, formatUsdc, shortAddr, shortHex } from "../client/format.js";
import { DagCanvas } from "./DagCanvas.js";

interface DagStudioTabProps {
  workflows: ComposableWorkflow[];
  policies: PolicyRule7579[];
  agents: AgentCard8004[];
  runs: WorkflowRunRecord[];
  activeRun: WorkflowRunRecord | null;
  busy: boolean;
  onRunWorkflow: (workflowId: string, mode: WorkflowRunMode, policyId: string, verifierType: VerifierType) => Promise<void>;
  onCreateWorkflow: (input: CreateWorkflowInput) => Promise<void>;
}

export function DagStudioTab({
  workflows,
  policies,
  agents,
  runs,
  activeRun,
  busy,
  onRunWorkflow,
  onCreateWorkflow,
}: DagStudioTabProps) {
  const [selectedWorkflowId, setSelectedWorkflowId] = useState<string>(workflows[0]?.id ?? "");
  const [selectedPolicyId, setSelectedPolicyId] = useState<string>(policies[0]?.id ?? "");
  const [verifierType, setVerifierType] = useState<VerifierType>(workflows[0]?.verifierType ?? "fork_sim_proof");
  const [selectedNode, setSelectedNode] = useState<DagNode | null>(null);
  const [showCreateForm, setShowCreateForm] = useState(false);

  // Create workflow form state
  const [wfName, setWfName] = useState("");
  const [wfDesc, setWfDesc] = useState("");
  const [wfCategory, setWfCategory] = useState("Custom DAG");
  const [wfBudget, setWfBudget] = useState("95");
  const [wfVerifier, setWfVerifier] = useState<VerifierType>("fork_sim_proof");
  const [wfSpec, setWfSpec] = useState("Deterministic schema + fork simulation proof");

  const workflow = workflows.find((w) => w.id === selectedWorkflowId) ?? workflows[0];
  const latestRunForWf =
    activeRun && workflow && activeRun.workflowId === workflow.id
      ? activeRun
      : runs.find((r) => workflow && r.workflowId === workflow.id) ?? activeRun;

  const handleSelectWf = (wf: ComposableWorkflow) => {
    setSelectedWorkflowId(wf.id);
    setVerifierType(wf.verifierType);
    setSelectedNode(null);
  };

  const handleCreateSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const agentA = agents[0];
    const agentB = agents[1] ?? agents[0];
    const agentV = agents[3] ?? agents[0];
    if (!agentA || !agentB || !agentV) return;
    const budget = Math.max(1, Number(wfBudget) || 50);
    const target = policies[0]?.allowedTargets[0] ?? "0x2626664c2603336E57B271c5C0b26F421741e481";

    await onCreateWorkflow({
      name: wfName.trim(),
      description: wfDesc.trim(),
      category: wfCategory.trim() || "Custom DAG",
      budgetUsdc: budget,
      verifierType: wfVerifier,
      deliverableSpec: wfSpec.trim(),
      splits: [
        { agentId: agentA.id, recipient: agentA.operator, bps: 4000, role: "Primary Agent" },
        { agentId: agentB.id, recipient: agentB.operator, bps: 4000, role: "Executor Agent" },
        { agentId: agentV.id, recipient: agentV.operator, bps: 2000, role: "Verifier Node" },
      ],
      nodes: [
        {
          id: "n-1",
          label: "MCP Data Fetch",
          kind: "mcp_tool",
          toolName: "dex.quote_depth",
          target,
          selector: "0x414bf389",
          amountUsdc: Number((budget * 0.2).toFixed(2)),
          slippageBps: 20,
          description: "Fetches verified input state.",
          position: { x: 40, y: 115 },
        },
        {
          id: "n-2",
          label: agentA.name,
          kind: "erc8004_agent",
          agentId: agentA.id,
          target,
          selector: "0x6e553f65",
          amountUsdc: Number((budget * 0.5).toFixed(2)),
          slippageBps: 25,
          description: "Runs autonomous synthesis inside ERC-7579 sandbox.",
          position: { x: 270, y: 115 },
        },
        {
          id: "n-3",
          label: "x402 Verify & Settle",
          kind: "onchain_action",
          agentId: agentV.id,
          target,
          selector: "0x7a0ed627",
          amountUsdc: budget,
          slippageBps: 25,
          description: "Verifies deliverable proof and settles exact micro-USDC splits.",
          position: { x: 500, y: 115 },
        },
      ],
      edges: [
        { id: "e-1", from: "n-1", to: "n-2", condition: "schema_ok" },
        { id: "e-2", from: "n-2", to: "n-3", condition: "proof_valid" },
      ],
    });
    setWfName("");
    setWfDesc("");
    setShowCreateForm(false);
  };

  if (!workflow) {
    return <div className="panel">No workflows loaded.</div>;
  }

  return (
    <div className="panel-grid">
      <div className="panel">
        <div className="panel-header">
          <div>
            <h2 className="panel-title">Composable Multi-Agent DAG Studio</h2>
            <p className="panel-subtitle">
              Select a workflow, attach an ERC-7579 policy firewall, and dispatch verified or adversarial runs.
            </p>
          </div>
          <button className="btn btn-cyan btn-sm" onClick={() => setShowCreateForm((v) => !v)}>
            <Plus size={14} /> {showCreateForm ? "Close Builder" : "Create Custom DAG"}
          </button>
        </div>

        {showCreateForm && (
          <form className="panel-raised stack" style={{ marginBottom: 14 }} onSubmit={handleCreateSubmit}>
            <div className="field-grid">
              <div className="field">
                <label>Workflow Name</label>
                <input
                  className="input"
                  required
                  minLength={3}
                  value={wfName}
                  onChange={(e) => setWfName(e.target.value)}
                  placeholder="Arbitrage Hedge DAG"
                />
              </div>
              <div className="field">
                <label>Category</label>
                <input
                  className="input"
                  value={wfCategory}
                  onChange={(e) => setWfCategory(e.target.value)}
                />
              </div>
              <div className="field">
                <label>Escrow Budget (USDC)</label>
                <input
                  className="input"
                  type="number"
                  min={1}
                  step="0.01"
                  value={wfBudget}
                  onChange={(e) => setWfBudget(e.target.value)}
                />
              </div>
              <div className="field">
                <label>Verifier Proof</label>
                <select
                  className="select"
                  value={wfVerifier}
                  onChange={(e) => setWfVerifier(e.target.value as VerifierType)}
                >
                  <option value="fork_sim_proof">fork_sim_proof</option>
                  <option value="schema_deterministic">schema_deterministic</option>
                  <option value="zktls_proof">zktls_proof</option>
                  <option value="optimistic_jury">optimistic_jury</option>
                </select>
              </div>
            </div>
            <div className="field-grid">
              <div className="field">
                <label>Description</label>
                <input
                  className="input"
                  required
                  minLength={5}
                  value={wfDesc}
                  onChange={(e) => setWfDesc(e.target.value)}
                  placeholder="Multi-agent quote, hedge, and conditional x402 settlement"
                />
              </div>
              <div className="field">
                <label>Deliverable Spec</label>
                <input
                  className="input"
                  value={wfSpec}
                  onChange={(e) => setWfSpec(e.target.value)}
                />
              </div>
            </div>
            <div className="row">
              <button className="btn btn-emerald" type="submit" disabled={busy}>
                Deploy DAG (10,000 bps split)
              </button>
              <span className="muted mono" style={{ fontSize: "0.7rem" }}>
                Auto-wires 40/40/20 split across first 2 agents + verifier.
              </span>
            </div>
          </form>
        )}

        <div className="workflow-pills">
          {workflows.map((wf) => (
            <button
              key={wf.id}
              className={`workflow-pill ${wf.id === workflow.id ? "active" : ""}`}
              onClick={() => handleSelectWf(wf)}
            >
              <div className="workflow-pill-name">{wf.name}</div>
              <div className="workflow-pill-meta">
                <span>{wf.nodes.length} nodes · {wf.verifierType}</span>
                <span style={{ color: "var(--cyan)" }}>{formatUsdc(wf.budgetUsdc)}</span>
              </div>
            </button>
          ))}
        </div>

        <div className="row between" style={{ marginBottom: 12 }}>
          <div className="row">
            <div className="field" style={{ minWidth: 210 }}>
              <label>Attached ERC-7579 Policy</label>
              <select
                className="select"
                value={selectedPolicyId}
                onChange={(e) => setSelectedPolicyId(e.target.value)}
              >
                {policies.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.active ? "ACTIVE" : "REVOKED"}) · cap ${p.maxPerTxUsdc}
                  </option>
                ))}
              </select>
            </div>
            <div className="field" style={{ minWidth: 190 }}>
              <label>Verifier Backend</label>
              <select
                className="select"
                value={verifierType}
                onChange={(e) => setVerifierType(e.target.value as VerifierType)}
              >
                <option value="fork_sim_proof">fork_sim_proof</option>
                <option value="schema_deterministic">schema_deterministic</option>
                <option value="zktls_proof">zktls_proof</option>
                <option value="optimistic_jury">optimistic_jury</option>
              </select>
            </div>
          </div>
          <div className="badge badge-cyan">
            Escrow Budget: {formatMicroUsdc(workflow.budgetMicroUsdc)}
          </div>
        </div>

        <div className="flagship-actions">
          <button
            className="btn btn-emerald"
            disabled={busy}
            onClick={() => onRunWorkflow(workflow.id, "normal", selectedPolicyId, verifierType)}
          >
            <Play size={14} /> Run Verified DAG
          </button>
          <button
            className="btn btn-amber"
            disabled={busy}
            onClick={() => onRunWorkflow(workflow.id, "rogue_subagent", selectedPolicyId, verifierType)}
          >
            <AlertTriangle size={14} /> Simulate Rogue Sub-Agent (Auto-Refund)
          </button>
          <button
            className="btn btn-crimson"
            disabled={busy}
            onClick={() => onRunWorkflow(workflow.id, "prompt_injection", selectedPolicyId, verifierType)}
          >
            <ShieldAlert size={14} /> Simulate Prompt-Injection Attack
          </button>
        </div>

        <DagCanvas
          workflow={workflow}
          traceSteps={latestRunForWf?.steps}
          selectedNodeId={selectedNode?.id ?? null}
          onSelectNode={setSelectedNode}
        />

        {selectedNode && (
          <div className="panel-raised" style={{ marginTop: 10 }}>
            <div className="row between">
              <strong className="mono" style={{ color: "var(--cyan)" }}>
                NODE: {selectedNode.label} ({selectedNode.kind})
              </strong>
              <span className="badge badge-muted">{selectedNode.selector ?? "no-selector"}</span>
            </div>
            <p className="muted" style={{ margin: "6px 0 0", fontSize: "0.78rem" }}>
              {selectedNode.description} · Amount: {formatUsdc(selectedNode.amountUsdc)} · Slippage:{" "}
              {selectedNode.slippageBps} bps · Target: {selectedNode.target ? shortAddr(selectedNode.target) : "n/a"}
            </p>
          </div>
        )}
      </div>

      {latestRunForWf && (
        <div className="grid-asym" style={{ display: "grid", gap: 14 }}>
          <div className="panel">
            <div className="panel-header">
              <div>
                <h3 className="panel-title">
                  <ShieldCheck size={16} color="var(--cyan)" /> Execution Trace: {latestRunForWf.id}
                </h3>
                <p className="panel-subtitle">{latestRunForWf.summary}</p>
              </div>
              <span className={`badge ${decisionBadgeClass(latestRunForWf.status)}`}>
                {latestRunForWf.status}
              </span>
            </div>

            <div className="trace-list">
              {latestRunForWf.steps.map((step) => (
                <div key={step.nodeId + step.stepIndex} className={`trace-item ${step.status}`}>
                  <div className="row between">
                    <div className="row">
                      <span className="mono muted" style={{ fontSize: "0.7rem" }}>
                        #{step.stepIndex + 1}
                      </span>
                      <strong style={{ fontSize: "0.84rem" }}>{step.nodeLabel}</strong>
                      <span className="badge badge-muted">{step.selector}</span>
                    </div>
                    <div className="row">
                      <span className={`badge ${decisionBadgeClass(step.policyDecision)}`}>
                        {step.policyDecision}
                      </span>
                      <span className="mono muted" style={{ fontSize: "0.7rem" }}>
                        {step.policyEval.latencyMs}ms
                      </span>
                    </div>
                  </div>
                  <div style={{ fontSize: "0.77rem", marginTop: 6, color: "#cfd8e6" }}>
                    {step.note}
                  </div>
                  <div className="mono muted" style={{ fontSize: "0.68rem", marginTop: 5 }}>
                    {step.functionLabel} · target {shortAddr(step.target)} · calldata{" "}
                    {shortHex(step.calldata)}
                  </div>
                  {step.untrustedInput && (
                    <pre className="code-box code-wrap" style={{ marginTop: 7, borderColor: "rgba(239,68,68,0.45)", color: "#fca5a5" }}>
                      {step.untrustedInput}
                    </pre>
                  )}
                </div>
              ))}
            </div>
          </div>

          <div className="panel stack">
            <div className="panel-header" style={{ marginBottom: 4 }}>
              <div>
                <h3 className="panel-title">Pre-Flight Balance Diff</h3>
                <p className="panel-subtitle">
                  Block #{latestRunForWf.preflight.simulatedBlockNumber.toLocaleString()} ·{" "}
                  {latestRunForWf.preflight.latencyMs}ms · gas{" "}
                  {latestRunForWf.preflight.gasEstimate.toLocaleString()}
                </p>
              </div>
              <span className={`badge ${latestRunForWf.preflight.passed ? "badge-emerald" : "badge-crimson"}`}>
                {latestRunForWf.preflight.passed ? "SAFE" : "REVERTED"}
              </span>
            </div>

            {latestRunForWf.preflight.blockReason && (
              <div className="panel-raised" style={{ borderColor: "rgba(239,68,68,0.5)", background: "rgba(239,68,68,0.08)" }}>
                <div className="mono" style={{ fontSize: "0.73rem", color: "#fecaca" }}>
                  {latestRunForWf.preflight.blockReason}
                </div>
              </div>
            )}

            <div className="table-wrap">
              <table className="ledger-table">
                <thead>
                  <tr>
                    <th>Account</th>
                    <th>Asset</th>
                    <th>Delta</th>
                  </tr>
                </thead>
                <tbody>
                  {latestRunForWf.preflight.balanceDiffs.map((diff, i) => (
                    <tr key={i}>
                      <td>
                        <div style={{ fontWeight: 600 }}>{diff.label}</div>
                        <div className="mono muted" style={{ fontSize: "0.68rem" }}>
                          {shortAddr(diff.account)}
                        </div>
                      </td>
                      <td className="mono">{diff.asset}</td>
                      <td
                        className="mono"
                        style={{
                          color:
                            diff.riskFlag === "critical"
                              ? "var(--crimson)"
                              : diff.riskFlag === "warning"
                              ? "var(--amber)"
                              : "var(--emerald)",
                        }}
                      >
                        {diff.delta >= 0 ? "+" : ""}
                        {diff.delta.toLocaleString()}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="panel-raised">
              <div className="metric-label">Reputation & Financial Outcome</div>
              <div className="row between" style={{ marginTop: 6 }}>
                <span className="mono" style={{ fontSize: "0.74rem" }}>
                  Actual Loss: <strong style={{ color: "var(--emerald)" }}>$0.00</strong>
                </span>
                <span className="mono" style={{ fontSize: "0.74rem" }}>
                  Loss Prevented:{" "}
                  <strong style={{ color: "var(--cyan)" }}>
                    {formatUsdc(latestRunForWf.lossPreventedUsdc)}
                  </strong>
                </span>
              </div>
              {latestRunForWf.reputationDeltas.length > 0 && (
                <div className="stack" style={{ marginTop: 8, gap: 4 }}>
                  {latestRunForWf.reputationDeltas.map((d) => (
                    <div key={d.agentId} className="row between mono" style={{ fontSize: "0.72rem" }}>
                      <span>{d.agentName}</span>
                      <span style={{ color: d.delta >= 0 ? "var(--emerald)" : "var(--crimson)" }}>
                        {d.previousScore} → {d.newScore} ({d.delta >= 0 ? "+" : ""}
                        {d.delta})
                      </span>
                    </div>
                  ))}
                </div>
              )}
              {latestRunForWf.escrowReceipt && (
                <div className="mono muted" style={{ fontSize: "0.68rem", marginTop: 8 }}>
                  EIP-712 Receipt ({latestRunForWf.escrowReceipt.primaryType}):{" "}
                  {shortHex(latestRunForWf.escrowReceipt.signature)}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
