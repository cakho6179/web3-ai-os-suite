# Web3 × AI Composable Operating System Suite

Production monorepo shipping **3 full-stack, interoperable Web3 × AI Operating Systems** backed by a **real in-process EthereumJS Cancun EVM (`@ethereumjs/vm@10.2.0`)**, **5 `solc`-compiled Solidity `0.8.28` contracts**, **real HTTP `402 Payment Required`**, **MetaMask/EIP-1193 wallet & co-sign**, **live DeFiLlama & RPC feeds**, a **6-tool MCP JSON-RPC 2.0 server**, **Cross-OS live HTTP verification**, **SSE + OpenAPI 3.1.0 + API-key/rate-limit hardening**, **Docker Compose**, **testnet deployer**, and **GitHub Actions CI** — alongside 3 Enterprise AI-Native Operating Systems (`CrewOS`, `ForgeOS`, `IntentOS`) and a unified launcher Portal (`:5100`).

---

## Production Web3 × AI Suite

| System | Web / API | Real On-Chain / Protocol Stack | Production Capabilities | Blueprint |
| :--- | :---: | :--- | :--- | :--- |
| **[AegisMesh OS](apps/aegismesh-os/README.md)** | `:5104` / `:4104` | `ERC7579PolicyGuard`, `X402ConditionalEscrow`, `ERC8004AgentRegistry` | Real EVM `SelectorNotAllowed` & `SessionRevoked` reverts, real HTTP `402→200` handshake, AI Workflow Architect, Time-Travel Replay, MetaMask EIP-1193, SSE, OpenAPI `3.1.0` | [STARTUP_BLUEPRINT.md](docs/aegismesh-os/STARTUP_BLUEPRINT.md) |
| **[SentinelTwin OS](apps/sentineltwin-os/README.md)** | `:5105` / `:4105` | `InvariantCircuitBreakerHook`, `ERC7579PolicyGuard` | Real EVM `InvariantViolated` hard-revert, on-chain `emergencyPause`, custom Solidity live `solc` auditor, live RPC `eth_getCode` inspector, 4 Red-Team Agents, Upgrade Gate (EIP-712) | [STARTUP_BLUEPRINT.md](docs/sentineltwin-os/STARTUP_BLUEPRINT.md) |
| **[CuratorOS](apps/curator-os/README.md)** | `:5106` / `:4106` | `GuardedERC4626Vault`, `ERC7579PolicyGuard` | Real EVM `TimelockNotElapsed` (`409`) vs `advanceTime`, `revokeCapEmergency` + `anchoredProofs`, live DeFiLlama yield sync, AI LP Risk Memo, Cross-OS live verify (`:4105` + `:4104`), MetaMask co-sign | [STARTUP_BLUEPRINT.md](docs/curator-os/STARTUP_BLUEPRINT.md) |

## Enterprise AI-Native Suite

| System | Web / API | Domain | Blueprint |
| :--- | :---: | :--- | :--- |
| **[CrewOS](apps/crew-os/README.md)** | `:5101` / `:4101` | Hybrid Human + AI Workforce OS | [STARTUP_BLUEPRINT.md](docs/crew-os/STARTUP_BLUEPRINT.md) |
| **[ForgeOS](apps/forge-os/README.md)** | `:5102` / `:4102` | Hardware Manufacturing, Supply Chain & EU CBAM OS | [STARTUP_BLUEPRINT.md](docs/forge-os/STARTUP_BLUEPRINT.md) |
| **[IntentOS](apps/intent-os/README.md)** | `:5103` / `:4103` | Agent-First Software Engineering OS | [STARTUP_BLUEPRINT.md](docs/intent-os/STARTUP_BLUEPRINT.md) |

---

## Shared Kernels & Tooling

- **[`@hackathon/core`](packages/core/src/index.ts)** — SHA-256 hash-chained `AuditChain`, atomic `JsonStore`, optional live Gemini/OpenAI `AiAdapter` with deterministic offline fallback.
- **[`@hackathon/web3-core`](packages/web3-core/src/index.ts)** — Dual-exported browser-safe root (`.`) and Node-only subpaths (`./contracts`, `./evm`, `./http`):
  - `LocalEvmRuntime` (`@ethereumjs/vm@10.2.0` Cancun) deploying & executing all 5 Solidity `0.8.28` contracts with real reverts & event decoding.
  - `compileContractByName` & `compileCustomSolidity` (`solc`).
  - `fetchLiveNetworkSnapshot` & `inspectLiveContractAddress` (live `viem` RPC & opcode scan).
  - EIP-1193 browser wallet helpers (`connectInjectedWallet`, `signTypedDataWithWallet`, `switchToBaseSepolia`).
  - Production Hono middleware (`applyProductionMiddleware` with `timingSafeEqual` API-key auth, rate limiting, security headers, CORS), `LiveEventBus` SSE `/api/events`, OpenAPI `3.1.0`, static frontend serving.
- **[`@hackathon/web3-mcp-server`](packages/web3-mcp-server/README.md)** — Pure TypeScript JSON-RPC 2.0 stdio MCP server exposing **6 live EVM/Solidity/EIP-712 tools**.

---

## Quick Start

### 1. Local Development
```bash
pnpm install
pnpm typecheck
pnpm test
pnpm build
pnpm deploy:dry-run   # Deploys all 5 Solidity 0.8.28 contracts to embedded EVM -> deployments/local-evm.json
```

Start the suite:
```bash
pnpm dev:portal          # Unified launcher (:5100)
pnpm dev:aegis:api       # AegisMesh OS API (:4104)  |  pnpm dev:aegis:web    (:5104)
pnpm dev:sentinel:api    # SentinelTwin API (:4105)  |  pnpm dev:sentinel:web (:5105)
pnpm dev:curator:api     # CuratorOS API    (:4106)  |  pnpm dev:curator:web  (:5106)
pnpm mcp:server          # MCP stdio server (6 live Web3 × AI tools)
```

### 2. Docker Compose (Production Single-Command Stack)
```bash
cp .env.example .env
docker compose up --build
```
Starts `aegismesh-os` (`:4104`), `sentineltwin-os` (`:4105`), `curator-os` (`:4106`), and `portal` (`:5100`) with `SERVE_STATIC=true`, healthchecks, persistent `.data` volumes, and wired Cross-OS networking (`AEGIS_URL`, `SENTINEL_URL`, `CURATOR_URL`).

### 3. Deploy Solidity `0.8.28` Contracts to Testnet / Anvil
```bash
RPC_URL=https://sepolia.base.org DEPLOYER_PRIVATE_KEY=0x... pnpm deploy:testnet
```
Writes `deployments/<chainId>.json` with deployed addresses, tx hashes, block numbers, and gas totals.

---

## Environment Variables (`.env.example`)

| Variable | Purpose |
| :--- | :--- |
| `API_KEY` | Enforces `Authorization: Bearer` / `X-API-Key` (`401`) on mutating routes when set |
| `CORS_ORIGIN` | Allowed CORS origin (default `*`) |
| `RATE_LIMIT_RPM` | Mutating requests/min per client (default `240`) |
| `RPC_URL` | Live EVM RPC for telemetry, `eth_getCode` inspector & testnet deploy |
| `GEMINI_API_KEY` / `OPENAI_API_KEY` | Enables live LLM reasoning for AI Architect, Solidity Auditor & LP Risk Memo |
| `SERVE_STATIC` | Set `true` to serve compiled Vite `dist/` directly from each Hono API server |
| `AEGIS_URL` / `SENTINEL_URL` / `CURATOR_URL` | Peer addresses for live Cross-OS HTTP verification |

---

## License

MIT — See individual app READMEs and `docs/*/STARTUP_BLUEPRINT.md` for architecture and GTM theses.
