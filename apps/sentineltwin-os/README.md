# SentinelTwin OS (`@hackathon/sentineltwin-os`)

Closed-Loop Smart Contract Digital Twin, Composable AI Red-Team Swarm, Invariant Synthesizer & Compiler, and Runtime Circuit-Breaker Firewall OS.

- **Web UI:** `http://127.0.0.1:5105` (Vite + React 19, Adversarial War-Room Blueprint UI)
- **API Server:** `http://127.0.0.1:4105` (Hono + `@hono/node-server` + `solc` 0.8.28 + `viem`)

## Core Closed Loop

1. **Digital Twin & Contagion Graph** — Live fork snapshot of `NexusLend Vault` ($84.5M TVL) connected across 6 protocol nodes (`Chainlink/Pyth Oracles`, `Curve stETH/ETH Pool`, `Morpho Blue Markets`, `Governance Timelock Proxy`, `Flash Settlement Router`) and 7 weighted dependency edges. Supports real-time shock injection (`none`, `oracle_stale`, `lst_depeg_18pct`, `proxy_upgrade_pr94`, `flash_liquidity_drop`) with transitive contagion propagation.
2. **Composable AI Red-Team Swarm Lab** — 4 specialized adversarial agents (`flash_loan_arb`, `oracle_manipulator`, `rounding_reentrancy`, `governance_raider`) execute multi-step EVM call traces against the live Twin and active Firewall Hooks, outputting runnable Foundry PoCs (`testExploit_*.t.sol`).
3. **Invariant Synthesizer & Multi-Target Compiler** — Synthesizes mathematical invariants from confirmed exploit findings, validates every rule against a **200-transaction historical benign replay benchmark** (`0.0%` false-positive rate), and compiles:
   - Foundry Invariant Test (`invariant_*.t.sol`)
   - Real ABI-encoded `InvariantCircuitBreakerHook.configureInvariants` and `registerInvariantRule` calldata
   - Mempool Firewall JSON (Forta / Sequencer format)
4. **Runtime Circuit-Breaker Firewall Control** — Live `SHADOW | RATE_LIMIT | HARD_REVERT` enforcement toggles:
   - `SHADOW`: emits alert warning only (exploit still drains)
   - `RATE_LIMIT`: throttles burst drain by `>= 90%` (`94%` mitigated)
   - `HARD_REVERT`: reverts at the exact offending EVM call step with `InvariantViolated(ruleId)` and `$0` stolen
5. **Upgrade & Governance Verification Gate** — Stress-tests pending proposals (`PR-94` unsafe vs `Upgrade-42` safe) and emits real **EIP-712 signed Clearance Certificates** (`APPROVED` or `BLOCKED`).
6. **Emergency Safe Playbooks & Solidity Vault** — Encodes real Safe MultiSend mitigation calldata (`emergencyPause`, crisis threshold lock, whitehat rescue simulation) with duplicate-state `409` protection, exposes `solc`-compiled `InvariantCircuitBreakerHook` and `ERC7579PolicyGuard` artifacts, and maintains a SHA-256 hash-chained Audit Ledger.

## API Endpoints

| Method | Endpoint | Purpose |
| --- | --- | --- |
| `GET` | `/api/health` | Service health, audit integrity, `contractsCompiled: 2` |
| `GET` | `/api/state` | Full hydrated Digital Twin, swarm, invariants, upgrades, playbooks |
| `GET` | `/api/contracts` | Compiled `InvariantCircuitBreakerHook` & `ERC7579PolicyGuard` artifacts |
| `POST` | `/api/twin/shock` | Apply/reset upstream shock & recompute transitive contagion |
| `POST` | `/api/redteam/run` | Execute selected or all 4 AI Red-Team agents |
| `POST` | `/api/invariants/synthesize` | Synthesize rule, run 200-tx benign replay, compile 3 targets |
| `PATCH` | `/api/invariants/:id` | Switch `SHADOW | RATE_LIMIT | HARD_REVERT` or toggle active |
| `POST` | `/api/upgrades/:id/evaluate` | Evaluate upgrade & emit EIP-712 signed Clearance Certificate |
| `POST` | `/api/playbooks/:id/execute` | Encode & simulate Safe emergency batch (`409` on duplicate state) |
| `GET` | `/api/audit` | Retrieve SHA-256 AuditChain entries + verification status |
| `GET` | `/api/audit/export` | Export signed/verified audit bundle JSON |

## Commands

```bash
pnpm --filter @hackathon/sentineltwin-os dev:api
pnpm --filter @hackathon/sentineltwin-os dev:web
pnpm --filter @hackathon/sentineltwin-os typecheck
pnpm --filter @hackathon/sentineltwin-os test
pnpm --filter @hackathon/sentineltwin-os build
```
