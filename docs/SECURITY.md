# Security Policy & Threat Model

This document details the threat model, deterministic enforcement boundaries, HTTP/API hardening controls, client-bundle isolation invariants, sandbox key policy, and vulnerability reporting procedures for the **Web3 × AI Composable Operating System Suite**.

> [!CAUTION]
> **SANDBOX KEYS ONLY — DO NOT USE WITH REAL FUNDS.**
> `SANDBOX_PRIVATE_KEYS` in `packages/web3-core/src/crypto.ts` are well-known deterministic Hardhat/Anvil development keys intended strictly for local embedded EVM demos and automated tests. Never send mainnet or real-value assets to those addresses.

---

## 1. Threat Model & Mitigations

| Threat | Attack Vector | Mitigation in This Suite | Enforcement Layer |
| :--- | :--- | :--- | :--- |
| **Indirect Prompt Injection** | Malicious tool output, web content, or token metadata coerces an LLM agent into calling `approve(attacker, MAX_UINT256)` (`0x095ea7b3`) or draining treasury funds | Off-LLM `evaluatePolicyStack()` + Solidity `ERC7579PolicyGuard.validateExecution()` enforce allowlisted `(target, selector)`, per-tx & daily caps, slippage, drawdown, expiry, and revocation. Unauthorized calls revert with `SelectorNotAllowed`, `PerTxLimitExceeded`, or `SessionRevoked`. | Deterministic TS + Solidity EVM |
| **Flash-Loan & Oracle Manipulation** | Atomically borrows liquidity to skew spot price, inflate collateral, or execute abnormal single-block vault outflows | `InvariantCircuitBreakerHook.checkAndGuard()` checks `maxBlockOutflowBps` (`500`), `maxOracleDeviationBps` (`150`), and `minCollateralRatioBps` (`11500`). In `HARD_REVERT` mode, violations revert with `InvariantViolated(bytes32)`. `emergencyPause()` halts all execution with `ProtocolPaused`. | Solidity EVM (`MODE_HARD_REVERT`) |
| **Tail-Risk Contagion & Unsafe Concentration** | Depeg/DEX liquidity evaporation freezes ERC-4626 withdrawals and creates bad debt | `simulateMarketContagion()` + `validateVaultGuardrails()` reject proposals exceeding collateral caps, minimum liquidity floors, or bad-debt ceilings with HTTP `422`. `GuardedERC4626Vault` separates `owner`, `curator`, `allocator`, and `sentinel` roles with `timelockSeconds` (`409 TimelockNotElapsed`) vs emergency cap revocation. | Deterministic Engine + Solidity EVM |
| **Unverified Agent Deliverables (x402)** | Pay-first HTTP `402` agent delivers corrupted or forged data after receiving USDC | `X402ConditionalEscrow` locks funds until the `verifier` calls `releaseWithSplit()` (enforcing `sum(bps) == 10000`) or `refundOnVerificationFailure()` for a 100% refund. | Solidity EVM |
| **API Abuse, Forgery & Replay** | Unauthorized mutations, brute-force API-key timing leaks, flooding, replayed agent feedback, forged EIP-712 co-signs | `timingSafeEqual` Bearer / `X-API-Key` enforcement (`401`), per-client mutating rate limit (`429`), security response headers, `consumedReceipts` replay guard in `ERC8004AgentRegistry`, and `viem.verifyTypedData()` verification on `/api/proofs/:id/cosign`. | Hono Middleware + Solidity + viem |
| **Directory Traversal & Unsafe DOM Sinks** | `../../etc/passwd` requests when `SERVE_STATIC=true`, XSS via `dangerouslySetInnerHTML`, code injection via `eval`/`new Function` | `mountStaticFrontend()` resolves paths and rejects anything outside `distDir` (`403 Forbidden`). CI scans all Web3 source directories and fails on any unsafe sink. | Hono Static Handler + CI Gate |
| **Audit Log Tampering** | Post-hoc editing or deleting records in `.data/*-audit.json` | SHA-256 hash-chained `AuditChain` with sorted-key canonical JSON normalization detects any index gap, `prevHash` mismatch, or content mutation. | `@hackathon/core` |
| **LLM Output Injection** | Malformed or adversarial JSON returned by Gemini/OpenAI APIs | `AiAdapter.analyzeStructured()` validates outputs with Zod schemas and falls back deterministically if validation fails. API keys are sent via HTTP headers (`x-goog-api-key`), never query strings. | `@hackathon/core` + Route Schemas |

---

## 2. Fail-Closed Deterministic Enforcement Boundaries

Every high-risk action passes through **three independent layers**:

1. **Schema & Input Validation (Zod):** Every mutating route strictly validates EVM addresses (`/^0x[0-9a-fA-F]{40}$/`), 4-byte selectors (`/^0x[0-9a-fA-F]{8}$/`), numeric bounds, basis-point sums (`=== 10000`), and enum allowlists before touching state or EVM.
2. **Off-LLM Policy / Guardrail Check:**
   - `evaluatePolicyStack()` in `packages/web3-core/src/erc7579.ts` fails closed on invalid expiry dates, negative/`NaN` amounts, revoked sessions, disallowed targets/selectors, slippage, and drawdown.
   - `validateVaultGuardrails()` in `packages/web3-core/src/erc4626.ts` blocks unsafe concentration/liquidity proposals (`HTTP 422`) even when requested manually.
3. **On-Chain Solidity Enforcement (Embedded Cancun EVM / Testnet):**
   - `ERC7579PolicyGuard` enforces policy rules inside Solidity bytecode.
   - `InvariantCircuitBreakerHook` reverts on invariant breach when `enforcementMode == 2` (`HARD_REVERT`).
   - `GuardedERC4626Vault` reverts on premature `acceptCap` (`TimelockNotElapsed`) and unauthorized role calls (`UnauthorizedRole`).

---

## 3. API Hardening (`packages/web3-core/src/http/index.ts`)

All three Web3 × AI OS APIs (`:4104`, `:4105`, `:4106`) mount `applyProductionMiddleware()`:

### 3.1 Constant-Time `API_KEY` Authentication
- When `API_KEY` is non-empty, every mutating `/api/*` request (`POST`, `PATCH`, `PUT`, `DELETE`) requires either:
  - `Authorization: Bearer <API_KEY>`, or
  - `X-API-Key: <API_KEY>`
- Keys are compared using Node's `crypto.timingSafeEqual` after UTF-8 buffer conversion and length check to prevent timing side channels. Missing or invalid keys return **`401 Unauthorized`**.
- **Note for production:** If exposing read endpoints (`GET /api/state`, `GET /api/audit/export`) outside a trusted network, place the service behind an authenticating reverse proxy / TLS terminator.

### 3.2 Rate Limiting
- Mutating `/api/*` requests are rate-limited per client key (`X-Forwarded-For` first hop, fallback `X-Real-IP`, fallback `"local"`) in 60-second windows.
- Controlled by `RATE_LIMIT_RPM` (default **`240`**, minimum `10`).
- Emits `X-RateLimit-Remaining` on mutating responses; exceeding the limit returns **`429 Too Many Requests`**.

### 3.3 Security & Observability Headers
Applied to every response:
- `X-Content-Type-Options: nosniff`
- `X-Frame-Options: DENY`
- `Referrer-Policy: no-referrer`
- `Permissions-Policy: camera=(), microphone=(), geolocation=()`
- `X-Request-Id: <incoming or req-uuid8>`
- `X-Service: <serviceName>`
- `X-Response-Time-Ms: <elapsedMs>`

### 3.4 CORS Configuration
- Default `CORS_ORIGIN` is `*` for local development convenience (`:5100` → `:4104..4106`).
- **Production requirement:** Always set `CORS_ORIGIN` to explicit HTTPS origins (e.g., `https://app.example.com`).
- Allowed headers: `Content-Type`, `Authorization`, `X-API-Key`, `X-PAYMENT`, `X-ESCROW-BINDING`.
- Exposed headers: `X-Request-Id`, `X-Response-Time-Ms`, `X-RateLimit-Remaining`, `X-PAYMENT-REQUIRED`, `X-PAYMENT-RESPONSE`.

---

## 4. Client Bundle Isolation & Static Analysis Gate (CI)

`.github/workflows/ci.yml` executes an automated grep gate on every push and PR:

1. **Zero Unsafe Sinks** across `packages/web3-core/src`, `packages/web3-mcp-server/src`, `apps/aegismesh-os/src`, `apps/sentineltwin-os/src`, `apps/curator-os/src`, `apps/portal/src`:
   - `dangerouslySetInnerHTML`
   - `innerHTML`
   - `eval(...)`
   - `new Function`
   - `child_process`
2. **Zero Node-Only Leaks into Client Bundles** across `*/src/components`, `*/src/client`, and `apps/portal/src`:
   - `@hackathon/web3-core/contracts`
   - `@hackathon/web3-core/evm`
   - `@hackathon/web3-core/http`
   - `from "solc"`
   - `@ethereumjs/`

---

## 5. Sandbox Key & Deployment Hygiene

- **Embedded EVM & Demos:** Use `SANDBOX_PRIVATE_KEYS` only on `LocalEvmRuntime` or disposable local Anvil nodes.
- **Testnet Deployments (`pnpm deploy:testnet`):**
  - Supply `DEPLOYER_PRIVATE_KEY` via environment variable or secrets manager — never commit `.env` or deployment keys.
  - Use a dedicated low-value testnet key (e.g., Base Sepolia `chainId: 84532`).
- **Browser Wallet Signing:** `packages/web3-core/src/wallet.ts` delegates signing directly to the injected EIP-1193 provider (`eth_signTypedData_v4`); private keys never enter the browser app or API server.
- **Known Local-Scope Limitations (before mainnet/public SaaS):**
  - Rate limiter uses in-memory per-process buckets (use Redis/edge WAF for multi-replica deployments).
  - `JsonStore` is single-node file persistence (migrate to PostgreSQL/SQLite for concurrent multi-tenant writes).
  - `LocalEvmRuntime` transaction hashes are deterministic local hashes, not broadcast consensus transactions.

---

## 6. Vulnerability Reporting Policy

If you discover a security vulnerability in this repository:

1. **Do NOT open a public GitHub issue** with exploit payloads or private keys.
2. Report privately via GitHub **Private Vulnerability Reporting** (Security → Advisories → Report a vulnerability) on `https://github.com/cakho6179/web3-ai-os-suite`, or contact the repository maintainer directly.
3. Include:
   - Affected package/app, route, or Solidity contract and line reference.
   - Minimal reproduction steps (curl, unit test, or Foundry PoC).
   - Impact assessment and suggested remediation.
4. Expected response SLA: acknowledgement within **48 hours**, triage and fix plan within **7 business days** for verified Critical/High issues.
