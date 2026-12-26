import { useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowUpRight,
  Cpu,
  Factory,
  Landmark,
  Layers,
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
  standards: string[];
  replaces: string;
  wedgeDemo: string;
  blueprintPath: string;
  modules: string[];
  icon: typeof ShieldCheck;
  commands: string[];
}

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
    standards: ["EthereumJS EVM", "MCP", "HTTP 402", "ERC-8004", "ERC-7579", "EIP-1193"],
    replaces: "Raw LLM wallets + stateless pay-first x402 + ad-hoc agent scripts + blind signing",
    wedgeDemo: "Real EVM SelectorNotAllowed/SessionRevoked reverts + Live HTTP 402→200 handshake + AI Workflow Architect + Time-Travel Replay",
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
    standards: ["EthereumJS EVM", "Live Solc Audit", "eth_getCode", "Safe MultiSend", "EIP-1193"],
    replaces: "Point-in-time manual audits + isolated fuzzing + reactive post-hack alerts + unverified upgrades",
    wedgeDemo: "Real EVM InvariantViolated HARD_REVERT ($0 lost) + Custom Solidity Compiler/Auditor + On-Chain emergencyPause + Cross-OS Guard",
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
    standards: ["EthereumJS EVM", "ERC-4626", "DeFiLlama Live", "Timelock", "EIP-1193 Co-Sign"],
    replaces: "Excel + Dune + manual Python risk scripts + opaque AI allocation bots + fragmented Multisig queues",
    wedgeDemo: "Real EVM TimelockNotElapsed (409) vs advanceTime + Live DeFiLlama Sync + Cross-OS Verify + MetaMask Co-Sign & AI LP Memo",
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
    standards: ["NHI IAM", "CaMeL Taint-Flow", "FinOps", "ISO 42001"],
    replaces: "n8n/Zapier + Jira + IAM Keys + Langfuse + Manual Slack Approvals + ISO 42001 Spreadsheets",
    wedgeDemo: "Simulate Prompt-Injection Taint Block + Runaway Cost Circuit-Breaker + 1-Click Rollback",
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
    standards: ["Digital Thread", "QMS/CAPA", "EU CBAM 2026", "§ 1592 Customs"],
    replaces: "Legacy PLM + Excel BOM + Email RFQ + Manual QC Spreadsheets + Customs/EU CBAM Dossiers",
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
    standards: ["Executable Specs", "DAG Agents", "Behavioral Diff", "FinOps Gate"],
    replaces: "Jira + Confluence + Static PR Bots + Manual E2E QA + Disconnected On-Call Triage",
    wedgeDemo: "PR-418 Behavioral Diff (Hidden Coupon Bug + 5x Token Spike) + Verified Fix + Self-Heal PR",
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

interface HealthState {
  status: "checking" | "online" | "offline" | "error";
  auditEntries?: number;
  auditIntegrity?: boolean;
  aiMode?: string;
  contractsCompiled?: number;
}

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
    col2: "Deep digital thread: BOM -> PO -> QMS -> CBAM",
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
  const pingSeqRef = useRef(0);

  const checkAllHealth = useCallback(async () => {
    const seq = ++pingSeqRef.current;
    setHealthMap(
      Object.fromEntries(SYSTEMS.map((s) => [s.id, { status: "checking" as const }]))
    );

    const entries = await Promise.all(
      SYSTEMS.map(async (sys): Promise<[string, HealthState]> => {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 2200);
        try {
          const res = await fetch(`${sys.apiUrl}/api/health`, { signal: controller.signal });
          if (!res.ok) return [sys.id, { status: "error" }];
          const payload = (await res.json()) as ApiResponse<
            SystemHealth & { contractsCompiled?: number }
          >;
          if (!payload.ok || !payload.data) return [sys.id, { status: "error" }];
          return [
            sys.id,
            {
              status: "online",
              auditEntries: payload.data.auditEntries,
              auditIntegrity: payload.data.auditIntegrity,
              aiMode: payload.data.aiMode,
              contractsCompiled: payload.data.contractsCompiled,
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
  }, [checkAllHealth]);

  const visibleSystems = SYSTEMS.filter((s) => s.suite === activeSuite);
  const onlineTotal = Object.values(healthMap).filter((h) => h.status === "online").length;
  const visibleOnline = visibleSystems.filter(
    (s) => healthMap[s.id]?.status === "online"
  ).length;
  const comparisonRows =
    activeSuite === "web3-ai" ? WEB3_COMPARISON_ROWS : ENTERPRISE_COMPARISON_ROWS;

  return (
    <main className="portal-shell">
      <header className="topbar">
        <div className="brand-row">
          <div className="brand-mark">OS6</div>
          <div>
            <div className="brand-title">AI-Native &amp; Web3 × AI Operating System Suite</div>
            <div className="brand-sub">
              Compound Workspace Monorepo · @hackathon/core · @hackathon/web3-core
            </div>
          </div>
        </div>
        <button className="refresh-btn" type="button" onClick={() => void checkAllHealth()}>
          <RefreshCw size={13} />
          Ping All 6 APIs
        </button>
      </header>

      <section className="hero">
        <div>
          <p className="eyebrow">2026 Market-Gap Thesis · Six Complete Platforms</p>
          <h1>Composable Workspaces &amp; Control Planes — built end-to-end.</h1>
        </div>
        <div>
          <p className="hero-copy">
            Three new <strong>Web3 × AI Operating Systems</strong> backed by 5 real{" "}
            <code>solc</code>-compiled Solidity 0.8.28 contracts, EIP-712 cryptographic proofs, and
            deterministic guardrails — alongside three Enterprise AI-Native Operating Systems.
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
              <div className="stat-value" style={{ fontSize: 16, paddingTop: 6 }}>
                {lastChecked}
              </div>
            </div>
          </div>
        </div>
      </section>

      <nav className="suite-tabs" aria-label="Operating System Suites">
        <button
          type="button"
          className={activeSuite === "web3-ai" ? "suite-tab suite-tab-active" : "suite-tab"}
          onClick={() => setActiveSuite("web3-ai")}
        >
          <Layers size={14} />
          Web3 × AI Composable Suite
          <span className="suite-badge">
            {SYSTEMS.filter((s) => s.suite === "web3-ai" && healthMap[s.id]?.status === "online").length}/3
          </span>
        </button>
        <button
          type="button"
          className={activeSuite === "enterprise-ai" ? "suite-tab suite-tab-active" : "suite-tab"}
          onClick={() => setActiveSuite("enterprise-ai")}
        >
          <ShieldCheck size={14} />
          Enterprise AI-Native Suite
          <span className="suite-badge">
            {SYSTEMS.filter((s) => s.suite === "enterprise-ai" && healthMap[s.id]?.status === "online").length}/3
          </span>
        </button>
        <span className="suite-hint">
          Showing {visibleOnline} / {visibleSystems.length} live APIs in active suite
        </span>
      </nav>

      <section className="systems-grid" aria-label="Operating Systems">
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
                    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                      <Icon size={18} color={sys.accent} />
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
                <span className="api-meta">{sys.blueprintPath}</span>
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
              <div className="compose-tag">CuratorOS (:5106)</div>
              <div className="compose-title">ERC-4626 Rebalance &amp; Risk Proofs</div>
              <div className="compose-sub">
                Sentinel fast-path emits ABI calldata + EIP-712 proof signed by Curator/Sentinel keys
              </div>
            </div>
            <div className="compose-arrow">→</div>
            <div className="compose-node" style={{ borderTopColor: "var(--sentinel)" }}>
              <div className="compose-tag">SentinelTwin OS (:5105)</div>
              <div className="compose-title">Twin Attack &amp; Invariant Guard</div>
              <div className="compose-sub">
                Red-Team Swarm attacks forked state; compiles 0%-FP InvariantCircuitBreakerHook
              </div>
            </div>
            <div className="compose-arrow">→</div>
            <div className="compose-node" style={{ borderTopColor: "var(--aegis)" }}>
              <div className="compose-tag">AegisMesh OS (:5104)</div>
              <div className="compose-title">ERC-7579 Firewall &amp; x402 Escrow</div>
              <div className="compose-sub">
                Runs agents under off-LLM session limits, escrows USDC, splits payouts &amp; logs ERC-8004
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
                  <td style={{ fontWeight: 600 }}>{row.dimension}</td>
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
          <span className="brand-sub">Run any OS pair in two terminals</span>
        </div>
        <div className="cmd-grid">
          {visibleSystems.map((sys) => (
            <div key={sys.id} className="cmd-box">
              <div className="cmd-label">
                {sys.name} · Web :{sys.webPort} / API :{sys.apiPort}
              </div>
              {sys.commands.map((cmd) => (
                <div key={cmd}>$ {cmd}</div>
              ))}
            </div>
          ))}
        </div>
      </section>

      <footer className="footer">
        <span>
          Shared kernels: @hackathon/core (AuditChain · JsonStore · AiAdapter) &amp;
          @hackathon/web3-core (Solidity 0.8.28 · viem · EIP-712 · ERC-7579 · x402 · ERC-4626)
        </span>
        <span>Portal running on :5100 · React 19 + Hono + Zod + TypeScript</span>
      </footer>
    </main>
  );
}
