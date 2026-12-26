# AegisMesh OS v2.0

**Deterministic AgentOps Control Plane — Embedded `@ethereumjs/vm@10.2.0` Cancun EVM, ERC-7579/7715 Policy Firewall, Live HTTP `402 → 200` Conditional Escrow, ERC-8004 KYA Registry, AI Workflow Architect & Time-Travel Pre-Flight Replay.**

- **Web Console**: `http://127.0.0.1:5104`
- **API Server**: `http://127.0.0.1:4104`
- **OpenAPI 3.1.0**: `http://127.0.0.1:4104/api/openapi.json`
- **Live SSE Telemetry**: `http://127.0.0.1:4104/api/events`
- **Package**: `@hackathon/aegismesh-os`
- **Target Network**: Base Sepolia (`84532`) + in-process EthereumJS Cancun EVM

---

## Key Capabilities

- **Composable Multi-Agent DAG Studio**: Orchestrate `mcp_tool`, `erc8004_agent`, `onchain_action`, and `human_gate` nodes with animated packet-flow visualization, telemetry badges, and interactive step traces.
- **Real EthereumJS Cancun EVM (`@ethereumjs/vm@10.2.0`)**: Compiles (`solc@0.8.28`) and deploys `ERC7579PolicyGuard`, `X402ConditionalEscrow`, and `ERC8004AgentRegistry` in-process. Enforces real Solidity reverts (`SelectorNotAllowed`, `SessionRevoked`), integer micro-USDC split transfers, 100% refunds, and on-chain ERC-8004 reputation updates.
- **Live HTTP `402 → 200` Conditional Escrow**: `GET /api/x402/resource/:agentId` returns HTTP `402 Payment Required` with a base64url `X-PAYMENT-REQUIRED` invoice; retrying with a signed `X-PAYMENT` header executes `openEscrow`, `releaseWithSplit`, and `recordVerifiedFeedback` on EVM and responds HTTP `200 OK` with `X-PAYMENT-RESPONSE`.
- **AI Workflow Architect**: `POST /api/workflows/ai-architect` synthesizes and persists ERC-7579-bounded DAGs from natural-language prompts via `@hackathon/core` `AiAdapter` (Gemini / OpenAI / deterministic offline fallback), always enforcing `sum(bps) === 10_000`.
- **ERC-7579/7715 Policy Firewall & Kill Switch**: Off-LLM deterministic rules (per-tx cap, daily velocity, slippage, drawdown breaker, selector allowlist, human escalation threshold), EIP-712 session delegations, and 1-click on-chain revocation.
- **Cross-OS Authorization**: `POST /api/cross-os/authorize` lets sibling OSes (`sentineltwin-os`, `curator-os`, etc.) validate calls against ERC-7579 rules both off-chain and on EVM.
- **Tactical Operator UX**: Cryogenic Tactical Ledger interface (`#0b0f14` / `#00d4ff` / `#f5a623`), `Ctrl+K`/`Cmd+K` Command Palette, Guided 4-Step Mission Tour Strip, keyboard shortcuts (`1–6`, `Esc`), interactive EVM Transaction & Revert Inspector Drawer with 1-click copy, EIP-1193 wallet connect (MetaMask / Rabby / Coinbase Wallet), and SSE live pulse indicator.
- **Production Hardening & Auditability**: SHA-256 hash-chained `AuditChain` ledger, optional `API_KEY` guard (`X-API-Key` / `Authorization: Bearer`), rate limiting, CORS, request IDs, security headers, and `MCP` tool exposure via `@hackathon/web3-mcp-server`.

---

## System Architecture

```mermaid
flowchart LR
  subgraph Client["Web Console (:5104 · React 19 + Vite)"]
    UI["Cryogenic Tactical Ledger<br/>Mission Tour · ⌘K Palette · DAG Canvas"]
    Drawer["EVM Receipt & Revert Drawer<br/>Selector · Args · Events · Calldata"]
    Wallet["EIP-1193 Wallet<br/>MetaMask / Rabby / Sandbox"]
  end

  subgraph API["Hono API Server (:4104)"]
    MW["Middleware<br/>CORS · Rate Limit · API_KEY · Request ID"]
    Routes["REST + SSE (/api/events)<br/>OpenAPI 3.1.0 (/api/openapi.json)"]
    AI["AiAdapter Workflow Architect<br/>Gemini · OpenAI · Deterministic Fallback"]
    FW["ERC-7579 Policy Firewall<br/>& Pre-Flight Balance-Diff Sim"]
    Audit["SHA-256 AuditChain<br/>+ JsonStore (.data/)"]
  end

  subgraph EVM["Embedded EthereumJS Cancun EVM"]
    Guard["ERC7579PolicyGuard.sol"]
    Escrow["X402ConditionalEscrow.sol"]
    Reg["ERC8004AgentRegistry.sol"]
  end

  Peers["Sibling OSes & MCP<br/>SentinelTwin · Curator · web3-mcp-server"]

  UI -->|REST / JSON| MW --> Routes
  Routes -->|SSE Stream| UI
  Wallet -.->|Sign / Connect| UI
  Routes --> AI
  Routes --> FW
  Routes --> Audit
  FW --> Guard
  Routes --> Escrow
  Routes --> Reg
  Routes -->|txHash / revert| Drawer
  Peers -->|POST /api/cross-os/authorize| MW
```

### Live HTTP `402 → 200` Conditional Escrow Sequence

```mermaid
sequenceDiagram
  autonumber
  participant C as Client / Agent
  participant API as AegisMesh API (:4104)
  participant EVM as X402ConditionalEscrow (Cancun VM)
  participant REG as ERC8004AgentRegistry

  C->>API: GET /api/x402/resource/:agentId
  API-->>C: 402 Payment Required<br/>X-PAYMENT-REQUIRED: <base64url invoice>
  Note over C: Signs x402-v2-conditional payload<br/>(deliverableSpecHash, amountMicroUsdc, nonce)
  C->>API: GET /api/x402/resource/:agentId<br/>X-PAYMENT: <base64url payment>
  API->>EVM: openEscrow(escrowId, workflowId, specHash, amount)
  EVM-->>API: EscrowOpened
  API->>EVM: releaseWithSplit(escrowId, proofHash, [80%, 20%])
  EVM-->>API: EscrowReleased + SplitDistributed
  API->>REG: recordVerifiedFeedback(agentId, +5, true)
  REG-->>API: VerifiedFeedbackRecorded
  API-->>C: 200 OK · Resource Payload<br/>X-PAYMENT-RESPONSE: <base64url txHashes & proofHash>
```

---

## Directory Structure

```text
apps/aegismesh-os/
├── index.html
├── package.json
├── tsconfig.json
├── vite.config.ts
├── src/
│   ├── App.tsx                       # Shell, keyboard shortcuts, SSE, Mission Tour, Palette, Drawer
│   ├── main.tsx
│   ├── client/
│   │   ├── api.ts                    # Typed API client + 2-step HTTP 402->200 runner
│   │   ├── format.ts                 # USDC/hex/x402 base64url decoders & badge mapping
│   │   └── telemetry.ts              # Mission tour state computation & receipt formatters
│   ├── components/
│   │   ├── CommandPalette.tsx        # Ctrl+K / Cmd+K tactical action & navigation modal
│   │   ├── DagCanvas.tsx             # SVG DAG with animated packet flow & telemetry pills
│   │   ├── DagStudioTab.tsx          # Workflow selector, AI Architect, builder, trace, EVM receipts
│   │   ├── EscrowTab.tsx             # Live HTTP 402->200 console, X-PAYMENT decoder, split bar
│   │   ├── EvmReceiptDrawer.tsx      # Slide-over txHash, revert error, event & calldata inspector
│   │   ├── MissionTourStrip.tsx      # 4-step live completion tour strip
│   │   ├── PolicyFirewallTab.tsx     # ERC-7579 editor, ERC-7715 Kill Switch, human approval queue
│   │   ├── RegistryTab.tsx           # ERC-8004 KYA agent cards & registration form
│   │   ├── ReplayLabTab.tsx          # Time-travel policy replay & pre-flight balance diffs
│   │   └── VaultTab.tsx              # solc artifacts (.sol / ABI / selectors) & AuditChain ledger
│   ├── engine/
│   │   ├── aiArchitect.ts            # AiAdapter DAG synthesizer (10,000 bps guaranteed)
│   │   ├── evmBridge.ts              # LocalEvmRuntime lifecycle & contract execution bridge
│   │   ├── policyFirewall.ts         # Off-LLM evaluation, EIP-712 grants, revoke & approvals
│   │   ├── preflightReplay.ts        # Balance-diff simulator & deterministic policy replay
│   │   └── workflowRunner.ts         # Topological DAG runner + EVM escrow settlement/refund
│   ├── server/
│   │   ├── app.ts                    # Hono routes, OpenAPI 3.1.0, SSE, middleware, AuditChain
│   │   ├── index.ts                  # Server bootstrap (optional static serving & graceful shutdown)
│   │   └── seed.ts                   # 3 DAGs, 4 agents, 2 policies, signed sessions, seeded trace
│   ├── shared/types.ts               # Shared TypeScript contracts
│   └── styles/theme.css              # Cryogenic Tactical Ledger design tokens & responsive rules
└── tests/
    └── aegismesh.test.ts             # Unit, API integration, EVM revert, x402, AI, middleware tests
```

---

## API Reference

| Method | Endpoint | Auth (`API_KEY`) | Description |
| --- | --- | --- | --- |
| `GET` | `/api/health` | Open | Health check, `aiMode`, `contractsCompiled: 3`, `evmReady`, audit status |
| `GET` | `/api/openapi.json` | Open | OpenAPI `3.1.0` schema |
| `GET` | `/api/events` | Open | Server-Sent Events (SSE) live telemetry stream |
| `GET` | `/api/state` | Open | Full hydrated snapshot + telemetry metrics |
| `GET` | `/api/evm/status` | Open | Cancun EVM block #, txCount, gasUsed, contract addresses, balances, ERC-8004 reps |
| `GET` | `/api/network/live` | Open | Live RPC snapshot (`?rpcUrl=...` or `RPC_URL`, defaults to Base Sepolia) |
| `GET` | `/api/contracts` | Open | In-process `solc@0.8.28` artifacts, ABIs, bytecodes & 4-byte selectors |
| `POST` | `/api/workflows` | Protected | Deploy custom DAG (`sum(bps) === 10000` enforced) |
| `POST` | `/api/workflows/ai-architect` | Protected | Synthesize & persist DAG via `AiAdapter` |
| `POST` | `/api/workflows/:id/run` | Protected | Execute DAG in `normal`, `rogue_subagent`, or `prompt_injection` mode on EVM |
| `GET` | `/api/x402/resource/:agentId` | Open | Real HTTP `402` challenge / `X-PAYMENT` → `200` settlement |
| `POST` | `/api/x402/handshake` | Protected | Server-side 2-step HTTP `402 → 200` handshake runner |
| `POST` | `/api/cross-os/authorize` | Protected | Cross-OS ERC-7579 off-chain + EVM `validateExecution` check |
| `POST` | `/api/policies` | Protected | Install new ERC-7579 policy & signed ERC-7715 session grant |
| `PATCH` | `/api/policies/:id` | Protected | Update guardrails, allowlists, or active state |
| `POST` | `/api/sessions/:id/revoke` | Protected | Emergency Kill Switch on-chain (`409` if already revoked) |
| `POST` | `/api/approvals/:id/decide` | Protected | Sign guardian EIP-712 approval/rejection (`409` on replay) |
| `POST` | `/api/replay` | Protected | Time-travel policy replay diff against any recorded run |
| `POST` | `/api/agents` | Protected | Register ERC-8004 KYA agent off-chain and on-chain |
| `GET` | `/api/audit` | Open | Read SHA-256 hash-chained audit ledger (`?limit=N`) |
| `GET` | `/api/audit/export` | Open | Download verifiable `AuditBundle` JSON |

> When `API_KEY` is configured, pass `X-API-Key: <key>` or `Authorization: Bearer <key>` on protected routes. Missing/invalid keys return HTTP `401`.

### Real `curl` Examples

```bash
# 1. Health & embedded EVM status
curl -s http://127.0.0.1:4104/api/health | jq .
curl -s http://127.0.0.1:4104/api/evm/status | jq '.data | {engine, hardfork, blockNumber, txCount, addresses}'

# 2. Trigger prompt-injection attack (blocked off-LLM + real EVM SelectorNotAllowed revert)
curl -s -X POST http://127.0.0.1:4104/api/workflows/wf-yield-dag/run \
  -H "Content-Type: application/json" \
  -d '{"mode":"prompt_injection","policyId":"pol-strict"}' | jq '.data | {status: .run.status, lossPrevented: .run.lossPreventedUsdc, evm: .evmReceipts}'

# 3. Synthesize & deploy a workflow with AI Architect
curl -s -X POST http://127.0.0.1:4104/api/workflows/ai-architect \
  -H "Content-Type: application/json" \
  -d '{"prompt":"Security audit $120 with human guardian gate and fork simulation proof"}' | jq '.data | {provider, aiMode, name: .workflow.name, budgetUsdc: .workflow.budgetUsdc}'

# 4. Run 2-step HTTP 402 -> X-PAYMENT -> 200 handshake on EVM
curl -s -X POST http://127.0.0.1:4104/api/x402/handshake \
  -H "Content-Type: application/json" \
  -d '{"agentId":"agent-alpha"}' | jq '.data | {challengeStatus, settlementStatus, escrowStatus: .escrow.status, txCount: (.evmReceipts | length)}'

# 5. Raw HTTP 402 challenge inspection (see X-PAYMENT-REQUIRED header)
curl -i http://127.0.0.1:4104/api/x402/resource/agent-alpha

# 6. Cross-OS authorization check (blocked unauthorized approve selector 0x095ea7b3)
curl -s -X POST http://127.0.0.1:4104/api/cross-os/authorize \
  -H "Content-Type: application/json" \
  -d '{"originOs":"sentineltwin-os","target":"0x2626664c2603336E57B271c5C0b26F421741e481","selector":"0x095ea7b3","amountUsdc":250}' | jq '.data'

# 7. Subscribe to live SSE telemetry stream
curl -N http://127.0.0.1:4104/api/events
```

---

## Smart Contract & Revert Reference

All three contracts compile cleanly with **`solc@0.8.28`** (`0` errors) and run inside `LocalEvmRuntime` (`@ethereumjs/vm@10.2.0`, Cancun hardfork):

| Contract | Core Functions | Key Events | Custom Revert Errors |
| --- | --- | --- | --- |
| `ERC7579PolicyGuard.sol` | `installSessionPolicy`, `allowTargetSelector`, `revokeSessionKey`, `validateExecution` | `SessionPolicyInstalled`, `TargetSelectorAllowed`, `SessionKeyRevoked`, `ExecutionValidated` | `UnauthorizedPrincipal`, `SessionRevoked`, `SessionExpired`, `PerTxLimitExceeded`, `DailyVelocityExceeded`, `SelectorNotAllowed`, `SlippageTooHigh`, `DrawdownCircuitTripped`, `InvalidPolicyParams` |
| `X402ConditionalEscrow.sol` | `depositMockUsdc`, `openEscrow`, `releaseWithSplit`, `refundOnVerificationFailure`, `raiseDispute` | `EscrowOpened`, `EscrowReleased`, `SplitDistributed`, `EscrowRefunded`, `DisputeRaised` | `EscrowAlreadyExists`, `EscrowNotLocked`, `UnauthorizedVerifier`, `UnauthorizedPayer`, `InvalidAmount`, `InvalidDeadline`, `InvalidSplits`, `InsufficientBalance` |
| `ERC8004AgentRegistry.sol` | `registerAgent`, `recordVerifiedFeedback`, `anchorValidationProof`, `getReputation` | `AgentRegistered`, `VerifiedFeedbackRecorded`, `ValidationProofAnchored` | `AgentNotFound`, `InvalidOperator`, `InvalidPrincipal`, `FeedbackAlreadyRecorded` |

### Keyboard Shortcuts (Web Console)

| Shortcut | Action |
| --- | --- |
| `Ctrl+K` / `Cmd+K` | Open / close Tactical Command Palette |
| `1` – `6` | Switch between the 6 workspace tabs (ignored while typing in inputs) |
| `Esc` | Dismiss Command Palette or EVM Transaction Inspector Drawer |

---

## Environment Variables

| Variable | Default | Purpose |
| --- | --- | --- |
| `PORT` | `4104` | API server listening port |
| `HOST` | `127.0.0.1` | Bind host (`0.0.0.0` in Docker) |
| `SERVE_STATIC` | `false` | When `true`, serves built `dist/` bundle directly from `:4104` |
| `API_KEY` | _(unset)_ | Optional shared secret enforcing `X-API-Key` / `Bearer` auth on mutating routes |
| `CORS_ORIGIN` | `*` | Allowed CORS origin header |
| `RATE_LIMIT_RPM` | `240` | Per-client request-per-minute limit |
| `RPC_URL` | `https://sepolia.base.org` | Read-only live RPC endpoint for `GET /api/network/live` |
| `GEMINI_API_KEY` | _(unset)_ | Optional live Gemini key for `AiAdapter` |
| `GEMINI_MODEL` | `gemini-2.5-flash` | Gemini model override |
| `OPENAI_API_KEY` | _(unset)_ | Optional live OpenAI key for `AiAdapter` |
| `OPENAI_MODEL` | `gpt-4o-mini` | OpenAI model override |
| `DEPLOYER_PRIVATE_KEY` | _(unset)_ | Used **only** for `pnpm deploy:testnet` (never commit real keys) |

---

## Quick Start

### Local Development

```bash
# Install workspace dependencies
pnpm install --frozen-lockfile

# Terminal 1 — API Server (:4104)
pnpm --filter @hackathon/aegismesh-os dev:api

# Terminal 2 — Web Console (:5104, proxies /api -> :4104)
pnpm --filter @hackathon/aegismesh-os dev:web
```

### Docker Compose (Full Suite)

```bash
cp .env.example .env
docker compose up --build aegismesh-os
# Serves both UI and API at http://127.0.0.1:4104 (SERVE_STATIC=true)
```

### Testnet Deployment (Dry-Run & Base Sepolia)

```bash
# Safe dry-run simulation (no private key required)
pnpm deploy:dry-run

# Live testnet deployment (requires funded DEPLOYER_PRIVATE_KEY in .env)
pnpm deploy:testnet
```

### Verification

```bash
pnpm --filter @hackathon/aegismesh-os typecheck
pnpm --filter @hackathon/aegismesh-os test
pnpm --filter @hackathon/aegismesh-os build
```

---

## Troubleshooting

| Symptom | Cause | Resolution |
| --- | --- | --- |
| Error banner: `Failed to load AegisMesh state` | API server `:4104` is not running or blocked | Start `pnpm --filter @hackathon/aegismesh-os dev:api` and click **Retry** in the banner |
| `SSE Offline` badge in header | EventSource disconnected or backend restarting | Wait for automatic reconnect, or verify `curl -N http://127.0.0.1:4104/api/events` |
| `401 Unauthorized` on POST/PATCH | `API_KEY` is set in environment | Pass `-H "X-API-Key: <API_KEY>"` or `-H "Authorization: Bearer <API_KEY>"` |
| `409 Conflict` on `/sessions/:id/revoke` or `/approvals/:id/decide` | Session already revoked or approval already signed | Expected anti-replay protection; inspect the existing receipt in the UI or audit ledger |
| `Wallet (Sandbox)` instead of MetaMask | No EIP-1193 browser extension detected | Install MetaMask, Rabby, or Coinbase Wallet; sandbox signer works identically for local demos |
| `AI Architect` returns `local-engine / deterministic-fallback` | Neither `GEMINI_API_KEY` nor `OPENAI_API_KEY` is configured | Expected offline-first behavior; set either key in `.env` to enable live LLM DAG synthesis |
| Port `4104` or `5104` already in use | Previous dev process still running | Stop the conflicting process or override `PORT=4114` for the API server |
