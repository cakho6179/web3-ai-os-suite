import { useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  Bot,
  Command,
  Download,
  FileCheck2,
  Flame,
  Layers,
  Network,
  RefreshCw,
  Search,
  Shield,
  ShieldBan,
  ShieldCheck,
  Sparkles,
  Wallet,
  X,
  Zap,
} from "lucide-react";
import type { CuratorTabId } from "../shared/types.js";

export interface PaletteCommand {
  id: string;
  group: "Risk Actions" | "Navigation" | "Workspace";
  label: string;
  description: string;
  shortcut?: string;
  accent?: "cobalt" | "amber" | "crimson" | "emerald";
  icon: React.ReactNode;
  disabled?: boolean;
  keywords?: string;
  run: () => void | Promise<void>;
}

interface CommandPaletteProps {
  open: boolean;
  busy: boolean;
  vaultName: string;
  hasProof: boolean;
  hasExecutableSentinel: boolean;
  hasProposal: boolean;
  onClose: () => void;
  onNavigate: (tab: CuratorTabId) => void;
  onSyncYields: () => Promise<void>;
  onRunBlackSwan: () => Promise<void>;
  onSynthesize: () => Promise<void>;
  onTestUnsafe55: () => Promise<void>;
  onExecuteSentinel: () => Promise<void>;
  onVerifyLatestProof: () => Promise<void>;
  onCrossVerify: () => Promise<void>;
  onOpenLatestDossier: () => void;
  onExportAudit: () => Promise<void>;
  onConnectWallet: () => Promise<void>;
}

export function CommandPalette({
  open,
  busy,
  vaultName,
  hasProof,
  hasExecutableSentinel,
  hasProposal,
  onClose,
  onNavigate,
  onSyncYields,
  onRunBlackSwan,
  onSynthesize,
  onTestUnsafe55,
  onExecuteSentinel,
  onVerifyLatestProof,
  onCrossVerify,
  onOpenLatestDossier,
  onExportAudit,
  onConnectWallet,
}: CommandPaletteProps) {
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);

  const commands = useMemo<PaletteCommand[]>(
    () => [
      {
        id: "sync-yields",
        group: "Risk Actions",
        label: "Sync DeFiLlama Yields",
        description: "Pull live Morpho, Euler & Pendle benchmark APYs with offline fallback",
        accent: "emerald",
        icon: <RefreshCw size={14} />,
        disabled: busy,
        keywords: "defillama apy market sync benchmark yield",
        run: async () => {
          onNavigate("allocation");
          await onSyncYields();
        },
      },
      {
        id: "run-black-swan",
        group: "Risk Actions",
        label: "Run Black-Swan Stress Test",
        description: `Inject -25% depeg, -65% DEX depth & oracle freeze into ${vaultName}`,
        accent: "crimson",
        icon: <Flame size={14} />,
        disabled: busy,
        keywords: "stress black swan contagion depeg oracle freeze",
        run: async () => {
          onNavigate("stress");
          await onRunBlackSwan();
        },
      },
      {
        id: "synthesize-rebalance",
        group: "Risk Actions",
        label: "Synthesize Rebalance",
        description: "Run 3 risk agents to emit Sentinel & Curator rebalance proposals",
        accent: "cobalt",
        icon: <Sparkles size={14} />,
        disabled: busy,
        keywords: "agent rebalance synthesize proposal optimal",
        run: async () => {
          onNavigate("agents");
          await onSynthesize();
        },
      },
      {
        id: "test-unsafe-55",
        group: "Risk Actions",
        label: "Test Unsafe 55% Guardrail Block",
        description: "Submit prohibited 55% concentration proposal and verify HTTP 422 revert",
        accent: "crimson",
        icon: <ShieldBan size={14} />,
        disabled: busy,
        keywords: "unsafe 55 guardrail block 422 concentration",
        run: async () => {
          onNavigate("agents");
          await onTestUnsafe55();
        },
      },
      {
        id: "execute-sentinel",
        group: "Risk Actions",
        label: "Execute Sentinel Fast-Path",
        description: hasExecutableSentinel
          ? "Revoke cap & anchor risk proof on embedded EthereumJS Cancun EVM"
          : "No pending Sentinel proposal — synthesize proposals first",
        accent: "amber",
        icon: <Zap size={14} />,
        disabled: busy || !hasExecutableSentinel,
        keywords: "sentinel fast path evm revoke anchor execute",
        run: async () => {
          onNavigate("timelock");
          await onExecuteSentinel();
        },
      },
      {
        id: "cross-os-verify",
        group: "Risk Actions",
        label: "Cross-OS Verify",
        description: hasProposal
          ? "Ping SentinelTwin (:4105) + AegisMesh (:4104) before EVM execution"
          : "Synthesize a proposal first to run cross-OS verification",
        accent: "cobalt",
        icon: <Network size={14} />,
        disabled: busy || !hasProposal,
        keywords: "cross os sentinel twin aegis mesh verify peer",
        run: async () => {
          onNavigate("agents");
          await onCrossVerify();
        },
      },
      {
        id: "verify-lp-proof",
        group: "Risk Actions",
        label: "Verify LP Proof",
        description: hasProof
          ? "Re-recover EIP-712 ECDSA signature & confirm anchoredProofs storage"
          : "No LP proof cards available",
        accent: "emerald",
        icon: <ShieldCheck size={14} />,
        disabled: busy || !hasProof,
        keywords: "verify eip712 proof signature anchored",
        run: async () => {
          onNavigate("proofs");
          await onVerifyLatestProof();
        },
      },
      {
        id: "nav-allocation",
        group: "Navigation",
        label: "Vault Allocation Canvas",
        description: "Multi-protocol ERC-4626 ledger & collateral concentration",
        shortcut: "1",
        icon: <Layers size={14} />,
        run: () => onNavigate("allocation"),
      },
      {
        id: "nav-stress",
        group: "Navigation",
        label: "Contagion & Stress Simulator",
        description: "Shock vectors, liquidation waterfall & queue freeze checks",
        shortcut: "2",
        icon: <Activity size={14} />,
        run: () => onNavigate("stress"),
      },
      {
        id: "nav-agents",
        group: "Navigation",
        label: "Multi-Agent Risk & Rebalance",
        description: "Risk agent alerts, proposals & Cross-OS reports",
        shortcut: "3",
        icon: <Bot size={14} />,
        run: () => onNavigate("agents"),
      },
      {
        id: "nav-timelock",
        group: "Navigation",
        label: "Role & Timelock Console",
        description: "Sentinel fast-path, Curator 24h queue & Safe calldata",
        shortcut: "4",
        icon: <Shield size={14} />,
        run: () => onNavigate("timelock"),
      },
      {
        id: "nav-proofs",
        group: "Navigation",
        label: "LP Transparency Hub",
        description: "EIP-712 Proof Cards, AI LP Memos & MetaMask co-signing",
        shortcut: "5",
        icon: <FileCheck2 size={14} />,
        run: () => onNavigate("proofs"),
      },
      {
        id: "nav-governance",
        group: "Navigation",
        label: "Guardrails, Solidity & Audit",
        description: "Policy thresholds, solc artifacts & SHA-256 audit ledger",
        shortcut: "6",
        icon: <ShieldCheck size={14} />,
        run: () => onNavigate("governance"),
      },
      {
        id: "open-dossier",
        group: "Workspace",
        label: "Open Latest LP Proof Dossier",
        description: "Inspect Swiss private-bank fiduciary sheet & export JSON",
        icon: <FileCheck2 size={14} />,
        disabled: !hasProof,
        keywords: "dossier drawer sheet memo json export",
        run: () => {
          onNavigate("proofs");
          onOpenLatestDossier();
        },
      },
      {
        id: "export-audit",
        group: "Workspace",
        label: "Export SHA-256 Audit Bundle",
        description: "Download hash-chained audit ledger as JSON",
        icon: <Download size={14} />,
        disabled: busy,
        keywords: "audit export json download hash chain",
        run: () => onExportAudit(),
      },
      {
        id: "connect-wallet",
        group: "Workspace",
        label: "Connect EIP-1193 Wallet",
        description: "Connect MetaMask / Rabby to co-sign EIP-712 proof cards",
        icon: <Wallet size={14} />,
        keywords: "metamask rabby wallet cosign eip1193",
        run: () => onConnectWallet(),
      },
    ],
    [
      busy,
      vaultName,
      hasProof,
      hasExecutableSentinel,
      hasProposal,
      onNavigate,
      onSyncYields,
      onRunBlackSwan,
      onSynthesize,
      onTestUnsafe55,
      onExecuteSentinel,
      onVerifyLatestProof,
      onCrossVerify,
      onOpenLatestDossier,
      onExportAudit,
      onConnectWallet,
    ]
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return commands;
    return commands.filter(
      (cmd) =>
        cmd.label.toLowerCase().includes(q) ||
        cmd.description.toLowerCase().includes(q) ||
        cmd.group.toLowerCase().includes(q) ||
        (cmd.keywords ?? "").toLowerCase().includes(q)
    );
  }, [commands, query]);

  useEffect(() => {
    if (open) {
      setQuery("");
      setActiveIndex(0);
      requestAnimationFrame(() => inputRef.current?.focus());
    }
  }, [open]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  useEffect(() => {
    if (!open || !listRef.current) return;
    const activeEl = listRef.current.querySelector<HTMLButtonElement>(
      `[data-cmd-idx="${activeIndex}"]`
    );
    activeEl?.scrollIntoView({ block: "nearest" });
  }, [activeIndex, open]);

  if (!open) return null;

  const executeCommand = (cmd: PaletteCommand) => {
    if (cmd.disabled) return;
    onClose();
    void cmd.run();
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActiveIndex((i) => (filtered.length === 0 ? 0 : (i + 1) % filtered.length));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveIndex((i) =>
        filtered.length === 0 ? 0 : (i - 1 + filtered.length) % filtered.length
      );
    } else if (e.key === "Enter") {
      e.preventDefault();
      const target = filtered[activeIndex];
      if (target) executeCommand(target);
    } else if (e.key === "Escape") {
      e.preventDefault();
      onClose();
    }
  };

  const groups: Array<PaletteCommand["group"]> = [
    "Risk Actions",
    "Navigation",
    "Workspace",
  ];

  let flatCursor = -1;

  return (
    <div
      className="modal-backdrop"
      role="presentation"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="cmd-palette"
        role="dialog"
        aria-modal="true"
        aria-label="Executive Command Palette"
        onKeyDown={handleKeyDown}
      >
        <div className="cmd-palette-head">
          <Search size={15} className="cmd-search-icon" aria-hidden="true" />
          <input
            ref={inputRef}
            type="text"
            className="cmd-input"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Type an executive command, action, or tab…"
            aria-label="Filter executive commands"
            aria-controls="cmd-palette-list"
            autoComplete="off"
          />
          <button
            type="button"
            className="cmd-close-btn"
            onClick={onClose}
            aria-label="Close command palette"
          >
            <X size={14} />
          </button>
        </div>

        <div
          id="cmd-palette-list"
          ref={listRef}
          className="cmd-palette-body"
          role="listbox"
          aria-label="Available commands"
        >
          {filtered.length === 0 ? (
            <div className="cmd-empty">
              No executive commands match &ldquo;{query}&rdquo;.
            </div>
          ) : (
            groups.map((group) => {
              const items = filtered.filter((c) => c.group === group);
              if (items.length === 0) return null;
              return (
                <div key={group} className="cmd-group">
                  <div className="cmd-group-label">{group}</div>
                  {items.map((cmd) => {
                    flatCursor += 1;
                    const idx = flatCursor;
                    const isSelected = idx === activeIndex;
                    return (
                      <button
                        key={cmd.id}
                        type="button"
                        role="option"
                        aria-selected={isSelected}
                        data-cmd-idx={idx}
                        disabled={cmd.disabled}
                        className={`cmd-item ${isSelected ? "selected" : ""} ${
                          cmd.accent ? `accent-${cmd.accent}` : ""
                        }`}
                        onMouseEnter={() => setActiveIndex(idx)}
                        onClick={() => executeCommand(cmd)}
                      >
                        <span className="cmd-item-icon" aria-hidden="true">
                          {cmd.icon}
                        </span>
                        <span className="cmd-item-copy">
                          <span className="cmd-item-label">{cmd.label}</span>
                          <span className="cmd-item-desc">{cmd.description}</span>
                        </span>
                        {cmd.shortcut && (
                          <kbd className="kbd-chip">{cmd.shortcut}</kbd>
                        )}
                      </button>
                    );
                  })}
                </div>
              );
            })
          )}
        </div>

        <div className="cmd-palette-foot">
          <span className="cmd-foot-hint">
            <Command size={11} aria-hidden="true" />
            Executive Terminal · {vaultName}
          </span>
          <span className="cmd-foot-keys">
            <kbd className="kbd-chip">↑↓</kbd> Navigate
            <kbd className="kbd-chip">↵</kbd> Execute
            <kbd className="kbd-chip">Esc</kbd> Close
          </span>
        </div>
      </div>
    </div>
  );
}
