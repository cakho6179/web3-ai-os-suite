import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowUpRight, RefreshCw, ShieldCheck, Factory, Terminal } from "lucide-react";
import type { ApiResponse, SystemHealth } from "@hackathon/core";

interface OsDescriptor {
  id: "crew-os" | "forge-os" | "intent-os";
  name: string;
  tagline: string;
  aesthetic: string;
  accent: string;
  softBg: string;
  webUrl: string;
  apiUrl: string;
  webPort: number;
  apiPort: number;
  replaces: string;
  wedgeDemo: string;
  blueprintPath: string;
  modules: string[];
  icon: typeof ShieldCheck;
  commands: string[];
}

const SYSTEMS: OsDescriptor[] = [
  {
    id: "crew-os",
    name: "CrewOS",
    tagline: "Hybrid Human + AI Workforce Operating System",
    aesthetic: "Swiss Executive Control Plane",
    accent: "var(--crew)",
    softBg: "var(--crew-soft)",
    webUrl: "http://localhost:5101",
    apiUrl: "http://127.0.0.1:4101",
    webPort: 5101,
    apiPort: 4101,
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
    name: "ForgeOS",
    tagline: "AI-Native Hardware Manufacturing & Trade Compliance OS",
    aesthetic: "Industrial Blueprint Utilitarian",
    accent: "var(--forge)",
    softBg: "var(--forge-soft)",
    webUrl: "http://localhost:5102",
    apiUrl: "http://127.0.0.1:4102",
    webPort: 5102,
    apiPort: 4102,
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
    name: "IntentOS",
    tagline: "Agent-First Software Engineering Operating System",
    aesthetic: "Precision Dark Telemetry Studio",
    accent: "var(--intent)",
    softBg: "var(--intent-soft)",
    webUrl: "http://localhost:5103",
    apiUrl: "http://127.0.0.1:4103",
    webPort: 5103,
    apiPort: 4103,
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
}

const COMPARISON_ROWS = [
  {
    dimension: "Core System of Record",
    crew: "Org + Agent Identities, SOPs & Sessions",
    forge: "Live Multi-Level BOM, Suppliers & Lots",
    intent: "Executable Specs, Architecture & Traces",
  },
  {
    dimension: "Primary Buyer",
    crew: "COO / CTO / CISO (Mid-Market & Enterprise)",
    forge: "VP Supply Chain / COO / Factory Exporter",
    intent: "VP Engineering / CTO / Platform Lead",
  },
  {
    dimension: "Defensible Switching Cost",
    crew: "Policy rules, permissions & immutable audit trail",
    forge: "Deep digital thread: BOM -> PO -> QMS -> CBAM",
    intent: "Production trace invariants & living architecture",
  },
  {
    dimension: "VN / ASEAN Unfair Advantage",
    crew: "Moderate (global infra play)",
    forge: "Very High (manufacturing & EU/US export corridor)",
    intent: "Moderate (global PLG devtools play)",
  },
  {
    dimension: "Monetization Model",
    crew: "Platform fee + Active Digital Teammates",
    forge: "SKU/Factory SaaS + Compliance Dossiers",
    intent: "Workspace base + Verification Credits",
  },
];

export function App() {
  const [healthMap, setHealthMap] = useState<Record<string, HealthState>>({
    "crew-os": { status: "checking" },
    "forge-os": { status: "checking" },
    "intent-os": { status: "checking" },
  });
  const [lastChecked, setLastChecked] = useState<string>("—");
  const pingSeqRef = useRef(0);

  const checkAllHealth = useCallback(async () => {
    const seq = ++pingSeqRef.current;
    setHealthMap({
      "crew-os": { status: "checking" },
      "forge-os": { status: "checking" },
      "intent-os": { status: "checking" },
    });

    const entries = await Promise.all(
      SYSTEMS.map(async (sys): Promise<[string, HealthState]> => {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 2200);
        try {
          const res = await fetch(`${sys.apiUrl}/api/health`, { signal: controller.signal });
          if (!res.ok) {
            return [sys.id, { status: "error" }];
          }
          const payload = (await res.json()) as ApiResponse<SystemHealth>;
          if (!payload.ok || !payload.data) {
            return [sys.id, { status: "error" }];
          }
          return [
            sys.id,
            {
              status: "online",
              auditEntries: payload.data.auditEntries,
              auditIntegrity: payload.data.auditIntegrity,
              aiMode: payload.data.aiMode,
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

  const onlineCount = Object.values(healthMap).filter((h) => h.status === "online").length;

  return (
    <main className="portal-shell">
      <header className="topbar">
        <div className="brand-row">
          <div className="brand-mark">OS3</div>
          <div>
            <div className="brand-title">AI-Native Operating System Suite</div>
            <div className="brand-sub">Compound Workspace Monorepo · @hackathon/core</div>
          </div>
        </div>
        <button className="refresh-btn" type="button" onClick={() => void checkAllHealth()}>
          <RefreshCw size={13} />
          Check Live APIs
        </button>
      </header>

      <section className="hero">
        <div>
          <p className="eyebrow">2026 Market-Gap Thesis · Three Complete Platforms</p>
          <h1>Systems of Record, Action, and Trust — built end-to-end.</h1>
        </div>
        <div>
          <p className="hero-copy">
            Three standalone compound workspaces built on a shared SHA-256 hash-chained audit
            ledger, atomic persistence, and deterministic safety engines. Zero chatbot wrappers.
          </p>
          <div className="status-strip">
            <div className="stat-tile">
              <div className="stat-label">Workspaces</div>
              <div className="stat-value">3 × 6 mods</div>
            </div>
            <div className="stat-tile">
              <div className="stat-label">Live APIs</div>
              <div className="stat-value">{onlineCount} / 3</div>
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

      <section className="systems-grid" aria-label="Operating Systems">
        {SYSTEMS.map((sys) => {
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

      <section className="section-block">
        <div className="section-head">
          <h2>Strategic Positioning Matrix</h2>
          <span className="brand-sub">Compound Platform Comparison</span>
        </div>
        <div className="matrix-wrap">
          <table>
            <thead>
              <tr>
                <th>Dimension</th>
                <th style={{ color: "var(--crew)" }}>CrewOS</th>
                <th style={{ color: "var(--forge)" }}>ForgeOS</th>
                <th style={{ color: "var(--intent)" }}>IntentOS</th>
              </tr>
            </thead>
            <tbody>
              {COMPARISON_ROWS.map((row) => (
                <tr key={row.dimension}>
                  <td style={{ fontWeight: 600 }}>{row.dimension}</td>
                  <td>{row.crew}</td>
                  <td>{row.forge}</td>
                  <td>{row.intent}</td>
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
          {SYSTEMS.map((sys) => (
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
        <span>Shared kernel: @hackathon/core (AuditChain · JsonStore · AiAdapter)</span>
        <span>Portal running on :5100 · Built with React 19 + Hono + Zod + TypeScript</span>
      </footer>
    </main>
  );
}
