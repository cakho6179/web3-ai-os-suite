import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  AlertCircle,
  Bot,
  Command,
  Cpu,
  FileCode2,
  GitCompareArrows,
  Lock,
  Network,
  RefreshCw,
  Shield,
  ShieldCheck,
  Wallet,
  X,
} from "lucide-react";
import { connectInjectedWallet, hasInjectedWallet, type ConnectedWallet } from "@hackathon/web3-core";
import type { EvmExecutionReceipt } from "@hackathon/web3-core";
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
import { computeMissionTour, type MissionStepId } from "./client/telemetry.js";
import { CommandPalette, type CommandAction } from "./components/CommandPalette.js";
import { DagStudioTab } from "./components/DagStudioTab.js";
import { EscrowTab } from "./components/EscrowTab.js";
import { EvmReceiptDrawer } from "./components/EvmReceiptDrawer.js";
import { MissionTourStrip } from "./components/MissionTourStrip.js";
import { PolicyFirewallTab } from "./components/PolicyFirewallTab.js";
import { RegistryTab } from "./components/RegistryTab.js";
import { ReplayLabTab } from "./components/ReplayLabTab.js";
import { VaultTab } from "./components/VaultTab.js";

type TabId = "dag" | "firewall" | "escrow" | "replay" | "registry" | "vault";

const TAB_ORDER: TabId[] = ["dag", "firewall", "escrow", "replay", "registry", "vault"];

const TAB_LABELS: Record<TabId, string> = {
  dag: "DAG Studio & Live Run",
  firewall: "ERC-7579 Policy Firewall",
  escrow: "x402 Conditional Escrow",
  replay: "Pre-Flight Sim & Replay Lab",
  registry: "ERC-8004 KYA Registry",
  vault: "Solidity & Audit Vault",
};

export default function App() {
  const [tab, setTab] = useState<TabId>("dag");
  const [snapshot, setSnapshot] = useState<AegisMeshSnapshot | null>(null);
  const [evmStatus, setEvmStatus] = useState<AegisEvmStatusResponse | null>(null);
  const [contractsBundle, setContractsBundle] = useState<ContractsBundleResponse | null>(null);
  const [activeRun, setActiveRun] = useState<WorkflowRunRecord | null>(null);
  const [replayResult, setReplayResult] = useState<ReplayDiffResult | null>(null);
  const [lastHandshake, setLastHandshake] = useState<ClientX402HandshakeResult | null>(null);
  const [wallet, setWallet] = useState<ConnectedWallet | null>(null);
  const [sseState, setSseState] = useState<"connecting" | "live" | "offline">("connecting");
  const [lastSseEvent, setLastSseEvent] = useState<{ topic: string; summary: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [inspectedReceipt, setInspectedReceipt] = useState<EvmExecutionReceipt | null>(null);
  const [aiFocusToken, setAiFocusToken] = useState(0);
  const [sessionCompletedMissions, setSessionCompletedMissions] = useState<Set<MissionStepId>>(
    () => new Set()
  );
  const [toast, setToast] = useState<{ kind: "info" | "success" | "error"; text: string } | null>(null);

  const requestSeqRef = useRef(0);
  const contractsSeqRef = useRef(0);
  const toastTimerRef = useRef<number | null>(null);

  const notify = useCallback((kind: "info" | "success" | "error", text: string) => {
    setToast({ kind, text });
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToast((prev) => (prev?.text === text ? null : prev));
      toastTimerRef.current = null;
    }, 4500);
  }, []);

  const markMissionComplete = useCallback((stepId: MissionStepId) => {
    setSessionCompletedMissions((prev) => {
      if (prev.has(stepId)) return prev;
      const next = new Set(prev);
      next.add(stepId);
      return next;
    });
  }, []);

  const refreshState = useCallback(async () => {
    const seq = ++requestSeqRef.current;
    try {
      const [data, evm] = await Promise.all([
        aegisApi.getState(),
        aegisApi.getEvmStatus().catch(() => null),
      ]);
      if (seq !== requestSeqRef.current) return;
      setSnapshot(data);
      if (evm) setEvmStatus(evm);
      setLoadError(null);
      setActiveRun((prev) => {
        if (!prev) return data.runs[0] ?? null;
        return data.runs.find((r) => r.id === prev.id) ?? data.runs[0] ?? null;
      });
    } catch (err) {
      if (seq !== requestSeqRef.current) return;
      const message = err instanceof Error ? err.message : "Failed to load AegisMesh state";
      setLoadError(message);
      throw err;
    }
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
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (tab !== "vault" || contractsBundle) return;
    const seq = ++contractsSeqRef.current;
    void (async () => {
      try {
        const bundle = await aegisApi.getContracts();
        if (seq !== contractsSeqRef.current) return;
        setContractsBundle(bundle);
      } catch (err) {
        if (seq !== contractsSeqRef.current) return;
        const msg = err instanceof Error ? err.message : "Failed to compile contracts";
        setLoadError(msg);
        notify("error", msg);
      }
    })();
  }, [tab, contractsBundle, notify]);

  // Global keyboard shortcuts: Ctrl+K / Cmd+K palette, 1-6 tab switch, Esc dismiss
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaletteOpen((open) => !open);
        return;
      }

      if (e.key === "Escape") {
        if (paletteOpen) {
          setPaletteOpen(false);
        } else if (inspectedReceipt) {
          setInspectedReceipt(null);
        }
        return;
      }

      if (e.ctrlKey || e.metaKey || e.altKey || paletteOpen) return;
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      if (tag === "input" || tag === "textarea" || tag === "select" || target?.isContentEditable) {
        return;
      }

      const idx = Number(e.key) - 1;
      if (idx >= 0 && idx < TAB_ORDER.length && e.key >= "1" && e.key <= "6") {
        setTab(TAB_ORDER[idx]!);
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [paletteOpen, inspectedReceipt]);

  const handleConnectWallet = useCallback(async () => {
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
  }, [notify]);

  const handleRunWorkflow = useCallback(
    async (
      workflowId: string,
      mode: WorkflowRunMode,
      policyId: string,
      verifierType: VerifierType
    ) => {
      setBusy(true);
      try {
        const result = await aegisApi.runWorkflow(workflowId, { mode, policyId, verifierType });
        setActiveRun(result.run);
        if (mode === "normal" && result.run.status === "VERIFIED_RELEASED") {
          markMissionComplete("verified_dag");
        } else if (mode === "rogue_subagent" && result.run.status === "REFUNDED") {
          markMissionComplete("rogue_refund");
        } else if (mode === "prompt_injection" && result.run.status === "BLOCKED_FIREWALL") {
          markMissionComplete("prompt_injection");
        }
        await refreshState();
        notify(
          result.run.status === "VERIFIED_RELEASED" ? "success" : "info",
          result.run.summary
        );
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Workflow run failed";
        setLoadError(msg);
        notify("error", msg);
      } finally {
        setBusy(false);
      }
    },
    [markMissionComplete, notify, refreshState]
  );

  const handleCreateWorkflow = useCallback(
    async (input: CreateWorkflowInput) => {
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
    },
    [notify, refreshState]
  );

  const handleAiArchitect = useCallback(
    async (prompt: string, policyId?: string): Promise<AiArchitectResponse | null> => {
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
    },
    [notify, refreshState]
  );

  const handleX402Handshake = useCallback(
    async (agentId: string): Promise<ClientX402HandshakeResult | null> => {
      setBusy(true);
      try {
        const res = await aegisApi.runX402ResourceHandshake(agentId);
        setLastHandshake(res);
        markMissionComplete("x402_handshake");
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
    },
    [markMissionComplete, notify, refreshState]
  );

  const handlePatchPolicy = useCallback(
    async (policyId: string, patch: PatchPolicyInput) => {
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
    },
    [notify, refreshState]
  );

  const handleRevokeSession = useCallback(
    async (sessionId: string) => {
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
    },
    [notify, refreshState]
  );

  const handleDecideApproval = useCallback(
    async (approvalId: string, decision: "approve" | "reject") => {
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
    },
    [notify, refreshState]
  );

  const handleReplay = useCallback(
    async (runId: string, targetPolicyId: string) => {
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
    },
    [notify, refreshState]
  );

  const handleRegisterAgent = useCallback(
    async (input: RegisterAgentInput) => {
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
    },
    [notify, refreshState]
  );

  const handleVerifyAudit = useCallback(async () => {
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
  }, [notify, refreshState]);

  const handleExportAudit = useCallback(async () => {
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
  }, [notify]);

  const triggerFlagshipDemo = useCallback(
    (stepId: MissionStepId) => {
      if (!snapshot) return;
      const wf = snapshot.workflows[0];
      const pol = snapshot.policies[0];
      const agent = snapshot.agents[0];

      if (stepId === "x402_handshake") {
        setTab("escrow");
        if (agent) void handleX402Handshake(agent.id);
        return;
      }

      setTab("dag");
      if (!wf || !pol) return;
      if (stepId === "verified_dag") {
        void handleRunWorkflow(wf.id, "normal", pol.id, wf.verifierType);
      } else if (stepId === "rogue_refund") {
        void handleRunWorkflow(wf.id, "rogue_subagent", pol.id, wf.verifierType);
      } else if (stepId === "prompt_injection") {
        void handleRunWorkflow(wf.id, "prompt_injection", pol.id, wf.verifierType);
      }
    },
    [snapshot, handleRunWorkflow, handleX402Handshake]
  );

  const missionTour = useMemo(
    () =>
      computeMissionTour({
        runs: snapshot?.runs ?? [],
        escrows: snapshot?.escrows ?? [],
        sessionCompleted: sessionCompletedMissions,
      }),
    [snapshot, sessionCompletedMissions]
  );

  const commandActions = useMemo<CommandAction[]>(() => {
    const actions: CommandAction[] = [
      {
        id: "run-verified",
        group: "Flagship Actions",
        label: "Run Verified DAG",
        description: "Execute primary workflow with micro-USDC split settlement on Cancun EVM",
        tone: "emerald",
        disabled: busy || !snapshot,
        onSelect: () => triggerFlagshipDemo("verified_dag"),
      },
      {
        id: "run-rogue",
        group: "Flagship Actions",
        label: "Simulate Rogue Sub-Agent Refund",
        description: "Trigger verification failure → 100% escrow refund + ERC-8004 rep slash",
        tone: "amber",
        disabled: busy || !snapshot,
        onSelect: () => triggerFlagshipDemo("rogue_refund"),
      },
      {
        id: "run-injection",
        group: "Flagship Actions",
        label: "Trigger Prompt-Injection EVM Revert",
        description: "Inject approve(MAX_UINT256) [0x095ea7b3] → SelectorNotAllowed revert ($0 loss)",
        tone: "crimson",
        disabled: busy || !snapshot,
        onSelect: () => triggerFlagshipDemo("prompt_injection"),
      },
      {
        id: "run-x402",
        group: "Flagship Actions",
        label: "Live HTTP 402 → 200 Handshake",
        description: "Request invoice header, sign X-PAYMENT, settle on X402ConditionalEscrow",
        tone: "cyan",
        disabled: busy || !snapshot,
        onSelect: () => triggerFlagshipDemo("x402_handshake"),
      },
      {
        id: "focus-ai",
        group: "Flagship Actions",
        label: "Open AI Workflow Architect",
        description: "Jump to DAG Studio and focus natural-language DAG synthesizer prompt",
        tone: "cyan",
        onSelect: () => {
          setTab("dag");
          setAiFocusToken((n) => n + 1);
        },
      },
      {
        id: "connect-wallet",
        group: "Flagship Actions",
        label: wallet ? `Wallet Connected (${shortAddr(wallet.address)})` : "Connect EIP-1193 Wallet",
        description: "Attach MetaMask, Rabby, or Coinbase Wallet (sandbox signer fallback)",
        onSelect: handleConnectWallet,
      },
      ...TAB_ORDER.map((id, i) => ({
        id: `nav-${id}`,
        group: "Navigate Workspaces" as const,
        label: TAB_LABELS[id],
        description: `Switch to ${TAB_LABELS[id]} view`,
        shortcut: String(i + 1),
        onSelect: () => setTab(id),
      })),
      {
        id: "verify-audit",
        group: "Ledger & Security",
        label: "Verify AuditChain Integrity",
        description: "Recompute SHA-256 hash chain across recorded events",
        tone: "emerald",
        onSelect: handleVerifyAudit,
      },
      {
        id: "export-audit",
        group: "Ledger & Security",
        label: "Export AuditChain Bundle (JSON)",
        description: "Download verifiable tamper-evident audit ledger export",
        onSelect: handleExportAudit,
      },
      {
        id: "refresh-state",
        group: "Ledger & Security",
        label: "Refresh Live Telemetry",
        description: "Re-hydrate snapshot and EthereumJS EVM state from :4104",
        onSelect: async () => {
          try {
            await refreshState();
            notify("info", "Telemetry synchronized with AegisMesh OS API.");
          } catch {
            // error banner already shown
          }
        },
      },
    ];
    return actions;
  }, [
    busy,
    snapshot,
    wallet,
    triggerFlagshipDemo,
    handleConnectWallet,
    handleVerifyAudit,
    handleExportAudit,
    refreshState,
    notify,
  ]);

  const metrics = snapshot?.metrics;

  return (
    <div className="app-shell">
      <header className="command-header">
        <div className="brand-block">
          <div className="brand-emblem" aria-hidden="true">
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
          <button
            type="button"
            className="cmd-trigger-btn"
            onClick={() => setPaletteOpen(true)}
            aria-label="Open command palette (Ctrl+K)"
          >
            <Command size={12} aria-hidden="true" />
            <span>Commands</span>
            <kbd className="kbd">⌘K</kbd>
          </button>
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
            <span className={`sse-dot ${sseState === "live" ? "live" : ""}`} aria-hidden="true" />
            <Activity size={11} aria-hidden="true" />
            {sseState === "live" ? "SSE Live" : sseState === "connecting" ? "SSE Connecting" : "SSE Offline"}
          </span>
          <span className="badge badge-cyan">
            <span className="status-dot" aria-hidden="true" /> Base Sepolia (84532)
          </span>
          <span className="badge badge-emerald">
            <ShieldCheck size={12} aria-hidden="true" />{" "}
            {metrics?.auditIntegrity ? "AuditChain Verified" : "Checking…"}
          </span>
          <button
            type="button"
            className={`wallet-btn ${wallet ? "connected" : ""}`}
            onClick={handleConnectWallet}
          >
            <Wallet size={12} aria-hidden="true" />
            {wallet
              ? `${shortAddr(wallet.address)} (${wallet.chainId})`
              : hasInjectedWallet()
              ? "Connect Wallet"
              : "Wallet (Sandbox)"}
          </button>
          <span className="badge badge-muted">API :4104</span>
        </div>
      </header>

      {loadError && (
        <div className="error-banner" role="alert">
          <div className="row" style={{ gap: 8 }}>
            <AlertCircle size={15} aria-hidden="true" />
            <span className="mono" style={{ fontSize: "0.75rem" }}>
              {loadError}
            </span>
          </div>
          <div className="row" style={{ gap: 6 }}>
            <button
              type="button"
              className="btn btn-sm btn-crimson"
              onClick={() => {
                setLoadError(null);
                void refreshState().catch(() => {});
              }}
            >
              <RefreshCw size={12} aria-hidden="true" /> Retry
            </button>
            <button
              type="button"
              className="icon-btn"
              onClick={() => setLoadError(null)}
              aria-label="Dismiss error banner"
            >
              <X size={13} />
            </button>
          </div>
        </div>
      )}

      {evmStatus && (
        <section className="evm-strip" aria-label="Embedded EthereumJS Cancun EVM status">
          <div className="evm-strip-group">
            <span className="evm-kv">
              <Cpu size={12} color="var(--amber)" aria-hidden="true" />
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

      {snapshot && (
        <MissionTourStrip
          tour={missionTour}
          busy={busy}
          onTriggerStep={triggerFlagshipDemo}
        />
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

      <nav className="tab-bar" role="tablist" aria-label="AegisMesh OS workspaces">
        <button
          type="button"
          role="tab"
          id="tab-dag"
          aria-controls="panel-dag"
          aria-selected={tab === "dag"}
          className={`tab-btn ${tab === "dag" ? "active" : ""}`}
          onClick={() => setTab("dag")}
        >
          <Network size={14} aria-hidden="true" /> DAG Studio & Live Run
          {snapshot && <span className="tab-count">{snapshot.workflows.length}</span>}
          <kbd className="tab-kbd">1</kbd>
        </button>
        <button
          type="button"
          role="tab"
          id="tab-firewall"
          aria-controls="panel-firewall"
          aria-selected={tab === "firewall"}
          className={`tab-btn ${tab === "firewall" ? "active" : ""}`}
          onClick={() => setTab("firewall")}
        >
          <Shield size={14} aria-hidden="true" /> ERC-7579 Policy Firewall
          {snapshot && (
            <span className="tab-count">
              {snapshot.approvals.filter((a) => a.status === "pending").length}
            </span>
          )}
          <kbd className="tab-kbd">2</kbd>
        </button>
        <button
          type="button"
          role="tab"
          id="tab-escrow"
          aria-controls="panel-escrow"
          aria-selected={tab === "escrow"}
          className={`tab-btn ${tab === "escrow" ? "active" : ""}`}
          onClick={() => setTab("escrow")}
        >
          <Lock size={14} aria-hidden="true" /> x402 Conditional Escrow
          {snapshot && <span className="tab-count">{snapshot.escrows.length}</span>}
          <kbd className="tab-kbd">3</kbd>
        </button>
        <button
          type="button"
          role="tab"
          id="tab-replay"
          aria-controls="panel-replay"
          aria-selected={tab === "replay"}
          className={`tab-btn ${tab === "replay" ? "active" : ""}`}
          onClick={() => setTab("replay")}
        >
          <GitCompareArrows size={14} aria-hidden="true" /> Pre-Flight Sim & Replay Lab
          <kbd className="tab-kbd">4</kbd>
        </button>
        <button
          type="button"
          role="tab"
          id="tab-registry"
          aria-controls="panel-registry"
          aria-selected={tab === "registry"}
          className={`tab-btn ${tab === "registry" ? "active" : ""}`}
          onClick={() => setTab("registry")}
        >
          <Bot size={14} aria-hidden="true" /> ERC-8004 KYA Registry
          {snapshot && <span className="tab-count">{snapshot.agents.length}</span>}
          <kbd className="tab-kbd">5</kbd>
        </button>
        <button
          type="button"
          role="tab"
          id="tab-vault"
          aria-controls="panel-vault"
          aria-selected={tab === "vault"}
          className={`tab-btn ${tab === "vault" ? "active" : ""}`}
          onClick={() => setTab("vault")}
        >
          <FileCode2 size={14} aria-hidden="true" /> Solidity & Audit Vault
          <kbd className="tab-kbd">6</kbd>
        </button>
      </nav>

      {!snapshot ? (
        <div className="panel" style={{ marginTop: 14 }}>
          <div className="mono muted">Hydrating AegisMesh OS ledger from :4104…</div>
        </div>
      ) : (
        <main id={`panel-${tab}`} role="tabpanel" aria-labelledby={`tab-${tab}`}>
          {tab === "dag" && (
            <DagStudioTab
              workflows={snapshot.workflows}
              policies={snapshot.policies}
              agents={snapshot.agents}
              runs={snapshot.runs}
              activeRun={activeRun}
              busy={busy}
              aiFocusToken={aiFocusToken}
              onRunWorkflow={handleRunWorkflow}
              onCreateWorkflow={handleCreateWorkflow}
              onAiArchitect={handleAiArchitect}
              onInspectReceipt={setInspectedReceipt}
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
              onInspectReceipt={setInspectedReceipt}
            />
          )}
          {tab === "escrow" && (
            <EscrowTab
              escrows={snapshot.escrows}
              agents={snapshot.agents}
              busy={busy}
              lastHandshake={lastHandshake}
              onX402Handshake={handleX402Handshake}
              onInspectReceipt={setInspectedReceipt}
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

      <CommandPalette
        open={paletteOpen}
        actions={commandActions}
        onClose={() => setPaletteOpen(false)}
      />

      <EvmReceiptDrawer
        receipt={inspectedReceipt}
        onClose={() => setInspectedReceipt(null)}
      />

      {toast && (
        <div
          className={`toast ${toast.kind}`}
          role={toast.kind === "error" ? "alert" : "status"}
          aria-live={toast.kind === "error" ? "assertive" : "polite"}
        >
          {toast.text}
        </div>
      )}
    </div>
  );
}
