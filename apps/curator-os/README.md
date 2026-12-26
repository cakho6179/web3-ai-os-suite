# CuratorOS (`@hackathon/curator-os`)

Institutional **Composable ERC-4626 Vault Curator**, **Contagion Stress Simulator**, **Role/Timelock Compiler**, and **Verifiable LP Risk-Ops OS**.

- **Web Terminal:** `http://localhost:5106`
- **API Server:** `http://127.0.0.1:4106`
- **OpenAPI Spec:** `http://127.0.0.1:4106/api/openapi.json` (`3.1.0`)
- **Live SSE Stream:** `http://127.0.0.1:4106/api/events`

## Production Capabilities

1. **Vault Allocation Canvas + Live DeFiLlama Yield Sync** — Multi-protocol `ERC-4626` accounting across Morpho Blue (Ethereum & Base), Euler v2, Pendle `PT-USDe`, and RWA `USTB` T-Bill markets with distributor fee-split attribution and one-click `POST /api/markets/sync-live` DeFiLlama yield curve synchronization (with deterministic cached fallback when offline).
2. **Contagion & Stress Simulator** — Composable shock vectors (`collateralDepegPct`, `ethCrashPct`, `dexLiquidityDropPct`, `oracleFreeze`, `whaleRedemptionPct`) and 1-click **Black-Swan (-25% Depeg + -65% Liquidity)** preset exposing bad-debt and withdrawal-queue freeze risks.
3. **Multi-Agent Risk & Rebalance Synthesizer + Cross-OS Verification** — `Liquidity Depth Agent`, `Governance & Depeg Sentinel`, and `Yield-Risk Allocator` synthesize cap-cut & reallocation proposals checked by deterministic institutional guardrails (`422 BLOCKED` on unsafe 55% concentration), plus live Cross-OS verification against **SentinelTwin OS** (`/api/cross-os/verify-tx`) and **AegisMesh OS** (`/api/cross-os/authorize`).
4. **Embedded EthereumJS Cancun EVM & Timelock Console** — Executes real `GuardedERC4626Vault.sol` calls inside an embedded `@ethereumjs/vm` Cancun runtime:
   - `SENTINEL_FAST_PATH`: `revokeCapEmergency()` + `anchorRiskProof()` with on-chain `anchoredProofs` storage confirmation.
   - `CURATOR_TIMELOCK_PATH`: `submitCap()` and `acceptCap()` with real EVM **`TimelockNotElapsed` revert (`409`)** on early accept (`advanceEvmClock: false`) vs success after advancing block timestamp (`advanceEvmClock: true`).
5. **LP Transparency Hub (AI Memos + MetaMask EIP-712 Co-Sign)** — Issues and re-verifies real **EIP-712** Risk Proof Cards via `viem`, verifies on-chain `anchoredProofs` storage, generates institutional **AI LP Risk Memos** (Gemini/OpenAI with deterministic local-engine fallback), and supports **MetaMask / EIP-1193 wallet co-signing** (`eth_signTypedData_v4`) verified server-side.
6. **Guardrails, Solidity & Audit** — Editable guardrail thresholds, live `solc`-compiled `GuardedERC4626Vault.sol` and `ERC7579PolicyGuard.sol` artifacts, live SSE event pulse, optional `API_KEY` protection on mutating routes (`401` guard), and tamper-evident SHA-256 `AuditChain` ledger with JSON export.

## Key API Endpoints

| Method | Path | Description |
| :--- | :--- | :--- |
| `GET` | `/api/health` | Service health, AI mode, audit chain integrity |
| `GET` | `/api/evm/status` | Live `@ethereumjs/vm` Cancun status, deployed vault, tx/gas, anchored proofs |
| `GET` | `/api/openapi.json` | OpenAPI `3.1.0` schema |
| `GET` | `/api/events` | Server-Sent Events live stream |
| `POST` | `/api/markets/sync-live` | Live DeFiLlama yield sync (with fallback) |
| `POST` | `/api/proposals/:id/cross-verify` | Cross-OS verification via SentinelTwin + AegisMesh |
| `POST` | `/api/proposals/:id/execute` | Execute Sentinel fast-path or queue Curator timelock on EVM |
| `POST` | `/api/timelocks/:id/accept` | Accept timelock cap (`409 TimelockNotElapsed` if clock not advanced) |
| `POST` | `/api/proofs/:id/memo` | Generate & persist AI institutional LP risk memo |
| `POST` | `/api/proofs/:id/cosign` | Verify & append EIP-1193 wallet co-signature |

## Environment Variables

- `API_KEY` — Optional bearer / `X-API-Key` guard for mutating endpoints (`401` when missing/invalid).
- `SENTINEL_URL` — SentinelTwin OS peer URL (default `http://127.0.0.1:4105`).
- `AEGIS_URL` — AegisMesh OS peer URL (default `http://127.0.0.1:4104`).
- `GEMINI_API_KEY` / `OPENAI_API_KEY` — Optional keys for live AI LP risk memo generation.

## Commands

```bash
pnpm --filter @hackathon/curator-os dev:api
pnpm --filter @hackathon/curator-os dev:web
pnpm --filter @hackathon/curator-os typecheck
pnpm --filter @hackathon/curator-os test
pnpm --filter @hackathon/curator-os build
```
