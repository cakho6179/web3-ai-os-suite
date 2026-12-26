import { useCallback, useEffect, useState } from "react";
import {
  Activity,
  Bot,
  FileCheck2,
  Layers,
  Shield,
  ShieldCheck,
  X,
} from "lucide-react";
import type { AuditEntry, AuditVerificationResult } from "@hackathon/core";
import type {
  CompiledContractArtifact,
  VaultGuardrailConfig,
} from "@hackathon/web3-core";
import { ApiError, curatorApi } from "./client/api.js";
import { fmtUsd } from "./client/format.js";
import { GuardrailsSolidityTab } from "./components/GuardrailsSolidityTab.js";
import {
  LpTransparencyTab,
  type ProofVerifyResult,
} from "./components/LpTransparencyTab.js";
import { MultiAgentRebalanceTab } from "./components/MultiAgentRebalanceTab.js";
import { RoleTimelockTab } from "./components/RoleTimelockTab.js";
import { StressSimulatorTab } from "./components/StressSimulatorTab.js";
import { VaultAllocationTab } from "./components/VaultAllocationTab.js";
import type { CuratorTabId, HydratedCuratorState } from "./shared/types.js";

interface ToastMessage {
  kind: "info" | "success" | "error";
  text: string;
}

export function App() {
  const [state, setState] = useState<HydratedCuratorState | null>(null);
  const [contracts, setContracts] = useState<CompiledContractArtifact[]>([]);
  const [auditEntries, setAuditEntries] = useState<AuditEntry[]>([]);
  const [auditVerification, setAuditVerification] =
    useState<AuditVerificationResult | null>(null);
  const [verifications, setVerifications] = useState<
    Record<string, ProofVerifyResult>
  >({});

  const [activeVaultId, setActiveVaultId] = useState("vault-usdc-prime");
  const [activeTab, setActiveTab] = useState<CuratorTabId>("allocation");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<ToastMessage | null>(null);

  const refreshAudit = useCallback(async () => {
    const auditRes = await curatorApi.getAudit();
    setAuditEntries(auditRes.entries);
    setAuditVerification(auditRes.verification);
  }, []);

  const loadInitial = useCallback(async () => {
    try {
      setError(null);
      const [hydrated, contractRes, auditRes] = await Promise.all([
        curatorApi.getState(),
        curatorApi.getContracts(),
        curatorApi.getAudit(),
      ]);
      setState(hydrated);
      setContracts(contractRes.contracts);
      setAuditEntries(auditRes.entries);
      setAuditVerification(auditRes.verification);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }, []);

  useEffect(() => {
    void loadInitial();
  }, [loadInitial]);

  const activeVault =
    state?.vaults.find((v) => v.id === activeVaultId) ?? state?.vaults[0] ?? null;

  const handleRunStress = async (payload: {
    vaultId: string;
    scenarioName?: string;
    presetKey?: string;
    collateralDepegPct: number;
    ethCrashPct: number;
    dexLiquidityDropPct: number;
    oracleFreeze: boolean;
    whaleRedemptionPct: number;
  }) => {
    setBusy(true);
    try {
      const res = await curatorApi.runStressTest(payload);
      setState(res.state);
      await refreshAudit();
      setToast({
        kind: res.scenario.result.withdrawalQueueFrozen ? "error" : "success",
        text: `Stress test "${res.scenario.name}" completed — Bad Debt: ${fmtUsd(res.scenario.result.totalBadDebtUsd, true)} (${res.scenario.result.badDebtBps} bps).`,
      });
    } catch (err) {
      setToast({
        kind: "error",
        text: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setBusy(false);
    }
  };

  const handleSynthesize = async () => {
    if (!activeVault) return;
    setBusy(true);
    try {
      const res = await curatorApi.synthesizeProposals({
        vaultId: activeVault.id,
        scenarioId: activeVault.latestScenario?.id,
      });
      setState(res.state);
      await refreshAudit();
      setToast({
        kind: "success",
        text: `Synthesized ${res.proposals.length} rebalance proposals for ${activeVault.name}.`,
      });
    } catch (err) {
      setToast({
        kind: "error",
        text: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setBusy(false);
    }
  };

  const handleTestUnsafe55 = async () => {
    if (!activeVault) return;
    const targetMarket =
      activeVault.markets.find((m) => m.collateralDepegSensitive) ??
      activeVault.markets[0];
    if (!targetMarket) return;

    setBusy(true);
    try {
      const res = await curatorApi.submitCustomProposal({
        vaultId: activeVault.id,
        scenarioId: activeVault.latestScenario?.id,
        title: `Unsafe Concentration Test: 55% in ${targetMarket.collateral}`,
        targetMarketId: targetMarket.id,
        targetAllocationPct: 55,
      });
      setState(res.state);
      await refreshAudit();
      setToast({
        kind: "info",
        text: `Custom proposal ${res.proposal.id} allowed by current guardrails.`,
      });
    } catch (err) {
      if (err instanceof ApiError && err.status === 422) {
        const refreshed = await curatorApi.getState();
        setState(refreshed);
        await refreshAudit();
        setToast({
          kind: "error",
          text: `HTTP 422 BLOCKED — ${err.message}`,
        });
      } else {
        setToast({
          kind: "error",
          text: err instanceof Error ? err.message : String(err),
        });
      }
    } finally {
      setBusy(false);
    }
  };

  const handleExecuteProposal = async (id: string) => {
    setBusy(true);
    try {
      const res = await curatorApi.executeProposal(id);
      setState(res.state);
      await refreshAudit();
      if (res.proof) {
        setToast({
          kind: "success",
          text: `Sentinel Fast-Path executed! Signed EIP-712 Proof Card ${res.proof.id} issued.`,
        });
      } else if (res.timelock) {
        setToast({
          kind: "info",
          text: `Queued Curator Timelock ${res.timelock.id} with submitCap() calldata.`,
        });
      }
    } catch (err) {
      setToast({
        kind: "error",
        text: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setBusy(false);
    }
  };

  const handleAcceptTimelock = async (id: string) => {
    setBusy(true);
    try {
      const res = await curatorApi.acceptTimelock(id);
      setState(res.state);
      await refreshAudit();
      setToast({
        kind: "success",
        text: `Accepted matured timelock ${res.timelock.id}. Supply cap updated on ${res.timelock.marketLabel}.`,
      });
    } catch (err) {
      setToast({
        kind: "error",
        text: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setBusy(false);
    }
  };

  const handleVerifyProof = async (id: string) => {
    setBusy(true);
    try {
      const res = await curatorApi.verifyProof(id);
      setVerifications((prev) => ({ ...prev, [id]: res }));
      await refreshAudit();
      setToast({
        kind: res.valid ? "success" : "error",
        text: res.valid
          ? `EIP-712 signature for ${id} verified against signer ${res.signer.slice(0, 10)}…`
          : `EIP-712 signature verification FAILED for ${id}.`,
      });
    } catch (err) {
      setToast({
        kind: "error",
        text: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setBusy(false);
    }
  };

  const handleUpdateGuardrails = async (patch: Partial<VaultGuardrailConfig>) => {
    setBusy(true);
    try {
      const res = await curatorApi.updateGuardrails(patch);
      setState(res.state);
      await refreshAudit();
      setToast({
        kind: "success",
        text: `Updated guardrails: Cap ${res.guardrails.maxSingleCollateralPct}% / Floor ${res.guardrails.minInstantLiquidityPct}% / Bad Debt ${res.guardrails.maxProjectedBadDebtBps} bps.`,
      });
    } catch (err) {
      setToast({
        kind: "error",
        text: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setBusy(false);
    }
  };

  const handleExportAudit = async () => {
    const bundle = await curatorApi.exportAudit();
    const blob = new Blob([JSON.stringify(bundle, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `curator-os-audit-${new Date().toISOString().slice(0, 10)}.json`;
    link.click();
    URL.revokeObjectURL(url);
    setToast({
      kind: "success",
      text: `Exported ${bundle.entries.length} SHA-256 verified audit entries.`,
    });
  };

  if (error) {
    return (
      <div className="workspace" style={{ maxWidth: 680, paddingTop: 60 }}>
        <div className="warning-banner">
          <div>
            <strong>CuratorOS API Unreachable</strong>
            <div style={{ fontSize: 12.5, marginTop: 4 }}>{error}</div>
          </div>
          <button className="btn btn-sm" onClick={() => void loadInitial()}>
            Retry
          </button>
        </div>
      </div>
    );
  }

  if (!state || !activeVault) {
    return (
      <div className="workspace" style={{ paddingTop: 60 }}>
        <div className="display" style={{ fontSize: 22 }}>
          Loading CuratorOS institutional ledger…
        </div>
      </div>
    );
  }

  const pendingTimelocks = state.timelocks.filter(
    (t) => t.status === "PENDING_TIMELOCK"
  ).length;
  const activeStressFrozen = Boolean(
    activeVault.latestScenario?.result.withdrawalQueueFrozen
  );

  return (
    <div className="app-shell">
      <header className="masthead">
        <div className="masthead-inner">
          <div className="masthead-top">
            <div className="brand">
              <span className="brand-mark">C</span>
              <div>
                <h1 className="brand-title">CuratorOS</h1>
                <div className="brand-sub">
                  ERC-4626 Vault Curator · Risk-Ops Terminal
                </div>
              </div>
            </div>

            <div className="masthead-meta">
              <div className="vault-switcher" role="group" aria-label="Vault selector">
                {state.vaults.map((v) => (
                  <button
                    key={v.id}
                    className={`vault-switch-btn ${
                      activeVault.id === v.id ? "active" : ""
                    }`}
                    onClick={() => setActiveVaultId(v.id)}
                  >
                    <span>{v.asset === "USDC" ? "USDC Prime" : "ETH Yield"}</span>
                    <span className="tvl-tag">
                      {fmtUsd(v.metrics.totalAssetsUsd, true)}
                    </span>
                  </button>
                ))}
              </div>

              <span className="status-chip mono">
                <span
                  className={`status-dot ${state.auditIntegrity ? "" : "crimson"}`}
                />
                Audit: {state.auditCount}
              </span>
              <span className="status-chip mono">
                <span className="status-dot" />
                solc: {contracts.length}
              </span>
            </div>
          </div>

          <nav className="tab-bar" aria-label="Primary navigation">
            <button
              className={`tab-btn ${activeTab === "allocation" ? "active" : ""}`}
              onClick={() => setActiveTab("allocation")}
            >
              <Layers size={14} />
              Vault Allocation Canvas
            </button>
            <button
              className={`tab-btn ${activeTab === "stress" ? "active" : ""}`}
              onClick={() => setActiveTab("stress")}
            >
              <Activity size={14} />
              Contagion &amp; Stress Simulator
              {activeStressFrozen && <span className="tab-badge crimson">FREEZE</span>}
            </button>
            <button
              className={`tab-btn ${activeTab === "agents" ? "active" : ""}`}
              onClick={() => setActiveTab("agents")}
            >
              <Bot size={14} />
              Multi-Agent Risk &amp; Rebalance
              <span className="tab-badge">
                {state.proposals.filter((p) => p.vaultId === activeVault.id).length}
              </span>
            </button>
            <button
              className={`tab-btn ${activeTab === "timelock" ? "active" : ""}`}
              onClick={() => setActiveTab("timelock")}
            >
              <Shield size={14} />
              Role &amp; Timelock Console
              {pendingTimelocks > 0 && (
                <span className="tab-badge amber">{pendingTimelocks}</span>
              )}
            </button>
            <button
              className={`tab-btn ${activeTab === "proofs" ? "active" : ""}`}
              onClick={() => setActiveTab("proofs")}
            >
              <FileCheck2 size={14} />
              LP Transparency Hub
              <span className="tab-badge emerald">{state.proofs.length}</span>
            </button>
            <button
              className={`tab-btn ${activeTab === "governance" ? "active" : ""}`}
              onClick={() => setActiveTab("governance")}
            >
              <ShieldCheck size={14} />
              Guardrails, Solidity &amp; Audit
            </button>
          </nav>
        </div>
      </header>

      <main className="workspace">
        {toast && (
          <div
            className={`toast-banner ${
              toast.kind === "error"
                ? "error"
                : toast.kind === "success"
                  ? "success"
                  : ""
            }`}
          >
            <span>{toast.text}</span>
            <button
              className="btn btn-sm"
              style={{ border: 0, background: "transparent", padding: 2 }}
              onClick={() => setToast(null)}
              aria-label="Dismiss notification"
            >
              <X size={14} />
            </button>
          </div>
        )}

        {activeTab === "allocation" && (
          <VaultAllocationTab
            vault={activeVault}
            guardrails={state.guardrails}
            onGoStress={() => setActiveTab("stress")}
          />
        )}

        {activeTab === "stress" && (
          <StressSimulatorTab
            vault={activeVault}
            busy={busy}
            onRunStress={handleRunStress}
            onGoAgents={() => setActiveTab("agents")}
          />
        )}

        {activeTab === "agents" && (
          <MultiAgentRebalanceTab
            vault={activeVault}
            alerts={state.alerts}
            proposals={state.proposals}
            busy={busy}
            onSynthesize={handleSynthesize}
            onTestUnsafe55={handleTestUnsafe55}
            onExecuteProposal={handleExecuteProposal}
          />
        )}

        {activeTab === "timelock" && (
          <RoleTimelockTab
            vault={activeVault}
            proposals={state.proposals}
            timelocks={state.timelocks}
            busy={busy}
            onExecuteProposal={handleExecuteProposal}
            onAcceptTimelock={handleAcceptTimelock}
          />
        )}

        {activeTab === "proofs" && (
          <LpTransparencyTab
            proofs={state.proofs}
            verifications={verifications}
            busy={busy}
            onVerifyProof={handleVerifyProof}
          />
        )}

        {activeTab === "governance" && (
          <GuardrailsSolidityTab
            guardrails={state.guardrails}
            contracts={contracts}
            auditVerification={auditVerification}
            auditEntries={auditEntries}
            busy={busy}
            onUpdateGuardrails={handleUpdateGuardrails}
            onExportAudit={handleExportAudit}
          />
        )}
      </main>
    </div>
  );
}
