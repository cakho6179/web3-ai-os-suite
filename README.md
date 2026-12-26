# Web3 × AI Composable Operating System Suite

[![Web3 × AI OS Suite CI](https://github.com/cakho6179/web3-ai-os-suite/actions/workflows/ci.yml/badge.svg)](https://github.com/cakho6179/web3-ai-os-suite/actions/workflows/ci.yml)
![Node.js 22+](https://img.shields.io/badge/node-%E2%89%A522-111318?logo=node.js&logoColor=white)
![pnpm 10.14.0](https://img.shields.io/badge/pnpm-10.14.0-f69220?logo=pnpm&logoColor=white)
![Solidity ^0.8.28](https://img.shields.io/badge/solidity-%5E0.8.28-363636?logo=solidity&logoColor=white)
![EthereumJS Cancun](https://img.shields.io/badge/EVM-EthereumJS%20Cancun%2010.2-0284c7)
![Tests 169/169](https://img.shields.io/badge/tests-169%2F169%20passing-0e8f6a)
![License MIT](https://img.shields.io/badge/license-MIT-525049)

Production monorepo shipping **3 interoperable Web3 × AI Operating Systems** (`AegisMesh OS`, `SentinelTwin OS`, `CuratorOS`) executed against an **in-process EthereumJS Cancun EVM (`@ethereumjs/vm@10.2.0`)** with **5 `solc`-compiled Solidity `^0.8.28` contracts**, **real HTTP `402 Payment Required → 200` settlement**, **EIP-712 / EIP-1193 wallet signing**, **live DeFiLlama & RPC feeds**, a **6-tool MCP JSON-RPC 2.0 server**, **Cross-OS live HTTP verification**, **SSE + OpenAPI `3.1.0` + `timingSafeEqual` API hardening**, **Docker Compose**, and **GitHub Actions CI** — alongside **3 Enterprise AI-Native Operating Systems** (`CrewOS`, `ForgeOS`, `IntentOS`) and a unified launcher **Portal (`:5100`)**.

> **Core Thesis:** Probabilistic LLMs must never hold unconstrained signing authority. Every Web3 × AI OS in this suite puts a **deterministic, fail-closed Solidity / EVM boundary** outside the LLM loop so prompt injections, rogue sub-agents, oracle staleness, and unsafe vault allocations revert cryptographically with **$0 loss**.

---

## Architecture Overview

```mermaid
flowchart TB
  Portal["Unified Portal (:5100)<br/>Health Ping · Live EVM Bar · OpenAPI & Copy UX"]
  MCP["@hackathon/web3-mcp-server<br/>6-Tool JSON-RPC 2.0 Stdio Server"]

  subgraph Web3Suite["Web3 × AI Composable Suite"]
    direction LR
    Curator["CuratorOS<br/>Web :5106 / API :4106<br/>ERC-4626 · DeFiLlama · Timelock"]
    Sentinel["SentinelTwin OS<br/>Web :5105 / API :4105<br/>Digital Twin · Red-Team · Solc Auditor"]
    Aegis["AegisMesh OS<br/>Web :5104 / API :4104<br/>DAG Studio · ERC-7579 · HTTP 402"]
  end

  subgraph SharedKernels["Shared Monorepo Kernels"]
    Core["@hackathon/core<br/>AuditChain (SHA-256) · JsonStore · AiAdapter"]
    Web3Core["@hackathon/web3-core<br/>Browser Root (.) + Node Subpaths (./contracts, ./evm, ./http)"]
    EVM["LocalEvmRuntime<br/>@ethereumjs/vm@10.2.0 (Cancun)<br/>5 Solidity ^0.8.28 Contracts"]
  end

  subgraph EnterpriseSuite["Enterprise AI-Native Suite"]
    direction LR
    Crew["CrewOS (:5101/:4101)<br/>NHI IAM · CaMeL Taint-Flow"]
    Forge["ForgeOS (:5102/:4102)<br/>Multi-Level BOM · EU CBAM"]
    Intent["IntentOS (:5103/:4103)<br/>Specs · DAG · Behavioral Diff"]
  end

  Portal -->|GET /api/health & /api/evm/status| Web3Suite
  Portal -->|GET /api/health| EnterpriseSuite
  Curator -->|"POST /api/cross-os/verify-tx"| Sentinel
  Curator -->|"POST /api/cross-os/authorize"| Aegis
  Web3Suite --> Web3Core
  Web3Suite --> Core
  MCP --> Web3Core
  Web3Core --> EVM
  EnterpriseSuite --> Core
```

---

## Platform Comparison Matrix

### Web3 × AI Composable Suite

| Dimension | [AegisMesh OS](apps/aegismesh-os/README.md) | [SentinelTwin OS](apps/sentineltwin-os/README.md) | [CuratorOS](apps/curator-os/README.md) |
| :--- | :--- | :--- | :--- |
| **Ports (Web / API)** | `:5104` / `:4104` | `:5105` / `:4105` | `:5106` / `:4106` |
| **Aesthetic** | Cryogenic Tactical Ledger | Adversarial War-Room Blueprint | Swiss Institutional Quant Terminal |
| **Core Contracts** | `ERC7579PolicyGuard`, `X402ConditionalEscrow`, `ERC8004AgentRegistry` | `InvariantCircuitBreakerHook`, `ERC7579PolicyGuard` | `GuardedERC4626Vault`, `ERC7579PolicyGuard` |
| **Key Standards** | ERC-7579/7715, x402, ERC-8004, EIP-712, EIP-1193, MCP | Safe MultiSend, `eth_getCode`, Live `solc`, EIP-712, EIP-1193 | ERC-4626, DeFiLlama Live, Timelock, EIP-712 Co-Sign |
| **Flagship Safety Proof** | Real EVM `SelectorNotAllowed` / `SessionRevoked` revert + HTTP `402→200` settlement | Real EVM `InvariantViolated` `HARD_REVERT` ($0 lost) + on-chain `emergencyPause` | Guardrail `422` block + `409 TimelockNotElapsed` vs `advanceTime` + Cross-OS verify |
| **Blueprint** | [STARTUP_BLUEPRINT.md](docs/aegismesh-os/STARTUP_BLUEPRINT.md) | [STARTUP_BLUEPRINT.md](docs/sentineltwin-os/STARTUP_BLUEPRINT.md) | [STARTUP_BLUEPRINT.md](docs/curator-os/STARTUP_BLUEPRINT.md) |

### Enterprise AI-Native Suite

| System | Ports (Web / API) | Domain Focus | Flagship Demo | Blueprint |
| :--- | :---: | :--- | :--- | :--- |
| **[CrewOS](apps/crew-os/README.md)** | `:5101` / `:4101` | Hybrid Human + AI Workforce OS (NHI IAM, CaMeL Taint-Flow, ISO 42001) | Prompt-injection taint block + runaway cost circuit-breaker + 1-click rollback | [STARTUP_BLUEPRINT.md](docs/crew-os/STARTUP_BLUEPRINT.md) |
| **[ForgeOS](apps/forge-os/README.md)** | `:5102` / `:4102` | Hardware Manufacturing, QMS/CAPA & EU CBAM 2026 Compliance OS | BOM alternate swap ripple + 3-way trade doc audit + CBAM certificate savings | [STARTUP_BLUEPRINT.md](docs/forge-os/STARTUP_BLUEPRINT.md) |
| **[IntentOS](apps/intent-os/README.md)** | `:5103` / `:4103` | Agent-First Software Engineering OS (Executable Specs, Behavioral Diff) | PR-418 behavioral diff (hidden coupon bug + 5x token spike) + self-heal PR | [STARTUP_BLUEPRINT.md](docs/intent-os/STARTUP_BLUEPRINT.md) |

---

## 3-Minute Quick Start

### Prerequisites

- **Node.js** `22+`
- **pnpm** `10.14.0` (via `corepack enable && corepack prepare pnpm@10.14.0 --activate`)
- **Docker** (optional, for single-command Compose deployment)

### Option A — Local Development

```bash
git clone https://github.com/cakho6179/web3-ai-os-suite.git
cd web3-ai-os-suite
pnpm install --frozen-lockfile

# Verify typecheck, all 169 tests, production builds, and embedded EVM deployment
pnpm typecheck && pnpm test && pnpm build && pnpm deploy:dry-run
```

Start the unified Portal and any OS pair (API + Web in separate terminals):

```bash
pnpm dev:portal          # Unified launcher (:5100)

pnpm dev:aegis:api       # AegisMesh OS API (:4104)  |  pnpm dev:aegis:web    (:5104)
pnpm dev:sentinel:api    # SentinelTwin API (:4105)  |  pnpm dev:sentinel:web (:5105)
pnpm dev:curator:api     # CuratorOS API    (:4106)  |  pnpm dev:curator:web  (:5106)

# Enterprise AI-Native Suite
pnpm dev:crew:api        # CrewOS API       (:4101)  |  pnpm dev:crew:web     (:5101)
pnpm dev:forge:api       # ForgeOS API      (:4102)  |  pnpm dev:forge:web    (:5102)
pnpm dev:intent:api      # IntentOS API     (:4103)  |  pnpm dev:intent:web   (:5103)
```

### Option B — Docker Compose (Production Single-Command Stack)

```bash
cp .env.example .env
docker compose up --build
```

Starts `aegismesh-os` (`:4104`), `sentineltwin-os` (`:4105`), `curator-os` (`:4106`) with `SERVE_STATIC=true`, healthchecks, persistent `.data` named volumes (`aegis-data`, `sentinel-data`, `curator-data`), wired Cross-OS DNS (`SENTINEL_URL`, `AEGIS_URL`, `CURATOR_URL`), and `portal` (`:5100`).

### Option C — Deploy Solidity `^0.8.28` Contracts to Testnet / Anvil

```bash
# Dry-run on embedded EthereumJS Cancun EVM -> deployments/local-evm.json
pnpm deploy:dry-run

# Live deployment -> deployments/<chainId>.json (NEVER commit real private keys)
RPC_URL=https://sepolia.base.org DEPLOYER_PRIVATE_KEY=0x... pnpm deploy:testnet
```

### Option D — MCP Client Setup (Claude Desktop / Cursor)

Run directly via stdio:

```bash
pnpm mcp:server
```

Add to `claude_desktop_config.json` or `.cursor/mcp.json` (update `cwd` to your checkout path):

```json
{
  "mcpServers": {
    "web3-ai-os-suite": {
      "command": "pnpm",
      "args": ["--filter", "@hackathon/web3-mcp-server", "start"],
      "cwd": "/path/to/web3-ai-os-suite"
    }
  }
}
```

Exposes **6 live JSON-RPC 2.0 tools** — see [API Reference § MCP Tools](docs/API_REFERENCE.md#mcp-json-rpc-20-tools) and [`packages/web3-mcp-server/README.md`](packages/web3-mcp-server/README.md).

---

## Verified Benchmarks & Baseline Metrics

Verified at baseline commit `f97c4fc` (Node 22, pnpm `10.14.0`, `solc ^0.8.28` resolving `0.8.39+commit.ce47f2c8.Emscripten.clang`, optimizer enabled `runs=200`, `evmVersion="paris"`, executed on `@ethereumjs/vm@10.2.0` Cancun):

### Automated Test Suite (169 / 169 Passing)

| Package / App | Test Count | Scope |
| :--- | :---: | :--- |
| `@hackathon/core` | **9** | `AuditChain` SHA-256 integrity, disk round-trip, `JsonStore`, `AiAdapter` |
| `@hackathon/web3-core` | **13** | ERC-7579 policy, x402 splits, ERC-4626 contagion, EIP-712, `solc`, `LocalEvmRuntime` |
| `@hackathon/web3-mcp-server` | **2** | MCP JSON-RPC `initialize`, `tools/list`, and live tool execution |
| `@hackathon/crew-os` | **19** | NHI IAM, CaMeL taint-flow, rollback drift guards, FinOps, API |
| `@hackathon/forge-os` | **15** | Recursive CBAM 2026, BOM revision locks, CAPA→ECO, trade doc audit |
| `@hackathon/intent-os` | **16** | Spec decomposition, DAG planning, behavioral PR gate, self-heal |
| `@hackathon/aegismesh-os` | **32** | EVM policy reverts, HTTP `402→200`, AI Architect, replay, SSE, OpenAPI |
| `@hackathon/sentineltwin-os` | **29** | Red-Team swarm, `HARD_REVERT`, `emergencyPause`, live `solc` auditor |
| `@hackathon/curator-os` | **34** | Black-swan stress, guardrail `422`, `409 TimelockNotElapsed`, Cross-OS fail-closed, EIP-712 co-sign |
| **Total Monorepo** | **169** | `pnpm -r test` (`portal` ships no unit test script) |

### Embedded EVM Contract Footprint (`deployments/local-evm.json`)

| Contract | Deployed Address (Local EVM) | Bytecode Size | Deploy Gas |
| :--- | :--- | :---: | :---: |
| `ERC7579PolicyGuard` | `0x5FbDB2315678afecb367f032d93F642f64180aa3` | `2,794 B` | `553,187` |
| `X402ConditionalEscrow` | `0xe7f1725E7734CE288F8367e1Bb143E90bb3F0512` | `3,414 B` | `677,308` |
| `ERC8004AgentRegistry` | `0x9fE46736679d2D9a65F0992F2272dE9f3c7fa6e0` | `3,112 B` | `637,957` |
| `InvariantCircuitBreakerHook` | `0xCf7Ed3AccA5a467e9e704C703E8D87F634fB0Fc9` | `3,413 B` | `681,514` |
| `GuardedERC4626Vault` | `0xDc64a140Aa3E981100a9becA4E685f962f0cF6C9` | `2,938 B` | `602,913` |
| **Total (5 contracts)** | — | **`15,671 B`** | **`3,152,879`** |

---

## Repository Structure

```text
├── apps/
│   ├── portal/             # Unified OS6 launcher (:5100) — health, live EVM bar, OpenAPI & copy UX
│   ├── aegismesh-os/       # Composable AgentOps, ERC-7579 Firewall & x402 Escrow (:5104 / :4104)
│   ├── sentineltwin-os/    # Digital Twin, AI Red-Team Swarm & Invariant Firewall (:5105 / :4105)
│   ├── curator-os/         # Institutional ERC-4626 Vault Curator & Risk-Ops (:5106 / :4106)
│   ├── crew-os/            # Hybrid Human + AI Workforce OS (:5101 / :4101)
│   ├── forge-os/           # Hardware Manufacturing & Trade Compliance OS (:5102 / :4102)
│   └── intent-os/          # Agent-First Software Engineering OS (:5103 / :4103)
├── packages/
│   ├── core/               # AuditChain (SHA-256), JsonStore (atomic), AiAdapter (Gemini/OpenAI/offline)
│   ├── web3-core/          # Dual-export Web3 SDK + 5 Solidity ^0.8.28 contracts + EthereumJS EVM + Hono middleware
│   └── web3-mcp-server/    # 6-tool JSON-RPC 2.0 MCP stdio server + testnet/dry-run deployer
├── deployments/            # local-evm.json (generated by pnpm deploy:dry-run)
├── docs/                   # Architecture, Security, API Reference & Startup Blueprints
├── .github/workflows/ci.yml# Typecheck, 169 tests, build, deploy:dry-run & security boundary scan
├── Dockerfile              # Multi-stage Node 22 Alpine build
└── docker-compose.yml      # Full Web3 × AI stack + Portal with healthchecks & volumes
```

---

## Environment Variables (`.env.example`)

| Variable | Default | Purpose |
| :--- | :--- | :--- |
| `API_KEY` | *(empty — open local)* | When set, enforces `Authorization: Bearer <key>` or `X-API-Key: <key>` (`401`) on mutating `/api/*` routes using `crypto.timingSafeEqual` |
| `CORS_ORIGIN` | `*` | Allowed CORS origin for `/api/*` (set explicit origin in production) |
| `RATE_LIMIT_RPM` | `240` | Mutating API requests per minute per client key (min `10`, returns `429`) |
| `RPC_URL` | `https://sepolia.base.org` | Live EVM RPC for `/api/network/live`, `eth_getCode` inspector & `deploy:testnet` |
| `DEPLOYER_PRIVATE_KEY` | *(empty)* | Required only for `pnpm deploy:testnet` — **never commit real keys** |
| `GEMINI_API_KEY` / `GEMINI_MODEL` | *(empty)* / `gemini-2.5-flash` | Enables live Gemini reasoning for `AiAdapter` (sent via `x-goog-api-key` header) |
| `OPENAI_API_KEY` / `OPENAI_MODEL` | *(empty)* / `gpt-4o-mini` | Enables live OpenAI reasoning for `AiAdapter` |
| `SERVE_STATIC` | `false` | Set `true` to serve compiled Vite `dist/` directly from `:4104`, `:4105`, `:4106` |
| `HOST` / `PORT` | `127.0.0.1` / app default | HTTP bind host & port (`docker-compose.yml` sets `HOST=0.0.0.0`) |
| `AEGIS_URL` / `SENTINEL_URL` / `CURATOR_URL` | `http://127.0.0.1:4104..4106` | Cross-OS peer endpoints for live HTTP verification |

---

## Documentation Index

| Document | Contents |
| :--- | :--- |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | System topology, Cross-OS sequence diagram, dual-export boundary, Solidity `^0.8.28` ABI selectors/sizes, `AuditChain` & `JsonStore` internals |
| [docs/SECURITY.md](docs/SECURITY.md) | Threat model, fail-closed enforcement boundaries, `timingSafeEqual`, rate limiting, security headers, client isolation invariant, sandbox key warning |
| [docs/API_REFERENCE.md](docs/API_REFERENCE.md) | Verified REST, SSE (`/api/events`), HTTP `402`, OpenAPI `3.1.0`, Cross-OS & 6-tool MCP JSON-RPC 2.0 reference for `:4104`, `:4105`, `:4106` |
| [packages/web3-core/README.md](packages/web3-core/README.md) | Complete SDK reference for `.`, `./contracts`, `./evm`, and `./http` with TypeScript examples |
| [packages/web3-mcp-server/README.md](packages/web3-mcp-server/README.md) | MCP stdio server setup and tool list |
| [docs/REVIEW_REPORT.md](docs/REVIEW_REPORT.md) | Independent code review report and P0–P2 resolution tracker |

---

## Troubleshooting

- **Portal shows `API :4104 OFF` / `EVM telemetry standby`:** Start the API server(s) with `pnpm dev:aegis:api`, `pnpm dev:sentinel:api`, `pnpm dev:curator:api` (or `docker compose up --build`). Press `R` inside the Portal to re-ping.
- **`401 Unauthorized` on POST/PATCH requests:** `API_KEY` is configured on the API server. Pass `Authorization: Bearer <API_KEY>` or `X-API-Key: <API_KEY>`.
- **`429 Rate limit exceeded`:** Default mutating limit is `240 req/min`. Increase `RATE_LIMIT_RPM` in `.env` for load testing.
- **`Corrupted JsonStore file` on startup:** Remove the damaged `.data/*.json` file (or Docker volume `aegis-data` / `sentinel-data` / `curator-data`) to re-seed cleanly.
- **`solc` or `@ethereumjs/*` bundle error in Vite:** Ensure client code only imports the root `@hackathon/web3-core` entrypoint, never `./contracts`, `./evm`, or `./http`. CI enforces this automatically.
- **Live RPC / DeFiLlama unreachable offline:** Expected in air-gapped environments — `/api/network/live` falls back to `mode: "embedded-evm-local"` and CuratorOS yield sync preserves baseline APYs.

---

## License

MIT — See individual app READMEs and `docs/*/STARTUP_BLUEPRINT.md` for domain architecture and go-to-market theses.
