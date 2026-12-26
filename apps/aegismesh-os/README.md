# AegisMesh OS

**Production AgentOps, Real EthereumJS Cancun EVM, ERC-7579/7715 Policy Firewall, Live HTTP x402 Conditional Escrow, AI Workflow Architect & Pre-Flight Replay OS.**

- **Web Console**: `http://127.0.0.1:5104`
- **API Server**: `http://127.0.0.1:4104`
- **Package**: `@hackathon/aegismesh-os`

## Core Architecture

| Layer | File(s) | Responsibility |
| --- | --- | --- |
| Shared Types | `src/shared/types.ts` | DAG workflows, traces, EVM receipts/status, AI architect, x402 challenge invoices, cross-OS auth, replay diffs |
| Embedded EVM Bridge | `src/engine/evmBridge.ts` | Real in-process EthereumJS Cancun EVM (`LocalEvmRuntime`) deploying `ERC7579PolicyGuard`, `X402ConditionalEscrow`, and `ERC8004AgentRegistry` |
| AI Workflow Architect | `src/engine/aiArchitect.ts` | `AiAdapter`-backed DAG synthesizer with deterministic fallback enforcing valid 10,000 bps splits |
| Policy Firewall | `src/engine/policyFirewall.ts` | Off-LLM `evaluatePolicyStack`, EIP-712 ERC-7715 session grants, ABI-encoded `ERC7579PolicyGuard` calldata, Kill Switch, guardian approvals |
| Pre-Flight & Replay | `src/engine/preflightReplay.ts` | Deterministic EVM balance-diff simulator, prompt-injection (`0x095ea7b3`) threat blocking, time-travel policy replay |
| DAG Runner | `src/engine/workflowRunner.ts` | Multi-agent topological execution settled on EthereumJS EVM with exact micro-USDC split conservation, auto-refund, and ERC-8004 feedback |
| API Server | `src/server/app.ts`, `seed.ts`, `index.ts` | Hono REST API, production middleware (CORS, request IDs, security headers, rate limit, `API_KEY` guard), SSE `/api/events`, OpenAPI `3.1.0`, `AuditChain`, `solc` compilation |
| Web Console | `src/App.tsx`, `src/components/*` | Cryogenic Tactical Ledger UI with EIP-1193 wallet connect, live EVM status strip, SSE pulse indicator, AI Workflow Architect, real revert badges, and live HTTP 402 → 200 handshake |

## Production Capabilities

- **Real EthereumJS Cancun EVM**: Compiles and deploys `ERC7579PolicyGuard`, `X402ConditionalEscrow`, and `ERC8004AgentRegistry` in-process. Enforces on-chain `SelectorNotAllowed` and `SessionRevoked` reverts, exact micro-USDC split transfers, 100% refunds, and ERC-8004 reputation updates.
- **Live HTTP x402 Handshake**: `GET /api/x402/resource/:agentId` returns HTTP `402 Payment Required` with base64url `X-PAYMENT-REQUIRED` invoice; retrying with a signed `X-PAYMENT` header settles on `X402ConditionalEscrow` and responds HTTP `200 OK` with `X-PAYMENT-RESPONSE`.
- **AI Workflow Architect**: `POST /api/workflows/ai-architect` synthesizes and deploys composable DAGs from natural-language prompts via `@hackathon/core` `AiAdapter` (with deterministic local fallback).
- **Cross-OS Authorization**: `POST /api/cross-os/authorize` allows sibling OSes (`sentineltwin-os`, `crew-os`, etc.) to evaluate calls against ERC-7579 rules both off-chain and on EVM.
- **Real-Time Telemetry & OpenAPI**: Live SSE stream at `GET /api/events`, OpenAPI `3.1.0` schema at `GET /api/openapi.json`, live RPC snapshot at `GET /api/network/live`.
- **Security Middleware**: Optional `API_KEY` enforcement (`X-API-Key` / `Authorization: Bearer`) protecting mutating routes with `401`, timing-safe comparison, rate limiting, and security headers.
- **EIP-1193 Wallet Integration**: MetaMask / Rabby / Coinbase Wallet connect in the command header with sandbox fallback.

## API Endpoints

- `GET /api/health` — service health, AI mode, `contractsCompiled: 3`, `evmReady`, audit integrity
- `GET /api/openapi.json` — OpenAPI `3.1.0` specification
- `GET /api/events` — Server-Sent Events (SSE) live telemetry stream
- `GET /api/state` — full hydrated workspace snapshot + telemetry metrics
- `GET /api/evm/status` — EthereumJS Cancun block #, txCount, gasUsed, deployed addresses, USDC balances, ERC-8004 reputations
- `GET /api/network/live` — live RPC telemetry (Base Sepolia or `rpcUrl`)
- `GET /api/contracts` — compiles `ERC7579PolicyGuard`, `X402ConditionalEscrow`, `ERC8004AgentRegistry` via `solc`
- `POST /api/workflows` — deploy custom composable DAG (enforces `sum(bps) === 10000`)
- `POST /api/workflows/ai-architect` — synthesize & deploy DAG workflow from prompt
- `POST /api/workflows/:id/run` — run in `normal`, `rogue_subagent`, or `prompt_injection` mode on embedded EVM
- `GET /api/x402/resource/:agentId` — real HTTP `402` → `X-PAYMENT` → `200` settlement flow
- `POST /api/x402/handshake` — server-side 2-step x402 handshake runner
- `POST /api/cross-os/authorize` — cross-OS ERC-7579 + EVM authorization endpoint
- `POST /api/policies` & `PATCH /api/policies/:id` — manage stackable ERC-7579 rules
- `POST /api/sessions/:id/revoke` — 1-click emergency Kill Switch on-chain (`409` on double revoke)
- `POST /api/approvals/:id/decide` — guardian EIP-712 approval/rejection (`409` on replay)
- `POST /api/replay` — time-travel policy replay diff against any recorded trace
- `POST /api/agents` — register ERC-8004 KYA agent off-chain and on-chain
- `GET /api/audit` & `GET /api/audit/export` — SHA-256 hash-chained audit ledger

## Quick Start

```bash
pnpm --filter @hackathon/aegismesh-os dev:api
pnpm --filter @hackathon/aegismesh-os dev:web
```

## Verification

```bash
pnpm --filter @hackathon/aegismesh-os typecheck
pnpm --filter @hackathon/aegismesh-os test
pnpm --filter @hackathon/aegismesh-os build
```
