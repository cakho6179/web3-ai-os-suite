# API Reference — Web3 × AI Composable OS Suite

Complete reference verified directly against the Hono route handlers in:
- `apps/aegismesh-os/src/server/app.ts` (`http://127.0.0.1:4104`)
- `apps/sentineltwin-os/src/server/app.ts` (`http://127.0.0.1:4105`)
- `apps/curator-os/src/server/app.ts` (`http://127.0.0.1:4106`)
- `packages/web3-mcp-server/src/server.ts` (JSON-RPC 2.0 over stdio)

---

## Global Conventions

### Response Envelope
Standard endpoints return `@hackathon/core` envelopes:
```json
{ "ok": true, "data": { ... }, "timestamp": "2026-12-26T00:00:00.000Z" }
```
Errors return:
```json
{ "ok": false, "error": "Human-readable message", "timestamp": "2026-12-26T00:00:00.000Z" }
```
*(Exceptions: `GET /api/openapi.json` returns raw OpenAPI `3.1.0` JSON; `GET /api/x402/resource/:agentId` on `402` returns `{ ok: false, status: 402, paymentRequired: true, invoice, instructions }`; `aegismesh-os` `GET /api/audit/export` returns the raw `AuditBundle` while `sentineltwin-os` and `curator-os` wrap it in `okResponse(...)`.)*

### Authentication, Rate Limiting & Headers
When `API_KEY` is configured, all `POST`, `PATCH`, `PUT`, and `DELETE` requests under `/api/*` require:
- `Authorization: Bearer <API_KEY>` **or** `X-API-Key: <API_KEY>` (constant-time `timingSafeEqual`; missing/invalid returns **`401`**).
- Rate limit: `RATE_LIMIT_RPM` (default **`240`** mutating req/min/client; exceeded returns **`429`**).
- Every response includes `X-Request-Id`, `X-Service`, `X-Response-Time-Ms`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, and `Permissions-Policy`.

### Server-Sent Events (SSE) — `/api/events`
All three APIs expose `GET /api/events` via `mountSseEndpoint()`:
- Emits an initial `event: connected` frame containing `{ timestamp, recent: LiveEventEnvelope[] }` (last 10 events).
- Streams real-time events with `id: evt-<8hex>`, `event: <topic>`, and JSON `data: { id, service, topic, severity, summary, timestamp, payload }`.
- Sends `: keepalive` comment every `15,000 ms`.

### OpenAPI `3.1.0` Specs
- AegisMesh OS: `http://127.0.0.1:4104/api/openapi.json`
- SentinelTwin OS: `http://127.0.0.1:4105/api/openapi.json`
- CuratorOS: `http://127.0.0.1:4106/api/openapi.json`

---

## 1. AegisMesh OS API (`:4104`)

| Method | Path | Summary | Status Codes |
| :---: | :--- | :--- | :---: |
| `GET` | `/api/health` | Service health, `aiMode`, `auditEntries`, `auditIntegrity`, `contractsCompiled`, `evmReady` | `200` |
| `GET` | `/api/openapi.json` | OpenAPI `3.1.0` specification | `200` |
| `GET` | `/api/events` | SSE live telemetry stream (`workflow.*`, `evm.revert`, `escrow.*`, `x402.settled`, `cross_os.authorized`, `policy.updated`, `session.revoked`, `approval.decided`, `agent.registered`) | `200` |
| `GET` | `/api/state` | Full hydrated snapshot (workflows, agents, policies, sessions, runs, escrows, approvals, metrics, audit) | `200` |
| `GET` | `/api/evm/status` | Embedded Cancun EVM status, deployed addresses, USDC balances, and ERC-8004 reputation readbacks | `200` |
| `GET` | `/api/network/live?rpcUrl=` | Live RPC snapshot (falls back to `mode: "embedded-evm-local"`) | `200` |
| `GET` | `/api/contracts` | `solc`-compiled artifacts for `ERC7579PolicyGuard`, `X402ConditionalEscrow`, `ERC8004AgentRegistry` | `200` |
| `POST` | `/api/workflows` | Create custom composable DAG workflow (`splits` bps must sum to `10000`) | `201`, `400` |
| `POST` | `/api/workflows/ai-architect` | Generate & deploy DAG workflow via `AiAdapter` (`{ prompt, policyId? }`) | `201`, `400`, `404` |
| `POST` | `/api/workflows/:id/run` | Execute DAG on embedded EVM (`mode`: `"normal" \| "rogue_subagent" \| "prompt_injection"`, `policyId?`, `verifierType?`) | `200`, `400`, `404` |
| `GET` | `/api/x402/resource/:agentId` | **Real HTTP `402` challenge** (no `X-PAYMENT`) or **EVM settlement (`200`)** with `X-PAYMENT` header | `200`, `400`, `402`, `404` |
| `POST` | `/api/x402/handshake` | 2-step automated `402 → X-PAYMENT → 200` handshake on embedded EVM (`{ agentId? }`) | `200`, `400`, `402`, `404` |
| `POST` | `/api/cross-os/authorize` | **Cross-OS gate:** evaluates call off-LLM + `ERC7579PolicyGuard.validateExecution` on EVM | `200`, `400`, `404` |
| `POST` | `/api/policies` | Install ERC-7579 policy + signed ERC-7715 session grant (off-chain & on EVM) | `201`, `400` |
| `PATCH` | `/api/policies/:id` | Update ERC-7579 policy limits, allowlists, expiry, or `active` flag | `200`, `400`, `404` |
| `POST` | `/api/sessions/:id/revoke` | Emergency Kill Switch revoking ERC-7715 session on EVM (`revokeSessionKey`) | `200`, `404`, `409` |
| `POST` | `/api/approvals/:id/decide` | Sign guardian EIP-712 `approve` or `reject` decision (`{ decision, reviewer? }`) | `200`, `400`, `404`, `409` |
| `POST` | `/api/replay` | Time-travel replay historical run against another policy (`{ runId, targetPolicyId }`) | `200`, `400`, `404` |
| `POST` | `/api/agents` | Register ERC-8004 KYA agent off-chain and on `ERC8004AgentRegistry` | `201`, `400` |
| `GET` | `/api/audit?limit=` | Retrieve SHA-256 `AuditChain` entries (newest first) + `verification` | `200` |
| `GET` | `/api/audit/export` | Export raw verifiable `AuditBundle` JSON | `200` |

### Key AegisMesh Examples

**Real HTTP `402 Payment Required` Challenge:**
```bash
curl -i http://127.0.0.1:4104/api/x402/resource/agent-alpha
# Returns HTTP/1.1 402 Payment Required
# Header: X-PAYMENT-REQUIRED: <base64url x402-v2-conditional invoice>
```

**Automated `402 → 200` Handshake:**
```bash
curl -s -X POST http://127.0.0.1:4104/api/x402/handshake \
  -H "Content-Type: application/json" \
  -d '{"agentId":"agent-alpha"}' | jq '.data | {challengeStatus, settlementStatus}'
```

**Cross-OS Policy Authorization (`POST /api/cross-os/authorize`):**
```bash
curl -s -X POST http://127.0.0.1:4104/api/cross-os/authorize \
  -H "Content-Type: application/json" \
  -d '{
    "originOs": "curator-os",
    "target": "0x1111111111111111111111111111111111111111",
    "selector": "0x095ea7b3",
    "amountUsdc": 25000,
    "slippageBps": 25,
    "currentDrawdownBps": 30
  }' | jq '.data | {authorized, decision, violatedRules, evmError: .evmReceipt.decodedError}'
```

---

## 2. SentinelTwin OS API (`:4105`)

| Method | Path | Summary | Status Codes |
| :---: | :--- | :--- | :---: |
| `GET` | `/api/health` | Service health, `contractsCompiled`, `evmBlockNumber`, `evmHookAddress`, `evmPaused` | `200` |
| `GET` | `/api/openapi.json` | OpenAPI `3.1.0` specification | `200` |
| `GET` | `/api/events` | SSE live telemetry stream (`solidity.audited`, `address.inspected`, `cross_os.verify_tx`, etc.) | `200` |
| `GET` | `/api/state` | Full hydrated Digital Twin, contagion graph, findings, invariants, attack runs & audit summary | `200` |
| `GET` | `/api/contracts` | `solc`-compiled artifacts for `InvariantCircuitBreakerHook` and `ERC7579PolicyGuard` | `200` |
| `GET` | `/api/evm/status` | Live embedded Cancun EVM snapshot & on-chain `config()` readback | `200`, `500` |
| `GET` | `/api/network/live?rpcUrl=` | Live RPC telemetry with embedded-EVM fallback | `200` |
| `POST` | `/api/twin/shock` | Inject contagion shock (`"none" \| "oracle_stale" \| "lst_depeg_18pct" \| "proxy_upgrade_pr94" \| "flash_liquidity_drop"`) | `200`, `400` |
| `POST` | `/api/redteam/run` | Execute 1–4 AI Red-Team agents (`flash_loan_arb`, `oracle_manipulator`, `rounding_reentrancy`, `governance_raider`) against EVM `checkAndGuard` | `200`, `400` |
| `POST` | `/api/invariants/synthesize` | Synthesize & deploy invariant rule on EVM (`{ findingId, enforcementMode? }`) | `200`, `400`, `404` |
| `PATCH` | `/api/invariants/:id` | Toggle invariant `enforcementMode` (`SHADOW \| RATE_LIMIT \| HARD_REVERT`) or `active` flag and sync on-chain | `200`, `400`, `404` |
| `POST` | `/api/upgrades/:id/evaluate` | Evaluate governance upgrade proposal & issue EIP-712 clearance certificate | `200`, `404` |
| `POST` | `/api/playbooks/:id/execute` | Execute on-chain `emergencyPause` & generate Safe MultiSend batch calldata | `200`, `404` |
| `POST` | `/api/analyze/solidity` | Compile arbitrary Solidity with live `solc` & audit source/bytecode (`{ contractName?, source }`) | `200`, `400` |
| `POST` | `/api/analyze/address` | Inspect live EVM address via `eth_getCode` + opcode scan (`{ address, rpcUrl? }`) | `200`, `400` |
| `POST` | `/api/cross-os/verify-tx` | **Cross-OS guard:** pre-execution check against `InvariantCircuitBreakerHook.checkAndGuard` | `200`, `400` |
| `GET` | `/api/audit?limit=` | Retrieve SHA-256 `AuditChain` entries + `verification` | `200` |
| `GET` | `/api/audit/export` | Export `AuditBundle` wrapped in `okResponse` | `200` |

### Key SentinelTwin Examples

**Cross-OS Pre-Execution Guard (`POST /api/cross-os/verify-tx`):**
```bash
curl -s -X POST http://127.0.0.1:4105/api/cross-os/verify-tx \
  -H "Content-Type: application/json" \
  -d '{
    "originOs": "curator-os",
    "target": "vault-usdc-prime",
    "tvlUsd": 48200000,
    "outflowUsd": 12000000,
    "oracleDeviationBps": 25,
    "postCollateralRatioBps": 12800
  }' | jq '.data | {safe, blocked, reason, evmStatus: .evmReceipt.status}'
```

**Live Custom Solidity Audit (`POST /api/analyze/solidity`):**
```bash
curl -s -X POST http://127.0.0.1:4105/api/analyze/solidity \
  -H "Content-Type: application/json" \
  -d '{"contractName":"Vault","source":"// SPDX-License-Identifier: MIT\npragma solidity ^0.8.28;\ncontract Vault { function f() external { require(tx.origin == msg.sender); } }"}' \
  | jq '.data | {riskScore, bytecodeSizeBytes, findings}'
```

---

## 3. CuratorOS API (`:4106`)

| Method | Path | Summary | Status Codes |
| :---: | :--- | :--- | :---: |
| `GET` | `/api/health` | Service health, `auditIntegrity`, `contractsCompiled` | `200` |
| `GET` | `/api/openapi.json` | OpenAPI `3.1.0` specification | `200` |
| `GET` | `/api/events` | SSE live telemetry stream (`markets.synced`, `stress.executed`, `proposal.*`, `timelock.*`, `guardrails.updated`, `proof.*`) | `200` |
| `GET` | `/api/state` | Hydrated vaults, metrics, guardrails, stress scenarios, alerts, proposals, timelocks, proofs | `200` |
| `GET` | `/api/contracts` | Compiled `GuardedERC4626Vault` & `ERC7579PolicyGuard` artifacts | `200` |
| `GET` | `/api/evm/status` | Live embedded Cancun EVM snapshot | `200` |
| `GET` | `/api/network/live?rpcUrl=` | Live RPC telemetry with embedded-EVM fallback | `200` |
| `POST` | `/api/markets/sync-live` | Sync live DeFiLlama benchmark pool yields (preserves baseline offline) | `200` |
| `POST` | `/api/stress-test` | Run ERC-4626 contagion & black-swan stress test | `200`, `400`, `404` |
| `POST` | `/api/proposals/synthesize` | Multi-agent rebalance proposal synthesis (`{ vaultId, scenarioId? }`) | `200`, `400`, `404` |
| `POST` | `/api/proposals/custom` | Submit custom allocation proposal (checked against guardrails) | `200`, `400`, `404` |
| `POST` | `/api/proposals/:id/cross-verify` | Live HTTP verification against `SENTINEL_URL` (`:4105`) and `AEGIS_URL` (`:4104`) | `200`, `404` |
| `POST` | `/api/proposals/:id/execute` | Execute `SENTINEL_FAST_PATH` (`revokeCapEmergency` + `anchorRiskProof`) or queue `CURATOR_TIMELOCK_PATH` (`submitCap`) | `200`, `404`, `409`, `422` |
| `POST` | `/api/timelocks/:id/accept` | Accept timelock cap on EVM (`{ advanceEvmClock?: boolean }`; returns **`409 TimelockNotElapsed`** when `false`) | `200`, `404`, `409` |
| `PATCH` | `/api/guardrails` | Update global institutional guardrails (`maxSingleCollateralPct`, `minInstantLiquidityPct`, `maxProjectedBadDebtBps`) | `200`, `400` |
| `GET` | `/api/proofs` | List EIP-712 LP risk proof cards (newest first) | `200` |
| `POST` | `/api/proofs/:id/verify` | Verify EIP-712 signature & EVM `anchoredProofs` hash equality | `200`, `404` |
| `POST` | `/api/proofs/:id/memo` | Generate institutional AI LP Risk Memo (live LLM or deterministic fallback) | `200`, `404` |
| `POST` | `/api/proofs/:id/cosign` | Verify & attach EIP-1193 wallet co-signature (`{ signer, signature }`) | `200`, `400`, `404` |
| `GET` | `/api/audit` | Fetch SHA-256 `AuditChain` entries + `verification` | `200` |
| `GET` | `/api/audit/export` | Export `AuditBundle` wrapped in `okResponse` | `200` |

### Key CuratorOS Example (`409 TimelockNotElapsed` vs `advanceEvmClock: true`)
```bash
# Premature accept -> HTTP 409 TimelockNotElapsed from GuardedERC4626Vault
curl -i -X POST http://127.0.0.1:4106/api/timelocks/tl-001/accept \
  -H "Content-Type: application/json" -d '{"advanceEvmClock":false}'

# Mature timelock clock -> HTTP 200 CapAccepted
curl -s -X POST http://127.0.0.1:4106/api/timelocks/tl-001/accept \
  -H "Content-Type: application/json" -d '{"advanceEvmClock":true}' | jq '.data.receipt.status'
```

---

## 4. MCP JSON-RPC 2.0 Tools (`@hackathon/web3-mcp-server`)

Transport: stdio (`pnpm mcp:server`). Server metadata: `name: "hackathon-web3-ai-os-mcp"`, `version: "2.0.0"`, `protocolVersion: "2024-11-05"`.

Methods supported: `initialize`, `notifications/initialized`, `tools/list`, `tools/call`.

| Tool Name | Required Args | Optional Args | Execution Backend |
| :--- | :--- | :--- | :--- |
| `aegismesh_evaluate_policy` | `selector`, `amountUsdc` | `target`, `slippageBps`, `currentDrawdownBps` | Embedded EVM `ERC7579PolicyGuard.validateExecution` |
| `aegismesh_open_and_settle_x402_escrow` | `amountMicroUsdc`, `verified` | — | Embedded EVM `X402ConditionalEscrow` (`openEscrow` → `releaseWithSplit` 55%/45% or `refundOnVerificationFailure`) |
| `sentineltwin_compile_and_audit_solidity` | `contractName`, `source` | — | Live `solc` compile + static scan (`tx.origin`, `selfdestruct`, `delegatecall`, unguarded `.call`, `unchecked`) |
| `sentineltwin_test_invariant_guard` | `tvlUsd`, `outflowUsd` | `oracleDeviationBps`, `postCollateralRatioBps`, `enforcementMode` (`SHADOW \| RATE_LIMIT \| HARD_REVERT`) | Embedded EVM `InvariantCircuitBreakerHook.checkAndGuard` |
| `curator_simulate_contagion` | *(none)* | `collateralDepegPct`, `ethCrashPct`, `dexLiquidityDropPct`, `oracleFreeze`, `whaleRedemptionPct` | `simulateMarketContagion` + `validateVaultGuardrails` |
| `curator_verify_eip712_proof` | `envelope` | — | `viem` cryptographic `verifyEip712Artifact` |

### Example JSON-RPC 2.0 `tools/call`
```json
{
  "jsonrpc": "2.0",
  "id": 1,
  "method": "tools/call",
  "params": {
    "name": "aegismesh_evaluate_policy",
    "arguments": {
      "selector": "0x095ea7b3",
      "amountUsdc": 1000,
      "slippageBps": 15,
      "currentDrawdownBps": 20
    }
  }
}
```
