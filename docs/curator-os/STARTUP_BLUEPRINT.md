# CuratorOS — Startup & Architecture Blueprint v2.0

> **Verifiable Fiduciary Operating System for Institutional ERC-4626 Vault Curators.**
> Version: `2.0.0` · Service Port: `:4106` (API) / `:5106` (Web) · Verified Tests: **`33/33` passing (`4` suites)**

---

## 1. Executive Thesis

Institutional on-chain credit and yield allocation has shifted from monolithic lending pools toward modular, isolated primitives (**Morpho Blue**, **Euler v2**, **Pendle**, and tokenized **RWA T-Bills** such as Superstate `USTB`) wrapped behind **ERC-4626 curated vaults**. While curators oversee tens to hundreds of millions of dollars in TVL for DAOs, fintechs, and prime brokers, risk operations remain fragmented across spreadsheets, chat alerts, and ad-hoc multisig queues.

**CuratorOS v2.0** replaces manual curation with a deterministic, EVM-enforced, cryptographically attested operating system:

1. **Multi-Protocol ERC-4626 Accounting + Live DeFiLlama Yield Sync** — Continuous share-price, utilization, and distributor fee-split attribution across two seeded institutional vaults totaling **$67.80M TVL** (`USDC Prime` `$48.20M` + `ETH Yield` `$19.60M`), synchronized with live `https://yields.llama.fi/pools` curves and deterministic cached fallback when offline.
2. **Composable Tail-Risk Contagion Simulation** — Simultaneous modeling of correlated collateral depegs, ETH market crashes, drained DEX liquidation depth, oracle freezes, and whale/fintech redemption waves exposing bad-debt and withdrawal-queue freeze gaps before capital is lost.
3. **Deterministic Guardrails Off-LLM** — Three specialized risk agents synthesize cap-cut and defensive reallocation proposals, yet **no LLM can bypass policy**: unsafe concentrations (e.g., 55% single-collateral) deterministically fail with **`HTTP 422`**.
4. **Live `@ethereumjs/vm` Cancun EVM Enforcement (`GuardedERC4626Vault.sol`)** — Real Solidity `0.8.28` execution enforces role separation on-chain: `Sentinel` emergency cap revocation (`revokeCapEmergency`) + proof anchoring (`anchorRiskProof`) with `0h` delay, versus `Curator` timelocked cap updates (`submitCap` → `acceptCap`) returning real EVM **`TimelockNotElapsed` reverts (`409`)** prior to `timelockSeconds` (`86,400s`).
5. **Cross-OS Peer Verification & Fiduciary Transparency** — Pre-execution checks ping **SentinelTwin OS (`:4105 /api/cross-os/verify-tx`)** and **AegisMesh OS (`:4104 /api/cross-os/authorize`)**. Every defensive action emits an **EIP-712 signed LP Risk Proof Card** verified in `GuardedERC4626Vault.anchoredProofs`, enriched with an **AI LP Risk Memo** (`AiAdapter`: Gemini/OpenAI with deterministic local-engine fallback) and live **MetaMask / EIP-1193 wallet co-signing** (`eth_signTypedData_v4`).

---

## 2. Implemented v2.0 Capabilities (Verified in Repo)

| Capability | Implementation | Verification |
| :--- | :--- | :--- |
| **Embedded Cancun EVM** | `@ethereumjs/vm` executing compiled `GuardedERC4626Vault.sol` & `ERC7579PolicyGuard.sol` (`solc` `0.8.28`, zero errors) | `GET /api/evm/status`, `GET /api/contracts` |
| **Role Separation & Timelock** | `Owner` / `Curator` / `Allocator` / `Sentinel` enforced on-chain; `409 TimelockNotElapsed` on early `acceptCap` (`advanceEvmClock: false`), `200 CapAccepted` after advancing clock | `production.test.ts` |
| **On-Chain Proof Anchoring** | `anchorRiskProof(proofHash, stressScenarioHash, badDebtAfter)` persists into `anchoredProofs[bytes32]` and re-verifies on readback | `POST /api/proposals/:id/execute`, `POST /api/proofs/:id/verify` |
| **Live DeFiLlama Yield Sync** | Fetches `https://yields.llama.fi/pools` with 4s timeout, matches TVL-weighted Morpho/Euler/Pendle/Lido/Aave pools, blends benchmark APYs, falls back deterministically offline | `POST /api/markets/sync-live` |
| **AI LP Risk Memos** | `@hackathon/core` `AiAdapter` generates structured executive risk findings, actions, attestation & monitoring triggers via Gemini/OpenAI or `local-engine` fallback | `POST /api/proofs/:id/memo` |
| **Cross-OS Verification** | Parallel HTTP verification calling `SENTINEL_URL/api/cross-os/verify-tx` (`:4105`) and `AEGIS_URL/api/cross-os/authorize` (`:4104`) with latency & verdict capture | `POST /api/proposals/:id/cross-verify` |
| **MetaMask / EIP-1193 Co-Sign** | Client `eth_signTypedData_v4` over `proof.envelope`; server recovers & verifies via `viem.verifyTypedData`, rejects forged signatures (`400`) | `POST /api/proofs/:id/cosign` |
| **Real-Time SSE & OpenAPI `3.1.0`** | `LiveEventBus` mounted on `GET /api/events` (13 typed topics) and full OpenAPI schema at `GET /api/openapi.json` | `api.test.ts`, `production.test.ts` |
| **MCP Integration** | Shared `@hackathon/web3-mcp-server` exposes `curator_simulate_contagion` & `curator_verify_eip712_proof` over JSON-RPC 2.0 | `packages/web3-mcp-server` |
| **Security & Auditability** | Optional `API_KEY` (`timingSafeEqual`, `401`), security headers, rate limiting, tamper-evident SHA-256 `AuditChain` export | `GET /api/audit`, `GET /api/audit/export` |
| **Swiss Quant Terminal UX** | `⌘K` Command Palette, 4-Step Fiduciary Workflow Ribbon, click-to-open **LP Proof & Memo Dossier Drawer** (Copy/Export JSON), `1–6` tab shortcuts, `requestSeqRef` race guards, `tablist`/`aria-live` a11y | `workflow.test.ts` |

### Verified Automated Test Counts

| Package / App | Test Suite Breakdown | Status |
| :--- | :--- | :--- |
| **`@hackathon/curator-os`** | `engine.test.ts` (`10`) · `api.test.ts` (`11`) · `production.test.ts` (`9`) · `workflow.test.ts` (`3`) | **`33 / 33` passing** |
| **Monorepo Baseline (`f97c4fc`)** | `core` (`9`), `web3-core` (`13`), `web3-mcp-server` (`2`), `crew-os` (`19`), `forge-os` (`15`), `intent-os` (`16`), `aegismesh-os` (`30`), `sentineltwin-os` (`29`), `curator-os` (`30` → **`33`**) | **`166` total (with +3 workflow tests)** |

---

## 3. Target Customers & Institutional AUM Go-To-Market

### Primary ICP
- **On-Chain Vault Curators & Asset Managers** (`$20M–$2B` AUM) operating curated ERC-4626 vaults on Morpho Blue, Euler v2, and Pendle who need institutional risk governance, timelock compliance, and LP-facing auditability.

### Secondary ICP
- **Fintech & Neobank Earn Programs** distributing white-label stablecoin/ETH yield (`40–45%` distributor fee splits) requiring SLA-backed instant liquidity buffers, automated proof receipts, and SOC-ready audit exports.

### Go-To-Market Motion
1. **Design-Partner Wedge (Months 1–3):** Deploy CuratorOS alongside 3–5 mid-size curators (`$30M–$150M` TVL) as a read-only shadow risk terminal + Black-Swan stress & LP Proof Card generator (zero custody migration required).
2. **Governance Upgrade (Months 4–6):** Activate Safe{Wallet} calldata batching and `GuardedERC4626Vault` role separation (Sentinel fast-path + 24h Curator timelock) linked to distributor risk-committee SLAs.
3. **Distribution Channel Flywheel (Months 6–12):** Co-sell with fintech earn integrators demanding standardized EIP-712 proof dossiers and Cross-OS verification (`CuratorOS` + `SentinelTwin` + `AegisMesh`) before onboarding new curated vaults.

---

## 4. Pricing & Unit Economics

| Tier | Target AUM | Monthly Platform Fee | Optional Infra Take-Rate | Included Capabilities |
| :--- | :--- | :--- | :--- | :--- |
| **Desk** | `< $50M` TVL | `$2,500 / mo` | `—` | Multi-protocol ledger, DeFiLlama sync, stress simulator, EIP-712 proof hub, AuditChain export |
| **Institutional** | `$50M – $250M` TVL | `$7,500 / mo` | `5 bps` AUM (optional) | + Custom guardrails, Cross-OS SentinelTwin/AegisMesh gating, AI LP Risk Memos, SSE/MCP webhooks |
| **Enterprise / Distributor** | `> $250M` TVL | `$15,000+ / mo` | `8–10 bps` fee-split share | + Dedicated fork-simulation runner, Safe hardware co-sign workflows, custom SLA & compliance reports |

### Illustrative Unit Economics (Institutional Tier @ `$150M` AUM)
- **Contracted Annual Recurring Revenue (Platform Fee):** `$90,000 / yr`
- **Optional Proof/Governance Infra Share (`5 bps` on `$150M`):** `+$75,000 / yr`
- **Blended ACV:** `$90K – $165K / yr`
- **Direct Infra COGS (Indexing, RPC, LLM memos, monitoring):** `~$800 / mo` (`$9,600 / yr`)
- **Gross Margin:** **`~89% – 94%`**
- **Payback Period (assuming `$25K` enterprise CAC):** **`2 – 3.5 months`**

*Note on Seeded Demo Economics:* On the seeded `$48.2M` `USDC Prime` vault (10% performance + 0.5% management fee), fee-split attribution splits gross fee pools transparently across **Curator (`40%`)**, **Distributor Fintech (`45%`)**, and **Protocol (`15%`)**.

---

## 5. Technical Architecture

- **Shared Kernel:**
  - `@hackathon/core`: `AuditChain` (SHA-256 hash chaining), `JsonStore` (atomic persistence + `:memory:` isolation), `AiAdapter` (provider-agnostic structured JSON with deterministic fallback).
  - `@hackathon/web3-core` (client-safe `.`): `simulateMarketContagion`, `validateVaultGuardrails`, `signEip712Artifact`, `verifyEip712Artifact`, `connectInjectedWallet`, `signTypedDataWithWallet`.
  - `@hackathon/web3-core/contracts` (server-only): Live `solc` `0.8.28` compilation for `GuardedERC4626Vault.sol` and `ERC7579PolicyGuard.sol`.
  - `@hackathon/web3-core/evm` (server-only): `LocalEvmRuntime` wrapping `@ethereumjs/vm` Cancun hardfork.
  - `@hackathon/web3-core/http` (server-only): `applyProductionMiddleware`, `LiveEventBus`, `mountSseEndpoint`, `buildOpenApiSpec`, `mountStaticFrontend`.
- **Client Bundle Boundary Invariant:** Zero client imports of `@hackathon/web3-core/{contracts,evm,http}`, `solc`, or `@ethereumjs/*`. Zero unsafe HTML sinks (`dangerouslySetInnerHTML`, `innerHTML`, `eval`, `new Function`, `child_process`).
- **Persistence:** `.data/curator-state.json` & `.data/curator-audit.json` (plus `:memory:` in Vitest).

---

## 6. 12-Month Roadmap

- **Q1 (Productionized — v2.0 Complete):** Embedded Cancun EVM `GuardedERC4626Vault`, live DeFiLlama yield sync, Cross-OS peer gating, AI LP Risk Memos, MetaMask EIP-712 co-signing, SSE/OpenAPI/MCP, Swiss Quant Terminal UX (`⌘K` palette, 4-Step Workflow Ribbon, Fiduciary Dossier Drawer), **`33/33` verified tests**.
- **Q2 (Live On-Chain Indexing):** Real-time RPC/subgraph adapters for Morpho Blue, Euler v2, Pendle AMM liquidity depth, and Chainlink/RedStone heartbeat anomaly feeds.
- **Q3 (Mainnet Safe & Hardware Settlement):** Safe{Wallet} Transaction Service submission, Ledger/Fireblocks curator co-sign workflows, Tenderly/Anvil mainnet-fork pre-execution proofs.
- **Q4 (Multi-Vault Institutional Network):** Cross-venue LP reporting portal, automated distributor webhook delivery, SOC 2 Type II audit log archival, and external smart-contract formal verification.
