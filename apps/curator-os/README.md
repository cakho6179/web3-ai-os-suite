# CuratorOS (`@hackathon/curator-os`)

Institutional **Composable ERC-4626 Vault Curator**, **Contagion Stress Simulator**, **Role/Timelock Compiler**, and **Verifiable LP Risk-Ops OS**.

- **Web Terminal:** `http://localhost:5106`
- **API Server:** `http://127.0.0.1:4106`

## Key Capabilities

1. **Vault Allocation Canvas** — Multi-protocol `ERC-4626` accounting across Morpho Blue (Ethereum & Base), Euler v2, Pendle `PT-USDe`, and RWA `USTB` T-Bill markets with distributor fee-split attribution.
2. **Contagion & Stress Simulator** — Composable shock vectors (`collateralDepegPct`, `ethCrashPct`, `dexLiquidityDropPct`, `oracleFreeze`, `whaleRedemptionPct`) and 1-click **Black-Swan (-25% Depeg + -65% Liquidity)** preset exposing bad-debt and withdrawal-queue freeze risks.
3. **Multi-Agent Risk & Rebalance Synthesizer** — `Liquidity Depth Agent`, `Governance & Depeg Sentinel`, and `Yield-Risk Allocator` synthesize concrete cap-cut & reallocation proposals checked by deterministic institutional guardrails (`422 BLOCKED` on unsafe 55% concentration).
4. **Role & Timelock Compiler** — Enforces separation between instant `SENTINEL_FAST_PATH` (`revokeCapEmergency` + `reallocate` + `anchorRiskProof`) and delayed `CURATOR_TIMELOCK_PATH` (`submitCap` / `acceptCap`) with live ABI-encoded Safe calldata.
5. **LP Transparency Hub** — Issues and cryptographically re-verifies real **EIP-712** LP Explainable Risk Proof Cards via `viem`.
6. **Guardrails, Solidity & Audit** — Editable guardrail thresholds, live `solc`-compiled `GuardedERC4626Vault.sol` and `ERC7579PolicyGuard.sol` artifacts, and tamper-evident SHA-256 `AuditChain` ledger with JSON export.

## Commands

```bash
pnpm --filter @hackathon/curator-os dev:api
pnpm --filter @hackathon/curator-os dev:web
pnpm --filter @hackathon/curator-os typecheck
pnpm --filter @hackathon/curator-os test
pnpm --filter @hackathon/curator-os build
```
