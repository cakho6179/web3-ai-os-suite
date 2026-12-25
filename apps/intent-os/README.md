# IntentOS — Agent-First Software Engineering Operating System

IntentOS (`@hackathon/intent-os`) is a deterministic, verification-first engineering cockpit built for teams shipping production software with AI coding agents. It turns raw customer and telemetry signals into executable invariants, orchestrates parallel multi-agent DAGs, blocks silent regressions and token-cost spikes via shadow-traffic replay, and closes the loop with autonomous incident correlation and self-healing PRs.

## Seeded Demo Workspace: PulseCart Commerce Platform

- **6 services**: `api-gateway`, `checkout-svc`, `discount-engine`, `billing-ledger`, `ai-support-agent`, `tenant-cache`
- **Signature live demo (`PR-418`)**: Passes `42/42` unit tests (`100% pass`), yet conceals both:
  1. A silent stacked-coupon rounding regression (`pricing_non_negative` emitting a negative checkout total)
  2. A **5.4x** AI support agent token-cost spike (`$0.432` vs `$0.15` FinOps budget cap)
- **Active incident (`INC-884`)**: Live cross-tenant cache key collision (`tenant_cache_isolation`) correlated to merged `PR-412` and ready for 1-click **Generate & Verify Self-Heal PR**

## Modules

1. **Signal-to-Executable Spec Studio** — Ingest customer/production/FinOps signals into versioned specs with machine-checkable invariants.
2. **Living Architecture & Auto-Docs Graph** — Interactive pure-SVG topology with transitive BFS upstream/downstream blast radius for any Spec or PR; auto-syncs contract docs on merge.
3. **Multi-Agent Execution Canvas** — Decomposes specs into parallel DAG stages (`Backend Agent`, `DB Migration Agent`, `Frontend Agent`, `Security Verifier`), executes sandboxed runs, generates unified diffs, and opens draft PRs.
4. **Autonomous Behavioral & FinOps Verification Gate** — Side-by-side `main` vs `PR` Behavioral Diff & Token-Cost Gate Inspector, minimal Vitest reproducers, verified fix patching, and hard merge lock until green.
5. **Engineering & AI Economics Telemetry** — Real computed KPIs: AI cost/shipped feature, verification latency, invariant pass rate, code duplication trend, and prevented bug-escape savings.
6. **Autonomous Incident Triage & Self-Healing Loop** — Ingest/trigger production traces, correlate to merged PRs & violated invariants, open pre-verified self-heal PRs, and audit every decision in a SHA-256 `AuditChain` vault.

## API Endpoints (`http://127.0.0.1:4103`)

- `GET /api/health`
- `GET /api/state`
- `POST /api/specs`, `PATCH /api/specs/:id`
- `GET /api/architecture` (optional `?specId=...` or `?prId=...`)
- `POST /api/specs/:id/decompose`
- `POST /api/runs/:id/execute`
- `POST /api/prs/:id/verify`
- `POST /api/prs/:id/apply-fix`
- `POST /api/prs/:id/merge`
- `GET /api/telemetry`
- `POST /api/incidents/ingest`
- `POST /api/incidents/:id/self-heal`
- `GET /api/audit`, `GET /api/audit/verify`, `GET /api/audit/export`

## Run & Verify

```bash
# Development (API on 4103, Web on 5103 with /api proxy)
pnpm --filter @hackathon/intent-os dev:api
pnpm --filter @hackathon/intent-os dev:web

# Verification
pnpm --filter @hackathon/intent-os typecheck
pnpm --filter @hackathon/intent-os test
pnpm --filter @hackathon/intent-os build
```
