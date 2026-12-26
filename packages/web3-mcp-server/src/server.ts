import { keccak256, toHex } from "viem";
import {
  SANDBOX_ACCOUNTS,
  simulateMarketContagion,
  validateVaultGuardrails,
  verifyEip712Artifact,
  type Eip712SignatureEnvelope,
  type VaultMarketInput,
} from "@hackathon/web3-core";
import { compileCustomSolidity } from "@hackathon/web3-core/contracts";
import { LocalEvmRuntime } from "@hackathon/web3-core/evm";

export interface McpToolDefinition {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
}

export interface JsonRpcRequest {
  jsonrpc: "2.0";
  id?: string | number | null;
  method: string;
  params?: Record<string, unknown>;
}

export interface JsonRpcResponse {
  jsonrpc: "2.0";
  id: string | number | null;
  result?: unknown;
  error?: { code: number; message: string };
}

export const MCP_TOOLS: McpToolDefinition[] = [
  {
    name: "aegismesh_evaluate_policy",
    description:
      "Evaluate an agent transaction against a real Solidity ERC7579PolicyGuard deployed on the embedded EthereumJS Cancun EVM.",
    inputSchema: {
      type: "object",
      properties: {
        target: { type: "string", description: "Target contract address (0x...)" },
        selector: { type: "string", description: "4-byte function selector (e.g. 0xa9059cbb or 0x095ea7b3)" },
        amountUsdc: { type: "number", description: "USDC amount to spend" },
        slippageBps: { type: "number", description: "Expected slippage in basis points" },
        currentDrawdownBps: { type: "number", description: "Current strategy drawdown in bps" },
      },
      required: ["selector", "amountUsdc"],
    },
  },
  {
    name: "aegismesh_open_and_settle_x402_escrow",
    description:
      "Open a conditional x402 USDC escrow inside the embedded EVM and either release with exact multi-hop split payouts or refund on verification failure.",
    inputSchema: {
      type: "object",
      properties: {
        amountMicroUsdc: { type: "number", description: "Positive integer micro-USDC (1 USDC = 1000000)" },
        verified: { type: "boolean", description: "Whether deliverable passed verifier check" },
      },
      required: ["amountMicroUsdc", "verified"],
    },
  },
  {
    name: "sentineltwin_compile_and_audit_solidity",
    description:
      "Compile arbitrary Solidity 0.8.28 code with solc and scan source/bytecode patterns for real smart contract vulnerabilities.",
    inputSchema: {
      type: "object",
      properties: {
        contractName: { type: "string" },
        source: { type: "string" },
      },
      required: ["contractName", "source"],
    },
  },
  {
    name: "sentineltwin_test_invariant_guard",
    description:
      "Execute InvariantCircuitBreakerHook.checkAndGuard inside the embedded EVM in HARD_REVERT or SHADOW mode.",
    inputSchema: {
      type: "object",
      properties: {
        tvlUsd: { type: "number" },
        outflowUsd: { type: "number" },
        oracleDeviationBps: { type: "number" },
        postCollateralRatioBps: { type: "number" },
        enforcementMode: { type: "string", enum: ["SHADOW", "RATE_LIMIT", "HARD_REVERT"] },
      },
      required: ["tvlUsd", "outflowUsd"],
    },
  },
  {
    name: "curator_simulate_contagion",
    description:
      "Run ERC-4626 multi-market contagion stress simulation and deterministic institutional guardrail check.",
    inputSchema: {
      type: "object",
      properties: {
        collateralDepegPct: { type: "number" },
        ethCrashPct: { type: "number" },
        dexLiquidityDropPct: { type: "number" },
        oracleFreeze: { type: "boolean" },
        whaleRedemptionPct: { type: "number" },
      },
    },
  },
  {
    name: "curator_verify_eip712_proof",
    description:
      "Cryptographically verify a CuratorOS EIP-712 LP Risk Proof signature envelope via viem.",
    inputSchema: {
      type: "object",
      properties: {
        envelope: { type: "object", description: "Signed Eip712SignatureEnvelope" },
      },
      required: ["envelope"],
    },
  },
];

let evmPromise: Promise<{
  evm: LocalEvmRuntime;
  policyAddr: `0x${string}`;
  escrowAddr: `0x${string}`;
  hookAddr: `0x${string}`;
}> | null = null;

async function getSharedEvm() {
  if (!evmPromise) {
    evmPromise = (async () => {
      const evm = await LocalEvmRuntime.create({ initialTimestamp: 1_800_000_000 });
      const pDep = await evm.deployContract({ contractName: "ERC7579PolicyGuard", deployerRole: "principal" });
      await evm.executeContract({
        contractName: "ERC7579PolicyGuard",
        contractAddress: pDep.contractAddress,
        callerRole: "principal",
        functionName: "installSessionPolicy",
        args: [SANDBOX_ACCOUNTS.agentAlpha, 500_000_000n, 2_000_000_000n, 1_999_000_000n, 75, 400],
      });
      await evm.executeContract({
        contractName: "ERC7579PolicyGuard",
        contractAddress: pDep.contractAddress,
        callerRole: "principal",
        functionName: "allowTargetSelector",
        args: [
          SANDBOX_ACCOUNTS.agentAlpha,
          "0x1111111111111111111111111111111111111111",
          "0xa9059cbb",
          true,
        ],
      });
      const eDep = await evm.deployContract({ contractName: "X402ConditionalEscrow", deployerRole: "principal" });
      await evm.executeContract({
        contractName: "X402ConditionalEscrow",
        contractAddress: eDep.contractAddress,
        callerRole: "principal",
        functionName: "depositMockUsdc",
        args: [SANDBOX_ACCOUNTS.principal, 50_000_000_000n],
      });
      const hDep = await evm.deployContract({
        contractName: "InvariantCircuitBreakerHook",
        deployerRole: "guardian",
        constructorArgs: [SANDBOX_ACCOUNTS.guardian],
      });
      return {
        evm,
        policyAddr: pDep.contractAddress,
        escrowAddr: eDep.contractAddress,
        hookAddr: hDep.contractAddress,
      };
    })();
  }
  return evmPromise;
}

function scanSolidityPatterns(source: string): string[] {
  const findings: string[] = [];
  if (/\btx\.origin\b/.test(source)) findings.push("HIGH: Uses tx.origin for authorization (phishing risk).");
  if (/\bselfdestruct\b|\bsuicide\b/.test(source)) findings.push("HIGH: Contains selfdestruct opcode.");
  if (/\bdelegatecall\b/.test(source)) findings.push("MEDIUM: Uses delegatecall (storage collision / upgrade risk).");
  if (/\.call\{[^}]*\}\(/.test(source) && !/nonReentrant|ReentrancyGuard/.test(source)) {
    findings.push("HIGH: Low-level .call without reentrancy guard detected.");
  }
  if (/unchecked\s*\{/.test(source)) findings.push("LOW: Contains unchecked arithmetic block.");
  return findings;
}

export async function executeMcpTool(
  name: string,
  args: Record<string, unknown>
): Promise<Record<string, unknown>> {
  switch (name) {
    case "aegismesh_evaluate_policy": {
      const ctx = await getSharedEvm();
      const target = (typeof args.target === "string"
        ? args.target
        : "0x1111111111111111111111111111111111111111") as `0x${string}`;
      const selector = String(args.selector ?? "0xa9059cbb");
      const amountUsdc = Number(args.amountUsdc ?? 0);
      const slippageBps = Number(args.slippageBps ?? 15);
      const currentDrawdownBps = Number(args.currentDrawdownBps ?? 20);
      const receipt = await ctx.evm.executeContract({
        contractName: "ERC7579PolicyGuard",
        contractAddress: ctx.policyAddr,
        callerRole: "agentAlpha",
        functionName: "validateExecution",
        args: [
          SANDBOX_ACCOUNTS.agentAlpha,
          target,
          selector,
          BigInt(Math.max(0, Math.round(amountUsdc * 1_000_000))),
          slippageBps,
          currentDrawdownBps,
        ],
        staticCall: false,
      });
      return {
        decision: receipt.status === "SUCCESS" ? "ALLOW" : "BLOCK",
        evmReceipt: receipt,
      };
    }

    case "aegismesh_open_and_settle_x402_escrow": {
      const ctx = await getSharedEvm();
      const amount = Math.max(1, Math.round(Number(args.amountMicroUsdc ?? 1_000_000)));
      const verified = Boolean(args.verified);
      const escrowId = keccak256(toHex(`mcp-escrow-${Date.now()}-${Math.random()}`));
      const openReceipt = await ctx.evm.executeContract({
        contractName: "X402ConditionalEscrow",
        contractAddress: ctx.escrowAddr,
        callerRole: "principal",
        functionName: "openEscrow",
        args: [
          escrowId,
          keccak256(toHex("mcp-wf")),
          keccak256(toHex("mcp-spec")),
          BigInt(amount),
          1_999_000_000n,
          SANDBOX_ACCOUNTS.verifier,
        ],
      });
      const settleReceipt = verified
        ? await ctx.evm.executeContract({
            contractName: "X402ConditionalEscrow",
            contractAddress: ctx.escrowAddr,
            callerRole: "verifier",
            functionName: "releaseWithSplit",
            args: [
              escrowId,
              keccak256(toHex("verified-proof")),
              [
                { recipient: SANDBOX_ACCOUNTS.agentAlpha, bps: 5500 },
                { recipient: SANDBOX_ACCOUNTS.agentBeta, bps: 4500 },
              ],
            ],
          })
        : await ctx.evm.executeContract({
            contractName: "X402ConditionalEscrow",
            contractAddress: ctx.escrowAddr,
            callerRole: "verifier",
            functionName: "refundOnVerificationFailure",
            args: [escrowId, keccak256(toHex("failed-verification"))],
          });
      return {
        escrowId,
        outcome: verified ? "VERIFIED_RELEASED" : "REFUNDED",
        openReceipt,
        settleReceipt,
      };
    }

    case "sentineltwin_compile_and_audit_solidity": {
      const contractName = String(args.contractName ?? "CustomContract");
      const source = String(args.source ?? "");
      const artifact = compileCustomSolidity(contractName, source);
      const findings = scanSolidityPatterns(source);
      return {
        contractName: artifact.name,
        compilerVersion: artifact.compilerVersion,
        compileErrors: artifact.errors,
        warnings: artifact.warnings,
        bytecodeSizeBytes: artifact.bytecodeSizeBytes,
        selectors: artifact.selectors,
        findings,
      };
    }

    case "sentineltwin_test_invariant_guard": {
      const ctx = await getSharedEvm();
      const modeMap: Record<string, number> = { SHADOW: 0, RATE_LIMIT: 1, HARD_REVERT: 2 };
      const mode = modeMap[String(args.enforcementMode ?? "HARD_REVERT")] ?? 2;
      await ctx.evm.executeContract({
        contractName: "InvariantCircuitBreakerHook",
        contractAddress: ctx.hookAddr,
        callerRole: "guardian",
        functionName: "configureInvariants",
        args: [500, 150, 11500, mode],
      });
      const receipt = await ctx.evm.executeContract({
        contractName: "InvariantCircuitBreakerHook",
        contractAddress: ctx.hookAddr,
        callerRole: "agentAlpha",
        functionName: "checkAndGuard",
        args: [
          BigInt(Math.max(1, Math.round(Number(args.tvlUsd ?? 10_000_000)))),
          BigInt(Math.max(0, Math.round(Number(args.outflowUsd ?? 2_000_000)))),
          Math.max(0, Math.round(Number(args.oracleDeviationBps ?? 20))),
          Math.max(0, Math.round(Number(args.postCollateralRatioBps ?? 12000))),
        ],
        staticCall: false,
      });
      return {
        blocked: receipt.status === "REVERTED" || (Array.isArray(receipt.returnData) && receipt.returnData[0] === false),
        receipt,
      };
    }

    case "curator_simulate_contagion": {
      const markets: VaultMarketInput[] = [
        {
          id: "m-pt-usde",
          label: "Pendle PT-USDe / USDC",
          protocol: "Morpho Blue",
          collateral: "PT-USDe",
          allocatedUsd: 16_000_000,
          borrowUsd: 14_800_000,
          supplyCapUsd: 18_000_000,
          lltvPct: 91.5,
          dexLiquidityUsd: 11_000_000,
          apyPct: 11.4,
          oracleHealthy: true,
          collateralDepegSensitive: true,
        },
        {
          id: "m-ustb",
          label: "USTB T-Bill / USDC",
          protocol: "Euler v2",
          collateral: "USTB-TBILL",
          allocatedUsd: 24_200_000,
          borrowUsd: 11_000_000,
          supplyCapUsd: 30_000_000,
          lltvPct: 86,
          dexLiquidityUsd: 65_000_000,
          apyPct: 5.1,
          oracleHealthy: true,
          collateralDepegSensitive: false,
        },
      ];
      const idle = 8_000_000;
      const summary = simulateMarketContagion(markets, idle, 48_200_000, {
        collateralDepegPct: Number(args.collateralDepegPct ?? 25),
        ethCrashPct: Number(args.ethCrashPct ?? 20),
        dexLiquidityDropPct: Number(args.dexLiquidityDropPct ?? 65),
        oracleFreeze: Boolean(args.oracleFreeze ?? true),
        whaleRedemptionPct: Number(args.whaleRedemptionPct ?? 25),
      });
      const guardrails = validateVaultGuardrails(markets, idle, summary.badDebtBps, {
        maxSingleCollateralPct: 30,
        minInstantLiquidityPct: 15,
        maxProjectedBadDebtBps: 25,
      });
      return { summary, guardrails };
    }

    case "curator_verify_eip712_proof": {
      const envelope = args.envelope as Eip712SignatureEnvelope;
      const valid = await verifyEip712Artifact(envelope);
      return { valid, signer: envelope?.signer, payloadHash: envelope?.payloadHash };
    }

    default:
      throw new Error(`Unknown MCP tool: ${name}`);
  }
}

export async function handleJsonRpcMessage(req: JsonRpcRequest): Promise<JsonRpcResponse | null> {
  const id = req.id ?? null;

  if (req.method === "notifications/initialized") {
    return null;
  }

  if (req.method === "initialize") {
    return {
      jsonrpc: "2.0",
      id,
      result: {
        protocolVersion: "2024-11-05",
        serverInfo: {
          name: "hackathon-web3-ai-os-mcp",
          version: "2.0.0",
        },
        capabilities: {
          tools: {},
        },
      },
    };
  }

  if (req.method === "tools/list") {
    return {
      jsonrpc: "2.0",
      id,
      result: {
        tools: MCP_TOOLS,
      },
    };
  }

  if (req.method === "tools/call") {
    const toolName = String(req.params?.name ?? "");
    const toolArgs = (req.params?.arguments as Record<string, unknown>) ?? {};
    try {
      const output = await executeMcpTool(toolName, toolArgs);
      return {
        jsonrpc: "2.0",
        id,
        result: {
          content: [{ type: "text", text: JSON.stringify(output, null, 2) }],
          structuredContent: output,
        },
      };
    } catch (err) {
      return {
        jsonrpc: "2.0",
        id,
        error: {
          code: -32000,
          message: err instanceof Error ? err.message : "Tool execution failed",
        },
      };
    }
  }

  return {
    jsonrpc: "2.0",
    id,
    error: { code: -32601, message: `Method not found: ${req.method}` },
  };
}
