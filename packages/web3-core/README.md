# `@hackathon/web3-core`

Shared Web3 × AI protocol kernel for the **Web3 × AI Composable Operating System Suite**. Uses a strict **4-entrypoint export map** so browser apps never bundle `solc`, `@ethereumjs/*`, or Node filesystem/HTTP modules.

## Entrypoints

| Import Path | Runtime | Purpose |
| :--- | :---: | :--- |
| `@hackathon/web3-core` | Browser + Node | Types, EIP-712 signing/verification, ERC-7579/7715 policy evaluator, x402 headers & integer splits, ERC-4626 contagion simulator, live `viem` RPC/opcode inspector, EIP-1193 wallet helpers |
| `@hackathon/web3-core/contracts` | Node-only | Load & compile the 5 Solidity `^0.8.28` contracts (or arbitrary custom Solidity) with `solc` (`optimizer: enabled, runs: 200`, `evmVersion: "paris"`) |
| `@hackathon/web3-core/evm` | Node-only | `LocalEvmRuntime` wrapping `@ethereumjs/vm@10.2.0` (Cancun hardfork) with `advanceTime()`, ABI execution, revert decoding & event decoding |
| `@hackathon/web3-core/http` | Node-only | Production Hono middleware (`CORS`, security headers, `timingSafeEqual` `API_KEY`, rate limit), `LiveEventBus` SSE endpoint, OpenAPI `3.1.0` builder, traversal-safe static frontend server |

---

## 1. Root Entrypoint — `@hackathon/web3-core` (Browser + Node)

### Deterministic ERC-7579 / ERC-7715 Policy Firewall
```ts
import { evaluatePolicyStack, SANDBOX_ACCOUNTS } from "@hackathon/web3-core";

const result = evaluatePolicyStack(
  {
    id: "pol-1",
    name: "Treasury Guard",
    principal: SANDBOX_ACCOUNTS.principal,
    sessionKey: SANDBOX_ACCOUNTS.agentAlpha,
    active: true,
    expiresAt: new Date(Date.now() + 86_400_000).toISOString(),
    maxPerTxUsdc: 500,
    maxDailyUsdc: 2000,
    spentTodayUsdc: 0,
    maxSlippageBps: 75,
    maxDrawdownBps: 400,
    humanApprovalThresholdUsdc: 400,
    allowedTargets: ["0x1111111111111111111111111111111111111111"],
    allowedSelectors: ["0xa9059cbb"],
  },
  {
    target: "0x1111111111111111111111111111111111111111",
    selector: "0x095ea7b3", // approve() -> blocked off-LLM
    amountUsdc: 1000,
    slippageBps: 15,
    currentDrawdownBps: 20,
  }
);
// result.decision === "BLOCK", result.violatedRules includes "SELECTOR_NOT_ALLOWED" & "PER_TX_LIMIT_EXCEEDED"
```

### x402 Conditional Headers & Exact Integer Splits
```ts
import {
  buildX402Header,
  parseX402Header,
  computeExactSplitPayouts,
  SANDBOX_ACCOUNTS,
} from "@hackathon/web3-core";

const payouts = computeExactSplitPayouts(1_000_001, [
  { agentId: "alpha", recipient: SANDBOX_ACCOUNTS.agentAlpha, bps: 5500, role: "Research" },
  { agentId: "beta", recipient: SANDBOX_ACCOUNTS.agentBeta, bps: 4500, role: "Verifier" },
]);
// Guaranteed: payouts.reduce((s, p) => s + p.amountMicroUsdc, 0) === 1_000_001
```

### EIP-712 Signing & Verification (`SANDBOX_ONLY` keys)
```ts
import { signEip712Artifact, verifyEip712Artifact } from "@hackathon/web3-core";

const env = await signEip712Artifact({
  accountKey: "curator",
  domainName: "CuratorOS",
  primaryType: "RiskProof",
  types: { RiskProof: [{ name: "proofId", type: "string" }] },
  message: { proofId: "proof-001" },
});
const isValid = await verifyEip712Artifact(env); // true
```

### ERC-4626 Contagion Simulator & Guardrails
```ts
import { simulateMarketContagion, validateVaultGuardrails } from "@hackathon/web3-core";

const sim = simulateMarketContagion(markets, idleLiquidityUsd, totalShares, {
  collateralDepegPct: 25,
  ethCrashPct: 20,
  dexLiquidityDropPct: 65,
  oracleFreeze: true,
  whaleRedemptionPct: 25,
});

const check = validateVaultGuardrails(markets, idleLiquidityUsd, sim.badDebtBps, {
  maxSingleCollateralPct: 30,
  minInstantLiquidityPct: 15,
  maxProjectedBadDebtBps: 25,
});
```

### Live RPC Telemetry & EIP-1193 Browser Wallet
```ts
import {
  fetchLiveNetworkSnapshot,
  inspectLiveContractAddress,
  connectInjectedWallet,
  switchToBaseSepolia,
  signTypedDataWithWallet,
} from "@hackathon/web3-core";

const net = await fetchLiveNetworkSnapshot(); // falls back to mode: "embedded-evm-local"
const report = await inspectLiveContractAddress("0x..."); // eth_getCode + opcode scan (PUSH-safe)
const wallet = await connectInjectedWallet(); // browser MetaMask/Rabby/Coinbase Wallet
```

---

## 2. Contracts Entrypoint — `@hackathon/web3-core/contracts` (Node-only)

Compiles the 5 contracts in `packages/web3-core/contracts/*.sol` (`ERC7579PolicyGuard`, `X402ConditionalEscrow`, `ERC8004AgentRegistry`, `InvariantCircuitBreakerHook`, `GuardedERC4626Vault`) or arbitrary Solidity strings:

```ts
import {
  CONTRACT_NAMES,
  compileContractByName,
  compileAllContracts,
  compileCustomSolidity,
} from "@hackathon/web3-core/contracts";

const artifact = compileContractByName("ERC7579PolicyGuard");
console.log(artifact.compilerVersion, artifact.bytecodeSizeBytes, artifact.selectors);

const custom = compileCustomSolidity(
  "Demo",
  "// SPDX-License-Identifier: MIT\npragma solidity ^0.8.28;\ncontract Demo { uint256 public x = 1; }"
);
```

---

## 3. EVM Entrypoint — `@hackathon/web3-core/evm` (Node-only)

Runs compiled contracts on an in-process `@ethereumjs/vm@10.2.0` Cancun instance starting at block `21,500,000` with all 8 `SANDBOX_ACCOUNTS` pre-funded to `100 ETH`:

```ts
import { SANDBOX_ACCOUNTS } from "@hackathon/web3-core";
import { LocalEvmRuntime } from "@hackathon/web3-core/evm";

const evm = await LocalEvmRuntime.create({ initialTimestamp: 1_800_000_000 });
const dep = await evm.deployContract({
  contractName: "GuardedERC4626Vault",
  deployerRole: "principal",
  constructorArgs: [
    SANDBOX_ACCOUNTS.principal,
    SANDBOX_ACCOUNTS.curator,
    SANDBOX_ACCOUNTS.curator,
    SANDBOX_ACCOUNTS.sentinel,
    86400n,
    1500,
  ],
});

evm.advanceTime(86400); // Advance blockTimestamp + 1 block
const status = evm.getStatus(); // { engine: "@ethereumjs/vm", hardfork: "cancun", blockNumber, txCount, ... }
```

---

## 4. HTTP Entrypoint — `@hackathon/web3-core/http` (Node-only)

Standard production middleware, SSE streaming, OpenAPI `3.1.0` generator, and traversal-safe static frontend server for Hono APIs:

```ts
import { Hono } from "hono";
import {
  LiveEventBus,
  applyProductionMiddleware,
  mountSseEndpoint,
  buildOpenApiSpec,
  mountStaticFrontend,
} from "@hackathon/web3-core/http";

const app = new Hono();
const bus = new LiveEventBus("my-os");

applyProductionMiddleware(app, { serviceName: "my-os", version: "2.0.0" });
mountSseEndpoint(app, "/api/events", bus);
app.get("/api/openapi.json", (c) =>
  c.json(buildOpenApiSpec({ title: "My OS", version: "2.0.0", description: "...", serverUrl: "http://127.0.0.1:4104", endpoints: [] }))
);
mountStaticFrontend(app, "./dist");
```

---

## Verification

```bash
pnpm --filter @hackathon/web3-core typecheck
pnpm --filter @hackathon/web3-core test    # 13 tests
```
