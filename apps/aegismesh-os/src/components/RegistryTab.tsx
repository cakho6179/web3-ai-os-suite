import { useState, type FormEvent } from "react";
import { Bot, UserPlus } from "lucide-react";
import type { AgentCard8004 } from "@hackathon/web3-core";
import type { RegisterAgentInput } from "../shared/types.js";
import { formatMicroUsdc, shortAddr, shortHex } from "../client/format.js";

interface RegistryTabProps {
  agents: AgentCard8004[];
  busy: boolean;
  onRegisterAgent: (input: RegisterAgentInput) => Promise<void>;
}

export function RegistryTab({ agents, busy, onRegisterAgent }: RegistryTabProps) {
  const [name, setName] = useState("");
  const [role, setRole] = useState("");
  const [tools, setTools] = useState("risk.read_oracle, evm.fork_simulate");
  const [rateUsdc, setRateUsdc] = useState("15");

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const mcpTools = tools
      .split(",")
      .map((t) => t.trim())
      .filter(Boolean);
    if (mcpTools.length === 0) return;

    const first = agents[0];
    await onRegisterAgent({
      name: name.trim(),
      role: role.trim(),
      operator: first?.operator ?? "0x90F79bf6EB2c4f870365E785982E1f101E93b906",
      principal: first?.principal ?? "0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266",
      endpoint: `https://mesh.aegismesh.local/agents/${encodeURIComponent(name.trim().toLowerCase().replace(/\s+/g, "-"))}/x402`,
      mcpTools,
      rateMicroUsdc: Math.max(1, Math.round((Number(rateUsdc) || 10) * 1_000_000)),
    });
    setName("");
    setRole("");
  };

  return (
    <div className="panel-grid">
      <div className="panel">
        <div className="panel-header">
          <div>
            <h2 className="panel-title">
              <Bot size={16} color="var(--cyan)" /> ERC-8004 Know-Your-Agent (KYA) Registry
            </h2>
            <p className="panel-subtitle">
              Verifiable agent identity cards bound to human principals, MCP tool manifests, and live escrow-backed reputation scores.
            </p>
          </div>
          <span className="badge badge-emerald">{agents.length} verified agents</span>
        </div>

        <div className="grid-2" style={{ display: "grid", gap: 12 }}>
          {agents.map((a) => {
            const totalTasks = a.completedTasks + a.failedTasks;
            const successPct = totalTasks > 0 ? Math.round((a.completedTasks / totalTasks) * 100) : 100;
            return (
              <div key={a.id} className="panel-raised stack" style={{ gap: 8 }}>
                <div className="row between">
                  <div>
                    <div style={{ fontFamily: "var(--font-display)", fontSize: "1rem", fontWeight: 700 }}>
                      {a.name}{" "}
                      <span className="mono muted" style={{ fontSize: "0.72rem" }}>
                        #{a.onChainId}
                      </span>
                    </div>
                    <div className="muted" style={{ fontSize: "0.76rem" }}>{a.role}</div>
                  </div>
                  <div style={{ textAlign: "right" }}>
                    <div className="mono" style={{ color: "var(--cyan)", fontSize: "1.15rem", fontWeight: 700 }}>
                      {a.reputationScore}
                    </div>
                    <div className="mono muted" style={{ fontSize: "0.64rem" }}>REP SCORE</div>
                  </div>
                </div>

                <div className="row">
                  <span className="badge badge-emerald">{a.completedTasks} passed</span>
                  <span className={`badge ${a.failedTasks > 0 ? "badge-crimson" : "badge-muted"}`}>
                    {a.failedTasks} slashed
                  </span>
                  <span className="badge badge-cyan">{successPct}% pass rate</span>
                  <span className="badge badge-muted">{formatMicroUsdc(a.rateMicroUsdc)}</span>
                </div>

                <div className="mono muted" style={{ fontSize: "0.69rem", lineHeight: 1.55 }}>
                  <div>Operator: {shortAddr(a.operator)} · Principal: {shortAddr(a.principal)}</div>
                  <div>KYA Hash: {shortHex(a.kyaHash)}</div>
                </div>

                <div className="row" style={{ gap: 6 }}>
                  {a.mcpTools.map((tool) => (
                    <span key={tool} className="badge badge-muted" style={{ textTransform: "none" }}>
                      {tool}
                    </span>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <div className="panel">
        <div className="panel-header">
          <div>
            <h3 className="panel-title">
              <UserPlus size={16} color="var(--emerald)" /> Register New ERC-8004 KYA Agent
            </h3>
            <p className="panel-subtitle">
              Computes deterministic keccak256 `kyaHash` binding operator, principal, and MCP tool manifest.
            </p>
          </div>
        </div>

        <form className="stack" onSubmit={handleSubmit}>
          <div className="field-grid">
            <div className="field">
              <label>Agent Name</label>
              <input
                className="input"
                required
                minLength={2}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="DeltaGuard Omega"
              />
            </div>
            <div className="field">
              <label>Role</label>
              <input
                className="input"
                required
                minLength={2}
                value={role}
                onChange={(e) => setRole(e.target.value)}
                placeholder="Hedge Slippage Guardian"
              />
            </div>
            <div className="field">
              <label>Rate (USDC / run)</label>
              <input
                className="input"
                type="number"
                min="0.01"
                step="0.01"
                value={rateUsdc}
                onChange={(e) => setRateUsdc(e.target.value)}
              />
            </div>
          </div>
          <div className="field">
            <label>MCP Tools (comma-separated)</label>
            <input
              className="input"
              required
              value={tools}
              onChange={(e) => setTools(e.target.value)}
            />
          </div>
          <div className="row">
            <button className="btn btn-emerald" type="submit" disabled={busy}>
              <UserPlus size={14} /> Mint KYA Identity Card
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
