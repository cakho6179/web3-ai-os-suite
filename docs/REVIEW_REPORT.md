# Independent Code Review Report — `@hackathon` AI-Native OS Suite

**Reviewer Role:** Principal Code Reviewer (Read-only Audit)  
**Scope:** `packages/core`, `apps/portal`, `apps/crew-os`, `apps/forge-os`, `apps/intent-os`  
**Pre-Fix Baseline:** `pnpm -r typecheck` PASS (5/5) · `pnpm -r test` PASS (54/54) · Live HTTP Smoke Test PASS (`:4101`, `:4102`, `:4103`)  
**Security Sink Scan:** 0 occurrences of `dangerouslySetInnerHTML`, `innerHTML`, `eval`, `new Function`, or `child_process` across all packages.

---

## Executive Summary

All three AI-Native Operating Systems (`CrewOS`, `ForgeOS`, `IntentOS`) plus `Portal` and `@hackathon/core` compiled cleanly, passed all 54 unit/API tests, and passed live HTTP smoke tests on first integration. The independent audit surfaced **3 P0**, **8 P1**, **12 P2**, and **8 P3** concrete findings — most importantly:
- Hash-chain serialization drift when `AuditChain` metadata contains `undefined`, `Date`, `NaN`, or `Infinity` (`packages/core/src/audit.ts`).
- Unconstrained `mutation.patch` schema and missing `email.read` / `credentialExpiresAt` / `mcpTools` / `awaiting_approval` re-run guards in `CrewOS`.
- Missing sub-assembly quantity multiplier in `calculateCbamExposure()`, mutable superseded BOM revisions, and dropped `weightKg`/`cbamCovered` fields in CAPA-spawned ECOs in `ForgeOS`.
- Unvalidated live LLM output persistence and missing `409` state-machine guards on `execute`, `apply-fix`, and `self-heal` in `IntentOS`.

All **P0**, **P1**, and high-impact **P2** findings were fixed directly after this review and verified via an expanded monorepo test suite (see **Resolution Status** below).

---

## Findings & Resolution Tracker

| ID | Severity | Location | Issue | Resolution |
| :--- | :---: | :--- | :--- | :--- |
| **P0-1** | P0 | `packages/core/src/audit.ts` | `structuredClone` preserved `undefined`/`Date`/`NaN`, breaking SHA-256 hash after `JsonStore` disk round-trip | **FIXED:** JSON-normalize `metadata` inside `AuditChain.createEntry()` + add disk round-trip test |
| **P0-2** | P0 | `apps/crew-os/src/server/app.ts`, `rollback.ts` | Unconstrained `mutation.patch: z.record(z.unknown())` allowed overwriting `id`, negative amounts, or `__proto__` | **FIXED:** Added per-table safe patch sanitization & Zod allowlist rejecting `id`/`__proto__`/`constructor`/`prototype` and negative amounts |
| **P0-3** | P0 | `packages/core/src/ai.ts`, `apps/intent-os/src/server/app.ts` | Live LLM JSON output persisted without schema validation | **FIXED:** Added `validate` hook to `AiAdapter.analyzeStructured` + Zod validation fallback on `POST /api/specs/:id/decompose` |
| **P1-1** | P1 | `apps/forge-os/src/engine/tradeCompliance.ts` | `calculateCbamExposure()` ignored parent sub-assembly quantity multipliers | **FIXED:** Recursive ancestor-quantity traversal (`effectiveQty = ancestorQty * item.quantity`) |
| **P1-2** | P1 | `apps/crew-os/src/engine/taintGate.ts` | `email.read` misclassified as `external_sink`; unknown egress/delete tools defaulted to `internal_read` | **FIXED:** Explicit read-only classification for `*.read` / `email.read` / `inbox.read` + safer classification for unknown tools |
| **P1-3** | P1 | `apps/crew-os/src/server/app.ts` | Re-running `awaiting_approval` mission double-billed/duplicated approvals; ignored `credentialExpiresAt` and `mcpTools` | **FIXED:** Skip `awaiting_approval` steps on re-run, check credential expiry, enforce `agent.mcpTools.includes(step.tool)` |
| **P1-4** | P1 | `apps/forge-os/src/server/app.ts` | Superseded/released BOM revisions were mutable; `PATCH` allowed parent cycles & missing refs | **FIXED:** Return `409` on superseded/released revisions; validate `parentId`/`supplierId` and reject cycles with `400` |
| **P1-5** | P1 | `apps/forge-os/src/engine/qualityLoop.ts`, `ecoSimulator.ts` | CAPA-spawned ECOs dropped `weightKg`, `cbamCovered`, and `cbamDefaultFactorTco2ePerTonne`; no stale-base check | **FIXED:** Propagated all 3 fields across `EcoProposedChange`, `buildEcoProposalFromCapa`, and `applyProposedChangeToItems`; added stale-base conflict guard |
| **P1-6** | P1 | `apps/forge-os/src/server/app.ts` | Unguarded `aiRes.output.recommendation` threw `TypeError` returning `404` | **FIXED:** Runtime guard + `validate` callback passed to `AiAdapter` |
| **P1-7** | P1 | `apps/intent-os/src/server/app.ts` | Missing `409` guards on re-executing completed runs, `apply-fix` on merged PRs, and re-healing healed incidents | **FIXED:** Added `409 Conflict` guards on all 3 routes |
| **P1-8** | P1 | `apps/crew-os/src/engine/rollback.ts` | Missing optimistic concurrency drift check on approval commit & cross-session rollback | **FIXED:** Compare `currentRecord` against `approval.preSnapshot` before applying (`409` on drift) |
| **P2-1** | P2 | `packages/core/src/audit.ts` | `AuditChain.list(0)` returned all entries due to `slice(-0)` | **FIXED:** Explicit `if (limit <= 0) return [];` |
| **P2-2** | P2 | `packages/core/src/store.ts` | Unhelpful error on corrupted store JSON; leaked `.tmp-*` on write failure | **FIXED:** Contextual error naming `filePath` + cleanup `unlinkSync(tmpPath)` in `catch` |
| **P2-3** | P2 | `packages/core/src/ai.ts` | Whitespace keys treated as `"live"`; Gemini key sent in query string | **FIXED:** Trim keys + send Gemini key via `x-goog-api-key` header |
| **P2-4** | P2 | `apps/forge-os/src/engine/tradeCompliance.ts` | Non-zero § 1592 penalty exposure reported on clean `pass`; hardcoded `$4,250` fallback | **FIXED:** Zero exposure on clean `pass` |
| **P2-5** | P2 | `apps/forge-os/src/engine/supplyRisk.ts` | Inconsistent `defectPpm` scoring between primary and alternate parts | **FIXED:** Shared `scoreDefectPpm()` helper |
| **P2-6** | P2 | `apps/intent-os/src/engine/dagPlanner.ts` | Token-budget regex extracted ID prefix `"01"` instead of `<= 0.12` | **FIXED:** Operator-anchored regex `/(?:<=|<|=|\$)\s*(\d+(?:\.\d+)?)/` |
| **P2-7** | P2 | `apps/intent-os/src/engine/incidentHealer.ts`, `telemetry.ts` | Inflated `58%` confidence floor on zero overlap; `Math.max` dropped savings pool | **FIXED:** Zero confidence when `bestScore === 0`; non-overlapping sum in telemetry |
| **P2-8** | P2 | `apps/intent-os/src/engine/verificationGate.ts` | False `"spike (1.0x baseline)"` label when budget `< $0.08` | **FIXED:** Distinguishes ceiling breach vs spike wording; non-negative savings |
| **P2-12** | P2 | `apps/portal/src/App.tsx`, `apps/forge-os/src/components/QualityLoop.tsx` | Out-of-order health refresh race in Portal; stale `partNumber` on `lotId` change | **FIXED:** Sequence ref guard in Portal; reset `partNumber` on `lotId` change |
| **P3-1..8** | P3 | Various | Minor audit string formatting (`passed/total`), CSV header hardening, form `htmlFor`/`aria-label` polish, wildcard CORS for local demo | **Documented** (audit string fixed in `intent-os`; CORS wildcard & synthetic demo metrics noted for non-local production hardening) |

---

## Package Verdicts (Post-Fix)

| Package | Verdict | Notes |
| :--- | :---: | :--- |
| **`packages/core`** | **PASS** | Hardened `AuditChain`, `JsonStore`, and `AiAdapter` with disk round-trip & edge-case tests |
| **`apps/portal`** | **PASS** | Concurrent ping sequence guard added; clean production build |
| **`apps/crew-os`** | **PASS** | Safe patch validation, `email.read` fix, credential expiry/MCP authz, and no double-spend re-runs |
| **`apps/forge-os`** | **PASS** | Accurate recursive CBAM math, revision immutability (`409`), cycle guard, CAPA→ECO fidelity, clean-pass zero penalty |
| **`apps/intent-os`** | **PASS** | Live AI validation, `409` state-machine guards, accurate invariant regex & incident correlation |

---

## Production-Readiness Follow-Ups (Outside Hackathon Local Scope)
1. Replace `cors({ origin: "*" })` with an explicit origin allowlist before deploying beyond `127.0.0.1`.
2. Add authentication/RBAC session tokens (currently single-tenant executive demo mode).
3. Replace JSON file storage with PostgreSQL/SQLite if serving concurrent multi-user traffic.
4. Standardize `/api/audit` pagination envelope shape across all 3 APIs (`crew-os`, `forge-os`, `intent-os`).
5. Add a Vitest/React Testing Library smoke test for `apps/portal`.
