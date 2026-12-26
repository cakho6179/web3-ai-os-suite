# SentinelTwin OS (`@hackathon/sentineltwin-os`)

Closed-Loop Smart Contract Digital Twin, Embedded EthereumJS Cancun EVM Runtime, Composable AI Red-Team Swarm, Live `solc` Solidity Auditor, RPC Bytecode Inspector, and Runtime Circuit-Breaker Firewall OS.

- **Web UI:** `http://127.0.0.1:5105` (Vite + React 19, Adversarial War-Room Blueprint UI, EIP-1193 Wallet Connect, Live SSE Telemetry)
- **API Server:** `http://127.0.0.1:4105` (Hono + `@hono/node-server` + `@ethereumjs/vm` Cancun + `solc` 0.8.28 + `viem` + OpenAPI `3.1.0`)

## Core Production Capabilities

1. **Digital Twin & Contagion Graph** — Live fork snapshot of `NexusLend Vault` ($84.5M TVL) connected across 6 protocol nodes (`Chainlink/Pyth Oracles`, `Curve stETH/ETH Pool`, `Morpho Blue Markets`, `Governance Timelock Proxy`, `Flash Settlement Router`) and 7 weighted dependency edges. Supports real-time shock injection (`none`, `oracle_stale`, `lst_depeg_18pct`, `proxy_upgrade_pr94`, `flash_liquidity_drop`) with transitive contagion propagation.
2. **Embedded EthereumJS Cancun EVM (`SentinelEvmBridge`)** — Deploys real `solc`-compiled `InvariantCircuitBreakerHook` and `ERC7579PolicyGuard` contracts into an in-process `@ethereumjs/vm` Cancun runtime on boot, syncing live `configureInvariants`, `registerInvariantRule`, `checkAndGuard`, and `emergencyPause` transactions with full gas accounting, tx hashes, and decoded custom errors.
3. **Composable AI Red-Team Swarm Lab** — 4 specialized adversarial agents (`flash_loan_arb`, `oracle_manipulator`, `rounding_reentrancy`, `governance_raider`) execute multi-step EVM call traces and real on-chain `checkAndGuard()` transactions against the live Twin and Firewall Hook, outputting runnable Foundry PoCs (`testExploit_*.t.sol`).
4. **Invariant Synthesizer & Multi-Target Compiler** — Synthesizes mathematical invariants from confirmed exploit findings, validates every rule against a **200-transaction historical benign replay benchmark** (`0.0%` false-positive rate), deploys rules onto the embedded EVM, and compiles:
   - Foundry Invariant Test (`invariant_*.t.sol`)
   - Real ABI-encoded `InvariantCircuitBreakerHook.configureInvariants` and `registerInvariantRule` calldata
   - Mempool Firewall JSON (Forta / Sequencer format)
5. **Runtime Circuit-Breaker Firewall Control** — Live `SHADOW | RATE_LIMIT | HARD_REVERT` enforcement toggles synced directly on-chain with live `config()` readback:
   - `SHADOW`: emits `GuardWarning` alert only (exploit still drains)
   - `RATE_LIMIT`: throttles burst drain by `>= 90%` (`94%` mitigated)
   - `HARD_REVERT`: reverts on-chain with `InvariantViolated(bytes32 ruleId)` and `$0` stolen
6. **Upgrade & Governance Verification Gate** — Stress-tests pending proposals (`PR-94` unsafe vs `Upgrade-42` safe) and emits real **EIP-712 signed Clearance Certificates** (`APPROVED` or `BLOCKED`).
7. **Emergency Safe Playbooks, Live `solc` Auditor & RPC Bytecode Inspector** — Executes real `emergencyPause` on the embedded EVM (`paused === true`), emits ABI-encoded Safe MultiSend mitigation calldata with duplicate-state `409` protection, provides an interactive **Custom Solidity Compiler & Auditor** (source + opcode scan + AI summary + vulnerable/clean demo presets), a **Live Mainnet `0x` Address Bytecode Inspector** (`eth_getCode`, EIP-1967 proxy & opcode risk flags), and a SHA-256 hash-chained Audit Ledger.
8. **Cross-OS Guard, SSE Stream & Hardening** — Exposes `POST /api/cross-os/verify-tx` for peer OS pre-flight transaction screening, live Server-Sent Events at `GET /api/events`, OpenAPI `3.1.0` schema at `GET /api/openapi.json`, optional `API_KEY` (`x-api-key` or `Authorization: Bearer`) protection on all mutating `/api/*` routes, rate limiting, security headers, and graceful shutdown.

## API Endpoints

| Method | Endpoint | Purpose |
| --- | --- | --- |
| `GET` | `/api/health` | Service health, audit integrity, `contractsCompiled: 2`, embedded EVM block/hook/pause |
| `GET` | `/api/openapi.json` | OpenAPI `3.1.0` specification |
| `GET` | `/api/evm/status` | Live embedded `@ethereumjs/vm` Cancun status & `Hook.config()` readback |
| `GET` | `/api/network/live` | Live external RPC snapshot with local fallback |
| `GET` | `/api/events` | Server-Sent Events live telemetry stream |
| `GET` | `/api/state` | Full hydrated Digital Twin, swarm, invariants, upgrades, playbooks |
| `GET` | `/api/contracts` | Compiled `InvariantCircuitBreakerHook` & `ERC7579PolicyGuard` artifacts |
| `POST` | `/api/twin/shock` | Apply/reset upstream shock & recompute transitive contagion |
| `POST` | `/api/redteam/run` | Execute selected or all 4 AI Red-Team agents with real EVM receipts |
| `POST` | `/api/invariants/synthesize` | Synthesize rule, run 200-tx benign replay, deploy to EVM, compile 3 targets |
| `PATCH` | `/api/invariants/:id` | Switch `SHADOW | RATE_LIMIT | HARD_REVERT` or toggle active & sync on-chain |
| `POST` | `/api/upgrades/:id/evaluate` | Evaluate upgrade & emit EIP-712 signed Clearance Certificate |
| `POST` | `/api/playbooks/:id/execute` | Execute on-chain `emergencyPause` & encode Safe batch (`409` on duplicate state) |
| `POST` | `/api/analyze/solidity` | Compile custom Solidity with `solc` & audit source + opcodes |
| `POST` | `/api/analyze/address` | Inspect deployed `0x` contract bytecode via `eth_getCode` |
| `POST` | `/api/cross-os/verify-tx` | Cross-OS pre-execution transaction check via `InvariantCircuitBreakerHook` |
| `GET` | `/api/audit` | Retrieve SHA-256 AuditChain entries + verification status |
| `GET` | `/api/audit/export` | Export signed/verified audit bundle JSON |

## Environment Variables

| Variable | Default | Description |
| --- | --- | --- |
| `PORT` | `4105` | HTTP listen port |
| `HOST` | `127.0.0.1` | Bind host |
| `DATA_DIR` | `.data` | Persistence directory for state & audit JSON (`:memory:` in tests) |
| `API_KEY` | unset | When set, requires `x-api-key` or `Authorization: Bearer` on mutating `/api/*` requests |
| `RATE_LIMIT_RPM` | `240` | Per-client mutating request rate limit per minute |
| `SERVE_STATIC` | `false` | Set `true` to serve built Vite frontend from `dist/` |

## Commands

```bash
pnpm --filter @hackathon/sentineltwin-os dev:api
pnpm --filter @hackathon/sentineltwin-os dev:web
pnpm --filter @hackathon/sentineltwin-os typecheck
pnpm --filter @hackathon/sentineltwin-os test
pnpm --filter @hackathon/sentineltwin-os build
```
