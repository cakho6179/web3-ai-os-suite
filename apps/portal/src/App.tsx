import { useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowUpRight,
  BookOpen,
  Check,
  Copy,
  Cpu,
  ExternalLink,
  Factory,
  FileCode2,
  Landmark,
  Layers,
  Radio,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Terminal,
} from "lucide-react";
import type { ApiResponse, SystemHealth } from "@hackathon/core";

type SuiteKey = "web3-ai" | "enterprise-ai";

interface OsDescriptor {
  id:
    | "aegismesh-os"
    | "sentineltwin-os"
    | "curator-os"
    | "crew-os"
    | "forge-os"
    | "intent-os";
  suite: SuiteKey;
  name: string;
  tagline: string;
  aesthetic: string;
  accent: string;
  softBg: string;
  webUrl: string;
  apiUrl: string;
  webPort: number;
  apiPort: number;
  hasEvm: boolean;
  standards: string[];
  replaces: string;
  wedgeDemo: string;
  blueprintPath: string;
  modules: string[];
  icon: typeof ShieldCheck;
  commands: string[];
}

interface EvmStatusPayload {
  engine?: string;
  hardfork?: string;
  blockNumber?: number;
  txCount?: number;
  totalGasUsed?: string;
  deployedContracts?: Record<string, string>;
}

interface HealthState {
  status: "checking" | "online" | "offline" | "error";
  auditEntries?: number;
  auditIntegrity?: boolean;
  aiMode?: string;
  contractsCompiled?: number;
  evmBlockNumber?: number;
  evmTxCount?: number;
  evmContractCount?: number;
  evmHardfork?: string;
}

interface CommandItem {
  id: string;
  group: string;
  label: string;
  description: string;
  command: string;
  multiline?: boolean;
}

const GITHUB_REPO_URL = "https://github.com/cakho6179/web3-ai-os-suite";
const CI_BADGE_URL = `${GITHUB_REPO_URL}/actions/workflows/ci.yml/badge.svg`;

const SYSTEMS: OsDescriptor[] = [
  {
    id: "aegismesh-os",
    suite: "web3-ai",
    name: "AegisMesh OS",
    tagline: "Composable AgentOps, ERC-7579 Firewall & Verifiable x402 Escrow OS",
    aesthetic: "Cryogenic Tactical Ledger",
    accent: "var(--aegis)",
    softBg: "var(--aegis-soft)",
    webUrl: "http://localhost:5104",
    apiUrl: "http://127.0.0.1:4104",
    webPort: 5104,
    apiPort: 4104,
    hasEvm: true,
    standards: ["EthereumJS EVM", "MCP", "HTTP 402", "ERC-8004", "ERC-7579", "EIP-1193"],
    replaces: "Raw LLM wallets + stateless pay-first x402 + ad-hoc agent scripts + blind signing",
    wedgeDemo:
      "Real EVM SelectorNotAllowed/SessionRevoked reverts + Live HTTP 402→200 handshake + AI Workflow Architect + Time-Travel Replay",
    blueprintPath: "docs/aegismesh-os/STARTUP_BLUEPRINT.md",
    icon: Cpu,
    modules: [
      "Composable DAG Studio + AI Workflow Architect",
      "ERC-7579 / 7715 Policy Firewall & Live EVM Kill Switch",
      "Real HTTP 402→200 Conditional Escrow & Split Engine",
      "Pre-Flight EVM Balance-Diff & Time-Travel Replay Lab",
      "ERC-8004 KYA Identity & On-Chain Reputation Registry",
      "EthereumJS Cancun EVM, SSE, OpenAPI 3.1 & Audit Vault",
    ],
    commands: ["pnpm dev:aegis:api", "pnpm dev:aegis:web"],
  },
  {
    id: "sentineltwin-os",
    suite: "web3-ai",
    name: "SentinelTwin OS",
    tagline: "Closed-Loop Digital Twin, AI Red-Team Swarm & Invariant Firewall OS",
    aesthetic: "Adversarial War-Room Blueprint",
    accent: "var(--sentinel)",
    softBg: "var(--sentinel-soft)",
    webUrl: "http://localhost:5105",
    apiUrl: "http://127.0.0.1:4105",
    webPort: 5105,
    apiPort: 4105,
    hasEvm: true,
    standards: ["EthereumJS EVM", "Live Solc Audit", "eth_getCode", "Safe MultiSend", "EIP-1193"],
    replaces:
      "Point-in-time manual audits + isolated fuzzing + reactive post-hack alerts + unverified upgrades",
    wedgeDemo:
      "Real EVM InvariantViolated HARD_REVERT ($0 lost) + Custom Solidity Compiler/Auditor + On-Chain emergencyPause + Cross-OS Guard",
    blueprintPath: "docs/sentineltwin-os/STARTUP_BLUEPRINT.md",
    icon: ShieldAlert,
    modules: [
      "Cross-Protocol Digital Twin & Contagion Graph",
      "4-Agent AI Red-Team Swarm & Foundry PoC Lab",
      "Invariant Synthesizer & 3-Target Compiler",
      "Live EVM Circuit-Breaker (Shadow / Rate-Limit / Hard-Revert)",
      "Upgrade & Governance Gate (EIP-712 Clearance)",
      "Custom Solidity Auditor, Live RPC Inspector & Audit Vault",
    ],
    commands: ["pnpm dev:sentinel:api", "pnpm dev:sentinel:web"],
  },
  {
    id: "curator-os",
    suite: "web3-ai",
    name: "CuratorOS",
    tagline: "Institutional ERC-4626 Vault Curator & Explainable Risk-Ops OS",
    aesthetic: "Swiss Institutional Quant Terminal",
    accent: "var(--curator)",
    softBg: "var(--curator-soft)",
    webUrl: "http://localhost:5106",
    apiUrl: "http://127.0.0.1:4106",
    webPort: 5106,
    apiPort: 4106,
    hasEvm: true,
    standards: ["EthereumJS EVM", "ERC-4626", "DeFiLlama Live", "Timelock", "EIP-1193 Co-Sign"],
    replaces:
      "Excel + Dune + manual Python risk scripts + opaque AI allocation bots + fragmented Multisig queues",
    wedgeDemo:
      "Real EVM TimelockNotElapsed (409) vs advanceTime + Live DeFiLlama Sync + Cross-OS Verify + MetaMask Co-Sign & AI LP Memo",
    blueprintPath: "docs/curator-os/STARTUP_BLUEPRINT.md",
    icon: Landmark,
    modules: [
      "ERC-4626 Vault Allocation + Live DeFiLlama Yield Sync",
      "Composable Contagion & Black-Swan Stress Simulator",
      "Multi-Agent Risk Synthesis + Cross-OS Live Verification",
      "Live EVM Sentinel Fast-Path & TimelockNotElapsed Console",
      "EIP-712 Proof Hub + AI LP Memo + MetaMask Co-Sign",
      "Guardrail Engine, EVM Vault State & SHA-256 Audit Vault",
    ],
    commands: ["pnpm dev:curator:api", "pnpm dev:curator:web"],
  },
  {
    id: "crew-os",
    suite: "enterprise-ai",
    name: "CrewOS",
    tagline: "Hybrid Human + AI Workforce Operating System",
    aesthetic: "Swiss Executive Control Plane",
    accent: "var(--crew)",
    softBg: "var(--crew-soft)",
    webUrl: "http://localhost:5101",
    apiUrl: "http://127.0.0.1:4101",
    webPort: 5101,
    apiPort: 4101,
    hasEvm: false,
    standards: ["NHI IAM", "CaMeL Taint-Flow", "FinOps", "ISO 42001"],
    replaces:
      "n8n/Zapier + Jira + IAM Keys + Langfuse + Manual Slack Approvals + ISO 42001 Spreadsheets",
    wedgeDemo:
      "Simulate Prompt-Injection Taint Block + Runaway Cost Circuit-Breaker + 1-Click Rollback",
    blueprintPath: "docs/crew-os/STARTUP_BLUEPRINT.md",
    icon: ShieldCheck,
    modules: [
      "Agent HR & Identity Directory (NHI IAM)",
      "Living Company Memory & Versioned SOP Studio",
      "Multiplayer Mission Workspace",
      "CaMeL Taint-Flow Trust Gate & 1-Click Rollback",
      "Agentic FinOps & Outcome ROI Ledger",
      "EU AI Act / ISO 42001 Audit Vault",
    ],
    commands: ["pnpm dev:crew:api", "pnpm dev:crew:web"],
  },
  {
    id: "forge-os",
    suite: "enterprise-ai",
    name: "ForgeOS",
    tagline: "AI-Native Hardware Manufacturing & Trade Compliance OS",
    aesthetic: "Industrial Blueprint Utilitarian",
    accent: "var(--forge)",
    softBg: "var(--forge-soft)",
    webUrl: "http://localhost:5102",
    apiUrl: "http://127.0.0.1:4102",
    webPort: 5102,
    apiPort: 4102,
    hasEvm: false,
    standards: ["Digital Thread", "QMS/CAPA", "EU CBAM 2026", "§ 1592 Customs"],
    replaces:
      "Legacy PLM + Excel BOM + Email RFQ + Manual QC Spreadsheets + Customs/EU CBAM Dossiers",
    wedgeDemo: "BOM Alternate Swap Ripple + 3-Way Trade Doc Audit + EU CBAM 2026 Certificate Savings",
    blueprintPath: "docs/forge-os/STARTUP_BLUEPRINT.md",
    icon: Factory,
    modules: [
      "Live Multi-Level BOM & Revision Workspace",
      "Supply Chain Risk & Alternate Parts Radar",
      "Multiplayer Supplier & Landed-Cost RFQ/PO Portal",
      "Automated ECO Impact Simulator & Signoff",
      "Closed-Loop Factory QMS & CAPA-to-ECO",
      "Trade, § 1592 Customs & EU CBAM 2026 Vault",
    ],
    commands: ["pnpm dev:forge:api", "pnpm dev:forge:web"],
  },
  {
    id: "intent-os",
    suite: "enterprise-ai",
    name: "IntentOS",
    tagline: "Agent-First Software Engineering Operating System",
    aesthetic: "Precision Dark Telemetry Studio",
    accent: "var(--intent)",
    softBg: "var(--intent-soft)",
    webUrl: "http://localhost:5103",
    apiUrl: "http://127.0.0.1:4103",
    webPort: 5103,
    apiPort: 4103,
    hasEvm: false,
    standards: ["Executable Specs", "DAG Agents", "Behavioral Diff", "FinOps Gate"],
    replaces: "Jira + Confluence + Static PR Bots + Manual E2E QA + Disconnected On-Call Triage",
    wedgeDemo:
      "PR-418 Behavioral Diff (Hidden Coupon Bug + 5x Token Spike) + Verified Fix + Self-Heal PR",
    blueprintPath: "docs/intent-os/STARTUP_BLUEPRINT.md",
    icon: Terminal,
    modules: [
      "Signal-to-Executable Intent Spec Studio",
      "Living Architecture & Blast-Radius Graph",
      "Multi-Agent DAG Execution Canvas",
      "Autonomous Behavioral & FinOps PR Gate",
      "Engineering & AI Economics Telemetry",
      "Incident Root-Cause & Self-Healing Loop",
    ],
    commands: ["pnpm dev:intent:api", "pnpm dev:intent:web"],
  },
];

const QUICK_COMMANDS: CommandItem[] = [
  {
    id: "docker-compose",
    group: "Docker Compose",
    label: "Single-Command Production Stack",
    description: "Starts :4104, :4105, :4106 (SERVE_STATIC=true) + Portal :5100 with healthchecks.",
    command: "cp .env.example .env && docker compose up --build",
  },
  {
    id: "deploy-dry-run",
    group: "Embedded EVM",
    label: "Dry-Run Deploy All 5 Contracts",
    description: "Compiles & deploys Solidity ^0.8.28 suite to EthereumJS Cancun VM → deployments/local-evm.json.",
    command: "pnpm deploy:dry-run",
  },
  {
    id: "deploy-testnet",
    group: "Testnet Deploy",
    label: "Base Sepolia / Anvil Live Deploy",
    description: "Writes deployments/<chainId>.json with addresses, tx hashes & gas totals.",
    command: "RPC_URL=https://sepolia.base.org DEPLOYER_PRIVATE_KEY=0x... pnpm deploy:testnet",
  },
  {
    id: "mcp-start",
    group: "MCP Stdio",
    label: "Run 6-Tool Web3 × AI MCP Server",
    description: "JSON-RPC 2.0 stdio transport for Claude Desktop, Cursor & agent harnesses.",
    command: "pnpm mcp:server",
  },
  {
    id: "mcp-json",
    group: "MCP Client Config",
    label: "Claude / Cursor mcpServers JSON",
    description: "Paste into claude_desktop_config.json or .cursor/mcp.json (adjust cwd).",
    multiline: true,
    command: JSON.stringify(
      {
        mcpServers: {
          "web3-ai-os-suite": {
            command: "pnpm",
            args: ["--filter", "@hackathon/web3-mcp-server", "start"],
            cwd: "/path/to/web3-ai-os-suite",
          },
        },
      },
      null,
      2
    ),
  },
  {
    id: "verify-all",
    group: "CI Verification",
    label: "Typecheck, 169 Tests & Build",
    description: "Mirrors GitHub Actions CI across all 11 monorepo workspace projects.",
    command: "pnpm typecheck && pnpm test && pnpm build",
  },
];

const DOCS_LINKS = [
  { label: "README", path: "README.md", href: `${GITHUB_REPO_URL}/blob/main/README.md` },
  {
    label: "Architecture",
    path: "docs/ARCHITECTURE.md",
    href: `${GITHUB_REPO_URL}/blob/main/docs/ARCHITECTURE.md`,
  },
  {
    label: "Security",
    path: "docs/SECURITY.md",
    href: `${GITHUB_REPO_URL}/blob/main/docs/SECURITY.md`,
  },
  {
    label: "API Reference",
    path: "docs/API_REFERENCE.md",
    href: `${GITHUB_REPO_URL}/blob/main/docs/API_REFERENCE.md`,
  },
  {
    label: "web3-core SDK",
    path: "packages/web3-core/README.md",
    href: `${GITHUB_REPO_URL}/blob/main/packages/web3-core/README.md`,
  },
];

const WEB3_COMPARISON_ROWS = [
  {
    dimension: "Core System of Record",
    col1: "DAG Workflows, Session Policies, x402 Escrows & ERC-8004 Scores",
    col2: "Cross-Protocol Dependency Graph, PoCs & Compiled Invariants",
    col3: "ERC-4626 Vaults, Isolated Markets, Timelocks & Signed LP Proofs",
  },
  {
    dimension: "Primary Buyer",
    col1: "Web3 AI Builders, DeFi Ops Teams & Agent Platforms",
    col2: "DeFi Protocols, L2 Sequencers & Security Engineering Leads",
    col3: "Risk Curators, DAO Treasuries & Fintech Earn Platforms",
  },
  {
    dimension: "Deterministic Contract Layer",
    col1: "ERC7579PolicyGuard + X402ConditionalEscrow + ERC8004AgentRegistry",
    col2: "InvariantCircuitBreakerHook + ERC7579PolicyGuard",
    col3: "GuardedERC4626Vault + ERC7579PolicyGuard",
  },
  {
    dimension: "Flagship Safety Guarantee",
    col1: "Prompt injections blocked off-LLM (<5ms) + auto-refund on failed verification",
    col2: "0% benign false positives across 200 tx + HARD_REVERT blocks exploit ($0 lost)",
    col3: "Guardrails reject unsafe concentration (422) + Sentinel cuts bad debt to $0",
  },
  {
    dimension: "Monetization Model",
    col1: "B2B AgentOps SaaS + 5–20 bps conditional escrow fee",
    col2: "TVL-tiered enterprise security ACV ($30K–$250K+/yr)",
    col3: "Curator Workspace SaaS + optional AUM performance share",
  },
];

const ENTERPRISE_COMPARISON_ROWS = [
  {
    dimension: "Core System of Record",
    col1: "Org + Agent Identities, SOPs & Sessions",
    col2: "Live Multi-Level BOM, Suppliers & Lots",
    col3: "Executable Specs, Architecture & Traces",
  },
  {
    dimension: "Primary Buyer",
    col1: "COO / CTO / CISO (Mid-Market & Enterprise)",
    col2: "VP Supply Chain / COO / Factory Exporter",
    col3: "VP Engineering / CTO / Platform Lead",
  },
  {
    dimension: "Defensible Switching Cost",
    col1: "Policy rules, permissions & immutable audit trail",
    col2: "Deep digital thread: BOM → PO → QMS → CBAM",
    col3: "Production trace invariants & living architecture",
  },
  {
    dimension: "Monetization Model",
    col1: "Platform fee + Active Digital Teammates",
    col2: "SKU/Factory SaaS + Compliance Dossiers",
    col3: "Workspace base + Verification Credits",
  },
];

export function App() {
  const [activeSuite, setActiveSuite] = useState<SuiteKey>("web3-ai");
  const [healthMap, setHealthMap] = useState<Record<string, HealthState>>(() =>
    Object.fromEntries(SYSTEMS.map((s) => [s.id, { status: "checking" as const }]))
  );
  const [lastChecked, setLastChecked] = useState<string>("—");
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [copyMessage, setCopyMessage] = useState<string>("");
  const [badgeError, setBadgeError] = useState<boolean>(false);
  const pingSeqRef = useRef(0);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const handleCopy = useCallback(async (id: string, text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setCopyMessage(`Copied ${label} to clipboard`);
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
      copyTimerRef.current = setTimeout(() => {
        setCopiedId((prev) => (prev === id ? null : prev));
        setCopyMessage("");
      }, 1800);
    } catch {
      setCopyMessage(`Clipboard permission denied — select and copy ${label} manually`);
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
      copyTimerRef.current = setTimeout(() => setCopyMessage(""), 2800);
    }
  }, []);

  const checkAllHealth = useCallback(async () => {
    const seq = ++pingSeqRef.current;
    setHealthMap(
      Object.fromEntries(SYSTEMS.map((s) => [s.id, { status: "checking" as const }]))
    );

    const entries = await Promise.all(
      SYSTEMS.map(async (sys): Promise<[string, HealthState]> => {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 2400);
        try {
          const res = await fetch(`${sys.apiUrl}/api/health`, { signal: controller.signal });
          if (!res.ok) return [sys.id, { status: "error" }];
          const payload = (await res.json()) as ApiResponse<
            SystemHealth & { contractsCompiled?: number; evmBlockNumber?: number }
          >;
          if (!payload.ok || !payload.data) return [sys.id, { status: "error" }];

          let evmBlockNumber = payload.data.evmBlockNumber;
          let evmTxCount: number | undefined;
          let evmContractCount: number | undefined;
          let evmHardfork: string | undefined;

          if (sys.hasEvm) {
            try {
              const evmRes = await fetch(`${sys.apiUrl}/api/evm/status`, {
                signal: controller.signal,
              });
              if (evmRes.ok) {
                const evmPayload = (await evmRes.json()) as ApiResponse<EvmStatusPayload>;
                if (evmPayload.ok && evmPayload.data) {
                  evmBlockNumber = evmPayload.data.blockNumber;
                  evmTxCount = evmPayload.data.txCount;
                  evmHardfork = evmPayload.data.hardfork;
                  evmContractCount = evmPayload.data.deployedContracts
                    ? Object.keys(evmPayload.data.deployedContracts).length
                    : undefined;
                }
              }
            } catch {
              // Keep health status online even if EVM telemetry endpoint times out.
            }
          }

          return [
            sys.id,
            {
              status: "online",
              auditEntries: payload.data.auditEntries,
              auditIntegrity: payload.data.auditIntegrity,
              aiMode: payload.data.aiMode,
              contractsCompiled: payload.data.contractsCompiled,
              evmBlockNumber,
              evmTxCount,
              evmContractCount,
              evmHardfork,
            },
          ];
        } catch {
          return [sys.id, { status: "offline" }];
        } finally {
          clearTimeout(timer);
        }
      })
    );

    if (seq !== pingSeqRef.current) return;
    setHealthMap(Object.fromEntries(entries));
    setLastChecked(new Date().toLocaleTimeString());
  }, []);

  useEffect(() => {
    void checkAllHealth();
    return () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    };
  }, [checkAllHealth]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable)
      ) {
        return;
      }
      if (event.metaKey || event.ctrlKey || event.altKey) return;

      if (event.key === "1") {
        setActiveSuite("web3-ai");
      } else if (event.key === "2") {
        setActiveSuite("enterprise-ai");
      } else if (event.key.toLowerCase() === "r") {
        void checkAllHealth();
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [checkAllHealth]);

  const visibleSystems = SYSTEMS.filter((s) => s.suite === activeSuite);
  const web3Systems = SYSTEMS.filter((s) => s.suite === "web3-ai");
  const onlineTotal = Object.values(healthMap).filter((h) => h.status === "online").length;
  const visibleOnline = visibleSystems.filter(
    (s) => healthMap[s.id]?.status === "online"
  ).length;
  const comparisonRows =
    activeSuite === "web3-ai" ? WEB3_COMPARISON_ROWS : ENTERPRISE_COMPARISON_ROWS;

  const liveWeb3Telemetry = web3Systems
    .map((sys) => ({ sys, health: healthMap[sys.id] }))
    .filter((item) => item.health?.status === "online");
  const highestBlock = liveWeb3Telemetry.reduce(
    (max, item) => Math.max(max, item.health?.evmBlockNumber ?? 0),
    0
  );
  const totalLiveContracts = liveWeb3Telemetry.reduce(
    (sum, item) => sum + (item.health?.evmContractCount ?? 0),
    0
  );
  const totalLiveTxs = liveWeb3Telemetry.reduce(
    (sum, item) => sum + (item.health?.evmTxCount ?? 0),
    0
  );

  return (
    <main className="portal-shell">
      <div className="sr-only" role="status" aria-live="polite">
        {copyMessage}
      </div>

      <header className="topbar">
        <div className="brand-row">
          <div className="brand-mark" aria-hidden="true">
            OS6
          </div>
          <div>
            <div className="brand-title">AI-Native &amp; Web3 × AI Operating System Suite</div>
            <div className="brand-sub">
              Compound Workspace Monorepo · @hackathon/core · @hackathon/web3-core · MCP
            </div>
          </div>
        </div>
        <div className="topbar-actions">
          <span className="kbd-hint" aria-hidden="true">
            <kbd>1</kbd> Web3 · <kbd>2</kbd> Enterprise · <kbd>R</kbd> Ping
          </span>
          <button
            className="refresh-btn"
            type="button"
            onClick={() => void checkAllHealth()}
            aria-label="Ping all 6 OS APIs and EVM telemetry"
          >
            <RefreshCw size={13} />
            Ping All 6 APIs
          </button>
        </div>
      </header>

      <section className="hero">
        <div>
          <p className="eyebrow">2026 Market-Gap Thesis · Six Complete Platforms</p>
          <h1>Composable Workspaces &amp; Control Planes — built end-to-end.</h1>
        </div>
        <div>
          <p className="hero-copy">
            Three production <strong>Web3 × AI Operating Systems</strong> backed by 5 real{" "}
            <code>solc</code>-compiled Solidity <code>^0.8.28</code> contracts on an in-process
            EthereumJS Cancun EVM, EIP-712 proofs, HTTP <code>402</code> escrow, and deterministic
            guardrails — alongside three Enterprise AI-Native Operating Systems.
          </p>
          <div className="status-strip">
            <div className="stat-tile">
              <div className="stat-label">Workspaces</div>
              <div className="stat-value">6 × 6 mods</div>
            </div>
            <div className="stat-tile">
              <div className="stat-label">Live APIs</div>
              <div className="stat-value">
                {onlineTotal} / 6
              </div>
            </div>
            <div className="stat-tile">
              <div className="stat-label">Last Ping</div>
              <div className="stat-value stat-value-sm">{lastChecked}</div>
            </div>
          </div>
        </div>
      </section>

      <section
        className="readiness-bar"
        aria-label="Live Production Readiness and Standards Bar"
      >
        <div className="readiness-group">
          <a
            className="ci-badge-link"
            href={GITHUB_REPO_URL}
            target="_blank"
            rel="noreferrer"
            aria-label="GitHub repository and Actions CI status"
          >
            {!badgeError ? (
              <img
                src={CI_BADGE_URL}
                alt="Web3 × AI OS Suite CI status"
                className="ci-badge-img"
                onError={() => setBadgeError(true)}
              />
            ) : (
              <span className="ci-badge-fallback">
                <ShieldCheck size={12} />
                GitHub CI · main
              </span>
            )}
          </a>
          <span className="readiness-pill">
            <strong>169</strong> verified tests
          </span>
          <span className="readiness-pill">
            <strong>5</strong> Solidity ^0.8.28 contracts
          </span>
          <span className="readiness-pill">
            <strong>6</strong> MCP stdio tools
          </span>
        </div>

        <div className="readiness-group">
          <span
            className={
              liveWeb3Telemetry.length > 0
                ? "readiness-pill readiness-live"
                : "readiness-pill readiness-idle"
            }
            aria-live="polite"
          >
            <Radio size={12} />
            {liveWeb3Telemetry.length > 0 ? (
              <>
                Cancun EVM live · Block <strong>#{highestBlock.toLocaleString()}</strong> ·{" "}
                <strong>{totalLiveContracts}</strong> deployed ·{" "}
                <strong>{totalLiveTxs}</strong> txs
              </>
            ) : (
              "EVM telemetry standby (start :4104/:4105/:4106)"
            )}
          </span>
        </div>

        <div className="readiness-links">
          <span className="readiness-label">
            <FileCode2 size={12} />
            OpenAPI 3.1:
          </span>
          {web3Systems.map((sys) => (
            <a
              key={sys.id}
              className="mini-doc-link"
              href={`${sys.apiUrl}/api/openapi.json`}
              target="_blank"
              rel="noreferrer"
              style={{ borderColor: sys.accent, color: sys.accent }}
            >
              :{sys.apiPort}
              <ExternalLink size={10} />
            </a>
          ))}
          <span className="readiness-divider" aria-hidden="true">
            |
          </span>
          <span className="readiness-label">
            <BookOpen size={12} />
            Docs:
          </span>
          {DOCS_LINKS.map((doc) => (
            <a
              key={doc.path}
              className="mini-doc-link"
              href={doc.href}
              target="_blank"
              rel="noreferrer"
              title={doc.path}
            >
              {doc.label}
            </a>
          ))}
        </div>
      </section>

      <nav className="suite-tabs" role="tablist" aria-label="Operating System Suites">
        <button
          id="tab-web3-ai"
          type="button"
          role="tab"
          aria-selected={activeSuite === "web3-ai"}
          aria-controls="panel-systems"
          className={activeSuite === "web3-ai" ? "suite-tab suite-tab-active" : "suite-tab"}
          onClick={() => setActiveSuite("web3-ai")}
        >
          <Layers size={14} />
          Web3 × AI Composable Suite
          <span className="suite-badge">
            {
              SYSTEMS.filter((s) => s.suite === "web3-ai" && healthMap[s.id]?.status === "online")
                .length
            }
            /3
          </span>
        </button>
        <button
          id="tab-enterprise-ai"
          type="button"
          role="tab"
          aria-selected={activeSuite === "enterprise-ai"}
          aria-controls="panel-systems"
          className={
            activeSuite === "enterprise-ai" ? "suite-tab suite-tab-active" : "suite-tab"
          }
          onClick={() => setActiveSuite("enterprise-ai")}
        >
          <ShieldCheck size={14} />
          Enterprise AI-Native Suite
          <span className="suite-badge">
            {
              SYSTEMS.filter(
                (s) => s.suite === "enterprise-ai" && healthMap[s.id]?.status === "online"
              ).length
            }
            /3
          </span>
        </button>
        <span className="suite-hint" aria-live="polite">
          Showing {visibleOnline} / {visibleSystems.length} live APIs in active suite
        </span>
      </nav>

      <section
        id="panel-systems"
        role="tabpanel"
        aria-labelledby={`tab-${activeSuite}`}
        className="systems-grid"
      >
        {visibleSystems.map((sys) => {
          const Icon = sys.icon;
          const health = healthMap[sys.id] ?? { status: "offline" };
          const pillClass =
            health.status === "online"
              ? "health-pill health-online"
              : health.status === "error"
                ? "health-pill health-error"
                : "health-pill health-offline";
          const label =
            health.status === "online"
              ? `API :${sys.apiPort} LIVE`
              : health.status === "checking"
                ? "PINGING..."
                : health.status === "error"
                  ? `API :${sys.apiPort} ERR`
                  : `API :${sys.apiPort} OFF`;

          return (
            <article key={sys.id} className="os-card">
              <div className="os-accent-bar" style={{ background: sys.accent }} />
              <div className="os-card-body">
                <div className="os-head">
                  <div>
                    <div className="os-title-row">
                      <Icon size={18} color={sys.accent} aria-hidden="true" />
                      <h2 className="os-name">{sys.name}</h2>
                    </div>
                    <p className="os-tagline">{sys.tagline}</p>
                  </div>
                  <span className={pillClass}>
                    <span className="health-dot" />
                    {label}
                  </span>
                </div>

                <div className="os-meta">
                  <span className="meta-chip">Web :{sys.webPort}</span>
                  <span className="meta-chip">{sys.aesthetic}</span>
                  {health.status === "online" && (
                    <span className="meta-chip">
                      Audit: {health.auditEntries ?? 0} ({health.auditIntegrity ? "valid" : "broken"})
                    </span>
                  )}
                  {health.status === "online" && typeof health.contractsCompiled === "number" && (
                    <span className="meta-chip">Solc: {health.contractsCompiled} contracts</span>
                  )}
                  {health.status === "online" && typeof health.evmBlockNumber === "number" && (
                    <span className="meta-chip meta-chip-evm">
                      EVM #{health.evmBlockNumber.toLocaleString()}
                      {typeof health.evmContractCount === "number"
                        ? ` · ${health.evmContractCount} live`
                        : ""}
                    </span>
                  )}
                </div>

                <div className="std-chips">
                  {sys.standards.map((std) => (
                    <span
                      key={std}
                      className="std-chip"
                      style={{ background: sys.softBg, borderColor: sys.accent, color: sys.accent }}
                    >
                      {std}
                    </span>
                  ))}
                </div>

                <p className="os-replaces">
                  <strong>Replaces:</strong> {sys.replaces}
                </p>

                <ul className="modules-list">
                  {sys.modules.map((mod, idx) => (
                    <li key={mod}>
                      <span className="mod-idx">0{idx + 1}</span>
                      <span>{mod}</span>
                    </li>
                  ))}
                </ul>

                <p className="os-replaces" style={{ borderLeftColor: sys.accent }}>
                  <strong>Flagship Demo:</strong> {sys.wedgeDemo}
                </p>
              </div>

              <div className="os-card-foot">
                <div className="foot-links">
                  <span className="api-meta">{sys.blueprintPath}</span>
                  {sys.hasEvm && (
                    <a
                      className="openapi-link"
                      href={`${sys.apiUrl}/api/openapi.json`}
                      target="_blank"
                      rel="noreferrer"
                    >
                      openapi.json
                    </a>
                  )}
                </div>
                <a className="launch-link" href={sys.webUrl} target="_blank" rel="noreferrer">
                  Open Workspace
                  <ArrowUpRight size={14} />
                </a>
              </div>
            </article>
          );
        })}
      </section>

      {activeSuite === "web3-ai" && (
        <section className="section-block">
          <div className="section-head">
            <h2>Cross-OS Composability Architecture</h2>
            <span className="brand-sub">Shared @hackathon/web3-core Protocol Stack</span>
          </div>
          <div className="compose-diagram">
            <div className="compose-node" style={{ borderTopColor: "var(--curator)" }}>
              <div className="compose-tag">CuratorOS (:5106 / :4106)</div>
              <div className="compose-title">ERC-4626 Rebalance &amp; Risk Proofs</div>
              <div className="compose-sub">
                Calls SentinelTwin <code>/api/cross-os/verify-tx</code> &amp; AegisMesh{" "}
                <code>/api/cross-os/authorize</code>, then anchors EIP-712 proofs on{" "}
                <code>GuardedERC4626Vault</code>.
              </div>
            </div>
            <div className="compose-arrow" aria-hidden="true">
              →
            </div>
            <div className="compose-node" style={{ borderTopColor: "var(--sentinel)" }}>
              <div className="compose-tag">SentinelTwin OS (:5105 / :4105)</div>
              <div className="compose-title">Twin Attack &amp; Invariant Guard</div>
              <div className="compose-sub">
                Red-Team Swarm attacks forked state; enforces 0%-FP{" "}
                <code>InvariantCircuitBreakerHook.checkAndGuard</code> in HARD_REVERT mode.
              </div>
            </div>
            <div className="compose-arrow" aria-hidden="true">
              →
            </div>
            <div className="compose-node" style={{ borderTopColor: "var(--aegis)" }}>
              <div className="compose-tag">AegisMesh OS (:5104 / :4104)</div>
              <div className="compose-title">ERC-7579 Firewall &amp; x402 Escrow</div>
              <div className="compose-sub">
                Runs agents under off-LLM session limits, settles HTTP 402→200 escrows &amp; logs
                ERC-8004 reputation on-chain.
              </div>
            </div>
          </div>
        </section>
      )}

      <section className="section-block">
        <div className="section-head">
          <h2>Strategic Positioning Matrix</h2>
          <span className="brand-sub">
            {activeSuite === "web3-ai" ? "Web3 × AI Composable Suite" : "Enterprise AI-Native Suite"}
          </span>
        </div>
        <div className="matrix-wrap">
          <table>
            <thead>
              <tr>
                <th>Dimension</th>
                {visibleSystems.map((sys) => (
                  <th key={sys.id} style={{ color: sys.accent }}>
                    {sys.name}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {comparisonRows.map((row) => (
                <tr key={row.dimension}>
                  <td className="matrix-dim">{row.dimension}</td>
                  <td>{row.col1}</td>
                  <td>{row.col2}</td>
                  <td>{row.col3}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="section-block">
        <div className="section-head">
          <h2>Local Launch Commands</h2>
          <span className="brand-sub">Click any command to copy · Run API + Web in two terminals</span>
        </div>
        <div className="cmd-grid">
          {visibleSystems.map((sys) => (
            <div key={sys.id} className="cmd-box">
              <div className="cmd-head">
                <span className="cmd-label">
                  {sys.name} · Web :{sys.webPort} / API :{sys.apiPort}
                </span>
                <button
                  type="button"
                  className={
                    copiedId === `${sys.id}-all` ? "copy-btn copy-btn-done" : "copy-btn"
                  }
                  onClick={() =>
                    void handleCopy(
                      `${sys.id}-all`,
                      sys.commands.join(" && "),
                      `${sys.name} commands`
                    )
                  }
                  aria-label={`Copy both launch commands for ${sys.name}`}
                >
                  {copiedId === `${sys.id}-all` ? <Check size={11} /> : <Copy size={11} />}
                  {copiedId === `${sys.id}-all` ? "Copied" : "Copy All"}
                </button>
              </div>
              <div className="cmd-lines">
                {sys.commands.map((cmd) => {
                  const cmdId = `${sys.id}-${cmd}`;
                  const isCopied = copiedId === cmdId;
                  return (
                    <div key={cmd} className="cmd-line-row">
                      <code>$ {cmd}</code>
                      <button
                        type="button"
                        className={isCopied ? "copy-line-btn copy-btn-done" : "copy-line-btn"}
                        onClick={() => void handleCopy(cmdId, cmd, cmd)}
                        aria-label={`Copy command ${cmd}`}
                        title={`Copy: ${cmd}`}
                      >
                        {isCopied ? <Check size={12} /> : <Copy size={12} />}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className="section-block">
        <div className="section-head">
          <h2>Docker, Testnet Deploy &amp; MCP Commands</h2>
          <span className="brand-sub">Production workflows with 1-click clipboard copy</span>
        </div>
        <div className="ops-cmd-grid">
          {QUICK_COMMANDS.map((item) => {
            const isCopied = copiedId === item.id;
            return (
              <div key={item.id} className={item.multiline ? "cmd-box cmd-box-wide" : "cmd-box"}>
                <div className="cmd-head">
                  <div>
                    <div className="cmd-label">{item.group}</div>
                    <div className="cmd-title">{item.label}</div>
                  </div>
                  <button
                    type="button"
                    className={isCopied ? "copy-btn copy-btn-done" : "copy-btn"}
                    onClick={() => void handleCopy(item.id, item.command, item.label)}
                    aria-label={`Copy ${item.label}`}
                  >
                    {isCopied ? <Check size={11} /> : <Copy size={11} />}
                    {isCopied ? "Copied" : "Copy"}
                  </button>
                </div>
                <p className="cmd-desc">{item.description}</p>
                <pre className="cmd-pre">
                  <code>{item.command}</code>
                </pre>
              </div>
            );
          })}
        </div>
      </section>

      <footer className="footer">
        <span>
          Shared kernels: @hackathon/core (AuditChain · JsonStore · AiAdapter) &amp;
          @hackathon/web3-core (Solidity ^0.8.28 · EthereumJS Cancun · viem · EIP-712 · ERC-7579 ·
          x402 · ERC-4626)
        </span>
        <span>Portal :5100 · React 19 + Hono + Zod + TypeScript · 169/169 tests</span>
      </footer>
    </main>
  );
}
