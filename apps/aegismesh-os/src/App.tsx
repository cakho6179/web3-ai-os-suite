import { useCallback, useEffect, useState } from "react";
import {
  Activity,
  Bot,
  Cpu,
  FileCode2,
  GitCompareArrows,
  Lock,
  Network,
  Shield,
  ShieldCheck,
  Wallet,
} from "lucide-react";
import { connectInjectedWallet, hasInjectedWallet, type ConnectedWallet } from "@hackathon/web3-core";
import type {
  AegisEvmStatusResponse,
  AegisMeshSnapshot,
  AiArchitectResponse,
  ContractsBundleResponse,
  CreateWorkflowInput,
  PatchPolicyInput,
  RegisterAgentInput,
  ReplayDiffResult,
  VerifierType,
  WorkflowRunMode,
  WorkflowRunRecord,
} from "./shared/types.js";
import { aegisApi, type ClientX402HandshakeResult } from "./client/api.js";
import { formatUsdc, shortAddr } from "./client/format.js";
import { DagStudioTab } from "./components/DagStudioTab.js";
import { PolicyFirewallTab } from "./components/PolicyFirewallTab.js";
import { EscrowTab } from "./components/EscrowTab.js";
import { ReplayLabTab } from "./components/ReplayLabTab.js";
import { RegistryTab } from "./components/RegistryTab.js";
import { VaultTab } from "./components/VaultTab.js";

type TabId = "dag" | "firewall" | "escrow" | "replay" | "registry" | "vault";

export default function App() {
  const [tab, setTab] = useState<TabId>("dag");
  const [snapshot, setSnapshot] = useState<AegisMeshSnapshot | null>(null);
  const [evmStatus, setEvmStatus] = useState<AegisEvmStatusResponse | null>(null);
  const [contractsBundle, setContractsBundle] = useState<ContractsBundleResponse | null>(null);
  const [activeRun, setActiveRun] = useState<WorkflowRunRecord | null>(null);
  const [replayResult, setReplayResult] = useState<ReplayDiffResult | null>(null);
  const [wallet, setWallet] = useState<ConnectedWallet | null>(null);
  const [sseState, setSseState] = useState<"connecting" | "live" | "offline">("connecting");
  const [lastSseEvent, setLastSseEvent] = useState<{ topic: string; summary: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<{ kind: "info" | "success" | "error"; text: string } | null>(null);

  const notify = useCallback((kind: "info" | "success" | "error", text: string) => {
    setToast({ kind, text });
    window.setTimeout(() => {
      setToast((prev) => (prev?.text === text ? null : prev));
    }, 4500);
  }, []);

  const refreshState = useCallback(async () => {
    const [data, evm] = await Promise.all([
      aegisApi.getState(),
      aegisApi.getEvmStatus().catch(() => null),
    ]);
    setSnapshot(data);
    if (evm) setEvmStatus(evm);
    setActiveRun((prev) => {
      if (!prev) return data.runs[0] ?? null;
      return data.runs.find((r) => r.id === prev.id) ?? data.runs[0] ?? null;
    });
  }, []);

  useEffect(() => {
    void (async () => {
      try {
        await refreshState();
      } catch (err) {
        notify("error", err instanceof Error ? err.message : "Failed to load AegisMesh state");
      }
    })();
  }, [refreshState, notify]);

  useEffect(() => {
    const source = new EventSource("/api/events");
    const handleEvent = (rawEvent: Event) => {
      const msg = rawEvent as MessageEvent<string>;
      try {
        const parsed = JSON.parse(msg.data) as { topic?: string; summary?: string };
        if (parsed.topic || parsed.summary) {
          setLastSseEvent({
            topic: parsed.topic ?? msg.type,
            summary: parsed.summary ?? "",
          });
        }
      } catch {
        // Ignore heartbeat or non-JSON frames
      }
    };

    source.onopen = () => setSseState("live");
    source.onerror = () => setSseState("offline");
    source.onmessage = handleEvent;

    const topics = [
      "workflow.created",
      "workflow.architected",
      "workflow.run",
      "evm.revert",
      "escrow.settled",
      "escrow.refunded",
      "x402.settled",
      "cross_os.authorized",
      "policy.updated",
      "session.revoked",
      "approval.decided",
      "agent.registered",
    ];
    for (const topic of topics) {
      source.addEventListener(topic, handleEvent);
    }

    return () => {
      for (const topic of topics) {
        source.removeEventListener(topic, handleEvent);
      }
      source.close();
    };
  }, []);

  const handleConnectWallet = async () => {
    if (!hasInjectedWallet()) {
      notify(
        "info",
        "No EIP-1193 wallet detected (MetaMask, Rabby, or Coinbase Wallet). Using sandbox signer."
      );
      return;
    }
    try {
      const connected = await connectInjectedWallet();
      setWallet(connected);
      notify("success", `Connected ${shortAddr(connected.address)} on chain ${connected.chainId}.`);
    } catch (err) {
      notify("error", err instanceof Error ? err.message : "Wallet connection cancelled");
    }
  };

  useEffect(() => {
    if (tab === "vault" && !contractsBundle) {
      void (async () => {
        try {
          const bundle = await aegisApi.getContracts();
          setContractsBundle(bundle);
        } catch (err) {
          notify("error", err instanceof Error ? err.message : "Failed to compile contracts");
        }
      })();
    }
  }, [tab, contractsBundle, notify]);

  const handleRunWorkflow = async (
    workflowId: string,
    mode: WorkflowRunMode,
    policyId: string,
    verifierType: VerifierType
  ) => {
    setBusy(true);
    try {
      const result = await aegisApi.runWorkflow(workflowId, { mode, policyId, verifierType });
      setActiveRun(result.run);
      await refreshState();
      notify(
        result.run.status === "VERIFIED_RELEASED" ? "success" : "info",
        result.run.summary
      );
    } catch (err) {
      notify("error", err instanceof Error ? err.message : "Workflow run failed");
    } finally {
      setBusy(false);
    }
  };

  const handleCreateWorkflow = async (input: CreateWorkflowInput) => {
    setBusy(true);
    try {
      const created = await aegisApi.createWorkflow(input);
      await refreshState();
      notify("success", `Deployed composable DAG "${created.name}" (${created.id})`);
    } catch (err) {
      notify("error", err instanceof Error ? err.message : "Failed to create workflow");
    } finally {
      setBusy(false);
    }
  };

  const handleAiArchitect = async (
    prompt: string,
    policyId?: string
  ): Promise<AiArchitectResponse | null> => {
    setBusy(true);
    try {
      const res = await aegisApi.aiArchitectWorkflow(prompt, policyId);
      await refreshState();
      notify(
        "success",
        `AI Architect (${res.provider}/${res.aiMode}) deployed "${res.workflow.name}".`
      );
      return res;
    } catch (err) {
      notify("error", err instanceof Error ? err.message : "AI workflow architect failed");
      return null;
    } finally {
      setBusy(false);
    }
  };

  const handleX402Handshake = async (agentId: string): Promise<ClientX402HandshakeResult | null> => {
    setBusy(true);
    try {
      const res = await aegisApi.runX402ResourceHandshake(agentId);
      await refreshState();
      notify(
        "success",
        `HTTP ${res.challengeStatus} -> ${res.settlementStatus} settled ${formatUsdc(res.escrow.amountUsdc)} on EVM (${res.evmReceipts.length} txs).`
      );
      return res;
    } catch (err) {
      notify("error", err instanceof Error ? err.message : "x402 handshake failed");
      return null;
    } finally {
      setBusy(false);
    }
  };

  const handlePatchPolicy = async (policyId: string, patch: PatchPolicyInput) => {
    setBusy(true);
    try {
      const updated = await aegisApi.patchPolicy(policyId, patch);
      await refreshState();
      notify("success", `Updated ERC-7579 policy "${updated.name}"`);
    } catch (err) {
      notify("error", err instanceof Error ? err.message : "Policy update failed");
    } finally {
      setBusy(false);
    }
  };

  const handleRevokeSession = async (sessionId: string) => {
    setBusy(true);
    try {
      await aegisApi.revokeSession(sessionId);
      await refreshState();
      notify("success", `Kill Switch revoked session ${sessionId} & paused attached policy.`);
    } catch (err) {
      notify("error", err instanceof Error ? err.message : "Session revoke failed");
    } finally {
      setBusy(false);
    }
  };

  const handleDecideApproval = async (approvalId: string, decision: "approve" | "reject") => {
    setBusy(true);
    try {
      const res = await aegisApi.decideApproval(approvalId, decision);
      await refreshState();
      notify(
        "success",
        `Approval ${approvalId} ${decision}d with EIP-712 signature (${res.receipt.payloadHash.slice(0, 12)}…).`
      );
    } catch (err) {
      notify("error", err instanceof Error ? err.message : "Approval decision failed");
    } finally {
      setBusy(false);
    }
  };

  const handleReplay = async (runId: string, targetPolicyId: string) => {
    setBusy(true);
    try {
      const diff = await aegisApi.replayPolicy(runId, targetPolicyId);
      setReplayResult(diff);
      await refreshState();
      notify("success", `Replayed ${runId}: ${diff.changedStepCount} step verdict(s) changed.`);
    } catch (err) {
      notify("error", err instanceof Error ? err.message : "Policy replay failed");
    } finally {
      setBusy(false);
    }
  };

  const handleRegisterAgent = async (input: RegisterAgentInput) => {
    setBusy(true);
    try {
      const card = await aegisApi.registerAgent(input);
      await refreshState();
      notify("success", `Registered ERC-8004 agent "${card.name}" (#${card.onChainId}).`);
    } catch (err) {
      notify("error", err instanceof Error ? err.message : "Agent registration failed");
    } finally {
      setBusy(false);
    }
  };

  const handleVerifyAudit = async () => {
    try {
      const res = await aegisApi.getAudit(100);
      await refreshState();
      notify(
        res.verification.valid ? "success" : "error",
        res.verification.valid
          ? `AuditChain SHA-256 verified across ${res.verification.count} entries.`
          : `AuditChain integrity broken at index ${res.verification.brokenAtIndex}.`
      );
    } catch (err) {
      notify("error", err instanceof Error ? err.message : "Verification failed");
    }
  };

  const handleExportAudit = async () => {
    try {
      const bundle = await aegisApi.exportAudit();
      const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `aegismesh-audit-${Date.now()}.json`;
      a.click();
      URL.revokeObjectURL(url);
      notify("success", `Exported ${bundle.entries.length} hash-chained audit entries.`);
    } catch (err) {
      notify("error", err instanceof Error ? err.message : "Export failed");
    }
  };

  const metrics = snapshot?.metrics;

  return (
    <div className="app-shell">
      <header className="command-header">
        <div className="brand-block">
          <div className="brand-emblem">
            <Shield size={22} />
          </div>
          <div>
            <h1 className="brand-title">AegisMesh OS</h1>
            <p className="brand-subtitle">
              ERC-7579/7715 Policy Firewall · x402 Conditional Escrow · ERC-8004 KYA · Pre-Flight Replay
            </p>
          </div>
        </div>

        <div className="header-status">
          <span
            className={`badge ${
              sseState === "live"
                ? "badge-emerald"
                : sseState === "connecting"
                ? "badge-amber"
                : "badge-crimson"
            }`}
            title={lastSseEvent ? `${lastSseEvent.topic}: ${lastSseEvent.summary}` : "SSE /api/events"}
          >
            <span className={`sse-dot ${sseState === "live" ? "live" : ""}`} />
            <Activity size={11} />
            {sseState === "live" ? "SSE Live" : sseState === "connecting" ? "SSE Connecting" : "SSE Offline"}
          </span>
          <span className="badge badge-cyan">
            <span className="status-dot" /> Base Sepolia (84532)
          </span>
          <span className="badge badge-emerald">
            <ShieldCheck size={12} />{" "}
            {metrics?.auditIntegrity ? "AuditChain Verified" : "Checking…"}
          </span>
          <button
            type="button"
            className={`wallet-btn ${wallet ? "connected" : ""}`}
            onClick={handleConnectWallet}
          >
            <Wallet size={12} />
            {wallet
              ? `${shortAddr(wallet.address)} (${wallet.chainId})`
              : hasInjectedWallet()
              ? "Connect Wallet"
              : "Wallet (Sandbox)"}
          </button>
          <span className="badge badge-muted">API :4104</span>
        </div>
      </header>

      {evmStatus && (
        <section className="evm-strip" aria-label="Embedded EthereumJS Cancun EVM status">
          <div className="evm-strip-group">
            <span className="evm-kv">
              <Cpu size={12} color="var(--amber)" />
              <strong className="val-amber">{evmStatus.engine}</strong>
              <span>({evmStatus.hardfork})</span>
            </span>
            <span className="evm-kv">
              BLOCK <strong className="val-cyan">#{evmStatus.blockNumber}</strong>
            </span>
            <span className="evm-kv">
              TXS <strong>{evmStatus.txCount}</strong>
            </span>
            <span className="evm-kv">
              GAS <strong>{Number(evmStatus.totalGasUsed).toLocaleString()}</strong>
            </span>
            <span className="evm-kv">
              TREASURY{" "}
              <strong className="val-emerald">
                {formatUsdc(Number(evmStatus.principalUsdcBalance) / 1_000_000)}
              </strong>
            </span>
          </div>
          <div className="evm-strip-group">
            <span className="evm-kv" title={evmStatus.addresses.policyGuard}>
              GUARD <strong>{shortAddr(evmStatus.addresses.policyGuard)}</strong>
            </span>
            <span className="evm-kv" title={evmStatus.addresses.conditionalEscrow}>
              ESCROW <strong>{shortAddr(evmStatus.addresses.conditionalEscrow)}</strong>
            </span>
            <span className="evm-kv" title={evmStatus.addresses.agentRegistry}>
              REG <strong>{shortAddr(evmStatus.addresses.agentRegistry)}</strong>
            </span>
            {lastSseEvent && (
              <span className="badge badge-cyan" title={lastSseEvent.summary}>
                {lastSseEvent.topic}
              </span>
            )}
          </div>
        </section>
      )}

      {metrics && (
        <section className="metric-ribbon" aria-label="Live telemetry metrics">
          <div className="metric-cell accent-cyan">
            <div className="metric-label">Loss Prevented</div>
            <div className="metric-value" style={{ color: "var(--cyan)" }}>
              {formatUsdc(metrics.totalLossPreventedUsdc)}
            </div>
            <div className="metric-sub">{metrics.blockedAttackCount} attacks blocked · $0 actual loss</div>
          </div>
          <div className="metric-cell accent-emerald">
            <div className="metric-label">Escrowed Volume</div>
            <div className="metric-value">{formatUsdc(metrics.totalEscrowedUsdc)}</div>
            <div className="metric-sub">{metrics.verifiedReleasedCount} released · {metrics.refundedCount} refunded</div>
          </div>
          <div className="metric-cell accent-amber">
            <div className="metric-label">Pending Escalations</div>
            <div className="metric-value" style={{ color: metrics.pendingApprovalsCount > 0 ? "var(--amber)" : "var(--ink)" }}>
              {metrics.pendingApprovalsCount}
            </div>
            <div className="metric-sub">Guardian EIP-712 queue</div>
          </div>
          <div className="metric-cell accent-cyan">
            <div className="metric-label">Active Sessions</div>
            <div className="metric-value">{metrics.activeSessionsCount}</div>
            <div className="metric-sub">ERC-7715 delegated keys</div>
          </div>
          <div className="metric-cell accent-emerald">
            <div className="metric-label">Firewall Latency</div>
            <div className="metric-value">{metrics.avgFirewallLatencyMs.toFixed(2)} ms</div>
            <div className="metric-sub">Deterministic off-LLM guard</div>
          </div>
          <div className="metric-cell">
            <div className="metric-label">Audit Ledger</div>
            <div className="metric-value">{metrics.auditEntries}</div>
            <div className="metric-sub">SHA-256 hash-chained records</div>
          </div>
        </section>
      )}

      <nav className="tab-bar" role="tablist">
        <button className={`tab-btn ${tab === "dag" ? "active" : ""}`} onClick={() => setTab("dag")}>
          <Network size={14} /> DAG Studio & Live Run
          {snapshot && <span className="tab-count">{snapshot.workflows.length}</span>}
        </button>
        <button className={`tab-btn ${tab === "firewall" ? "active" : ""}`} onClick={() => setTab("firewall")}>
          <Shield size={14} /> ERC-7579 Policy Firewall
          {snapshot && <span className="tab-count">{snapshot.approvals.filter((a) => a.status === "pending").length}</span>}
        </button>
        <button className={`tab-btn ${tab === "escrow" ? "active" : ""}`} onClick={() => setTab("escrow")}>
          <Lock size={14} /> x402 Conditional Escrow
          {snapshot && <span className="tab-count">{snapshot.escrows.length}</span>}
        </button>
        <button className={`tab-btn ${tab === "replay" ? "active" : ""}`} onClick={() => setTab("replay")}>
          <GitCompareArrows size={14} /> Pre-Flight Sim & Replay Lab
        </button>
        <button className={`tab-btn ${tab === "registry" ? "active" : ""}`} onClick={() => setTab("registry")}>
          <Bot size={14} /> ERC-8004 KYA Registry
          {snapshot && <span className="tab-count">{snapshot.agents.length}</span>}
        </button>
        <button className={`tab-btn ${tab === "vault" ? "active" : ""}`} onClick={() => setTab("vault")}>
          <FileCode2 size={14} /> Solidity & Audit Vault
        </button>
      </nav>

      {!snapshot ? (
        <div className="panel" style={{ marginTop: 14 }}>
          <div className="mono muted">Hydrating AegisMesh OS ledger from :4104…</div>
        </div>
      ) : (
        <main>
          {tab === "dag" && (
            <DagStudioTab
              workflows={snapshot.workflows}
              policies={snapshot.policies}
              agents={snapshot.agents}
              runs={snapshot.runs}
              activeRun={activeRun}
              busy={busy}
              onRunWorkflow={handleRunWorkflow}
              onCreateWorkflow={handleCreateWorkflow}
              onAiArchitect={handleAiArchitect}
            />
          )}
          {tab === "firewall" && (
            <PolicyFirewallTab
              policies={snapshot.policies}
              sessions={snapshot.sessions}
              approvals={snapshot.approvals}
              busy={busy}
              onPatchPolicy={handlePatchPolicy}
              onRevokeSession={handleRevokeSession}
              onDecideApproval={handleDecideApproval}
            />
          )}
          {tab === "escrow" && (
            <EscrowTab
              escrows={snapshot.escrows}
              agents={snapshot.agents}
              busy={busy}
              onX402Handshake={handleX402Handshake}
            />
          )}
          {tab === "replay" && (
            <ReplayLabTab
              runs={snapshot.runs}
              policies={snapshot.policies}
              replayResult={replayResult}
              busy={busy}
              onReplay={handleReplay}
            />
          )}
          {tab === "registry" && (
            <RegistryTab
              agents={snapshot.agents}
              busy={busy}
              onRegisterAgent={handleRegisterAgent}
            />
          )}
          {tab === "vault" && (
            <VaultTab
              contractsBundle={contractsBundle}
              auditEntries={snapshot.recentAudit}
              auditVerification={snapshot.auditVerification}
              onVerifyAudit={handleVerifyAudit}
              onExportAudit={handleExportAudit}
            />
          )}
        </main>
      )}

      {toast && <div className={`toast ${toast.kind}`}>{toast.text}</div>}
    </div>
  );
}
