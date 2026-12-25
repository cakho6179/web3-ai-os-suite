# AI-Native Operating System Suite

Monorepo containing **three complete, full-stack, multi-module AI-Native Operating Systems** plus a unified executive launcher portal, built on a shared TypeScript kernel (`@hackathon/core`).

Instead of narrow single-feature AI wrappers, each product combines a **System of Record**, a **System of Action**, and a **Multiplayer Workspace** across 6 interconnected modules backed by deterministic backend engines and a SHA-256 hash-chained audit ledger.

---

## Workspaces & Ports

| System | Domain | Web Port | API Port | Aesthetic | Startup Blueprint |
| :--- | :--- | :---: | :---: | :--- | :--- |
| **[CrewOS](apps/crew-os/README.md)** | Hybrid Human + AI Workforce OS | `5101` | `4101` | Swiss Executive Control Plane | [STARTUP_BLUEPRINT.md](docs/crew-os/STARTUP_BLUEPRINT.md) |
| **[ForgeOS](apps/forge-os/README.md)** | Hardware Manufacturing, Supply Chain & Trade/EU CBAM OS | `5102` | `4102` | Industrial Blueprint Utilitarian | [STARTUP_BLUEPRINT.md](docs/forge-os/STARTUP_BLUEPRINT.md) |
| **[IntentOS](apps/intent-os/README.md)** | Agent-First Software Engineering OS | `5103` | `4103` | Precision Dark Telemetry Studio | [STARTUP_BLUEPRINT.md](docs/intent-os/STARTUP_BLUEPRINT.md) |
| **Portal** | Unified Executive Launcher & Health Monitor | `5100` | — | Architectural Studio Index | — |

---

## Monorepo Layout

```text
├── packages/
│   └── core/                 # @hackathon/core — AuditChain (SHA-256), JsonStore, AiAdapter, API types
├── apps/
│   ├── portal/               # Showcase launcher (:5100) with live API health pings
│   ├── crew-os/              # Hybrid Workforce OS (:5101 / :4101)
│   ├── forge-os/             # Manufacturing & Trade Compliance OS (:5102 / :4102)
│   └── intent-os/            # Agent-First Engineering OS (:5103 / :4103)
└── docs/
    ├── crew-os/STARTUP_BLUEPRINT.md
    ├── forge-os/STARTUP_BLUEPRINT.md
    ├── intent-os/STARTUP_BLUEPRINT.md
    └── REVIEW_REPORT.md      # Post-build independent code review & resolutions
```

---

## Shared Kernel (`@hackathon/core`)

- **`AuditChain`**: Canonical JSON + SHA-256 hash-chained immutable ledger with `append()`, `verifyIntegrity()`, `AuditChain.verify()`, and `exportBundle()`.
- **`JsonStore<T>`**: Atomic temp-file-and-rename persistence on disk (`.data/*.json`) plus pure `:memory:` mode for fast isolated Vitest tests.
- **`AiAdapter`**: Optional live Gemini/OpenAI structured JSON calls when `GEMINI_API_KEY` or `OPENAI_API_KEY` is set, with deterministic local-engine fallback for offline reliability.
- **`okResponse` / `errResponse`**: Uniform API response envelope across every service.

---

## Quick Start

```bash
pnpm install
pnpm typecheck
pnpm test
pnpm build
```

Launch the portal and any OS workspace:

```bash
# Portal (:5100)
pnpm dev:portal

# CrewOS (:4101 / :5101)
pnpm dev:crew:api
pnpm dev:crew:web

# ForgeOS (:4102 / :5102)
pnpm dev:forge:api
pnpm dev:forge:web

# IntentOS (:4103 / :5103)
pnpm dev:intent:api
pnpm dev:intent:web
```

---

## Flagship Demo Flows

- **CrewOS (`:5101`)**: Run a multi-step mission, trigger **Simulate Prompt-Injection Attack** to watch deterministic CaMeL taint-flow blocking (`<5ms`), trigger **Simulate Runaway Cost Loop** to trip the FinOps circuit-breaker, approve/reject write-path mutations, and execute **1-Click Session Rollback**.
- **ForgeOS (`:5102`)**: Inspect the multi-level `INV-4800` EV Inverter BOM, swap a single-source part to a qualified alternate and watch the live Digital-Thread Ripple Bar recalculate cost/lead time/carbon, simulate and approve an ECO to commit a new immutable revision, trace a factory defect back to its supplier lot, run **3-Way Trade Document Reconciliation**, and calculate **EU CBAM 2026** savings.
- **IntentOS (`:5103`)**: Create an Executable Intent Spec with invariants, highlight transitive blast radius on the SVG Living Architecture Graph, run a multi-agent DAG to open a PR, run the **Autonomous Behavioral & FinOps Gate** on `PR-418` to catch the hidden coupon rounding regression and 5x token-cost spike, apply the verified fix to unlock merge, and trigger **Self-Heal** on a production incident.

---

## License & Notes

All three systems operate 100% deterministically offline with rich seeded demo datasets and zero native C++ dependencies (pure TypeScript + Hono + Zod + React 19 + Vite 6).
