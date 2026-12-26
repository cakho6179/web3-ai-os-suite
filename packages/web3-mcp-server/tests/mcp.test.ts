import { describe, expect, it } from "vitest";
import { signEip712Artifact } from "@hackathon/web3-core";
import { handleJsonRpcMessage, MCP_TOOLS } from "../src/server.js";

describe("@hackathon/web3-mcp-server", () => {
  it("handles initialize and lists all 6 Web3 × AI MCP tools", async () => {
    const init = await handleJsonRpcMessage({
      jsonrpc: "2.0",
      id: 1,
      method: "initialize",
    });
    expect((init?.result as { protocolVersion: string }).protocolVersion).toBe("2024-11-05");

    const list = await handleJsonRpcMessage({
      jsonrpc: "2.0",
      id: 2,
      method: "tools/list",
    });
    const tools = (list?.result as { tools: typeof MCP_TOOLS }).tools;
    expect(tools).toHaveLength(6);
  });

  it("executes real EVM policy allow/block, x402 escrow, solidity audit, invariant guard, contagion, and EIP-712 verify", async () => {
    const allowRes = await handleJsonRpcMessage({
      jsonrpc: "2.0",
      id: 3,
      method: "tools/call",
      params: { name: "aegismesh_evaluate_policy", arguments: { selector: "0xa9059cbb", amountUsdc: 50 } },
    });
    expect((allowRes?.result as { structuredContent: { decision: string } }).structuredContent.decision).toBe("ALLOW");

    const blockRes = await handleJsonRpcMessage({
      jsonrpc: "2.0",
      id: 4,
      method: "tools/call",
      params: { name: "aegismesh_evaluate_policy", arguments: { selector: "0x095ea7b3", amountUsdc: 50 } },
    });
    expect((blockRes?.result as { structuredContent: { decision: string } }).structuredContent.decision).toBe("BLOCK");

    const escrowRes = await handleJsonRpcMessage({
      jsonrpc: "2.0",
      id: 5,
      method: "tools/call",
      params: { name: "aegismesh_open_and_settle_x402_escrow", arguments: { amountMicroUsdc: 1000000, verified: false } },
    });
    expect((escrowRes?.result as { structuredContent: { outcome: string } }).structuredContent.outcome).toBe("REFUNDED");

    const auditRes = await handleJsonRpcMessage({
      jsonrpc: "2.0",
      id: 6,
      method: "tools/call",
      params: {
        name: "sentineltwin_compile_and_audit_solidity",
        arguments: {
          contractName: "Risky",
          source: `// SPDX-License-Identifier: MIT\npragma solidity ^0.8.28;\ncontract Risky { function bad(address t) external { require(tx.origin == msg.sender); (bool ok,) = t.call{value: 1}(""); require(ok); } }`,
        },
      },
    });
    const auditOut = (auditRes?.result as { structuredContent: { findings: string[]; compileErrors: string[] } }).structuredContent;
    expect(auditOut.compileErrors).toEqual([]);
    expect(auditOut.findings.length).toBeGreaterThanOrEqual(2);

    const guardRes = await handleJsonRpcMessage({
      jsonrpc: "2.0",
      id: 7,
      method: "tools/call",
      params: {
        name: "sentineltwin_test_invariant_guard",
        arguments: { tvlUsd: 10_000_000, outflowUsd: 4_000_000, enforcementMode: "HARD_REVERT" },
      },
    });
    expect((guardRes?.result as { structuredContent: { blocked: boolean } }).structuredContent.blocked).toBe(true);

    const simRes = await handleJsonRpcMessage({
      jsonrpc: "2.0",
      id: 8,
      method: "tools/call",
      params: { name: "curator_simulate_contagion", arguments: { collateralDepegPct: 25 } },
    });
    expect((simRes?.result as { structuredContent: { summary: { totalBadDebtUsd: number } } }).structuredContent.summary.totalBadDebtUsd).toBeGreaterThan(0);

    const envelope = await signEip712Artifact({
      accountKey: "curator",
      domainName: "CuratorOS",
      primaryType: "RiskProof",
      types: { RiskProof: [{ name: "vaultId", type: "string" }] },
      message: { vaultId: "v1" },
    });
    const verRes = await handleJsonRpcMessage({
      jsonrpc: "2.0",
      id: 9,
      method: "tools/call",
      params: { name: "curator_verify_eip712_proof", arguments: { envelope } },
    });
    expect((verRes?.result as { structuredContent: { valid: boolean } }).structuredContent.valid).toBe(true);
  });
});
