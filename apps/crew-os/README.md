# CrewOS — Hybrid Human + AI Workforce Operating System

`@hackathon/crew-os` is a deterministic governance, execution, rollback, FinOps, and compliance control plane for hybrid human and AI workforces, seeded with the **Meridian Commerce** enterprise dataset.

## Core Modules

1. **Agent HR & Identity Directory (NHI IAM)** — Onboard, suspend, restore, and offboard digital teammates with human managers, least-privilege MCP tool scopes, short-lived credential TTLs, trust tiers, and daily USD spend caps.
2. **Living Company Memory & SOP Studio** — Author and publish versioned SOPs (`v1`, `v2`, ...) with immutable revision history and direct agent bindings.
3. **Multiplayer Mission Workspace** — Kanban execution board spanning `queued`, `running`, `awaiting_approval`, `completed`, `rolled_back`, and `blocked` lanes, plus one-click **Simulate Prompt-Injection Attack** and **Simulate Runaway Cost Loop** triggers.
4. **Action Trust Gate, Approval Inbox & 1-Click Rollback** — Real-time **CaMeL-style Taint-Flow Policy Trace Rail**, write-path Approval Inbox with before/after field diffs, and exact LIFO **Session Time-Machine Rollback** restoring live `customers`, `orders`, `invoices`, and `repoState` records.
5. **Agentic FinOps & Outcome ROI Ledger** — Per-department, per-agent, and per-mission spend attribution, budget utilization bars, human-hours saved, ROI multiple (`$95/hr` blended benchmark), and automatic circuit-breaker event history.
6. **Compliance & Audit Vault (EU AI Act / ISO 42001)** — Searchable SHA-256 hash-chained `AuditChain` ledger with live integrity verification and downloadable JSON compliance bundle.

## Deterministic Backend Engines

- `src/engine/taintGate.ts` — Tracks taint labels (`public`, `tainted:external_email`, `secret:env`, `pii:customer`) across session steps and deterministically blocks external exfiltration (`http.post`, `email.send`, `webhook.call`) and poisoned writes in `<5ms`.
- `src/engine/rollback.ts` — Captures pre-state snapshots prior to write-path commits, handles approval pause/commit/reject, and restores exact prior record state on 1-click rollback.
- `src/engine/finops.ts` — Aggregates spend/ROI metrics and enforces daily budget and max-steps circuit breakers.

## API Endpoints

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/api/health` | Service health, AI mode, and live audit integrity |
| `GET` | `/api/state` | Full workspace snapshot |
| `POST` | `/api/agents` | Onboard a digital teammate (Zod validated) |
| `PATCH` | `/api/agents/:id` | Update agent metadata, budget, scopes, or status |
| `POST` | `/api/agents/:id/offboard` | Revoke credentials, clear MCP tools, offboard |
| `POST` | `/api/sops` | Publish a new SOP (`v1`) |
| `PATCH` | `/api/sops/:id` | Append immutable SOP version bump |
| `POST` | `/api/missions` | Create a queued mission and session |
| `POST` | `/api/missions/:id/run` | Execute mission through breakers & taint gate |
| `POST` | `/api/missions/simulate-attack` | Trigger indirect prompt-injection exfiltration demo |
| `POST` | `/api/missions/simulate-runaway` | Trigger runaway cost loop circuit-breaker demo |
| `POST` | `/api/approvals/:id/decide` | Approve (commit + snapshot) or reject write action |
| `POST` | `/api/sessions/:id/rollback` | 1-click LIFO state restoration for a session |
| `GET` | `/api/finops` | Department/agent/mission spend, ROI, and breakers |
| `GET` | `/api/audit` | Searchable audit entries (`q`, `outcome`) |
| `GET` | `/api/audit/verify` | Verify SHA-256 chain integrity |
| `GET` | `/api/audit/export` | Download signed JSON audit bundle |

## Run, Test & Build

```bash
# Development (API on :4101, Web on :5101 proxying /api -> :4101)
pnpm --filter @hackathon/crew-os dev:api
pnpm --filter @hackathon/crew-os dev:web

# Verification
pnpm --filter @hackathon/crew-os typecheck
pnpm --filter @hackathon/crew-os test
pnpm --filter @hackathon/crew-os build
```
