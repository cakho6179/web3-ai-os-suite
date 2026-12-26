import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  AlertTriangle,
  Command,
  Cpu,
  FileCode2,
  Flame,
  GitPullRequest,
  RefreshCw,
  Shield,
  ShieldAlert,
  Sparkles,
  Wallet,
  X,
} from "lucide-react";
import type { AuditEntry } from "@hackathon/core";
import {
  connectInjectedWallet,
  hasInjectedWallet,
  switchToBaseSepolia,
  type ConnectedWallet,
} from "@hackathon/web3-core";
import { sentinelApi } from "./client/api.js";
import { CommandPalette, type CommandPaletteAction } from "./components/CommandPalette.js";
import { ContagionGraphTab } from "./components/ContagionGraphTab.js";
import { FirewallControlTab } from "./components/FirewallControlTab.js";
import { ImmunityTourStrip } from "./components/ImmunityTourStrip.js";
import { InvariantCompilerTab } from "./components/InvariantCompilerTab.js";
import { PlaybooksVaultTab } from "./components/PlaybooksVaultTab.js";
import { RedTeamSwarmTab } from "./components/RedTeamSwarmTab.js";
import {
  TraceInspectorDrawer,
  type TraceInspectorPayload,
} from "./components/TraceInspectorDrawer.js";
import { UpgradeGateTab } from "./components/UpgradeGateTab.js";
import { formatUsd, shortAddr } from "./shared/format.js";
import type {
  ContractsApiPayload,
  EnforcementMode,
  LiveRpcSnapshot,
  RedTeamAgentId,
  SentinelEvmStatus,
  SentinelTwinState,
  ShockType,
} from "./shared/types.js";

type TabId =
  | "twin"
  | "redteam"
  | "invariants"
  | "firewall"
  | "upgrades"
  | "vault";

const TAB_ORDER: TabId[] = [
  "twin",
  "redteam",
  "invariants",
  "firewall",
  "upgrades",
  "vault",
];

function isTypingElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName.toLowerCase();
  return (
    tag === "input" ||
    tag === "textarea" ||
    tag === "select" ||
    target.isContentEditable
  );
}

export default function App() {
  const [state, setState] = useState<SentinelTwinState | null>(null);
  const [contracts, setContracts] = useState<ContractsApiPayload | null>(null);
  const [auditEntries, setAuditEntries] = useState<AuditEntry[]>([]);
  const [evmStatus, setEvmStatus] = useState<SentinelEvmStatus | null>(null);
  const [liveNetwork, setLiveNetwork] = useState<LiveRpcSnapshot | null>(null);
  const [wallet, setWallet] = useState<ConnectedWallet | null>(null);
  const [sseConnected, setSseConnected] = useState(false);
  const [lastSseEvent, setLastSseEvent] = useState<string>("Awaiting live stream…");
  const [activeTab, setActiveTab] = useState<TabId>("twin");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [inlineError, setInlineError] = useState<string | null>(null);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [inspectorPayload, setInspectorPayload] = useState<TraceInspectorPayload | null>(null);
  const [autoAuditNonce, setAutoAuditNonce] = useState(0);
  const [toast, setToast] = useState<{ msg: string; kind: "info" | "success" | "error" } | null>(null);

  const requestSeqRef = useRef(0);
  const bootSeqRef = useRef(0);
  const toastTimerRef = useRef<number | null>(null);

  const showToast = useCallback((msg: string, kind: "info" | "success" | "error" = "info") => {
    setToast({ msg, kind });
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToast((prev) => (prev?.msg === msg ? null : prev));
      toastTimerRef.current = null;
    }, 3600);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  const refreshAuditAndEvm = useCallback(async () => {
    const seq = ++requestSeqRef.current;
    try {
      const [aud, evm] = await Promise.all([
        sentinelApi.getAudit(60),
        sentinelApi.getEvmStatus(),
      ]);
      if (seq !== requestSeqRef.current) return;
      setAuditEntries(aud.entries);
      setEvmStatus(evm);
      setInlineError(null);
    } catch (err) {
      if (seq !== requestSeqRef.current) return;
      setInlineError(
        err instanceof Error ? err.message : "Failed to refresh EVM/audit telemetry."
      );
    }
  }, []);

  const loadBootstrap = useCallback(async () => {
    const seq = ++bootSeqRef.current;
    try {
      const [st, ct, aud, evm] = await Promise.all([
        sentinelApi.getState(),
        sentinelApi.getContracts(),
        sentinelApi.getAudit(60),
        sentinelApi.getEvmStatus(),
      ]);
      if (seq !== bootSeqRef.current) return;
      setState(st);
      setContracts(ct);
      setAuditEntries(aud.entries);
      setEvmStatus(evm);
      setError(null);
      setInlineError(null);
      void sentinelApi
        .getLiveNetwork()
        .then((net) => {
          if (seq === bootSeqRef.current) setLiveNetwork(net);
        })
        .catch(() => {
          // Optional external RPC probe
        });
    } catch (err) {
      if (seq !== bootSeqRef.current) return;
      setError(err instanceof Error ? err.message : "Failed to connect to SentinelTwin API (:4105)");
    }
  }, []);

  useEffect(() => {
    void loadBootstrap();
  }, [loadBootstrap]);

  // Global keyboard shortcuts: Ctrl+K/Cmd+K Command Palette, 1-6 tabs, Esc dismiss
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
        } else if (inspectorPayload) {
          setInspectorPayload(null);
        } else if (inlineError) {
          setInlineError(null);
        }
        return;
      }
      if (
        !paletteOpen &&
        !inspectorPayload &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.altKey &&
        !isTypingElement(e.target)
      ) {
        const idx = Number.parseInt(e.key, 10);
        if (idx >= 1 && idx <= TAB_ORDER.length) {
          const targetTab = TAB_ORDER[idx - 1];
          if (targetTab) {
            setActiveTab(targetTab);
          }
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [paletteOpen, inspectorPayload, inlineError]);

  // Live SSE EventStream subscription
  useEffect(() => {
    if (typeof EventSource === "undefined") return;
    const source = new EventSource("/api/events");

    const onConnected = () => {
      setSseConnected(true);
      setLastSseEvent("SSE stream connected");
    };

    const handleTopic = (evt: MessageEvent) => {
      setSseConnected(true);
      try {
        const parsed = JSON.parse(evt.data) as { topic?: string; summary?: string };
        setLastSseEvent(parsed.summary ?? parsed.topic ?? evt.type);
      } catch {
        setLastSseEvent(evt.type);
      }
    };

    source.addEventListener("connected", onConnected);
    const topics = [
      "twin.shock",
      "redteam.run",
      "invariant.synthesized",
      "invariant.updated",
      "upgrade.evaluated",
      "playbook.executed",
      "solidity.audited",
      "address.inspected",
      "cross_os.verify_tx",
    ];
    for (const topic of topics) {
      source.addEventListener(topic, handleTopic as EventListener);
    }

    source.onerror = () => {
      setSseConnected(false);
    };

    return () => {
      source.close();
    };
  }, []);

  const handleConnectWallet = async () => {
    if (!hasInjectedWallet()) {
      showToast("No EIP-1193 wallet detected (install MetaMask, Rabby, or Coinbase Wallet).", "error");
      return;
    }
    try {
      const connected = await connectInjectedWallet();
      setWallet(connected);
      showToast(`Wallet connected: ${shortAddr(connected.address)} (chain ${connected.chainId})`, "success");
      if (connected.chainId !== 84532) {
        try {
          await switchToBaseSepolia();
          setWallet({ ...connected, chainId: 84532 });
        } catch {
          // User may decline chain switch
        }
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Wallet connection failed", "error");
    }
  };

  const handleApplyShock = useCallback(async (shock: ShockType) => {
    const seq = ++requestSeqRef.current;
    setBusy(true);
    try {
      const res = await sentinelApi.applyShock(shock);
      if (seq === requestSeqRef.current) {
        setState(res.state);
        setInlineError(null);
      }
      await refreshAuditAndEvm();
      showToast(
        shock === "none"
          ? "Digital Twin reset to baseline mainnet fork."
          : `Shock "${shock}" injected -> status ${res.twin.status}`,
        res.twin.status === "IMMUNIZED" ? "success" : shock === "none" ? "info" : "error"
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Shock injection failed";
      setInlineError(msg);
      showToast(msg, "error");
    } finally {
      setBusy(false);
    }
  }, [refreshAuditAndEvm, showToast]);

  const handleRunSwarm = useCallback(async (agentIds?: RedTeamAgentId[]) => {
    const seq = ++requestSeqRef.current;
    setBusy(true);
    try {
      const res = await sentinelApi.runRedTeam(agentIds);
      if (seq === requestSeqRef.current) {
        setState(res.state);
        setInlineError(null);
      }
      await refreshAuditAndEvm();
      setActiveTab("redteam");
      showToast(
        res.run.verdict === "IMMUNIZED"
          ? `${res.run.id}: IMMUNIZED — $0 drained (${res.run.evmRevertCount ?? 0} EVM revert(s))`
          : res.run.verdict === "THROTTLED"
          ? `${res.run.id}: THROTTLED — mitigated ${formatUsd(res.run.totalMitigatedUsd, true)}`
          : `${res.run.id}: BREACHED — ${formatUsd(res.run.totalDrainedUsd, true)} drained across ${res.run.exploitedCount} path(s)`,
        res.run.verdict === "IMMUNIZED" ? "success" : "error"
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Red-Team run failed";
      setInlineError(msg);
      showToast(msg, "error");
    } finally {
      setBusy(false);
    }
  }, [refreshAuditAndEvm, showToast]);

  const handleSynthesize = useCallback(async (
    findingId: string,
    enforcementMode: EnforcementMode = "HARD_REVERT"
  ) => {
    const seq = ++requestSeqRef.current;
    setBusy(true);
    try {
      const res = await sentinelApi.synthesizeInvariant(findingId, enforcementMode);
      if (seq === requestSeqRef.current) {
        setState(res.state);
        setInlineError(null);
      }
      await refreshAuditAndEvm();
      setActiveTab("invariants");
      showToast(
        `Compiled & deployed ${res.invariant.id} (${res.invariant.enforcementMode}) on EVM — 0.0% FP`,
        "success"
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Invariant synthesis failed";
      setInlineError(msg);
      showToast(msg, "error");
    } finally {
      setBusy(false);
    }
  }, [refreshAuditAndEvm, showToast]);

  const handlePatchInvariant = useCallback(async (
    id: string,
    patch: { enforcementMode?: EnforcementMode; active?: boolean }
  ) => {
    const seq = ++requestSeqRef.current;
    setBusy(true);
    try {
      const res = await sentinelApi.patchInvariant(id, patch);
      if (seq === requestSeqRef.current) {
        setState(res.state);
        setInlineError(null);
      }
      await refreshAuditAndEvm();
      showToast(
        `Synced ${res.invariant.id} -> ${res.invariant.enforcementMode} (${res.invariant.active ? "ON" : "OFF"}) on EVM`,
        res.invariant.enforcementMode === "HARD_REVERT" && res.invariant.active ? "success" : "info"
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to update invariant";
      setInlineError(msg);
      showToast(msg, "error");
    } finally {
      setBusy(false);
    }
  }, [refreshAuditAndEvm, showToast]);

  const handleEvaluateUpgrade = useCallback(async (id: string) => {
    const seq = ++requestSeqRef.current;
    setBusy(true);
    try {
      const res = await sentinelApi.evaluateUpgrade(id);
      if (seq === requestSeqRef.current) {
        setState(res.state);
        setInlineError(null);
      }
      await refreshAuditAndEvm();
      setActiveTab("upgrades");
      showToast(
        `${res.upgrade.code}: ${res.certificate.decision} (EIP-712 ${res.certificate.certificateId})`,
        res.certificate.decision === "APPROVED" ? "success" : "error"
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Upgrade evaluation failed";
      setInlineError(msg);
      showToast(msg, "error");
    } finally {
      setBusy(false);
    }
  }, [refreshAuditAndEvm, showToast]);

  const handleExecutePlaybook = useCallback(async (id: string) => {
    const seq = ++requestSeqRef.current;
    setBusy(true);
    try {
      const res = await sentinelApi.executePlaybook(id);
      if (seq === requestSeqRef.current) {
        setState(res.state);
        setInlineError(null);
      }
      await refreshAuditAndEvm();
      showToast(
        `Executed ${res.playbook.code}: on-chain paused=${res.onChainPaused} (${res.playbook.safeBatchCalls.length} Safe calls)`,
        "success"
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Playbook execution failed";
      setInlineError(msg);
      showToast(msg, "error");
    } finally {
      setBusy(false);
    }
  }, [refreshAuditAndEvm, showToast]);

  const handleExportAudit = useCallback(async () => {
    try {
      const bundle = await sentinelApi.exportAudit();
      const blob = new Blob([JSON.stringify(bundle, null, 2)], {
        type: "application/json",
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `sentineltwin-audit-${Date.now()}.json`;
      a.click();
      URL.revokeObjectURL(url);
      showToast(`Exported ${bundle.entries.length} hash-chained audit entries.`, "success");
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Audit export failed";
      setInlineError(msg);
      showToast(msg, "error");
    }
  }, [showToast]);

  const commandActions = useMemo<CommandPaletteAction[]>(() => {
    const firstExploited =
      state?.findings.find((f) => f.outcome === "EXPLOITED") ?? state?.findings[0] ?? null;
    const pr94 = state?.upgrades.find((u) => u.code === "PR-94");
    const upg42 = state?.upgrades.find((u) => u.code === "Upgrade-42");

    return [
      {
        id: "act-shock-depeg",
        label: "Inject Shock: stETH -18% Depeg",
        description: "Trigger critical upstream Curve stETH liquidity depeg contagion across graph",
        category: "Action",
        tone: "red",
        icon: "shock",
        disabled: busy || !state,
        onSelect: () => {
          setActiveTab("twin");
          void handleApplyShock("lst_depeg_18pct");
        },
      },
      {
        id: "act-shock-reset",
        label: "Reset Twin to Baseline Fork",
        description: "Clear active upstream shock and restore nominal fork snapshot",
        category: "Action",
        tone: "steel",
        icon: "reset",
        disabled: busy || !state,
        onSelect: () => {
          setActiveTab("twin");
          void handleApplyShock("none");
        },
      },
      {
        id: "act-swarm",
        label: "Launch 4-Agent Red-Team Swarm",
        description: "Execute flash-loan, oracle, rounding reentrancy & governance raider agents",
        category: "Action",
        tone: "red",
        icon: "swarm",
        disabled: busy || !state,
        onSelect: () => void handleRunSwarm(),
      },
      {
        id: "act-synthesize",
        label: "Synthesize HARD_REVERT Invariant",
        description: firstExploited
          ? `Compile 0% FP invariant from ${firstExploited.id} (${firstExploited.agentName}) & deploy on EVM`
          : "Open Invariant Compiler to synthesize a guard rule from confirmed findings",
        category: "Action",
        tone: "emerald",
        icon: "synthesize",
        disabled: busy || !state,
        onSelect: () => {
          if (firstExploited) {
            void handleSynthesize(firstExploited.id, "HARD_REVERT");
          } else {
            setActiveTab("invariants");
          }
        },
      },
      {
        id: "act-reattack",
        label: "Re-Attack Guarded Twin",
        description: "Verify deployed HARD_REVERT hooks block exploits on-chain at $0 drained",
        category: "Action",
        tone: "emerald",
        icon: "reattack",
        disabled: busy || !state,
        onSelect: () => void handleRunSwarm(),
      },
      {
        id: "act-audit-vuln",
        label: "Audit Vulnerable Solidity",
        description: "Load VulnerableVaultDemo into Vault & run live solc + opcode audit",
        category: "Audit",
        tone: "amber",
        icon: "solidity",
        disabled: !state,
        onSelect: () => {
          setActiveTab("vault");
          setAutoAuditNonce((n) => n + 1);
        },
      },
      {
        id: "act-eval-pr94",
        label: "Evaluate PR-94 (Unsafe Upgrade)",
        description: "Stress-test PR-94 via Red-Team Swarm & issue EIP-712 BLOCKED certificate",
        category: "Audit",
        tone: "red",
        icon: "upgrade",
        disabled: busy || !pr94,
        onSelect: () => {
          if (pr94) void handleEvaluateUpgrade(pr94.id);
        },
      },
      ...(upg42
        ? [
            {
              id: "act-eval-upg42",
              label: "Evaluate Upgrade-42 (Safe Patch)",
              description: "Verify hardened Upgrade-42 & issue EIP-712 APPROVED certificate",
              category: "Audit" as const,
              tone: "emerald" as const,
              icon: "upgrade" as const,
              disabled: busy,
              onSelect: () => void handleEvaluateUpgrade(upg42.id),
            },
          ]
        : []),
      {
        id: "act-export-audit",
        label: "Export SHA-256 Audit Ledger JSON",
        description: "Download hash-chained forensic audit bundle for compliance review",
        category: "Audit",
        tone: "steel",
        icon: "export",
        disabled: !state,
        onSelect: () => void handleExportAudit(),
      },
      {
        id: "nav-twin",
        label: "Go to Digital Twin & Contagion",
        description: "Cross-protocol dependency graph & shock injector",
        category: "Navigation",
        shortcut: "1",
        icon: "tab-twin",
        onSelect: () => setActiveTab("twin"),
      },
      {
        id: "nav-redteam",
        label: "Go to AI Red-Team Swarm",
        description: "4-agent adversarial traces & Foundry PoCs",
        category: "Navigation",
        shortcut: "2",
        icon: "tab-redteam",
        onSelect: () => setActiveTab("redteam"),
      },
      {
        id: "nav-invariants",
        label: "Go to Invariant Compiler",
        description: "200-tx benign replay & ABI calldata outputs",
        category: "Navigation",
        shortcut: "3",
        icon: "tab-invariants",
        onSelect: () => setActiveTab("invariants"),
      },
      {
        id: "nav-firewall",
        label: "Go to Runtime Firewall",
        description: "SHADOW / RATE_LIMIT / HARD_REVERT live toggles",
        category: "Navigation",
        shortcut: "4",
        icon: "tab-firewall",
        onSelect: () => setActiveTab("firewall"),
      },
      {
        id: "nav-upgrades",
        label: "Go to Upgrade Gate",
        description: "EIP-712 signed governance clearance certificates",
        category: "Navigation",
        shortcut: "5",
        icon: "tab-upgrades",
        onSelect: () => setActiveTab("upgrades"),
      },
      {
        id: "nav-vault",
        label: "Go to Playbooks & Solidity Vault",
        description: "Emergency Safe pause, live solc auditor & RPC bytecode inspector",
        category: "Navigation",
        shortcut: "6",
        icon: "tab-vault",
        onSelect: () => setActiveTab("vault"),
      },
    ];
  }, [
    state,
    busy,
    handleApplyShock,
    handleRunSwarm,
    handleSynthesize,
    handleEvaluateUpgrade,
    handleExportAudit,
  ]);

  if (error) {
    return (
      <div style={{ padding: 48, maxWidth: 640, margin: "0 auto" }}>
        <div className="panel" style={{ borderColor: "var(--red)" }}>
          <h2 className="display" style={{ margin: "0 0 8px", color: "var(--red)" }}>
            API Link Interrupted
          </h2>
          <p className="mono" style={{ fontSize: 12, color: "var(--muted)" }}>{error}</p>
          <button className="btn btn-red" onClick={() => void loadBootstrap()}>
            <RefreshCw size={13} />
            Retry Connection
          </button>
        </div>
      </div>
    );
  }

  if (!state) {
    return (
      <div style={{ padding: 48, textAlign: "center" }} className="mono">
        Syncing SentinelTwin OS Digital Twin &amp; Embedded Cancun EVM (:4105)…
      </div>
    );
  }

  const latestRun = state.attackRuns[0] ?? null;
  const hardRevertCount = state.invariants.filter(
    (inv) => inv.active && inv.enforcementMode === "HARD_REVERT"
  ).length;
  const statusTone =
    state.twin.status === "IMMUNIZED" || state.twin.status === "NOMINAL"
      ? "emerald"
      : state.twin.status === "AT_RISK"
      ? "amber"
      : "red";

  const tabs: Array<{ id: TabId; label: string; icon: typeof Activity; count?: number }> = [
    { id: "twin", label: "Digital Twin & Contagion", icon: Activity, count: state.twin.nodes.length },
    { id: "redteam", label: "AI Red-Team Swarm", icon: Flame, count: state.findings.length },
    { id: "invariants", label: "Invariant Compiler", icon: Sparkles, count: state.invariants.length },
    { id: "firewall", label: "Runtime Firewall", icon: Shield, count: hardRevertCount },
    { id: "upgrades", label: "Upgrade Gate", icon: GitPullRequest, count: state.upgrades.length },
    { id: "vault", label: "Playbooks & Solidity Vault", icon: FileCode2, count: state.auditSummary.count },
  ];

  return (
    <div className="war-shell">
      {/* Sticky War-Room Header */}
      <header className="war-header">
        <div className="war-header-inner">
          <div className="brand-group">
            <div className="brand-mark">
              <ShieldAlert size={20} />
            </div>
            <div>
              <h1 className="brand-title">SentinelTwin OS</h1>
              <p className="brand-subtitle">
                EthereumJS Cancun EVM · AI Red-Team Swarm · Live Solc Auditor
              </p>
            </div>
          </div>

          <div className="header-pills">
            <span className={`sse-pill ${sseConnected ? "live" : "offline"}`} title={lastSseEvent}>
              <span className={`sse-dot ${sseConnected ? "" : "offline"}`} />
              SSE {sseConnected ? "LIVE" : "SYNC"}
            </span>
            <span className={`badge ${statusTone}`}>
              <span className={`led ${statusTone}`} />
              TWIN: {state.twin.status}
            </span>
            <span className={`badge ${state.auditSummary.valid ? "emerald" : "red"}`}>
              AUDIT: {state.auditSummary.valid ? "OK" : "BROKEN"} ({state.auditSummary.count})
            </span>
            <button
              type="button"
              className="btn btn-sm cmd-trigger-btn"
              onClick={() => setPaletteOpen(true)}
              aria-label="Open War-Room Command Palette"
            >
              <Command size={13} aria-hidden="true" />
              <span>Commands</span>
              <kbd className="cmd-kbd-mini">⌘K</kbd>
            </button>
            <button
              className={`btn btn-sm ${wallet ? "btn-emerald" : ""}`}
              onClick={handleConnectWallet}
            >
              <Wallet size={13} />
              {wallet ? `${shortAddr(wallet.address)} (${wallet.chainId})` : "Connect Wallet"}
            </button>
          </div>
        </div>
      </header>

      {/* Live Embedded EthereumJS Cancun EVM Status Strip */}
      <section className="evm-strip" aria-label="Embedded EVM Status">
        <div className={`evm-strip-inner ${evmStatus?.config.paused ? "paused" : ""}`}>
          <div className="evm-metrics">
            <span style={{ display: "inline-flex", alignItems: "center", gap: 6, color: "var(--emerald)" }}>
              <Cpu size={13} />
              <strong>EVM: @ethereumjs/vm (Cancun)</strong>
            </span>
            {evmStatus ? (
              <>
                <span>
                  Hook: <strong title={evmStatus.hookAddress}>{shortAddr(evmStatus.hookAddress)}</strong>
                </span>
                <span>
                  Block: <strong>#{evmStatus.blockNumber.toLocaleString()}</strong>
                </span>
                <span>
                  Tx: <strong>{evmStatus.txCount}</strong>
                </span>
                <span>
                  Gas: <strong>{Number(evmStatus.totalGasUsed).toLocaleString()}</strong>
                </span>
                <span>
                  Mode:{" "}
                  <strong
                    style={{
                      color:
                        evmStatus.config.enforcementModeLabel === "HARD_REVERT"
                          ? "var(--emerald)"
                          : evmStatus.config.enforcementModeLabel === "RATE_LIMIT"
                          ? "var(--amber)"
                          : "var(--steel)",
                    }}
                  >
                    {evmStatus.config.enforcementModeLabel}
                  </strong>
                </span>
                <span>
                  Paused:{" "}
                  <strong style={{ color: evmStatus.config.paused ? "var(--red)" : "var(--emerald)" }}>
                    {evmStatus.config.paused ? "TRUE (LOCKED)" : "FALSE"}
                  </strong>
                </span>
              </>
            ) : (
              <span>Booting embedded EVM…</span>
            )}
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 10, color: "var(--muted)" }}>
            <span>
              RPC:{" "}
              <strong style={{ color: liveNetwork?.connected ? "var(--emerald)" : "var(--steel)" }}>
                {liveNetwork?.connected
                  ? `Chain ${liveNetwork.chainId} (${liveNetwork.gasPriceGwei} gwei)`
                  : "Local Embedded"}
              </strong>
            </span>
            <span title={lastSseEvent} style={{ maxWidth: 240, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
              {lastSseEvent}
            </span>
          </div>
        </div>
      </section>

      {/* Telemetry KPI Strip */}
      <section className="kpi-strip">
        <div className="kpi-tile">
          <span className="kpi-label">NexusLend Vault TVL</span>
          <span className="kpi-value">{formatUsd(84_500_000, true)}</span>
          <span className="kpi-sub">Total graph {formatUsd(state.twin.totalTvlUsd, true)}</span>
        </div>

        <div className={`kpi-tile ${state.twin.totalTvlAtRiskUsd > 0 ? "danger" : "safe"}`}>
          <span className="kpi-label">TVL at Contagion Risk</span>
          <span
            className="kpi-value"
            style={{ color: state.twin.totalTvlAtRiskUsd > 0 ? "var(--red)" : "var(--emerald)" }}
          >
            {formatUsd(state.twin.totalTvlAtRiskUsd, true)}
          </span>
          <span className="kpi-sub">Shock: {state.twin.activeShock}</span>
        </div>

        <div className={`kpi-tile ${state.twin.overallHealthScore < 65 ? "danger" : state.twin.overallHealthScore < 85 ? "warn" : "safe"}`}>
          <span className="kpi-label">Twin Health Score</span>
          <span className="kpi-value">{state.twin.overallHealthScore} / 100</span>
          <span className="kpi-sub">{state.twin.edges.filter((e) => e.amplified).length} amplified edge(s)</span>
        </div>

        <div className={`kpi-tile ${latestRun?.verdict === "IMMUNIZED" ? "safe" : latestRun?.verdict === "BREACHED" ? "danger" : ""}`}>
          <span className="kpi-label">Latest Swarm Drain</span>
          <span
            className="kpi-value"
            style={{
              color:
                latestRun?.verdict === "IMMUNIZED"
                  ? "var(--emerald)"
                  : latestRun && latestRun.totalDrainedUsd > 0
                  ? "var(--red)"
                  : "var(--ink)",
            }}
          >
            {latestRun ? formatUsd(latestRun.totalDrainedUsd, true) : "—"}
          </span>
          <span className="kpi-sub">
            {latestRun
              ? `${latestRun.id} · ${latestRun.verdict}${
                  latestRun.evmRevertCount ? ` · ${latestRun.evmRevertCount} rev` : ""
                }`
              : "No run executed yet"}
          </span>
        </div>

        <div className={`kpi-tile ${hardRevertCount > 0 ? "safe" : "warn"}`}>
          <span className="kpi-label">Firewall Guards Armed</span>
          <span className="kpi-value" style={{ color: hardRevertCount > 0 ? "var(--emerald)" : "var(--amber)" }}>
            {hardRevertCount} / {state.invariants.length}
          </span>
          <span className="kpi-sub">
            On-chain mode: {evmStatus?.config.enforcementModeLabel ?? "SHADOW"}
          </span>
        </div>
      </section>

      {/* Inline Error / Retry Banner */}
      {inlineError && (
        <div className="inline-error-wrap" role="alert">
          <div className="inline-error-banner">
            <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
              <AlertTriangle size={15} color="var(--red)" aria-hidden="true" />
              <span className="mono">{inlineError}</span>
            </span>
            <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
              <button
                type="button"
                className="btn btn-sm btn-red"
                onClick={() => void refreshAuditAndEvm()}
              >
                <RefreshCw size={12} />
                Retry Sync
              </button>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => setInlineError(null)}
                aria-label="Dismiss error banner"
              >
                <X size={12} />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Guided 4-Step Closed-Loop Immunity Tour Strip */}
      <ImmunityTourStrip
        twinStatus={state.twin.status}
        attackRuns={state.attackRuns}
        findings={state.findings}
        invariants={state.invariants}
        evmStatus={evmStatus}
        onNavigate={(tab) => setActiveTab(tab)}
      />

      {/* 6-Tab Navigation */}
      <nav className="tab-bar" role="tablist" aria-label="SentinelTwin OS Workspaces">
        {tabs.map((tab, idx) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              id={`tab-${tab.id}`}
              type="button"
              role="tab"
              aria-selected={active}
              aria-controls={`panel-${tab.id}`}
              className={`tab-btn ${active ? "active" : ""}`}
              onClick={() => setActiveTab(tab.id)}
            >
              <span className="tab-shortcut mono" aria-hidden="true">{idx + 1}</span>
              <Icon size={14} aria-hidden="true" />
              {tab.label}
              {tab.count !== undefined && <span className="tab-count">{tab.count}</span>}
            </button>
          );
        })}
      </nav>

      {/* Main Workspace */}
      <main
        id={`panel-${activeTab}`}
        role="tabpanel"
        aria-labelledby={`tab-${activeTab}`}
        className="war-main"
      >
        {activeTab === "twin" && (
          <ContagionGraphTab
            twin={state.twin}
            attackRuns={state.attackRuns}
            hardRevertCount={hardRevertCount}
            busy={busy}
            onApplyShock={handleApplyShock}
            onLaunchSwarm={() => handleRunSwarm()}
          />
        )}

        {activeTab === "redteam" && (
          <RedTeamSwarmTab
            agents={state.agents}
            runs={state.attackRuns}
            findings={state.findings}
            invariants={state.invariants}
            busy={busy}
            onRunSwarm={handleRunSwarm}
            onSynthesize={(fid) => handleSynthesize(fid, "HARD_REVERT")}
            onInspectTrace={setInspectorPayload}
          />
        )}

        {activeTab === "invariants" && (
          <InvariantCompilerTab
            findings={state.findings}
            invariants={state.invariants}
            busy={busy}
            onSynthesize={handleSynthesize}
            onInspectTrace={setInspectorPayload}
          />
        )}

        {activeTab === "firewall" && (
          <FirewallControlTab
            invariants={state.invariants}
            telemetryHistory={state.telemetryHistory}
            totalTvlUsd={state.twin.totalTvlUsd}
            evmStatus={evmStatus}
            busy={busy}
            onPatchInvariant={handlePatchInvariant}
            onReAttack={() => handleRunSwarm()}
          />
        )}

        {activeTab === "upgrades" && (
          <UpgradeGateTab
            upgrades={state.upgrades}
            busy={busy}
            onEvaluateUpgrade={handleEvaluateUpgrade}
          />
        )}

        {activeTab === "vault" && (
          <PlaybooksVaultTab
            playbooks={state.playbooks}
            contracts={contracts}
            auditEntries={auditEntries}
            auditSummary={state.auditSummary}
            busy={busy}
            onExecutePlaybook={handleExecutePlaybook}
            onExportAudit={handleExportAudit}
            onAuditComplete={() => void refreshAuditAndEvm()}
            onNotify={showToast}
            onInspectTrace={setInspectorPayload}
            autoAuditNonce={autoAuditNonce}
          />
        )}
      </main>

      <CommandPalette
        open={paletteOpen}
        actions={commandActions}
        onClose={() => setPaletteOpen(false)}
      />

      <TraceInspectorDrawer
        payload={inspectorPayload}
        busy={busy}
        onClose={() => setInspectorPayload(null)}
        onSynthesize={(fid) => void handleSynthesize(fid, "HARD_REVERT")}
      />

      <div aria-live="polite" aria-atomic="true" className="toast-region">
        {toast && (
          <div
            role={toast.kind === "error" ? "alert" : "status"}
            className={`toast ${toast.kind === "success" ? "success" : toast.kind === "error" ? "error" : ""}`}
          >
            {toast.msg}
          </div>
        )}
      </div>
    </div>
  );
}
