# `@hackathon/web3-mcp-server`

Model Context Protocol (MCP) JSON-RPC 2.0 stdio server exposing **6 real Web3 × AI tools** backed by `@hackathon/web3-core` and an embedded EthereumJS Cancun EVM.

## Run

```bash
pnpm mcp:server
```

## Tools

1. `aegismesh_evaluate_policy` — Real EVM `ERC7579PolicyGuard.validateExecution`.
2. `aegismesh_open_and_settle_x402_escrow` — Real EVM `X402ConditionalEscrow` open/release/refund.
3. `sentineltwin_compile_and_audit_solidity` — Live `solc` compile + vulnerability pattern scan.
4. `sentineltwin_test_invariant_guard` — Real EVM `InvariantCircuitBreakerHook.checkAndGuard`.
5. `curator_simulate_contagion` — ERC-4626 multi-market contagion & guardrail check.
6. `curator_verify_eip712_proof` — Cryptographic `viem` EIP-712 signature verification.
