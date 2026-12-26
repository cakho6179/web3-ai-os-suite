# SentinelTwin OS (`@hackathon/sentineltwin-os`)

> **Closed-Loop Smart Contract Digital Twin, Embedded EthereumJS Cancun EVM Runtime, Composable AI Red-Team Swarm, Live `solc` 0.8.28 Solidity Auditor, RPC Bytecode Inspector, and On-Chain Circuit-Breaker Firewall OS.**

SentinelTwin OS eliminates the lethal window between static audit sign-off and live DeFi exploits. When an upstream oracle stalls, an LST depegs, or an unsafe governance upgrade lands, SentinelTwin injects the shock into a live dependency twin, executes 4 adversarial exploit agents against real `solc`-compiled contracts inside an embedded `@ethereumjs/vm` Cancun runtime, synthesizes mathematically bounded invariants proven at `0.0%` false positives across a 200-transaction benign replay benchmark, promotes them to on-chain `HARD_REVERT`, and verifies that re-attacking the guarded twin drains **`$0`**.

- **Web Console:** `http://127.0.0.1:5105` — Adversarial War-Room Blueprint UI (`#0e1013` / `#ff3b30` / `#10b981`), keyboard-first (`1–6` tabs, `Ctrl+K` / `Cmd+K` Command Palette, `Esc` dismiss), EIP-1193 wallet connect, live SSE stream.
- **API Server:** `http://127.0.0.1:4105` — Hono + `@hono/node-server` + `@ethereumjs/vm` (Cancun) + `solc` 0.8.28 + `viem` + OpenAPI `3.1.0`.
- **MCP Integration:** `sentineltwin_compile_and_audit_solidity`, `sentineltwin_test_invariant_guard` via `@hackathon/web3-mcp-server`.

---

## Key Features

- **Digital Twin & Contagion Graph (`Tab 1`)** — Models `NexusLend v3` (`$84.5M` Vault TVL) across 6 connected protocol nodes (`NexusLend Vault`, `Chainlink/Pyth Oracles`, `Curve stETH/ETH Pool`, `Morpho Blue Markets`, `Governance Timelock Proxy`, `Flash Settlement Router`) and 7 weighted dependency edges. Features shock injection, animated pulse rings on breached/shocked nodes, clickable transitive blast-edge isolation, and a Before (`BREACHED`) vs After (`IMMUNIZED`) delta banner.
- **Guided 4-Step Closed-Loop Immunity Tour Strip** — Live progression bar directly below the KPI telemetry strip tracking `Breach Discovered → Invariant Synthesized [0% FP] → EVM HARD_REVERT Active → Re-Attack Blocked $0`.
- **War-Room Command Palette (`Ctrl+K` / `Cmd+K`)** — Instant keyboard execution for shock injection, launching the 4-agent Red-Team swarm, synthesizing `HARD_REVERT` invariants, re-attacking the guarded twin, auditing vulnerable Solidity, evaluating `PR-94` / `Upgrade-42`, exporting the SHA-256 audit ledger, and jumping between workspaces.
- **Composable AI Red-Team Swarm (`Tab 2`)** — 4 specialized exploit agents (`flash_loan_arb`, `oracle_manipulator`, `rounding_reentrancy`, `governance_raider`) execute multi-step call traces and real `checkAndGuard()` transactions against the embedded Cancun EVM, generating runnable Foundry PoCs (`testExploit_*.t.sol`).
- **EVM Trace & Foundry PoC Inspector Drawer** — Slide-over drawer with `Call Trace`, `Foundry PoC`, and `EVM Receipt & Calldata` tabs, displaying gas accounting, decoded custom errors (`InvariantViolated(bytes32)`), emitted events, and 1-click Copy feedback.
- **Invariant Synthesizer & Multi-Target Compiler (`Tab 3`)** — Converts confirmed exploits into formal predicates (`max_block_outflow`, `max_oracle_deviation`, `min_collateral_ratio`, `share_inflation_guard`, `governance_delay_guard`), verifies `0.0%` false-positive rate against a 200-tx historical benign replay benchmark, deploys rules on-chain, and emits Foundry tests, ABI-encoded `InvariantCircuitBreakerHook` calldata, and Forta/Sequencer JSON rules.
- **Runtime Circuit-Breaker Firewall (`Tab 4`)** — Live `SHADOW` | `RATE_LIMIT` | `HARD_REVERT` enforcement toggles synced directly to the embedded EVM with live `config()` readback and a TVL Protected vs Potential Drain SVG chart.
- **Upgrade & Governance Verification Gate (`Tab 5`)** — Stress-tests pending proposals (`PR-94` unsafe vs `Upgrade-42` hardened) and issues EIP-712 signed Clearance Certificates (`APPROVED` / `BLOCKED`).
- **Emergency Safe Playbooks, Live `solc` Auditor & RPC Inspector (`Tab 6`)** — Executes real `emergencyPause()` on-chain (`paused === true`), emits ABI-encoded Safe MultiSend calldata with `409 Conflict` duplicate-state guard, compiles & audits custom Solidity via `solc` (source + opcode scan + AI summary), inspects live `0x` mainnet contract bytecode via `eth_getCode` (EIP-1967 proxy & opcode flags), and maintains a SHA-256 hash-chained Audit Ledger.
- **Cross-OS Pre-Flight Guard** — Exposes `POST /api/cross-os/verify-tx` so peer OSes (`aegismesh-os`, `curator-os`) can screen candidate transactions through `InvariantCircuitBreakerHook` before execution.

---

## Tech Stack

| Layer | Technology |
| --- | --- |
| **Runtime** | Node.js `22+`, TypeScript `5.7+` (ESM) |
| **API & Streaming** | Hono `4.6+`, `@hono/node-server`, Zod, Server-Sent Events (`/api/events`), OpenAPI `3.1.0` |
| **Embedded EVM** | `@ethereumjs/vm` (Cancun hardfork) via `@hackathon/web3-core/evm` |
| **Solidity & Crypto** | `solc` `0.8.28`, `viem` `2.21+`, EIP-712 typed-data signatures, SHA-256 `AuditChain` |
| **Frontend** | React `19`, Vite `6`, `lucide-react`, custom War-Room CSS (`Chakra Petch` / `IBM Plex Sans` / `JetBrains Mono`) |
| **Testing** | Vitest `2.1+` (29 integration & contract tests passing) |

---

## Architecture

### Closed-Loop Immunity Lifecycle

```mermaid
flowchart LR
    A["1. Digital Twin & Shock Injector\n(NexusLend $84.5M · 6 Nodes · 7 Edges)"] --> B["2. 4-Agent AI Red-Team Swarm\n(flash_loan · oracle · reentrancy · gov)"]
    B -->|"Exploit Trace + Foundry PoC"| C["3. Invariant Synthesizer\n(200-tx Benign Replay · 0.0% FP)"]
    C -->|"configureInvariants + registerInvariantRule"| D["4. Embedded Cancun EVM\n(InvariantCircuitBreakerHook)"]
    D -->|"SHADOW | RATE_LIMIT | HARD_REVERT"| E["5. Re-Attack Verification\n(InvariantViolated Revert · $0 Drained)"]
    E --> F["6. EIP-712 Upgrade Gate\n& Emergency Safe Playbooks"]
    F -.->|"Continuous Loop"| A
```

### Cross-OS Pre-Flight Guard Sequence

```mermaid
sequenceDiagram
    autonumber
    participant Peer as Peer OS (AegisMesh / Curator)
    participant API as SentinelTwin API (:4105)
    participant EVM as Embedded Cancun EVM
    participant Hook as InvariantCircuitBreakerHook
    participant Audit as SHA-256 AuditChain & SSE

    Peer->>API: POST /api/cross-os/verify-tx { originOs, tvlUsd, outflowUsd, oracleDeviationBps, postCollateralRatioBps }
    API->>EVM: checkAndGuard(tvl, outflow, oracleDevBps, postCrBps)
    EVM->>Hook: Execute bytecode (non-static for GuardWarning logs)
    alt Within Bounds
        Hook-->>EVM: SUCCESS (true, "")
        EVM-->>API: EvmExecutionReceipt (status: SUCCESS, gasUsed)
        API->>Audit: Append approved entry + emit cross_os.verify_tx SSE
        API-->>Peer: 200 { safe: true, blocked: false, evmReceipt }
    else Violates Invariant in HARD_REVERT
        Hook--xEVM: REVERT InvariantViolated(bytes32 ruleId)
        EVM-->>API: EvmExecutionReceipt (status: REVERTED, decodedError)
        API->>Audit: Append blocked entry + emit cross_os.verify_tx SSE
        API-->>Peer: 200 { safe: false, blocked: true, evmReceipt }
    end
```

### Directory Structure

```text
apps/sentineltwin-os/
├── src/
│   ├── client/api.ts                    # Typed fetch wrapper for all /api/* endpoints
│   ├── components/
│   │   ├── CommandPalette.tsx           # Ctrl+K / Cmd+K War-Room Command Palette
│   │   ├── ContagionGraphTab.tsx        # Animated SVG graph, blast isolation, Before/After delta
│   │   ├── FirewallControlTab.tsx       # SHADOW/RATE_LIMIT/HARD_REVERT live toggles + SVG chart
│   │   ├── ImmunityTourStrip.tsx        # Guided 4-step live immunity progression bar
│   │   ├── InvariantCompilerTab.tsx     # 200-tx replay scorecard + Foundry/Calldata/JSON tabs
│   │   ├── PlaybooksVaultTab.tsx        # Safe playbooks, custom solc auditor, eth_getCode inspector
│   │   ├── RedTeamSwarmTab.tsx          # 4 exploit agents, call-trace waterfall, Foundry PoCs
│   │   ├── TraceInspectorDrawer.tsx     # Slide-over EVM receipt, calldata & PoC drawer with copy
│   │   └── UpgradeGateTab.tsx           # PR-94 / Upgrade-42 EIP-712 clearance certificates
│   ├── engine/
│   │   ├── digitalTwin.ts               # Shock injection & transitive contagion propagation
│   │   ├── evmBridge.ts                 # Embedded @ethereumjs/vm Cancun runtime bridge
│   │   ├── invariantCompiler.ts         # Rule synthesis, 200-tx benign replay, viem calldata
│   │   ├── redTeamSwarm.ts              # 4 deterministic adversarial agents & Foundry PoC gen
│   │   ├── solidityAnalyzer.ts          # solc compiler, opcode scanner, RPC bytecode inspector
│   │   └── upgradeGate.ts               # Upgrade evaluation, EIP-712 signing, Safe MultiSend
│   ├── server/
│   │   ├── app.ts                       # Hono app, OpenAPI 3.1.0, SSE, middleware, routes
│   │   ├── index.ts                     # HTTP server bootstrap & graceful shutdown
│   │   └── seed.ts                      # NexusLend v3 mainnet fork seed state & genesis audit
│   ├── shared/
│   │   ├── format.ts                    # USD, bps, hex, UTC timestamp & status color helpers
│   │   ├── presets.ts                   # VulnerableVaultDemo & CleanGuardedVault Solidity presets
│   │   └── types.ts                     # Shared client/server domain contracts
│   ├── styles/theme.css                 # Adversarial War-Room Blueprint design tokens & layouts
│   ├── App.tsx                          # Shell, requestSeqRef race guards, a11y, shortcuts, SSE
│   └── main.tsx                         # React 19 entry point
├── tests/sentineltwin.test.ts           # 29 end-to-end API, EVM, solc & security tests
├── index.html                           # Fonts & root mount
├── package.json
├── tsconfig.json
└── vite.config.ts
```

> **Client Bundle Isolation:** Browser code (`src/App.tsx`, `src/client/**`, `src/components/**`, `src/shared/**`) **never** imports `@hackathon/web3-core/{contracts,evm,http}`, `solc`, or `@ethereumjs/*`. All EVM execution and Solidity compilation happen exclusively server-side.

---

## Getting Started

### Prerequisites

- **Node.js** `22+`
- **pnpm** `10+`
- Workspace root dependencies installed (`pnpm install` from monorepo root)

### Local Development

```bash
# Terminal 1 — Start API server (:4105) with embedded Cancun EVM
pnpm --filter @hackathon/sentineltwin-os dev:api

# Terminal 2 — Start Vite War-Room UI (:5105)
pnpm --filter @hackathon/sentineltwin-os dev:web
```

Open `http://127.0.0.1:5105` and press **`Ctrl+K`** / **`Cmd+K`** to open the War-Room Command Palette, or use keys **`1`–`6`** to switch tabs.

### Verification Commands

```bash
pnpm --filter @hackathon/sentineltwin-os typecheck
pnpm --filter @hackathon/sentineltwin-os test
pnpm --filter @hackathon/sentineltwin-os build
```

---

## End-to-End `curl` Walkthrough

The sequence below reproduces the entire closed-loop immunity cycle against a running API server (`http://127.0.0.1:4105`). If `API_KEY` is configured, add `-H "x-api-key: $API_KEY"` to mutating requests.

### 1. Health & Embedded EVM Status

```bash
curl -s http://127.0.0.1:4105/api/health | jq .
curl -s http://127.0.0.1:4105/api/evm/status | jq .
```

### 2. Inject Upstream Shock & Run 4-Agent Red-Team Swarm (Expect `BREACHED`)

```bash
curl -s -X POST http://127.0.0.1:4105/api/twin/shock \
  -H "Content-Type: application/json" \
  -d '{"shock":"lst_depeg_18pct"}' | jq '.data.twin | {status, overallHealthScore, totalTvlAtRiskUsd}'

RUN_RES=$(curl -s -X POST http://127.0.0.1:4105/api/redteam/run \
  -H "Content-Type: application/json" \
  -d '{}')
echo "$RUN_RES" | jq '.data.run | {id, verdict, totalDrainedUsd, exploitedCount, evmRevertCount}'
FINDING_ID=$(echo "$RUN_RES" | jq -r '.data.findings[0].id')
echo "Captured finding: $FINDING_ID"
```

### 3. Synthesize `HARD_REVERT` Invariant (200-tx Replay `0.0%` FP + On-Chain Deploy)

```bash
curl -s -X POST http://127.0.0.1:4105/api/invariants/synthesize \
  -H "Content-Type: application/json" \
  -d "{\"findingId\":\"$FINDING_ID\",\"enforcementMode\":\"HARD_REVERT\"}" \
  | jq '.data.invariant | {id, expression, enforcementMode, falsePositiveRatePct, hookContractAddress}'
```

### 4. Re-Attack Guarded Twin & Verify On-Chain `InvariantViolated` Revert (`$0` Stolen)

```bash
curl -s -X POST http://127.0.0.1:4105/api/cross-os/verify-tx \
  -H "Content-Type: application/json" \
  -d '{
    "originOs": "aegismesh-os",
    "tvlUsd": 100000000,
    "outflowUsd": 40000000,
    "oracleDeviationBps": 450,
    "postCollateralRatioBps": 9800
  }' | jq '.data | {safe, blocked, reason, evmStatus: .evmReceipt.status, decodedError: .evmReceipt.decodedError}'
```

Expected output includes `"blocked": true`, `"evmStatus": "REVERTED"`, and `"decodedError": "InvariantViolated"`.

### 5. Compile & Audit Custom Solidity (`solc` 0.8.28 + Opcode Scan)

```bash
curl -s -X POST http://127.0.0.1:4105/api/analyze/solidity \
  -H "Content-Type: application/json" \
  -d '{
    "contractName": "TxOriginDemo",
    "source": "// SPDX-License-Identifier: MIT\npragma solidity ^0.8.28;\ncontract TxOriginDemo { address public owner; constructor(){ owner = msg.sender; } function sweep(address payable to) external { require(tx.origin == owner); selfdestruct(to); } }"
  }' | jq '.data | {riskScore, bytecodeSizeBytes, aiMode, findings: [.findings[] | {id, severity, source, title}]}'
```

### 6. Live Mainnet Address Bytecode Inspection (`eth_getCode`)

```bash
curl -s -X POST http://127.0.0.1:4105/api/analyze/address \
  -H "Content-Type: application/json" \
  -d '{"address":"0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48"}' \
  | jq '.data | {connected, hasCode, bytecodeSizeBytes, isEip1967ProxyHint, opcodesDetected, riskFlags}'
```

### 7. Evaluate Upgrade Gate (`PR-94`) & Export Audit Ledger

```bash
curl -s -X POST http://127.0.0.1:4105/api/upgrades/upg-pr94/evaluate \
  | jq '.data.certificate | {certificateId, decision, exploitsFound, signer: .eip712Envelope.signer}'

curl -s http://127.0.0.1:4105/api/audit/export | jq '.data.verification'
```

---

## Complete API Reference

| Method | Endpoint | Purpose |
| --- | --- | --- |
| `GET` | `/api/health` | Service health, SHA-256 audit integrity, `contractsCompiled: 2`, EVM block/hook/pause |
| `GET` | `/api/openapi.json` | OpenAPI `3.1.0` schema |
| `GET` | `/api/evm/status` | Live embedded `@ethereumjs/vm` Cancun snapshot & `Hook.config()` readback |
| `GET` | `/api/network/live` | Live external RPC snapshot (`?rpcUrl=...`) with offline fallback |
| `GET` | `/api/events` | Server-Sent Events live telemetry stream |
| `GET` | `/api/state` | Full hydrated Digital Twin, swarm, invariants, upgrades, playbooks |
| `GET` | `/api/contracts` | Compiled `InvariantCircuitBreakerHook` & `ERC7579PolicyGuard` artifacts |
| `POST` | `/api/twin/shock` | Apply/reset upstream shock & recompute transitive contagion |
| `POST` | `/api/redteam/run` | Execute selected or all 4 AI Red-Team agents with real EVM receipts |
| `POST` | `/api/invariants/synthesize` | Synthesize rule, run 200-tx benign replay, deploy to EVM, compile 3 targets |
| `PATCH` | `/api/invariants/:id` | Switch `SHADOW` / `RATE_LIMIT` / `HARD_REVERT` or toggle active & sync on-chain |
| `POST` | `/api/upgrades/:id/evaluate` | Evaluate upgrade & emit EIP-712 signed Clearance Certificate |
| `POST` | `/api/playbooks/:id/execute` | Execute on-chain `emergencyPause` & encode Safe batch (`409` on duplicate state) |
| `POST` | `/api/analyze/solidity` | Compile custom Solidity with `solc` & audit source + opcodes |
| `POST` | `/api/analyze/address` | Inspect deployed `0x` contract bytecode via `eth_getCode` |
| `POST` | `/api/cross-os/verify-tx` | Cross-OS pre-execution check via `InvariantCircuitBreakerHook` |
| `GET` | `/api/audit` | Retrieve SHA-256 AuditChain entries (`?limit=N`) + integrity verification |
| `GET` | `/api/audit/export` | Export full verified audit bundle JSON |

---

## Environment Variables

| Variable | Default | Description |
| --- | --- | --- |
| `PORT` | `4105` | HTTP server listen port |
| `HOST` | `127.0.0.1` | Bind host (`0.0.0.0` in Docker containers) |
| `DATA_DIR` | `.data` | JSON persistence directory (`:memory:` for ephemeral CI/test runs) |
| `API_KEY` | unset | When set, protects mutating `/api/*` routes (`x-api-key` or `Authorization: Bearer`) |
| `RATE_LIMIT_RPM` | `240` | Per-client mutating request limit per minute |
| `SERVE_STATIC` | `false` | Set `true` to serve the built Vite frontend from `dist/` on the API port |

---

## Deployment

### Docker Compose (Recommended Full Suite)

From the monorepo root:

```bash
docker compose up --build sentineltwin-os
```

The container exposes port `4105`, persists state/audit JSON to the `sentinel-data` Docker volume (`/app/apps/sentineltwin-os/.data`), and defines a healthcheck against `http://127.0.0.1:4105/api/health`.

### Single-Service Production Run

```bash
pnpm --filter @hackathon/sentineltwin-os build
SERVE_STATIC=true HOST=0.0.0.0 PORT=4105 DATA_DIR=/var/lib/sentineltwin \
  API_KEY="$(openssl rand -hex 24)" \
  pnpm --filter @hackathon/sentineltwin-os start:api
```

---

## Troubleshooting

| Symptom | Cause | Resolution |
| --- | --- | --- |
| UI shows **API Link Interrupted** | API server not running on `:4105` or Vite proxy unreachable | Start `pnpm --filter @hackathon/sentineltwin-os dev:api` and click **Retry Connection** |
| `401 Unauthorized` on `POST`/`PATCH` | `API_KEY` environment variable is enabled | Send `x-api-key: <value>` or `Authorization: Bearer <value>` header |
| `409 Conflict` when executing playbook | Same playbook already executed for identical `(activeShock, latestRunId)` | Inject a new shock or run a new Red-Team swarm before re-executing |
| `POST /api/analyze/address` reports `RPC OFFLINE` | Default public mainnet RPC rate-limited or unreachable | Pass a custom `rpcUrl` (Alchemy/Infura/local Anvil) in the inspector UI or request body |
| `SSE SYNC` badge instead of `SSE LIVE` | Browser lost EventSource connection during server restart | Restart API server; EventSource reconnects automatically |
| Stale state after modifying seed data | Existing JSON files in `.data/` | Remove `.data/sentineltwin-*.json` or run with `DATA_DIR=:memory:` |
