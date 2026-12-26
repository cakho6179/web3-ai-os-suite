# System Architecture — Web3 × AI Composable OS Suite

This document describes the internal architecture of the monorepo, package isolation boundaries, Cross-OS verification flows, Solidity `^0.8.28` smart contract specifications (verified from `solc` output and `deployments/local-evm.json`), and persistence/integrity primitives.

---

## 1. High-Level Component Topology

The monorepo (`pnpm-workspace.yaml`) coordinates **11 workspace projects**:

- **3 shared packages:** `@hackathon/core`, `@hackathon/web3-core`, `@hackathon/web3-mcp-server`
- **3 production Web3 × AI Operating Systems:** `aegismesh-os` (`:5104/:4104`), `sentineltwin-os` (`:5105/:4105`), `curator-os` (`:5106/:4106`)
- **3 Enterprise AI-Native Operating Systems:** `crew-os` (`:5101/:4101`), `forge-os` (`:5102/:4102`), `intent-os` (`:5103/:4103`)
- **1 Unified Launcher:** `portal` (`:5100`)

```mermaid
flowchart LR
  subgraph Browser["Browser / Client Bundles (Zero Node-Only Imports)"]
    UI["React 19 + Vite UIs<br/>Portal (:5100) · Aegis (:5104) · Sentinel (:5105) · Curator (:5106)"]
    Wallet["EIP-1193 Provider<br/>(MetaMask / Rabby / Coinbase Wallet)"]
  end

  subgraph SharedClient["Browser-Safe Entrypoint"]
    W3Root["@hackathon/web3-core (.)<br/>types · crypto · erc7579 · x402 · erc4626 · rpc · wallet"]
  end

  subgraph NodeApis["Hono Node 22 API Servers (:4104 / :4105 / :4106)"]
    MW["@hackathon/web3-core/http<br/>CORS · Security Headers · timingSafeEqual API_KEY · Rate Limit · SSE · OpenAPI 3.1"]
    CorePkg["@hackathon/core<br/>AuditChain (SHA-256) · JsonStore · AiAdapter"]
    SolcMod["@hackathon/web3-core/contracts<br/>solc compiler + ABI/selector extraction"]
    EvmMod["@hackathon/web3-core/evm<br/>LocalEvmRuntime (@ethereumjs/vm@10.2.0 Cancun)"]
  end

  UI --> W3Root
  UI --> Wallet
  UI -->|REST + SSE /api/events| MW
  MW --> CorePkg
  MW --> SolcMod
  MW --> EvmMod
  EvmMod --> SolcMod
```

---

## 2. Cross-OS Verification & Execution Sequence

`CuratorOS` orchestrates live HTTP verification across both sibling Operating Systems before executing or anchoring an ERC-4626 vault rebalance on the embedded Cancun EVM:

```mermaid
sequenceDiagram
  autonumber
  actor Operator as Curator / Operator UI (:5106)
  participant Curator as CuratorOS API (:4106)
  participant Sentinel as SentinelTwin OS API (:4105)
  participant Aegis as AegisMesh OS API (:4104)
  participant EVM as EthereumJS Cancun EVM

  Operator->>Curator: POST /api/proposals/{id}/cross-verify
  par Parallel Cross-OS Pre-Flight
    Curator->>Sentinel: POST /api/cross-os/verify-tx<br/>{originOs, target, tvlUsd, outflowUsd, oracleDeviationBps, postCollateralRatioBps}
    Sentinel->>EVM: InvariantCircuitBreakerHook.checkAndGuard(...)
    EVM-->>Sentinel: SUCCESS / REVERTED (InvariantViolated)
    Sentinel-->>Curator: {safe, blocked, hookAddress, evmReceipt}
  and
    Curator->>Aegis: POST /api/cross-os/authorize<br/>{originOs, target, selector, amountUsdc, slippageBps, currentDrawdownBps}
    Aegis->>Aegis: evaluatePolicyStack(policy, req) [off-LLM]
    Aegis->>EVM: ERC7579PolicyGuard.validateExecution(...)
    EVM-->>Aegis: SUCCESS / REVERTED (SelectorNotAllowed / SessionRevoked / ...)
    Aegis-->>Curator: {authorized, decision, policyHash, evmReceipt}
  end
  Curator->>Curator: Persist crossOsVerification + append AuditChain + emit SSE proposal.cross_verified
  Curator-->>Operator: Cross-OS report (overallApproved, sentinelCheck, aegisCheck)

  Operator->>Curator: POST /api/proposals/{id}/execute
  alt SENTINEL_FAST_PATH
    Curator->>EVM: GuardedERC4626Vault.revokeCapEmergency(marketId)
    Curator->>EVM: GuardedERC4626Vault.anchorRiskProof(payloadHash, scenarioHash, badDebtAfter)
    Curator->>EVM: read anchoredProofs(payloadHash) == scenarioHash
  else CURATOR_TIMELOCK_PATH
    Curator->>EVM: GuardedERC4626Vault.submitCap(marketId, newCap)
    Operator->>Curator: POST /api/timelocks/{id}/accept {advanceEvmClock: false}
    Curator->>EVM: GuardedERC4626Vault.acceptCap(marketId)
    EVM-->>Curator: REVERT TimelockNotElapsed → HTTP 409
    Operator->>Curator: POST /api/timelocks/{id}/accept {advanceEvmClock: true}
    Curator->>EVM: advanceTime(timelockSeconds) → acceptCap(marketId) → SUCCESS
  end
  Curator-->>Operator: EvmTxReceipt[] + EIP-712 ProofCard + updated state
```

> **Graceful Degradation:** When `SENTINEL_URL` or `AEGIS_URL` is unreachable, `CuratorOS` records `reachable: false` in `crossOsVerification` and logs `OFFLINE` in the audit trail instead of crashing.

---

## 3. Dual-Export Package Boundary (`@hackathon/web3-core`)

`packages/web3-core/package.json` enforces a strict four-entrypoint export map separating browser-safe pure TypeScript/viem utilities from Node-only native/server modules:

| Entrypoint | Source File | Runtime | Contains |
| :--- | :--- | :---: | :--- |
| `@hackathon/web3-core` | `src/index.ts` | **Browser + Node** | `types.ts`, `crypto.ts`, `erc7579.ts`, `x402.ts`, `erc4626.ts`, `rpc.ts`, `wallet.ts` |
| `@hackathon/web3-core/contracts` | `src/contracts/index.ts` | **Node-only** | `node:fs` contract loader, `solc` compiler (`compileContractByName`, `compileAllContracts`, `compileCustomSolidity`), ABI/selector extraction |
| `@hackathon/web3-core/evm` | `src/evm/index.ts` | **Node-only** | `LocalEvmRuntime` wrapping `@ethereumjs/vm@10.2.0` (`Hardfork.Cancun`), `advanceTime()`, contract deployment, ABI call execution, revert & event log decoding |
| `@hackathon/web3-core/http` | `src/http/index.ts` | **Node-only** | `LiveEventBus`, `applyProductionMiddleware` (`CORS`, headers, `timingSafeEqual` `API_KEY`, rate limit), `mountSseEndpoint`, `buildOpenApiSpec`, `mountStaticFrontend` |

GitHub Actions CI (`.github/workflows/ci.yml`) fails the build if any client/component/portal file imports `@hackathon/web3-core/{contracts,evm,http}`, `solc`, or `@ethereumjs/*`.

---

## 4. Solidity `^0.8.28` Contract Specifications

All 5 contracts live in `packages/web3-core/contracts/*.sol`, specify `pragma solidity ^0.8.28;`, and are compiled on demand by `solc` (`^0.8.28` in `package.json`; resolved compiler observed during verification: `0.8.39+commit.ce47f2c8.Emscripten.clang`, optimizer enabled `runs=200`, `evmVersion: "paris"`).

Deployment metrics below come directly from `deployments/local-evm.json` (`mode: "embedded-ethereumjs-cancun-evm"`, deployer `0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266`, initial block `21,500,000`).

### 4.1 `ERC7579PolicyGuard`

- **Address (`local-evm.json`):** `0x5FbDB2315678afecb367f032d93F642f64180aa3`
- **Bytecode:** `2,794` bytes | **Deploy Gas:** `553,187` | **Block:** `21500001`
- **Purpose:** Deterministic off-LLM ERC-7579 / ERC-7715 session policy guard enforcing target+selector allowlists, per-tx cap, rolling 24h (`DAY_SECONDS = 86400`) velocity cap, max slippage bps, max drawdown bps, expiry, and instant revocation.
- **Custom Errors:** `UnauthorizedPrincipal`, `SessionRevoked`, `SessionExpired`, `PerTxLimitExceeded`, `DailyVelocityExceeded`, `SelectorNotAllowed`, `SlippageTooHigh`, `DrawdownCircuitTripped`, `InvalidPolicyParams`
- **Events:** `SessionPolicyInstalled`, `TargetSelectorAllowed`, `SessionKeyRevoked`, `ExecutionValidated`

| Function Signature | Selector |
| :--- | :---: |
| `DAY_SECONDS()` | `0x58e6d53c` |
| `allowTargetSelector(address,address,bytes4,bool)` | `0x4053ee1b` |
| `allowedTargetSelector(address,address,bytes4)` | `0x6ff8e3b5` |
| `installSessionPolicy(address,uint256,uint256,uint64,uint16,uint16)` | `0x3b371821` |
| `revokeSessionKey(address)` | `0x84f4fc6a` |
| `sessions(address)` | `0x431a1b97` |
| `validateExecution(address,address,bytes4,uint256,uint16,uint16)` | `0x851716ec` |

### 4.2 `X402ConditionalEscrow`

- **Address (`local-evm.json`):** `0xe7f1725E7734CE288F8367e1Bb143E90bb3F0512`
- **Bytecode:** `3,414` bytes | **Deploy Gas:** `677,308` | **Block:** `21500002`
- **Purpose:** Conditional escrow binding HTTP `x402-v2-conditional` payments to deliverable verification (`TOTAL_BPS = 10000`). Releases multi-hop splits on proof or refunds 100% on failure.
- **Custom Errors:** `EscrowAlreadyExists`, `EscrowNotLocked`, `UnauthorizedVerifier`, `UnauthorizedPayer`, `InvalidAmount`, `InvalidDeadline`, `InvalidSplits`, `InsufficientBalance`
- **Events:** `EscrowOpened`, `EscrowReleased`, `SplitDistributed`, `EscrowRefunded`, `DisputeRaised`

| Function Signature | Selector |
| :--- | :---: |
| `TOTAL_BPS()` | `0xd3cd52bc` |
| `depositMockUsdc(address,uint256)` | `0x32e95bff` |
| `openEscrow(bytes32,bytes32,bytes32,uint256,uint64,address)` | `0x0905fd23` |
| `orders(bytes32)` | `0x9c3f1e90` |
| `raiseDispute(bytes32)` | `0xe14f5b7d` |
| `refundOnVerificationFailure(bytes32,bytes32)` | `0xc7880ef8` |
| `releaseWithSplit(bytes32,bytes32,(address,uint16)[])` | `0xd328b107` |
| `usdcBalance(address)` | `0x10684667` |

### 4.3 `ERC8004AgentRegistry`

- **Address (`local-evm.json`):** `0x9fE46736679d2D9a65F0992F2272dE9f3c7fa6e0`
- **Bytecode:** `3,112` bytes | **Deploy Gas:** `637,957` | **Block:** `21500003`
- **Purpose:** Know-Your-Agent (KYA) identity, operator/principal binding, replay-protected (`consumedReceipts`) feedback reputation starting at `1000`, and validation proof anchoring.
- **Custom Errors:** `AgentNotFound`, `InvalidOperator`, `InvalidPrincipal`, `FeedbackAlreadyRecorded`
- **Events:** `AgentRegistered`, `VerifiedFeedbackRecorded`, `ValidationProofAnchored`

| Function Signature | Selector |
| :--- | :---: |
| `agents(uint256)` | `0x513856c8` |
| `anchorValidationProof(uint256,bytes32,bytes32)` | `0x7f1e08a0` |
| `consumedReceipts(bytes32)` | `0xe0e27fa7` |
| `getReputation(uint256)` | `0x89370d8b` |
| `nextAgentId()` | `0x30efc498` |
| `recordVerifiedFeedback(uint256,bytes32,int16,bool)` | `0xd01d661a` |
| `registerAgent(address,address,string,bytes32)` | `0x9a8e685d` |
| `taskProofs(uint256,bytes32)` | `0x77f3d8c7` |

### 4.4 `InvariantCircuitBreakerHook`

- **Address (`local-evm.json`):** `0xCf7Ed3AccA5a467e9e704C703E8D87F634fB0Fc9`
- **Bytecode:** `3,413` bytes | **Deploy Gas:** `681,514` | **Block:** `21500004`
- **Constructor (default):** `[SANDBOX_ACCOUNTS.guardian]`
- **Purpose:** Runtime circuit-breaker hook with 3 enforcement modes (`MODE_SHADOW = 0`, `MODE_RATE_LIMIT = 1`, `MODE_HARD_REVERT = 2`). Default thresholds: `maxBlockOutflowBps = 500`, `maxOracleDeviationBps = 150`, `minCollateralRatioBps = 11500`.
- **Custom Errors:** `UnauthorizedGuardian`, `InvalidEnforcementMode`, `ProtocolPaused`, `InvariantViolated(bytes32)`
- **Events:** `InvariantsConfigured`, `InvariantRuleRegistered`, `GuardWarning`, `EmergencyPaused`, `Unpaused`

| Function Signature | Selector |
| :--- | :---: |
| `BPS()` | `0x249d39e9` |
| `MODE_SHADOW()` | `0x0601d1fc` |
| `MODE_RATE_LIMIT()` | `0x5d8b0607` |
| `MODE_HARD_REVERT()` | `0xe7c8fd09` |
| `RULE_MAX_OUTFLOW()` | `0x8264dab1` |
| `RULE_ORACLE_DEVIATION()` | `0x35e0b9da` |
| `RULE_COLLATERAL_RATIO()` | `0xa5b5f630` |
| `checkAndGuard(uint256,uint256,uint16,uint16)` | `0xd2d990e6` |
| `config()` | `0x79502c55` |
| `configureInvariants(uint16,uint16,uint16,uint8)` | `0x631651b4` |
| `emergencyPause(bytes32)` | `0x68fd6a9c` |
| `guardian()` | `0x452a9320` |
| `registerInvariantRule(bytes32,string,uint256)` | `0x5ee8efaf` |
| `rules(bytes32)` | `0x216b8577` |
| `unpause()` | `0x3f4ba83a` |

### 4.5 `GuardedERC4626Vault`

- **Address (`local-evm.json`):** `0xDc64a140Aa3E981100a9becA4E685f962f0cF6C9`
- **Bytecode:** `2,938` bytes | **Deploy Gas:** `602,913` | **Block:** `21500005`
- **Constructor (default):** `[principal, curator, curator, sentinel, 86400n, 1500]` (`timelockSeconds = 86400`, `minInstantLiquidityBps = 1500`)
- **Purpose:** Role-separated (`owner`, `curator`, `allocator`, `sentinel`) ERC-4626 curated vault enforcing timelocked `submitCap`/`acceptCap`, emergency `revokeCapEmergency`, minimum instant liquidity floors, and `anchorRiskProof` hashes.
- **Custom Errors:** `UnauthorizedRole`, `TimelockNotElapsed`, `NoPendingCap`, `SupplyCapExceeded`, `InsufficientAllocation`, `MinLiquidityFloorBreached`, `InvalidAmount`
- **Events:** `CapSubmitted`, `CapAccepted`, `EmergencyCapRevoked`, `Reallocated`, `RiskProofAnchored`

| Function Signature | Selector |
| :--- | :---: |
| `BPS()` | `0x249d39e9` |
| `acceptCap(bytes32)` | `0x2c24448a` |
| `allocator()` | `0xaa5dcecc` |
| `anchorRiskProof(bytes32,bytes32,uint256)` | `0x3b927baa` |
| `anchoredProofs(bytes32)` | `0x753ef909` |
| `convertToAssets(uint256)` | `0x07a2d13a` |
| `convertToShares(uint256)` | `0xc6e6f592` |
| `curator()` | `0xe66f53b7` |
| `idleLiquidity()` | `0x92f6b31c` |
| `markets(bytes32)` | `0x7564912b` |
| `minInstantLiquidityBps()` | `0x34465902` |
| `owner()` | `0x8da5cb5b` |
| `reallocate(bytes32,bytes32,uint256)` | `0xdbad3286` |
| `revokeCapEmergency(bytes32)` | `0xc7b5bc80` |
| `sentinel()` | `0xf58c251c` |
| `submitCap(bytes32,uint256)` | `0x9228a370` |
| `timelockSeconds()` | `0x65a1f3c3` |
| `totalAssetsManaged()` | `0x613c822b` |
| `totalSharesSupply()` | `0xd50619cc` |

---

## 5. Embedded EVM Runtime (`LocalEvmRuntime`)

`packages/web3-core/src/evm/index.ts` wraps `@ethereumjs/vm@10.2.0` (`Chain: Mainnet`, `Hardfork.Cancun`):

- Initializes at block `21,500,000` with `gasLimit: 30_000_000n` and `baseFeePerGas: 1_000_000_000n`.
- Pre-funds all 8 `SANDBOX_ACCOUNTS` (`principal`, `curator`, `sentinel`, `verifier`, `guardian`, `agentAlpha`, `agentBeta`, `agentGamma`) with `100 ETH` each.
- Supports `advanceTime(seconds)` (advances `blockTimestamp` and increments `blockNumber` by 1) so `GuardedERC4626Vault.acceptCap` deterministically demonstrates both `409 TimelockNotElapsed` and matured acceptance.
- Decodes custom Solidity errors via `viem.decodeErrorResult` and emits structured `EvmDecodedEvent[]` logs via `viem.decodeEventLog`.
- Note: `staticCall: false` increments `txCount`, `blockNumber`, and `totalGasUsed`; `readContract()` executes with `isStatic: true`.
- Transaction hashes are deterministic `keccak256` hashes over call metadata (`makeFakeTxHash`) for local replay/correlation.

---

## 6. Persistence & Tamper-Evident Audit Design (`@hackathon/core`)

### 6.1 `AuditChain` (`packages/core/src/audit.ts`)

- Implements a singly-linked SHA-256 hash chain starting from `GENESIS_HASH = "0".repeat(64)`.
- Every entry hashes a **sorted-key canonical JSON representation** of `{ index, id, timestamp, actor, action, target, severity, outcome, summary, metadata, prevHash }`.
- `metadata` is JSON-normalized (`JSON.parse(JSON.stringify(...))`) before hashing so in-memory hashes match post-disk reloads identically (stripping `undefined` keys, serializing `Date`, turning `NaN`/`Infinity` into `null`).
- `AuditChain.verify()` validates contiguous indices, `prevHash` links, and recomputed SHA-256 hashes, reporting `brokenAtIndex` and `reason` on any tampering.
- `exportBundle()` returns `{ system, exportedAt, verification, entries }` for external verification.
- `list(limit)` guards `limit <= 0` returning `[]` (avoiding `Array.prototype.slice(-0)` returning all entries).

### 6.2 `JsonStore<T>` (`packages/core/src/store.ts`)

- Provides synchronous, cloned (`structuredClone`) transactional state access with `:memory:` mode for fast isolated Vitest runs.
- **Atomic writes:** serializes state to a PID/UUID-scoped temp file (`.tmp-${process.pid}-${randomUUID()}.json`) in the target directory and atomically swaps via `renameSync`.
- On write failure, unlinks the temp file in `catch` before rethrowing; on corrupted JSON at load time, throws a contextual error naming the file path.
- In production (`docker-compose.yml`), each Web3 × AI service mounts a dedicated Docker volume (`/app/apps/<service>/.data`).
