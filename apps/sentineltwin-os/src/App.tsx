import { useCallback, useEffect, useState } from "react";
import {
  Activity,
  Cpu,
  FileCode2,
  Flame,
  GitPullRequest,
  Shield,
  ShieldAlert,
  Sparkles,
  Wallet,
} from "lucide-react";
import type { AuditEntry } from "@hackathon/core";
import {
  connectInjectedWallet,
  hasInjectedWallet,
  switchToBaseSepolia,
  type ConnectedWallet,
} from "@hackathon/web3-core";
import { sentinelApi } from "./client/api.js";
import { ContagionGraphTab } from "./components/ContagionGraphTab.js";
import { FirewallControlTab } from "./components/FirewallControlTab.js";
import { InvariantCompilerTab } from "./components/InvariantCompilerTab.js";
import { PlaybooksVaultTab } from "./components/PlaybooksVaultTab.js";
import { RedTeamSwarmTab } from "./components/RedTeamSwarmTab.js";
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
  const [toast, setToast] = useState<{ msg: string; kind: "info" | "success" | "error" } | null>(null);

  const showToast = useCallback((msg: string, kind: "info" | "success" | "error" = "info") => {
    setToast({ msg, kind });
    setTimeout(() => {
      setToast((prev) => (prev?.msg === msg ? null : prev));
    }, 3600);
  }, []);

  const refreshAuditAndEvm = useCallback(async () => {
    try {
      const [aud, evm] = await Promise.all([
        sentinelApi.getAudit(60),
        sentinelApi.getEvmStatus(),
      ]);
      setAuditEntries(aud.entries);
      setEvmStatus(evm);
    } catch {
      // Handled by main fetch
    }
  }, []);

  useEffect(() => {
    let alive = true;
    async function boot() {
      try {
        const [st, ct, aud, evm] = await Promise.all([
          sentinelApi.getState(),
          sentinelApi.getContracts(),
          sentinelApi.getAudit(60),
          sentinelApi.getEvmStatus(),
        ]);
        if (!alive) return;
        setState(st);
        setContracts(ct);
        setAuditEntries(aud.entries);
        setEvmStatus(evm);
        setError(null);
        void sentinelApi
          .getLiveNetwork()
          .then((net) => {
            if (alive) setLiveNetwork(net);
          })
          .catch(() => {
            // Optional external RPC probe
          });
      } catch (err) {
        if (!alive) return;
        setError(err instanceof Error ? err.message : "Failed to connect to SentinelTwin API (:4105)");
      }
    }
    void boot();
    return () => {
      alive = false;
    };
  }, []);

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

  const handleApplyShock = async (shock: ShockType) => {
    setBusy(true);
    try {
      const res = await sentinelApi.applyShock(shock);
      setState(res.state);
      await refreshAuditAndEvm();
      showToast(
        shock === "none"
          ? "Digital Twin reset to baseline mainnet fork."
          : `Shock "${shock}" injected -> status ${res.twin.status}`,
        res.twin.status === "IMMUNIZED" ? "success" : shock === "none" ? "info" : "error"
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Shock injection failed", "error");
    } finally {
      setBusy(false);
    }
  };

  const handleRunSwarm = async (agentIds?: RedTeamAgentId[]) => {
    setBusy(true);
    try {
      const res = await sentinelApi.runRedTeam(agentIds);
      setState(res.state);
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
      showToast(err instanceof Error ? err.message : "Red-Team run failed", "error");
    } finally {
      setBusy(false);
    }
  };

  const handleSynthesize = async (
    findingId: string,
    enforcementMode: EnforcementMode = "HARD_REVERT"
  ) => {
    setBusy(true);
    try {
      const res = await sentinelApi.synthesizeInvariant(findingId, enforcementMode);
      setState(res.state);
      await refreshAuditAndEvm();
      setActiveTab("invariants");
      showToast(
        `Compiled & deployed ${res.invariant.id} (${res.invariant.enforcementMode}) on EVM — 0.0% FP`,
        "success"
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Invariant synthesis failed", "error");
    } finally {
      setBusy(false);
    }
  };

  const handlePatchInvariant = async (
    id: string,
    patch: { enforcementMode?: EnforcementMode; active?: boolean }
  ) => {
    setBusy(true);
    try {
      const res = await sentinelApi.patchInvariant(id, patch);
      setState(res.state);
      await refreshAuditAndEvm();
      showToast(
        `Synced ${res.invariant.id} -> ${res.invariant.enforcementMode} (${res.invariant.active ? "ON" : "OFF"}) on EVM`,
        res.invariant.enforcementMode === "HARD_REVERT" && res.invariant.active ? "success" : "info"
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Failed to update invariant", "error");
    } finally {
      setBusy(false);
    }
  };

  const handleEvaluateUpgrade = async (id: string) => {
    setBusy(true);
    try {
      const res = await sentinelApi.evaluateUpgrade(id);
      setState(res.state);
      await refreshAuditAndEvm();
      showToast(
        `${res.upgrade.code}: ${res.certificate.decision} (EIP-712 ${res.certificate.certificateId})`,
        res.certificate.decision === "APPROVED" ? "success" : "error"
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Upgrade evaluation failed", "error");
    } finally {
      setBusy(false);
    }
  };

  const handleExecutePlaybook = async (id: string) => {
    setBusy(true);
    try {
      const res = await sentinelApi.executePlaybook(id);
      setState(res.state);
      await refreshAuditAndEvm();
      showToast(
        `Executed ${res.playbook.code}: on-chain paused=${res.onChainPaused} (${res.playbook.safeBatchCalls.length} Safe calls)`,
        "success"
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Playbook execution failed", "error");
    } finally {
      setBusy(false);
    }
  };

  const handleExportAudit = async () => {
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
      showToast(err instanceof Error ? err.message : "Audit export failed", "error");
    }
  };

  if (error) {
    return (
      <div style={{ padding: 48, maxWidth: 640, margin: "0 auto" }}>
        <div className="panel" style={{ borderColor: "var(--red)" }}>
          <h2 className="display" style={{ margin: "0 0 8px", color: "var(--red)" }}>
            API Link Interrupted
          </h2>
          <p className="mono" style={{ fontSize: 12, color: "var(--muted)" }}>{error}</p>
          <button className="btn btn-red" onClick={() => window.location.reload()}>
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

      {/* 6-Tab Navigation */}
      <nav className="tab-bar" role="tablist">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              role="tab"
              aria-selected={active}
              className={`tab-btn ${active ? "active" : ""}`}
              onClick={() => setActiveTab(tab.id)}
            >
              <Icon size={14} />
              {tab.label}
              {tab.count !== undefined && <span className="tab-count">{tab.count}</span>}
            </button>
          );
        })}
      </nav>

      {/* Main Workspace */}
      <main className="war-main">
        {activeTab === "twin" && (
          <ContagionGraphTab
            twin={state.twin}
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
          />
        )}

        {activeTab === "invariants" && (
          <InvariantCompilerTab
            findings={state.findings}
            invariants={state.invariants}
            busy={busy}
            onSynthesize={handleSynthesize}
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
          />
        )}
      </main>

      {toast && (
        <div className={`toast ${toast.kind === "success" ? "success" : toast.kind === "error" ? "error" : ""}`}>
          {toast.msg}
        </div>
      )}
    </div>
  );
}
