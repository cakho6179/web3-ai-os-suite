# CuratorOS — Startup & Architecture Blueprint

## 1. Thesis
On-chain institutional credit and stablecoin yield have shifted toward modular lending primitives (Morpho Blue, Euler v2, Pendle, tokenized T-Bills) wrapped behind **ERC-4626 curated vaults** distributed by fintechs and prime brokers. Curators manage tens to hundreds of millions in TVL, yet most risk operations remain fragmented across spreadsheets, Discord alerts, and manual multisig transactions.

**CuratorOS** turns vault curation into a deterministic, auditable, cryptographically verifiable operating system:
1. Real-time multi-protocol **ERC-4626 accounting** and distributor fee-split attribution.
2. Composable **tail-risk contagion simulation** modeling correlated depegs, drained DEX depth, stale oracles, and bank-run redemptions.
3. **Multi-agent synthesis** constrained by **hard deterministic guardrails** (never letting an LLM bypass concentration, liquidity, or bad-debt limits).
4. **Role-separated Safe batch compilation** (`Sentinel` emergency revocation vs `Curator` timelocked cap increases) targeting `GuardedERC4626Vault.sol`.
5. **EIP-712 signed LP Risk Proof Cards** establishing verifiable fiduciary receipts for LPs, risk committees, and fintech distribution partners.

## 2. Target Customer & Business Model
- **Primary ICP:** Institutional DeFi vault curators, on-chain asset managers, and RWA yield desks ($20M–$2B AUM).
- **Secondary ICP:** Fintech / neobank earn programs embedding curated ERC-4626 vaults requiring SLA-backed withdrawal liquidity and compliance audit trails.
- **Monetization:**
  - SaaS Risk-Ops platform fee (`$2.5K–$15K/mo` tiered by TVL and protocol integrations).
  - Fee-share attribution automation (`5–10 bps` optional governance/proof infrastructure take-rate on institutional vaults).

## 3. Technical Architecture
- **Shared Core:** `@hackathon/core` (`AuditChain`, `JsonStore`, `okResponse` / `errResponse`).
- **Web3 Core:** `@hackathon/web3-core` (`simulateMarketContagion`, `validateVaultGuardrails`, `signEip712Artifact`, `verifyEip712Artifact`, `encodeAbiCall`).
- **Contracts (Server-only `solc` compile):** `GuardedERC4626Vault.sol` & `ERC7579PolicyGuard.sol` via `@hackathon/web3-core/contracts`.
- **Backend:** Hono API (`:4106`) with deterministic JSON persistence (`.data/curator-state.json` + `.data/curator-audit.json`) and `:memory:` isolation for automated testing.
- **Frontend:** React 19 + Vite Swiss Institutional Quant Terminal (`:5106`) featuring editorial serif display headings (`Fraunces`), tabular monospace ledgers (`IBM Plex Mono`), and zero client-side compiler bloat.

## 4. Production Roadmap
- **Phase 1 (MVP — Implemented):** Seeded USDC Prime ($48.2M) & ETH Yield ($19.6M) vaults, Black-Swan contagion simulator, 3-agent synthesizer, deterministic 422 guardrail blocking, Sentinel/Curator ABI batch compiler, EIP-712 proof hub, live `solc` & SHA-256 AuditChain.
- **Phase 2 (Live Indexing):** Real-time RPC/subgraph state ingestion for Morpho Blue, Euler v2, Pendle AMM liquidity depth, and Chainlink/RedStone heartbeat monitoring.
- **Phase 3 (Mainnet Execution):** Safe{Wallet} Transaction Service integration, hardware-key curator signing, Tenderly/Anvil fork simulation proofs, and automated distributor webhook reporting.
