import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  Bot,
  Command,
  Cpu,
  FileCheck2,
  Layers,
  Radio,
  RotateCw,
  Shield,
  ShieldCheck,
  Wallet,
  X,
} from "lucide-react";
import type { AuditEntry, AuditVerificationResult } from "@hackathon/core";
import {
  connectInjectedWallet,
  hasInjectedWallet,
  signTypedDataWithWallet,
  type AddressHex,
  type CompiledContractArtifact,
  type VaultGuardrailConfig,
} from "@hackathon/web3-core";
import { ApiError, curatorApi } from "./client/api.js";
import { fmtTime, fmtUsd, shortHex } from "./client/format.js";
import {
  computeFiduciaryWorkflow,
  type ProofVerificationSnapshot,
} from "./client/workflow.js";
import { CommandPalette } from "./components/CommandPalette.js";
import { FiduciaryWorkflowRibbon } from "./components/FiduciaryWorkflowRibbon.js";
import { GuardrailsSolidityTab } from "./components/GuardrailsSolidityTab.js";
import { LpProofDrawer } from "./components/LpProofDrawer.js";
import { LpTransparencyTab } from "./components/LpTransparencyTab.js";
import { MultiAgentRebalanceTab } from "./components/MultiAgentRebalanceTab.js";
import { RoleTimelockTab } from "./components/RoleTimelockTab.js";
import { StressSimulatorTab } from "./components/StressSimulatorTab.js";
import { VaultAllocationTab } from "./components/VaultAllocationTab.js";
import type {
  CuratorEvmStatus,
  CuratorTabId,
  HydratedCuratorState,
  LiveYieldSyncReport,
  LpRiskProofCard,
} from "./shared/types.js";

interface ToastMessage {
  kind: "info" | "success" | "error";
  text: string;
  retry?: () => void;
}

const TAB_ORDER: CuratorTabId[] = [
  "allocation",
  "stress",
  "agents",
  "timelock",
  "proofs",
  "governance",
];

const SSE_TOPICS = [
  "markets.synced",
  "stress.executed",
  "proposals.synthesized",
  "proposal.allowed",
  "proposal.blocked",
  "proposal.cross_verified",
  "proposal.executed",
  "timelock.queued",
  "timelock.reverted",
  "timelock.accepted",
  "guardrails.updated",
  "proof.memo_generated",
  "proof.cosigned",
] as const;

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName.toLowerCase();
  return (
    tag === "input" ||
    tag === "textarea" ||
    tag === "select" ||
    target.isContentEditable
  );
}

export function App() {
  const [state, setState] = useState<HydratedCuratorState | null>(null);
  const [contracts, setContracts] = useState<CompiledContractArtifact[]>([]);
  const [evmStatus, setEvmStatus] = useState<CuratorEvmStatus | null>(null);
  const [auditEntries, setAuditEntries] = useState<AuditEntry[]>([]);
  const [auditVerification, setAuditVerification] =
    useState<AuditVerificationResult | null>(null);
  const [verifications, setVerifications] = useState<
    Record<string, ProofVerificationSnapshot>
  >({});
  const [lastYieldSync, setLastYieldSync] = useState<LiveYieldSyncReport | null>(
    null
  );

  const [walletAddress, setWalletAddress] = useState<AddressHex | null>(null);
  const [walletChainId, setWalletChainId] = useState<number | null>(null);
  const [walletAvailable, setWalletAvailable] = useState(false);

  const [sseConnected, setSseConnected] = useState(false);
  const [lastSseEventAt, setLastSseEventAt] = useState<string | null>(null);
  const [ssePulse, setSsePulse] = useState(false);

  const [activeVaultId, setActiveVaultId] = useState("vault-usdc-prime");
  const [activeTab, setActiveTab] = useState<CuratorTabId>("allocation");
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [drawerProofId, setDrawerProofId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const [liveAnnouncement, setLiveAnnouncement] = useState("");

  // Race-condition guards for all async state refreshes
  const requestSeqRef = useRef({
    boot: 0,
    state: 0,
    audit: 0,
    evm: 0,
  });
  const mountedRef = useRef(true);
  const tabListRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const announce = useCallback((text: string) => {
    setLiveAnnouncement(text);
  }, []);

  const notify = useCallback(
    (msg: ToastMessage) => {
      if (!mountedRef.current) return;
      setToast(msg);
      announce(msg.text);
    },
    [announce]
  );

  const refreshState = useCallback(async () => {
    const seq = ++requestSeqRef.current.state;
    const hydrated = await curatorApi.getState();
    if (!mountedRef.current || seq !== requestSeqRef.current.state) return null;
    setState(hydrated);
    return hydrated;
  }, []);

  const refreshAudit = useCallback(async () => {
    const seq = ++requestSeqRef.current.audit;
    const auditRes = await curatorApi.getAudit();
    if (!mountedRef.current || seq !== requestSeqRef.current.audit) return;
    setAuditEntries(auditRes.entries);
    setAuditVerification(auditRes.verification);
  }, []);

  const refreshAuditAndEvm = useCallback(async () => {
    const auditSeq = ++requestSeqRef.current.audit;
    const evmSeq = ++requestSeqRef.current.evm;
    const [auditRes, evmRes] = await Promise.all([
      curatorApi.getAudit(),
      curatorApi.getEvmStatus(),
    ]);
    if (!mountedRef.current) return;
    if (auditSeq === requestSeqRef.current.audit) {
      setAuditEntries(auditRes.entries);
      setAuditVerification(auditRes.verification);
    }
    if (evmSeq === requestSeqRef.current.evm) {
      setEvmStatus(evmRes);
    }
  }, []);

  const loadInitial = useCallback(async () => {
    const bootSeq = ++requestSeqRef.current.boot;
    const stateSeq = ++requestSeqRef.current.state;
    const auditSeq = ++requestSeqRef.current.audit;
    const evmSeq = ++requestSeqRef.current.evm;
    try {
      setError(null);
      setWalletAvailable(hasInjectedWallet());
      const [hydrated, contractRes, auditRes, evmRes] = await Promise.all([
        curatorApi.getState(),
        curatorApi.getContracts(),
        curatorApi.getAudit(),
        curatorApi.getEvmStatus(),
      ]);
      if (!mountedRef.current || bootSeq !== requestSeqRef.current.boot) return;
      if (stateSeq === requestSeqRef.current.state) {
        setState(hydrated);
      }
      setContracts(contractRes.contracts);
      if (auditSeq === requestSeqRef.current.audit) {
        setAuditEntries(auditRes.entries);
        setAuditVerification(auditRes.verification);
      }
      if (evmSeq === requestSeqRef.current.evm) {
        setEvmStatus(evmRes);
      }
      announce("CuratorOS institutional ledger loaded.");
    } catch (err) {
      if (!mountedRef.current || bootSeq !== requestSeqRef.current.boot) return;
      setError(err instanceof Error ? err.message : String(err));
    }
  }, [announce]);

  useEffect(() => {
    void loadInitial();
  }, [loadInitial]);

  // Global keyboard shortcuts: Ctrl/Cmd+K palette, 1-6 tabs, Esc dismiss
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaletteOpen((prev) => !prev);
        return;
      }

      if (e.key === "Escape") {
        if (paletteOpen) {
          e.preventDefault();
          setPaletteOpen(false);
        } else if (drawerProofId) {
          e.preventDefault();
          setDrawerProofId(null);
        } else if (toast) {
          setToast(null);
        }
        return;
      }

      if (paletteOpen || drawerProofId || e.metaKey || e.ctrlKey || e.altKey) {
        return;
      }
      if (isEditableTarget(e.target)) return;

      const digit = Number(e.key);
      if (Number.isInteger(digit) && digit >= 1 && digit <= TAB_ORDER.length) {
        const targetTab = TAB_ORDER[digit - 1];
        if (targetTab) {
          e.preventDefault();
          setActiveTab(targetTab);
        }
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [paletteOpen, drawerProofId, toast]);

  useEffect(() => {
    if (typeof EventSource === "undefined") return;
    const source = new EventSource("/api/events");
    let pulseTimer: ReturnType<typeof setTimeout> | undefined;

    const triggerPulse = () => {
      setLastSseEventAt(new Date().toISOString());
      setSsePulse(true);
      if (pulseTimer) clearTimeout(pulseTimer);
      pulseTimer = setTimeout(() => setSsePulse(false), 900);
    };

    const onOpen = () => {
      setSseConnected(true);
      triggerPulse();
    };
    const onError = () => {
      setSseConnected(false);
    };
    const onTopicEvent = () => {
      triggerPulse();
    };

    source.addEventListener("open", onOpen);
    source.addEventListener("error", onError);
    source.addEventListener("message", onTopicEvent);
    for (const topic of SSE_TOPICS) {
      source.addEventListener(topic, onTopicEvent);
    }

    return () => {
      if (pulseTimer) clearTimeout(pulseTimer);
      source.removeEventListener("open", onOpen);
      source.removeEventListener("error", onError);
      source.removeEventListener("message", onTopicEvent);
      for (const topic of SSE_TOPICS) {
        source.removeEventListener(topic, onTopicEvent);
      }
      source.close();
    };
  }, []);

  const activeVault =
    state?.vaults.find((v) => v.id === activeVaultId) ?? state?.vaults[0] ?? null;

  const workflowProgress = useMemo(() => {
    if (!state || !activeVault) return null;
    return computeFiduciaryWorkflow({
      vault: activeVault,
      proposals: state.proposals,
      proofs: state.proofs,
      verifications,
    });
  }, [state, activeVault, verifications]);

  const activeDrawerProof = useMemo(() => {
    if (!state || !drawerProofId) return null;
    return state.proofs.find((p) => p.id === drawerProofId) ?? null;
  }, [state, drawerProofId]);

  const handleConnectWallet = useCallback(async () => {
    try {
      if (!hasInjectedWallet()) {
        notify({
          kind: "error",
          text: "No EIP-1193 wallet detected. Install MetaMask, Rabby, or Coinbase Wallet to co-sign EIP-712 proof cards.",
        });
        return;
      }
      const connected = await connectInjectedWallet();
      if (!mountedRef.current) return;
      setWalletAddress(connected.address);
      setWalletChainId(connected.chainId);
      setWalletAvailable(true);
      notify({
        kind: "success",
        text: `Connected wallet ${shortHex(connected.address, 8, 6)} on chain ${connected.chainId}.`,
      });
    } catch (err) {
      notify({
        kind: "error",
        text: err instanceof Error ? err.message : String(err),
      });
    }
  }, [notify]);

  const handleSyncYields = useCallback(async () => {
    setBusy(true);
    const stateSeq = ++requestSeqRef.current.state;
    try {
      const res = await curatorApi.syncLiveYields();
      if (mountedRef.current && stateSeq === requestSeqRef.current.state) {
        setState(res.state);
      }
      setLastYieldSync(res.report);
      await refreshAudit();
      notify({
        kind: res.report.source === "live-defillama" ? "success" : "info",
        text: `Yield sync complete (${res.report.source}): ${res.report.matchedPoolsCount} live pool match(es) across ${res.report.updatedMarkets.length} markets.`,
      });
    } catch (err) {
      notify({
        kind: "error",
        text: err instanceof Error ? err.message : String(err),
        retry: () => void handleSyncYields(),
      });
    } finally {
      if (mountedRef.current) setBusy(false);
    }
  }, [notify, refreshAudit]);

  const handleRunStress = useCallback(
    async (payload: {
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
      const stateSeq = ++requestSeqRef.current.state;
      try {
        const res = await curatorApi.runStressTest(payload);
        if (mountedRef.current && stateSeq === requestSeqRef.current.state) {
          setState(res.state);
        }
        await refreshAudit();
        notify({
          kind: res.scenario.result.withdrawalQueueFrozen ? "error" : "success",
          text: `Stress test "${res.scenario.name}" completed — Bad Debt: ${fmtUsd(res.scenario.result.totalBadDebtUsd, true)} (${res.scenario.result.badDebtBps} bps).`,
        });
      } catch (err) {
        notify({
          kind: "error",
          text: err instanceof Error ? err.message : String(err),
          retry: () => void handleRunStress(payload),
        });
      } finally {
        if (mountedRef.current) setBusy(false);
      }
    },
    [notify, refreshAudit]
  );

  const handleSynthesize = useCallback(async () => {
    if (!activeVault) return;
    setBusy(true);
    const stateSeq = ++requestSeqRef.current.state;
    try {
      const res = await curatorApi.synthesizeProposals({
        vaultId: activeVault.id,
        scenarioId: activeVault.latestScenario?.id,
      });
      if (mountedRef.current && stateSeq === requestSeqRef.current.state) {
        setState(res.state);
      }
      await refreshAudit();
      notify({
        kind: "success",
        text: `Synthesized ${res.proposals.length} rebalance proposals for ${activeVault.name}.`,
      });
    } catch (err) {
      notify({
        kind: "error",
        text: err instanceof Error ? err.message : String(err),
        retry: () => void handleSynthesize(),
      });
    } finally {
      if (mountedRef.current) setBusy(false);
    }
  }, [activeVault, notify, refreshAudit]);

  const handleTestUnsafe55 = useCallback(async () => {
    if (!activeVault) return;
    const targetMarket =
      activeVault.markets.find((m) => m.collateralDepegSensitive) ??
      activeVault.markets[0];
    if (!targetMarket) return;

    setBusy(true);
    const stateSeq = ++requestSeqRef.current.state;
    try {
      const res = await curatorApi.submitCustomProposal({
        vaultId: activeVault.id,
        scenarioId: activeVault.latestScenario?.id,
        title: `Unsafe Concentration Test: 55% in ${targetMarket.collateral}`,
        targetMarketId: targetMarket.id,
        targetAllocationPct: 55,
      });
      if (mountedRef.current && stateSeq === requestSeqRef.current.state) {
        setState(res.state);
      }
      await refreshAudit();
      notify({
        kind: "info",
        text: `Custom proposal ${res.proposal.id} allowed by current guardrails.`,
      });
    } catch (err) {
      if (err instanceof ApiError && err.status === 422) {
        await refreshState();
        await refreshAudit();
        notify({
          kind: "error",
          text: `HTTP 422 BLOCKED — ${err.message}`,
        });
      } else {
        notify({
          kind: "error",
          text: err instanceof Error ? err.message : String(err),
          retry: () => void handleTestUnsafe55(),
        });
      }
    } finally {
      if (mountedRef.current) setBusy(false);
    }
  }, [activeVault, notify, refreshAudit, refreshState]);

  const handleCrossVerify = useCallback(
    async (id: string) => {
      setBusy(true);
      const stateSeq = ++requestSeqRef.current.state;
      try {
        const res = await curatorApi.crossVerifyProposal(id);
        if (mountedRef.current && stateSeq === requestSeqRef.current.state) {
          setState(res.state);
        }
        await refreshAudit();
        const sLabel = res.report.sentinelCheck.reachable
          ? res.report.sentinelCheck.approved
            ? "ALLOW"
            : "DENY"
          : "OFFLINE";
        const aLabel = res.report.aegisCheck.reachable
          ? res.report.aegisCheck.approved
            ? "ALLOW"
            : "DENY"
          : "OFFLINE";
        notify({
          kind: res.report.overallApproved ? "success" : "info",
          text: `Cross-OS verification for ${id}: SentinelTwin=${sLabel} · AegisMesh=${aLabel}.`,
        });
      } catch (err) {
        notify({
          kind: "error",
          text: err instanceof Error ? err.message : String(err),
          retry: () => void handleCrossVerify(id),
        });
      } finally {
        if (mountedRef.current) setBusy(false);
      }
    },
    [notify, refreshAudit]
  );

  const handleExecuteProposal = useCallback(
    async (id: string) => {
      setBusy(true);
      const stateSeq = ++requestSeqRef.current.state;
      try {
        const res = await curatorApi.executeProposal(id);
        if (mountedRef.current && stateSeq === requestSeqRef.current.state) {
          setState(res.state);
        }
        await refreshAuditAndEvm();
        if (res.proof) {
          notify({
            kind: "success",
            text: `Sentinel Fast-Path executed on Cancun EVM (${res.evmReceipts?.length ?? 0} tx)! Proof ${res.proof.id} anchored=${Boolean(res.proof.evmAnchoredOnChain)}.`,
          });
        } else if (res.timelock) {
          notify({
            kind: "info",
            text: `Queued Curator Timelock ${res.timelock.id} with live EVM submitCap() transaction.`,
          });
        }
      } catch (err) {
        notify({
          kind: "error",
          text: err instanceof Error ? err.message : String(err),
          retry: () => void handleExecuteProposal(id),
        });
      } finally {
        if (mountedRef.current) setBusy(false);
      }
    },
    [notify, refreshAuditAndEvm]
  );

  const handleAcceptTimelock = useCallback(
    async (id: string, advanceEvmClock: boolean) => {
      setBusy(true);
      const stateSeq = ++requestSeqRef.current.state;
      try {
        const res = await curatorApi.acceptTimelock(id, advanceEvmClock);
        if (mountedRef.current && stateSeq === requestSeqRef.current.state) {
          setState(res.state);
        }
        await refreshAuditAndEvm();
        notify({
          kind: "success",
          text: `Accepted matured timelock ${res.timelock.id} on Cancun EVM. Supply cap updated on ${res.timelock.marketLabel}.`,
        });
      } catch (err) {
        if (err instanceof ApiError && err.status === 409) {
          await refreshState();
          await refreshAuditAndEvm();
          notify({
            kind: "error",
            text: `HTTP 409 REVERTED — ${err.message}`,
          });
        } else {
          notify({
            kind: "error",
            text: err instanceof Error ? err.message : String(err),
            retry: () => void handleAcceptTimelock(id, advanceEvmClock),
          });
        }
      } finally {
        if (mountedRef.current) setBusy(false);
      }
    },
    [notify, refreshAuditAndEvm, refreshState]
  );

  const handleVerifyProof = useCallback(
    async (id: string) => {
      setBusy(true);
      try {
        const res = await curatorApi.verifyProof(id);
        if (mountedRef.current) {
          setVerifications((prev) => ({ ...prev, [id]: res }));
        }
        await refreshAuditAndEvm();
        notify({
          kind: res.valid ? "success" : "error",
          text: res.valid
            ? `EIP-712 signature for ${id} verified against ${shortHex(res.signer, 8, 6)}${res.evmAnchoredVerified ? " (anchoredProofs confirmed)" : ""}.`
            : `EIP-712 signature verification FAILED for ${id}.`,
        });
      } catch (err) {
        notify({
          kind: "error",
          text: err instanceof Error ? err.message : String(err),
          retry: () => void handleVerifyProof(id),
        });
      } finally {
        if (mountedRef.current) setBusy(false);
      }
    },
    [notify, refreshAuditAndEvm]
  );

  const handleGenerateMemo = useCallback(
    async (id: string) => {
      setBusy(true);
      const stateSeq = ++requestSeqRef.current.state;
      try {
        const res = await curatorApi.generateProofMemo(id);
        if (mountedRef.current && stateSeq === requestSeqRef.current.state) {
          setState(res.state);
        }
        await refreshAudit();
        notify({
          kind: "success",
          text: `Institutional LP Risk Memo generated for ${id} via ${res.memo.provider} (${res.memo.mode}).`,
        });
      } catch (err) {
        notify({
          kind: "error",
          text: err instanceof Error ? err.message : String(err),
          retry: () => void handleGenerateMemo(id),
        });
      } finally {
        if (mountedRef.current) setBusy(false);
      }
    },
    [notify, refreshAudit]
  );

  const handleCoSignProof = useCallback(
    async (card: LpRiskProofCard) => {
      setBusy(true);
      const stateSeq = ++requestSeqRef.current.state;
      try {
        let signer = walletAddress;
        if (!signer) {
          if (!hasInjectedWallet()) {
            notify({
              kind: "error",
              text: "Connect an EIP-1193 wallet (MetaMask / Rabby) to co-sign proof cards.",
            });
            return;
          }
          const connected = await connectInjectedWallet();
          signer = connected.address;
          setWalletAddress(connected.address);
          setWalletChainId(connected.chainId);
        }

        const signature = await signTypedDataWithWallet(signer, card.envelope);
        const res = await curatorApi.coSignProof(card.id, { signer, signature });
        if (mountedRef.current && stateSeq === requestSeqRef.current.state) {
          setState(res.state);
        }
        await refreshAudit();
        notify({
          kind: "success",
          text: `Proof ${card.id} co-signed and verified for ${shortHex(res.coSigner.signer, 8, 6)}.`,
        });
      } catch (err) {
        notify({
          kind: "error",
          text: err instanceof Error ? err.message : String(err),
        });
      } finally {
        if (mountedRef.current) setBusy(false);
      }
    },
    [notify, refreshAudit, walletAddress]
  );

  const handleUpdateGuardrails = useCallback(
    async (patch: Partial<VaultGuardrailConfig>) => {
      setBusy(true);
      const stateSeq = ++requestSeqRef.current.state;
      try {
        const res = await curatorApi.updateGuardrails(patch);
        if (mountedRef.current && stateSeq === requestSeqRef.current.state) {
          setState(res.state);
        }
        await refreshAudit();
        notify({
          kind: "success",
          text: `Updated guardrails: Cap ${res.guardrails.maxSingleCollateralPct}% / Floor ${res.guardrails.minInstantLiquidityPct}% / Bad Debt ${res.guardrails.maxProjectedBadDebtBps} bps.`,
        });
      } catch (err) {
        notify({
          kind: "error",
          text: err instanceof Error ? err.message : String(err),
        });
      } finally {
        if (mountedRef.current) setBusy(false);
      }
    },
    [notify, refreshAudit]
  );

  const handleExportAudit = useCallback(async () => {
    try {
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
      notify({
        kind: "success",
        text: `Exported ${bundle.entries.length} SHA-256 verified audit entries.`,
      });
    } catch (err) {
      notify({
        kind: "error",
        text: err instanceof Error ? err.message : String(err),
        retry: () => void handleExportAudit(),
      });
    }
  }, [notify]);

  const handleTabKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const idx = TAB_ORDER.indexOf(activeTab);
    let nextIdx = -1;
    if (e.key === "ArrowRight") nextIdx = (idx + 1) % TAB_ORDER.length;
    else if (e.key === "ArrowLeft")
      nextIdx = (idx - 1 + TAB_ORDER.length) % TAB_ORDER.length;
    else if (e.key === "Home") nextIdx = 0;
    else if (e.key === "End") nextIdx = TAB_ORDER.length - 1;
    if (nextIdx >= 0) {
      e.preventDefault();
      const nextTab = TAB_ORDER[nextIdx]!;
      setActiveTab(nextTab);
      requestAnimationFrame(() => {
        tabListRef.current
          ?.querySelector<HTMLButtonElement>(`#tab-${nextTab}`)
          ?.focus();
      });
    }
  };

  if (error) {
    return (
      <div className="workspace" style={{ maxWidth: 680, paddingTop: 60 }}>
        <div className="warning-banner" role="alert">
          <div style={{ flex: 1 }}>
            <strong>CuratorOS API Unreachable</strong>
            <div style={{ fontSize: 12.5, marginTop: 4 }}>{error}</div>
          </div>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => void loadInitial()}
          >
            <RotateCw size={13} />
            Retry
          </button>
        </div>
      </div>
    );
  }

  if (!state || !activeVault || !workflowProgress) {
    return (
      <div
        className="workspace"
        style={{ paddingTop: 60 }}
        role="status"
        aria-live="polite"
      >
        <div className="display" style={{ fontSize: 22 }}>
          Loading CuratorOS institutional ledger…
        </div>
      </div>
    );
  }

  const vaultProposals = state.proposals.filter((p) => p.vaultId === activeVault.id);
  const pendingTimelocks = state.timelocks.filter(
    (t) => t.status === "PENDING_TIMELOCK"
  ).length;
  const activeStressFrozen = Boolean(
    activeVault.latestScenario?.result.withdrawalQueueFrozen
  );
  const executableSentinel = vaultProposals.find(
    (p) => p.rolePath === "SENTINEL_FAST_PATH" && p.status === "PROPOSED"
  );
  const latestVaultProof =
    state.proofs.find((p) => p.vaultId === activeVault.id) ?? state.proofs[0] ?? null;

  const tabs: Array<{
    id: CuratorTabId;
    label: string;
    shortcut: string;
    icon: React.ReactNode;
    badge?: { text: string; tone?: "crimson" | "emerald" | "amber" };
  }> = [
    {
      id: "allocation",
      label: "Vault Allocation Canvas",
      shortcut: "1",
      icon: <Layers size={14} aria-hidden="true" />,
    },
    {
      id: "stress",
      label: "Contagion & Stress Simulator",
      shortcut: "2",
      icon: <Activity size={14} aria-hidden="true" />,
      badge: activeStressFrozen ? { text: "FREEZE", tone: "crimson" } : undefined,
    },
    {
      id: "agents",
      label: "Multi-Agent Risk & Rebalance",
      shortcut: "3",
      icon: <Bot size={14} aria-hidden="true" />,
      badge: { text: String(vaultProposals.length) },
    },
    {
      id: "timelock",
      label: "Role & Timelock Console",
      shortcut: "4",
      icon: <Shield size={14} aria-hidden="true" />,
      badge:
        pendingTimelocks > 0
          ? { text: String(pendingTimelocks), tone: "amber" }
          : undefined,
    },
    {
      id: "proofs",
      label: "LP Transparency Hub",
      shortcut: "5",
      icon: <FileCheck2 size={14} aria-hidden="true" />,
      badge: { text: String(state.proofs.length), tone: "emerald" },
    },
    {
      id: "governance",
      label: "Guardrails, Solidity & Audit",
      shortcut: "6",
      icon: <ShieldCheck size={14} aria-hidden="true" />,
    },
  ];

  return (
    <div className="app-shell">
      <div className="sr-only" aria-live="polite" aria-atomic="true">
        {liveAnnouncement}
      </div>

      <header className="masthead">
        <div className="masthead-inner">
          <div className="masthead-top">
            <div className="brand">
              <span className="brand-mark" aria-hidden="true">
                C
              </span>
              <div>
                <h1 className="brand-title">CuratorOS</h1>
                <div className="brand-sub">
                  ERC-4626 Vault Curator · Risk-Ops Terminal
                </div>
              </div>
            </div>

            <div className="masthead-meta">
              <div
                className="vault-switcher"
                role="group"
                aria-label="Active vault selector"
              >
                {state.vaults.map((v) => (
                  <button
                    key={v.id}
                    type="button"
                    aria-pressed={activeVault.id === v.id}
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

              <button
                type="button"
                className="btn btn-sm cmd-trigger-btn"
                onClick={() => setPaletteOpen(true)}
                aria-label="Open Executive Command Palette (Ctrl+K)"
                title="Open Executive Command Palette (Ctrl+K / Cmd+K)"
              >
                <Command size={12} aria-hidden="true" />
                <span>Commands</span>
                <kbd className="kbd-chip">⌘K</kbd>
              </button>

              <span
                className="status-chip mono sse-pill"
                role="status"
                aria-live="polite"
                title={
                  lastSseEventAt
                    ? `Last SSE event at ${fmtTime(lastSseEventAt)}`
                    : "EventSource(/api/events)"
                }
              >
                <span
                  className={`status-dot ${
                    sseConnected ? (ssePulse ? "sse-pulse" : "") : "amber"
                  }`}
                />
                <Radio size={11} aria-hidden="true" />
                {sseConnected ? "SSE Live" : "SSE Wait"}
              </span>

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

              <button
                type="button"
                className={`btn btn-sm wallet-btn ${
                  walletAddress ? "btn-emerald" : "btn-cobalt"
                }`}
                onClick={() => void handleConnectWallet()}
                title={
                  walletAddress
                    ? `Connected: ${walletAddress} (chain ${walletChainId ?? "?"})`
                    : walletAvailable
                      ? "Connect MetaMask / EIP-1193 wallet"
                      : "No EIP-1193 wallet detected"
                }
              >
                <Wallet size={13} aria-hidden="true" />
                {walletAddress
                  ? `${shortHex(walletAddress, 6, 4)}${walletChainId ? ` · #${walletChainId}` : ""}`
                  : "Connect Wallet"}
              </button>
            </div>
          </div>

          <div
            ref={tabListRef}
            className="tab-bar"
            role="tablist"
            aria-label="Primary CuratorOS navigation"
            onKeyDown={handleTabKeyDown}
          >
            {tabs.map((tab) => {
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  id={`tab-${tab.id}`}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  aria-controls={`panel-${tab.id}`}
                  tabIndex={isActive ? 0 : -1}
                  className={`tab-btn ${isActive ? "active" : ""}`}
                  onClick={() => setActiveTab(tab.id)}
                >
                  {tab.icon}
                  <span>{tab.label}</span>
                  <kbd className="tab-kbd" aria-hidden="true">
                    {tab.shortcut}
                  </kbd>
                  {tab.badge && (
                    <span className={`tab-badge ${tab.badge.tone ?? ""}`}>
                      {tab.badge.text}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </header>

      <main className="workspace">
        {evmStatus && (
          <div className="evm-strip evm-bar" role="status" aria-label="Embedded EVM status">
            <div className="row-wrap" style={{ gap: 14 }}>
              <span className="pill pill-emerald mono">
                <Cpu size={11} aria-hidden="true" />
                {evmStatus.engine} · {evmStatus.hardfork}
              </span>
              <span className="mono" style={{ fontSize: 11.5 }}>
                <strong>GuardedERC4626Vault:</strong>{" "}
                {shortHex(evmStatus.deployedAddress, 8, 6)}
              </span>
              <span className="mono" style={{ fontSize: 11.5, color: "var(--muted)" }}>
                blk #{evmStatus.blockNumber} · {evmStatus.txCount} tx ·{" "}
                {Number(evmStatus.totalGasUsed).toLocaleString()} gas
              </span>
            </div>
            <div className="row-wrap" style={{ gap: 10 }}>
              <span className="pill pill-cobalt mono">
                anchoredProofs: {evmStatus.anchoredProofsCount}
              </span>
              <span className="mono" style={{ fontSize: 11, color: "var(--muted)" }}>
                {evmStatus.markets.length} markets · {evmStatus.timelockSeconds / 3600}h delay
              </span>
            </div>
          </div>
        )}

        <FiduciaryWorkflowRibbon
          progress={workflowProgress}
          vaultSymbol={activeVault.symbol}
          onNavigate={setActiveTab}
        />

        {toast && (
          <div
            className={`toast-banner ${
              toast.kind === "error"
                ? "error"
                : toast.kind === "success"
                  ? "success"
                  : ""
            }`}
            role={toast.kind === "error" ? "alert" : "status"}
            aria-live={toast.kind === "error" ? "assertive" : "polite"}
          >
            <span style={{ flex: 1 }}>{toast.text}</span>
            <div className="row-wrap" style={{ gap: 6 }}>
              {toast.retry && (
                <button
                  type="button"
                  className="btn btn-sm"
                  disabled={busy}
                  onClick={toast.retry}
                >
                  <RotateCw size={12} />
                  Retry
                </button>
              )}
              <button
                type="button"
                className="btn btn-sm"
                style={{ border: 0, background: "transparent", padding: 3 }}
                onClick={() => setToast(null)}
                aria-label="Dismiss notification"
              >
                <X size={14} />
              </button>
            </div>
          </div>
        )}

        <div
          id={`panel-${activeTab}`}
          role="tabpanel"
          aria-labelledby={`tab-${activeTab}`}
          tabIndex={0}
          className="tab-panel"
        >
          {activeTab === "allocation" && (
            <VaultAllocationTab
              vault={activeVault}
              guardrails={state.guardrails}
              lastYieldSync={lastYieldSync}
              busy={busy}
              onSyncYields={handleSyncYields}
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
              onCrossVerify={handleCrossVerify}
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
              onCrossVerify={handleCrossVerify}
              onAcceptTimelock={handleAcceptTimelock}
            />
          )}

          {activeTab === "proofs" && (
            <LpTransparencyTab
              proofs={state.proofs}
              verifications={verifications}
              walletAddress={walletAddress}
              busy={busy}
              onVerifyProof={handleVerifyProof}
              onGenerateMemo={handleGenerateMemo}
              onCoSignProof={handleCoSignProof}
              onOpenDossier={(card) => setDrawerProofId(card.id)}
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
        </div>
      </main>

      <CommandPalette
        open={paletteOpen}
        busy={busy}
        vaultName={activeVault.name}
        hasProof={Boolean(latestVaultProof)}
        hasExecutableSentinel={Boolean(executableSentinel)}
        hasProposal={vaultProposals.length > 0}
        onClose={() => setPaletteOpen(false)}
        onNavigate={setActiveTab}
        onSyncYields={handleSyncYields}
        onRunBlackSwan={() =>
          handleRunStress({
            vaultId: activeVault.id,
            scenarioName:
              "Black-Swan (PT-USDe / ezETH -25% + Liq -65% + Oracle Freeze)",
            presetKey: "black-swan",
            collateralDepegPct: 25,
            ethCrashPct: 30,
            dexLiquidityDropPct: 65,
            oracleFreeze: true,
            whaleRedemptionPct: 25,
          })
        }
        onSynthesize={handleSynthesize}
        onTestUnsafe55={handleTestUnsafe55}
        onExecuteSentinel={async () => {
          if (executableSentinel) {
            await handleExecuteProposal(executableSentinel.id);
          }
        }}
        onVerifyLatestProof={async () => {
          if (latestVaultProof) {
            await handleVerifyProof(latestVaultProof.id);
          }
        }}
        onCrossVerify={async () => {
          const target = vaultProposals[0];
          if (target) await handleCrossVerify(target.id);
        }}
        onOpenLatestDossier={() => {
          if (latestVaultProof) setDrawerProofId(latestVaultProof.id);
        }}
        onExportAudit={handleExportAudit}
        onConnectWallet={handleConnectWallet}
      />

      <LpProofDrawer
        card={activeDrawerProof}
        verification={
          activeDrawerProof ? verifications[activeDrawerProof.id] : undefined
        }
        walletAddress={walletAddress}
        busy={busy}
        onClose={() => setDrawerProofId(null)}
        onVerifyProof={handleVerifyProof}
        onGenerateMemo={handleGenerateMemo}
        onCoSignProof={handleCoSignProof}
      />
    </div>
  );
}
