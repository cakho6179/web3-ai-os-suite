# CuratorOS (`@hackathon/curator-os`)

> **Institutional ERC-4626 Vault Curator, Contagion Stress Simulator, Role/Timelock Compiler & Verifiable LP Risk-Ops OS.**

CuratorOS turns on-chain vault curation across **Morpho Blue**, **Euler v2**, **Pendle**, and tokenized **RWA T-Bill** markets into a deterministic, auditable, cryptographically verifiable operating system. Built with a **Swiss Institutional Quant Terminal** UI (`#f6f4ef` / `#0f2537` / `#1d4ed8` / `#b45309`), an embedded **`@ethereumjs/vm` Cancun EVM** running `GuardedERC4626Vault.sol`, live **DeFiLlama** yield curve sync, **Cross-OS verification**, **AI LP Risk Memos**, and **MetaMask EIP-712 co-signing**.

- **Web Terminal:** `http://localhost:5106`
- **API Server:** `http://127.0.0.1:4106`
- **OpenAPI Spec:** `http://127.0.0.1:4106/api/openapi.json` (`3.1.0`)
- **Live SSE Stream:** `http://127.0.0.1:4106/api/events`
- **Default Version:** `v2.0.0` (Hono API + React 19 + Vite)

---

## Key Capabilities

1. **Vault Allocation Canvas + Live DeFiLlama Yield Sync** — Real-time ERC-4626 share accounting across two seeded institutional vaults totaling **$67.80M TVL** (`USDC Prime` `$48.20M` + `ETH Yield` `$19.60M`) with distributor fee-split attribution, stacked SVG allocation composition ribbon, collateral-vs-cap chart, and `POST /api/markets/sync-live` DeFiLlama benchmark sync (with deterministic cached fallback offline).
2. **Contagion & Black-Swan Stress Simulator** — Composable shock vectors (`collateralDepegPct`, `ethCrashPct`, `dexLiquidityDropPct`, `oracleFreeze`, `whaleRedemptionPct`) and 1-click **Black-Swan (-25% Depeg + -65% Liquidity)** preset exposing insolvent sleeves, asset waterfall, and withdrawal-queue freeze gaps.
3. **Multi-Agent Risk & Rebalance Synthesizer** — Three specialized risk agents synthesize cap-cut and defensive reallocation proposals gated by **deterministic off-LLM guardrails** (`422 BLOCKED` on unsafe 55% concentration tests).
4. **Role-Separated Cancun EVM Execution (`GuardedERC4626Vault.sol`)** — Executes real Solidity `0.8.28` bytecode inside an embedded `@ethereumjs/vm` Cancun runtime:
   - **`SENTINEL_FAST_PATH` (0h delay):** `revokeCapEmergency(bytes32)` + `anchorRiskProof(bytes32,bytes32,uint256)` confirming storage in `anchoredProofs`.
   - **`CURATOR_TIMELOCK_PATH` (24h delay):** `submitCap(bytes32,uint256)` queued behind `timelockSeconds`; early `acceptCap(bytes32)` reverts on EVM with **`TimelockNotElapsed` (`409`)**, and succeeds after advancing block timestamp (`advanceEvmClock: true`).
5. **Cross-OS Verification** — Live pre-execution peer checks against **SentinelTwin OS** (`:4105 /api/cross-os/verify-tx`) and **AegisMesh OS** (`:4104 /api/cross-os/authorize`) with per-peer latency, reachability, and verdict reporting.
6. **LP Transparency Hub & Fiduciary Dossier Drawer** — EIP-712 signed Proof Cards re-verified via `viem`, on-chain `anchoredProofs` confirmation, **AI LP Risk Memos** (Gemini / OpenAI with deterministic local-engine fallback), **MetaMask / EIP-1193 wallet co-signing**, and a slide-over Swiss private-bank **Fiduciary Dossier Drawer** with 1-click Copy/Export JSON.
7. **Executive Terminal UX & Security** — `⌘K` / `Ctrl+K` Command Palette, 4-Step Fiduciary Workflow Ribbon, `1–6` tab shortcuts, `Esc` dismissal, `requestSeqRef` race-condition guards, full `tablist` / `aria-live` accessibility, optional `API_KEY` protection, and tamper-evident SHA-256 `AuditChain`.

---

## Architecture Diagrams

### 1. Role Separation on `GuardedERC4626Vault.sol`

```mermaid
flowchart LR
    subgraph Roles["On-Chain Role Matrix (SANDBOX_ACCOUNTS)"]
        OWN["Owner (Multisig)<br/>Role setup & kill-switch"]
        CUR["Curator (Timelocked)<br/>submitCap() / acceptCap()"]
        ALL["Allocator (Desk / AI)<br/>reallocate() inside caps"]
        SEN["Sentinel (Emergency)<br/>revokeCapEmergency() + anchorRiskProof()"]
    end

    subgraph Guard["Off-LLM Deterministic Guardrail Gate"]
        POL["Policy Checks (HTTP 422 on breach)<br/>maxSingleCollateralPct: 30%<br/>minInstantLiquidityPct: 15%<br/>maxProjectedBadDebtBps: 25 bps"]
    end

    subgraph EVM["Embedded @ethereumjs/vm (Cancun)"]
        VAULT["GuardedERC4626Vault.sol<br/>markets[bytes32] · anchoredProofs[bytes32]"]
        TL["Timelock Gate<br/>86,400s delay<br/>revert TimelockNotElapsed()"]
    end

    CUR --> POL
    ALL --> POL
    SEN --> POL
    POL -->|"24h Queue"| TL
    TL -->|"block.timestamp >= validAt"| VAULT
    SEN -->|"0h Fast-Path"| VAULT
    OWN --> VAULT
    VAULT -->|"EIP-712 + anchoredProofs"| PROOF["LP Risk Proof Card & AuditChain"]
```

### 2. Cross-OS Verification & Settlement Flow

```mermaid
sequenceDiagram
    autonumber
    actor Operator as Vault Curator / Risk Desk
    participant C as CuratorOS (:4106)
    participant S as SentinelTwin OS (:4105)
    participant A as AegisMesh OS (:4104)
    participant V as GuardedERC4626Vault (Cancun EVM)
    participant W as EIP-1193 Wallet (MetaMask)

    Operator->>C: POST /api/proposals/:id/cross-verify
    par Parallel Peer Verification (3s timeout)
        C->>S: POST /api/cross-os/verify-tx (selector, calldata, badDebtAfterBps)
        S-->>C: HTTP 200 { approved, verdict, summary }
    and
        C->>A: POST /api/cross-os/authorize (target, selector, amountUsdc, guardrailsPassed)
        A-->>C: HTTP 200 { allowed, decision, summary }
    end
    C-->>Operator: CrossOsVerificationReport (overallApproved)

    Operator->>C: POST /api/proposals/:id/execute
    C->>V: revokeCapEmergency(marketKey) [Sentinel role]
    V-->>C: EvmTxReceipt (EmergencyCapRevoked)
    C->>V: anchorRiskProof(proofHash, scenarioHash, badDebtAfter)
    V-->>C: EvmTxReceipt (RiskProofAnchored)
    C-->>Operator: LP Proof Card + EVM receipts + SSE event

    Operator->>W: eth_signTypedData_v4 (proof.envelope)
    W-->>Operator: secp256k1 signature
    Operator->>C: POST /api/proofs/:id/cosign { signer, signature }
    C-->>Operator: Verified co-signer appended & AuditChain updated
```

---

## Tech Stack

- **Backend:** Node.js 20+, TypeScript, Hono (`@hono/node-server`), Zod validation, `@hackathon/core` (`AuditChain`, `JsonStore`, `AiAdapter`), `@hackathon/web3-core` (`.`, `./contracts`, `./evm`, `./http`).
- **Smart Contracts & EVM:** Solidity `0.8.28` (`GuardedERC4626Vault.sol`, `ERC7579PolicyGuard.sol`), `solc` compiler, `@ethereumjs/vm` Cancun hardfork, `viem` EIP-712 signing/recovery.
- **Frontend:** React 19, Vite, TypeScript, `lucide-react`, Swiss Institutional Quant CSS design system (`Fraunces`, `IBM Plex Sans`, `IBM Plex Mono`).
- **Testing:** Vitest (`node` environment, `:memory:` store isolation).

---

## Quick Start

### Prerequisites
- Node.js `>= 20`
- `pnpm >= 10`

### Local Development

From the monorepo root:

```bash
pnpm install --frozen-lockfile
pnpm --filter @hackathon/curator-os dev:api   # API on http://127.0.0.1:4106
pnpm --filter @hackathon/curator-os dev:web   # UI  on http://localhost:5106
```

### Build, Typecheck & Test

```bash
pnpm --filter @hackathon/curator-os typecheck
pnpm --filter @hackathon/curator-os test
pnpm --filter @hackathon/curator-os build
```

### Production Single-Process Mode

```bash
pnpm --filter @hackathon/curator-os build
SERVE_STATIC=true PORT=4106 HOST=0.0.0.0 DATA_DIR=.data \
  node apps/curator-os/dist-server/server/index.js
```

---

## Keyboard Shortcuts & Terminal Ergonomics

| Shortcut | Action |
| :--- | :--- |
| `Ctrl+K` / `Cmd+K` | Open or toggle the **Executive Command Palette** |
| `1` – `6` | Switch directly between the 6 primary tabs |
| `←` / `→` / `Home` / `End` | Navigate tab headers when focused |
| `Esc` | Dismiss Command Palette, LP Proof Dossier Drawer, or toast |

Clicking any **Proof Card** in tab `5` opens the slide-over **Swiss Private-Bank Fiduciary Dossier Drawer** containing EIP-712 attestation details, co-signers, Cancun EVM `anchoredProofs` receipt, AI LP Risk Memo, and 1-click **Copy / Export JSON**.

---

## Complete API Reference

| Method | Path | Purpose | Key Status Codes |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/health` | Service health, AI mode, audit chain integrity | `200` |
| `GET` | `/api/state` | Full hydrated vaults, scenarios, proposals, timelocks, proofs | `200` |
| `GET` | `/api/contracts` | Live `solc`-compiled `GuardedERC4626Vault` & `ERC7579PolicyGuard` | `200` |
| `GET` | `/api/evm/status` | Live `@ethereumjs/vm` Cancun status, deployed address, tx/gas, anchored proofs | `200` |
| `GET` | `/api/network/live` | Optional live RPC snapshot (`?rpcUrl=...`) | `200` |
| `GET` | `/api/events` | Server-Sent Events live stream (`markets.synced`, `proposal.executed`, etc.) | `200` |
| `GET` | `/api/openapi.json` | OpenAPI `3.1.0` schema | `200` |
| `POST` | `/api/markets/sync-live` | Live DeFiLlama yield sync (`cached-fallback` if offline) | `200` |
| `POST` | `/api/stress-test` | Execute composable shock vector & regenerate risk alerts | `200`, `400`, `404` |
| `POST` | `/api/proposals/synthesize` | Synthesize multi-agent rebalance proposals | `200`, `400`, `404` |
| `POST` | `/api/proposals/custom` | Submit custom allocation proposal through deterministic guardrails | `200`, `400`, `404`, `422` |
| `POST` | `/api/proposals/:id/cross-verify` | Parallel peer verification via SentinelTwin + AegisMesh | `200`, `404` |
| `POST` | `/api/proposals/:id/execute` | Execute Sentinel fast-path or queue Curator timelock on EVM | `200`, `404`, `409`, `422` |
| `POST` | `/api/timelocks/:id/accept` | Accept timelock cap on EVM (`advanceEvmClock: false` triggers real revert) | `200`, `404`, `409` |
| `PATCH` | `/api/guardrails` | Update institutional concentration/liquidity/bad-debt thresholds | `200`, `400` |
| `GET` | `/api/proofs` | List EIP-712 LP risk proof cards | `200` |
| `POST` | `/api/proofs/:id/verify` | Recover EIP-712 ECDSA signature + verify `anchoredProofs` | `200`, `404` |
| `POST` | `/api/proofs/:id/memo` | Generate & persist AI institutional LP risk memo | `200`, `404` |
| `POST` | `/api/proofs/:id/cosign` | Verify & attach EIP-1193 wallet co-signature | `200`, `400`, `404` |
| `GET` | `/api/audit` | Read SHA-256 hash-chained audit ledger + integrity check | `200` |
| `GET` | `/api/audit/export` | Export verifiable AuditChain JSON bundle | `200` |

> If `API_KEY` is set, include `-H "X-API-Key: $API_KEY"` (or `Authorization: Bearer $API_KEY`) on mutating (`POST`/`PATCH`) requests; missing/invalid keys return `401`.

---

## Copy-Paste `curl` Walkthroughs

```bash
BASE="http://127.0.0.1:4106"

# 1. Health & Embedded Cancun EVM Status
curl -sS "$BASE/api/health" | jq .
curl -sS "$BASE/api/evm/status" | jq .

# 2. Live DeFiLlama Yield Sync (falls back cleanly when offline)
curl -sS -X POST "$BASE/api/markets/sync-live" | jq '.data.report'

# 3. Run Black-Swan Stress Test (-25% depeg, -65% DEX depth, oracle freeze)
curl -sS -X POST "$BASE/api/stress-test" \
  -H "Content-Type: application/json" \
  -d '{
    "vaultId": "vault-usdc-prime",
    "presetKey": "black-swan",
    "collateralDepegPct": 25,
    "ethCrashPct": 30,
    "dexLiquidityDropPct": 65,
    "oracleFreeze": true,
    "whaleRedemptionPct": 25
  }' | jq '.data.scenario.result | {totalBadDebtUsd, badDebtBps, withdrawalQueueFrozen, liquidityGapUsd}'

# 4. Unsafe 55% Concentration Guardrail Block (expects HTTP 422)
curl -i -sS -X POST "$BASE/api/proposals/custom" \
  -H "Content-Type: application/json" \
  -d '{
    "vaultId": "vault-usdc-prime",
    "targetMarketId": "mkt-pendle-pt-usde",
    "targetAllocationPct": 55
  }'

# 5. Synthesize Proposals & Cross-OS Verify (SentinelTwin :4105 + AegisMesh :4104)
curl -sS -X POST "$BASE/api/proposals/synthesize" \
  -H "Content-Type: application/json" \
  -d '{"vaultId":"vault-usdc-prime"}' | jq '.data.proposals[] | {id, rolePath, status}'

curl -sS -X POST "$BASE/api/proposals/prop-seed-1/cross-verify" | jq '.data.report'

# 6. Execute Sentinel Fast-Path on Cancun EVM (revokeCapEmergency + anchorRiskProof)
curl -sS -X POST "$BASE/api/proposals/prop-seed-1/execute" \
  | jq '{proofId: .data.proof.id, anchored: .data.proof.evmAnchoredOnChain, txs: [.data.evmReceipts[] | {fn: .functionName, status, gasUsed}]}'

# 7. Curator Timelock: Queue -> Early Accept (409 TimelockNotElapsed) -> Advance Clock (200)
TL_ID=$(curl -sS -X POST "$BASE/api/proposals/prop-seed-2/execute" | jq -r '.data.timelock.id')

# Early accept BEFORE 24h timelock elapses -> HTTP 409 TimelockNotElapsed
curl -i -sS -X POST "$BASE/api/timelocks/$TL_ID/accept" \
  -H "Content-Type: application/json" \
  -d '{"advanceEvmClock": false}'

# Advance EVM block.timestamp past timelockSeconds -> HTTP 200 CapAccepted
curl -sS -X POST "$BASE/api/timelocks/$TL_ID/accept" \
  -H "Content-Type: application/json" \
  -d '{"advanceEvmClock": true}' | jq '{status: .data.timelock.status, tx: .data.receipt.txHash}'

# 8. EIP-712 Proof Verify, AI LP Memo & Co-Sign
curl -sS -X POST "$BASE/api/proofs/proof-seed-001/verify" | jq .
curl -sS -X POST "$BASE/api/proofs/proof-seed-001/memo" | jq '.data.memo | {provider, mode, summary}'
curl -sS -X POST "$BASE/api/proofs/proof-seed-001/cosign" \
  -H "Content-Type: application/json" \
  -d '{"signer":"0xYourEip1193Address","signature":"0xYourEip712SignatureHex"}'
```

---

## Environment Variables

| Variable | Default | Description |
| :--- | :--- | :--- |
| `PORT` | `4106` | HTTP listen port for the Hono API server |
| `HOST` | `127.0.0.1` | Bind host (`0.0.0.0` for containers) |
| `DATA_DIR` | `.data` | Directory for `curator-state.json` & `curator-audit.json` (`:memory:` in tests) |
| `SERVE_STATIC` | `false` | Set `true` to serve compiled Vite frontend from `dist/` |
| `API_KEY` | *(unset)* | Optional bearer / `X-API-Key` guard for mutating endpoints (`401` on mismatch) |
| `SENTINEL_URL` | `http://127.0.0.1:4105` | SentinelTwin OS base URL for `/api/cross-os/verify-tx` |
| `AEGIS_URL` | `http://127.0.0.1:4104` | AegisMesh OS base URL for `/api/cross-os/authorize` |
| `GEMINI_API_KEY` | *(unset)* | Optional Gemini API key for live AI LP Risk Memos |
| `OPENAI_API_KEY` | *(unset)* | Optional OpenAI API key for live AI LP Risk Memos |

---

## Troubleshooting

- **API unreachable banner in UI:** Verify `dev:api` is listening on `http://127.0.0.1:4106` and click **Retry**. In Vite dev mode, `/api/*` proxies to `:4106`.
- **`cached-fallback` on DeFiLlama sync:** Outbound HTTPS to `https://yields.llama.fi/pools` timed out (4s budget) or is firewalled. CuratorOS cleanly applies deterministic benchmark APYs so workflows never stall.
- **`Cross-OS: OFFLINE` for SentinelTwin or AegisMesh:** Start sibling servers on `:4105` / `:4104` or override `SENTINEL_URL` / `AEGIS_URL`. Cross-OS reports fail cleanly without corrupting local vault state.
- **`HTTP 409 TimelockNotElapsed` on Accept:** Expected deterministic behavior when `advanceEvmClock: false`. Send `{"advanceEvmClock": true}` (or click **Advance Clock & Accept**) to advance the embedded Cancun EVM block timestamp past `timelockSeconds`.
- **`HTTP 400 Invalid EIP-712 co-signature`:** Ensure the wallet signs the exact `proof.envelope` typed data (`domain`, `types`, `primaryType`, `message`) on matching `chainId`.
