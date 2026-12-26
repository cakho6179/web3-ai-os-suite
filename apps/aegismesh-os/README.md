# AegisMesh OS

**Composable AgentOps, ERC-7579/7715 Policy Firewall, Verifiable x402 Conditional Escrow & Pre-Flight Replay OS.**

- **Web Console**: `http://127.0.0.1:5104`
- **API Server**: `http://127.0.0.1:4104`
- **Package**: `@hackathon/aegismesh-os`

## Core Architecture

| Layer | File(s) | Responsibility |
| --- | --- | --- |
| Shared Types | `src/shared/types.ts` | DAG workflows, traces, pre-flight balance diffs, session grants, approvals, replay diffs |
| Policy Firewall | `src/engine/policyFirewall.ts` | Off-LLM `evaluatePolicyStack`, EIP-712 ERC-7715 session grants, ABI-encoded `ERC7579PolicyGuard` calldata, Kill Switch, guardian approvals |
| Pre-Flight & Replay | `src/engine/preflightReplay.ts` | Deterministic EVM balance-diff simulator, prompt-injection (`0x095ea7b3`) threat blocking, time-travel policy replay |
| DAG Runner | `src/engine/workflowRunner.ts` | Multi-agent topological execution, `x402` header issuance/parsing, conditional escrow, exact micro-USDC split conservation, auto-refund & ERC-8004 slashing |
| API Server | `src/server/app.ts`, `seed.ts`, `index.ts` | Hono REST API, `JsonStore` persistence (`:memory:` in tests), SHA-256 `AuditChain`, in-process `solc` compilation |
| Web Console | `src/App.tsx`, `src/components/*` | Cryogenic Tactical Ledger UI across 6 interactive tabs |

## API Endpoints

- `GET /api/health` — service status, audit integrity, `contractsCompiled: 3`
- `GET /api/state` — full hydrated workspace snapshot + telemetry metrics
- `GET /api/contracts` — compiles `ERC7579PolicyGuard`, `X402ConditionalEscrow`, `ERC8004AgentRegistry` via `solc`
- `POST /api/workflows` — deploy custom composable DAG (enforces `sum(bps) === 10000`)
- `POST /api/workflows/:id/run` — run in `normal`, `rogue_subagent`, or `prompt_injection` mode
- `POST /api/policies` & `PATCH /api/policies/:id` — manage stackable ERC-7579 rules
- `POST /api/sessions/:id/revoke` — 1-click emergency Kill Switch (`409` on double revoke)
- `POST /api/approvals/:id/decide` — guardian EIP-712 approval/rejection (`409` on replay)
- `POST /api/replay` — time-travel policy replay diff against any recorded trace
- `POST /api/agents` — register ERC-8004 KYA agent with deterministic `kyaHash`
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
