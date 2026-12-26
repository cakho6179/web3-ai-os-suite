# AI-Native & Web3 × AI Operating System Suite

Monorepo containing **six complete, full-stack, multi-module Operating Systems** (3 **Web3 × AI Composable OS** + 3 **Enterprise AI-Native OS**) plus a unified executive launcher portal (`:5100`), built on two shared TypeScript kernels:
- **`@hackathon/core`**: SHA-256 hash-chained `AuditChain`, atomic `JsonStore`, optional live/offline `AiAdapter`, uniform API envelopes.
- **`@hackathon/web3-core`**: `viem` EIP-712 signing/verification, deterministic `ERC-7579`/`ERC-7715` policy stack, `x402` header codec & exact micro-USDC split conservation, `ERC-4626` contagion simulator & guardrails, and **5 real `solc`-compiled Solidity `0.8.28` contracts** (isolated behind `@hackathon/web3-core/contracts` so browser bundles never touch `solc`).

---

## Web3 × AI Composable Suite (New)

| System | Domain | Web Port | API Port | Standards | Blueprint |
| :--- | :--- | :---: | :---: | :--- | :--- |
| **[AegisMesh OS](apps/aegismesh-os/README.md)** | AgentOps, ERC-7579 Policy Firewall & Conditional x402 Escrow | `5104` | `4104` | `MCP`, `x402`, `ERC-8004`, `ERC-7579`, `ERC-7715`, `EIP-712` | [STARTUP_BLUEPRINT.md](docs/aegismesh-os/STARTUP_BLUEPRINT.md) |
| **[SentinelTwin OS](apps/sentineltwin-os/README.md)** | Closed-Loop Digital Twin, AI Red-Team Swarm & Invariant Firewall | `5105` | `4105` | Digital Twin, Foundry PoC, Solidity `0.8.28`, Safe MultiSend, `EIP-712` | [STARTUP_BLUEPRINT.md](docs/sentineltwin-os/STARTUP_BLUEPRINT.md) |
| **[CuratorOS](apps/curator-os/README.md)** | Institutional ERC-4626 Vault Curator & Risk-Ops OS | `5106` | `4106` | `ERC-4626`, Morpho/Euler, Timelock/Sentinel, `EIP-712`, Solidity `0.8.28` | [STARTUP_BLUEPRINT.md](docs/curator-os/STARTUP_BLUEPRINT.md) |

## Enterprise AI-Native Suite

| System | Domain | Web Port | API Port | Aesthetic | Blueprint |
| :--- | :--- | :---: | :---: | :--- | :--- |
| **[CrewOS](apps/crew-os/README.md)** | Hybrid Human + AI Workforce OS | `5101` | `4101` | Swiss Executive Control Plane | [STARTUP_BLUEPRINT.md](docs/crew-os/STARTUP_BLUEPRINT.md) |
| **[ForgeOS](apps/forge-os/README.md)** | Hardware Manufacturing, Supply Chain & Trade/EU CBAM OS | `5102` | `4102` | Industrial Blueprint Utilitarian | [STARTUP_BLUEPRINT.md](docs/forge-os/STARTUP_BLUEPRINT.md) |
| **[IntentOS](apps/intent-os/README.md)** | Agent-First Software Engineering OS | `5103` | `4103` | Precision Dark Telemetry Studio | [STARTUP_BLUEPRINT.md](docs/intent-os/STARTUP_BLUEPRINT.md) |

## Unified Portal

- **Portal (`:5100`)**: Tabbed executive launcher switching between **Web3 × AI Composable Suite** and **Enterprise AI-Native Suite**, pinging all 6 live APIs (`:4101–4106`).

---

## Shared Solidity `0.8.28` Contracts (`packages/web3-core/contracts/`)

1. `ERC7579PolicyGuard.sol` — deterministic off-LLM session policy guard (per-tx/daily caps, target+selector allowlist, slippage/drawdown breakers, instant revoke).
2. `X402ConditionalEscrow.sol` — conditional HTTP x402 escrow with verifier-gated multi-hop USDC split payout or 100% refund.
3. `ERC8004AgentRegistry.sol` — trustless agent identity, Know-Your-Agent (KYA) binding, reputation ledger & proof anchoring.
4. `InvariantCircuitBreakerHook.sol` — runtime firewall enforcing synthesized invariants (`SHADOW` / `RATE_LIMIT` / `HARD_REVERT`).
5. `GuardedERC4626Vault.sol` — role-separated ERC-4626 curated vault (`Owner` / `Curator` / `Allocator` / `Sentinel`), Timelock caps, emergency revoke, and risk proof anchoring.

---

## Quick Start

```bash
pnpm install
pnpm typecheck
pnpm test
pnpm build
```

Launch Portal and any OS pair:

```bash
# Unified Portal (:5100)
pnpm dev:portal

# Web3 × AI Composable Suite
pnpm dev:aegis:api      # :4104
pnpm dev:aegis:web      # :5104

pnpm dev:sentinel:api   # :4105
pnpm dev:sentinel:web   # :5105

pnpm dev:curator:api    # :4106
pnpm dev:curator:web    # :5106

# Enterprise AI-Native Suite
pnpm dev:crew:api       # :4101
pnpm dev:crew:web       # :5101

pnpm dev:forge:api      # :4102
pnpm dev:forge:web      # :5102

pnpm dev:intent:api     # :4103
pnpm dev:intent:web     # :5103
```

---

## Monorepo Layout

```text
├── packages/
│   ├── core/                 # @hackathon/core — AuditChain, JsonStore, AiAdapter, API envelopes
│   └── web3-core/            # @hackathon/web3-core — viem, EIP-712, ERC-7579, x402, ERC-4626 + 5 .sol contracts
├── apps/
│   ├── portal/               # Unified launcher (:5100)
│   ├── aegismesh-os/         # Web3 × AI AgentOps & x402 Escrow OS (:5104 / :4104)
│   ├── sentineltwin-os/      # Closed-Loop Digital Twin & Red-Team OS (:5105 / :4105)
│   ├── curator-os/           # Institutional ERC-4626 Vault Curator OS (:5106 / :4106)
│   ├── crew-os/              # Hybrid Workforce OS (:5101 / :4101)
│   ├── forge-os/             # Manufacturing & Trade Compliance OS (:5102 / :4102)
│   └── intent-os/            # Agent-First Engineering OS (:5103 / :4103)
└── docs/
    ├── aegismesh-os/STARTUP_BLUEPRINT.md
    ├── sentineltwin-os/STARTUP_BLUEPRINT.md
    ├── curator-os/STARTUP_BLUEPRINT.md
    ├── crew-os/STARTUP_BLUEPRINT.md
    ├── forge-os/STARTUP_BLUEPRINT.md
    ├── intent-os/STARTUP_BLUEPRINT.md
    └── REVIEW_REPORT.md
```

---

## License & Notes

All six systems operate 100% deterministically offline with rich seeded datasets and pure TypeScript + Hono + Zod + React 19 + Vite 6 + `viem` + `solc` (zero native C++ build dependencies).
