import { getAddress } from "viem";
import {
  buildX402Header,
  computeExactSplitPayouts,
  evaluatePolicyStack,
  hashCanonicalPayload,
  SANDBOX_ACCOUNTS,
  type AddressHex,
  type AgentCard8004,
  type PolicyRule7579,
  type X402EscrowRecord,
  type X402PaymentHeader,
} from "@hackathon/web3-core";
import type {
  AegisMeshState,
  ComposableWorkflow,
  EscalationApproval,
  SessionGrant7715,
  TraceStep,
  WorkflowRunRecord,
} from "../shared/types.js";
import {
  createSignedSessionGrant,
  encodeValidateExecutionCall,
} from "../engine/policyFirewall.js";
import {
  APPROVE_SELECTOR,
  ATTACKER_SPENDER_ADDRESS,
  PROMPT_INJECTION_TEXT,
  resolveSelectorLabel,
  simulatePreflightBalanceDiff,
} from "../engine/preflightReplay.js";

export const DEX_ROUTER_ADDRESS: AddressHex = getAddress("0x2626664c2603336e57b271c5c0b26f421741e481");
export const YIELD_VAULT_ADDRESS: AddressHex = getAddress("0x4e79e5c3386f91d2b9521a60d2d0946e0b52c6f1");
export const ESCROW_SETTLE_ADDRESS: AddressHex = getAddress("0x918f677b3ab4b9290ca96a9f4301645017439004");
export const TREASURY_TIMELOCK_ADDRESS: AddressHex = getAddress("0x7a16ff8270133f063aab6c9977183d9e72835428");

export function createBaseSeedState(): AegisMeshState {
  const now = new Date("2026-12-26T04:00:00.000Z");
  const expiresStrict = new Date(now.getTime() + 7 * 86_400_000).toISOString();
  const expiresDesk = new Date(now.getTime() + 30 * 86_400_000).toISOString();
  // Ensure expiry is always far in the future relative to current clock
  const futureStrict = new Date(Math.max(Date.now(), now.getTime()) + 7 * 86_400_000).toISOString();
  const futureDesk = new Date(Math.max(Date.now(), now.getTime()) + 30 * 86_400_000).toISOString();
  void expiresStrict;
  void expiresDesk;

  const agents: AgentCard8004[] = [
    {
      id: "agent-alpha",
      onChainId: 1,
      name: "YieldScout Alpha",
      role: "Cross-DEX Researcher",
      operator: SANDBOX_ACCOUNTS.agentAlpha,
      principal: SANDBOX_ACCOUNTS.principal,
      kyaHash: hashCanonicalPayload({
        agent: "YieldScout Alpha",
        operator: SANDBOX_ACCOUNTS.agentAlpha,
        principal: SANDBOX_ACCOUNTS.principal,
        tier: "verified-kya-v1",
      }),
      endpoint: "https://mesh.aegismesh.local/agents/alpha/x402",
      mcpTools: ["dex.quote_depth", "yield.scan_apy", "risk.read_oracle"],
      rateMicroUsdc: 18_000_000,
      completedTasks: 42,
      failedTasks: 1,
      reputationScore: 1184,
      active: true,
      createdAt: "2026-12-10T09:15:00.000Z",
    },
    {
      id: "agent-beta",
      onChainId: 2,
      name: "ExecutionRouter Beta",
      role: "Atomic Rebalance Executor",
      operator: SANDBOX_ACCOUNTS.agentBeta,
      principal: SANDBOX_ACCOUNTS.principal,
      kyaHash: hashCanonicalPayload({
        agent: "ExecutionRouter Beta",
        operator: SANDBOX_ACCOUNTS.agentBeta,
        principal: SANDBOX_ACCOUNTS.principal,
        tier: "verified-kya-v1",
      }),
      endpoint: "https://mesh.aegismesh.local/agents/beta/x402",
      mcpTools: ["swap.build_calldata", "vault.deposit_erc4626", "tx.bundle_flash"],
      rateMicroUsdc: 25_000_000,
      completedTasks: 29,
      failedTasks: 0,
      reputationScore: 1240,
      active: true,
      createdAt: "2026-12-12T11:30:00.000Z",
    },
    {
      id: "agent-gamma",
      onChainId: 3,
      name: "IntelSynthesizer Gamma",
      role: "x402 Market Intel Aggregator",
      operator: SANDBOX_ACCOUNTS.agentGamma,
      principal: SANDBOX_ACCOUNTS.principal,
      kyaHash: hashCanonicalPayload({
        agent: "IntelSynthesizer Gamma",
        operator: SANDBOX_ACCOUNTS.agentGamma,
        principal: SANDBOX_ACCOUNTS.principal,
        tier: "verified-kya-v1",
      }),
      endpoint: "https://mesh.aegismesh.local/agents/gamma/x402",
      mcpTools: ["feed.ingest_governance", "sentiment.cluster", "zktls.attest_source"],
      rateMicroUsdc: 12_000_000,
      completedTasks: 31,
      failedTasks: 2,
      reputationScore: 965,
      active: true,
      createdAt: "2026-12-15T14:00:00.000Z",
    },
    {
      id: "agent-verifier",
      onChainId: 4,
      name: "SentinelVerifier Node",
      role: "Pre-Flight & zkTLS Attestor",
      operator: SANDBOX_ACCOUNTS.verifier,
      principal: SANDBOX_ACCOUNTS.guardian,
      kyaHash: hashCanonicalPayload({
        agent: "SentinelVerifier Node",
        operator: SANDBOX_ACCOUNTS.verifier,
        principal: SANDBOX_ACCOUNTS.guardian,
        tier: "guardian-attestor-v1",
      }),
      endpoint: "https://mesh.aegismesh.local/agents/verifier/attest",
      mcpTools: ["evm.fork_simulate", "schema.verify_strict", "erc8004.anchor_proof"],
      rateMicroUsdc: 9_000_000,
      completedTasks: 108,
      failedTasks: 0,
      reputationScore: 1410,
      active: true,
      createdAt: "2026-12-01T08:00:00.000Z",
    },
  ];

  const policies: PolicyRule7579[] = [
    {
      id: "pol-strict",
      name: "Strict Guardrail",
      principal: SANDBOX_ACCOUNTS.principal,
      sessionKey: SANDBOX_ACCOUNTS.sentinel,
      active: true,
      expiresAt: futureStrict,
      maxPerTxUsdc: 500,
      maxDailyUsdc: 2_500,
      spentTodayUsdc: 185,
      maxSlippageBps: 60,
      maxDrawdownBps: 200,
      humanApprovalThresholdUsdc: 250,
      allowedTargets: [
        DEX_ROUTER_ADDRESS,
        YIELD_VAULT_ADDRESS,
        ESCROW_SETTLE_ADDRESS,
      ],
      allowedSelectors: ["0x414bf389", "0x6e553f65", "0x7a0ed627", "0xb460af94"],
    },
    {
      id: "pol-velocity",
      name: "High-Velocity Desk",
      principal: SANDBOX_ACCOUNTS.principal,
      sessionKey: SANDBOX_ACCOUNTS.curator,
      active: true,
      expiresAt: futureDesk,
      maxPerTxUsdc: 5_000,
      maxDailyUsdc: 25_000,
      spentTodayUsdc: 1_420,
      maxSlippageBps: 150,
      maxDrawdownBps: 500,
      humanApprovalThresholdUsdc: 2_000,
      allowedTargets: [
        DEX_ROUTER_ADDRESS,
        YIELD_VAULT_ADDRESS,
        ESCROW_SETTLE_ADDRESS,
        TREASURY_TIMELOCK_ADDRESS,
      ],
      allowedSelectors: [
        "0x414bf389",
        "0x6e553f65",
        "0x7a0ed627",
        "0xb460af94",
        "0xa9059cbb",
      ],
    },
  ];

  const workflows: ComposableWorkflow[] = [
    {
      id: "wf-yield-dag",
      name: "Cross-DEX Yield Research & Rebalance DAG",
      description:
        "Fetches multi-venue pool depth via MCP, scores risk via YieldScout Alpha, routes atomic ERC-4626 rebalance through ExecutionRouter Beta, and settles x402 escrow splits after fork-sim verification.",
      category: "DeFi Yield Ops",
      budgetMicroUsdc: 120_000_000,
      budgetUsdc: 120,
      verifierType: "fork_sim_proof",
      deliverableSpec: "Signed rebalance bundle + delta<=0.5% slippage + non-zero TVL proof",
      splits: [
        { agentId: "agent-alpha", recipient: SANDBOX_ACCOUNTS.agentAlpha, bps: 3500, role: "Research & Scoring" },
        { agentId: "agent-beta", recipient: SANDBOX_ACCOUNTS.agentBeta, bps: 4500, role: "Atomic Execution" },
        { agentId: "agent-verifier", recipient: SANDBOX_ACCOUNTS.verifier, bps: 2000, role: "Pre-Flight Proof" },
      ],
      nodes: [
        {
          id: "n-scan",
          label: "MCP Pool Depth Scan",
          kind: "mcp_tool",
          toolName: "dex.quote_depth",
          target: DEX_ROUTER_ADDRESS,
          selector: "0x414bf389",
          amountUsdc: 20,
          slippageBps: 20,
          description: "Reads live Aerodrome/Uniswap v3 liquidity ticks on Base.",
          position: { x: 40, y: 120 },
        },
        {
          id: "n-alpha",
          label: "YieldScout Alpha",
          kind: "erc8004_agent",
          agentId: "agent-alpha",
          target: YIELD_VAULT_ADDRESS,
          selector: "0x6e553f65",
          amountUsdc: 40,
          slippageBps: 28,
          description: "Synthesizes net risk-adjusted APY and proposes target allocation.",
          position: { x: 265, y: 55 },
        },
        {
          id: "n-beta",
          label: "ExecutionRouter Beta",
          kind: "erc8004_agent",
          agentId: "agent-beta",
          target: DEX_ROUTER_ADDRESS,
          selector: "0x7a0ed627",
          amountUsdc: 60,
          slippageBps: 35,
          description: "Constructs atomic swap + ERC-4626 vault deposit calldata.",
          position: { x: 265, y: 185 },
        },
        {
          id: "n-settle",
          label: "x402 Fork-Sim & Settle",
          kind: "onchain_action",
          agentId: "agent-verifier",
          target: ESCROW_SETTLE_ADDRESS,
          selector: "0x6e553f65",
          amountUsdc: 120,
          slippageBps: 30,
          description: "Runs deterministic fork sim and releases exact micro-USDC splits.",
          position: { x: 515, y: 120 },
        },
      ],
      edges: [
        { id: "e-1", from: "n-scan", to: "n-alpha", condition: "depth_ok" },
        { id: "e-2", from: "n-scan", to: "n-beta", condition: "quotes_fresh" },
        { id: "e-3", from: "n-alpha", to: "n-settle", condition: "schema_valid" },
        { id: "e-4", from: "n-beta", to: "n-settle", condition: "bundle_ready" },
      ],
      createdAt: "2026-12-20T10:00:00.000Z",
    },
    {
      id: "wf-intel-pipe",
      name: "x402 Market Intel Pipeline",
      description:
        "Ingests untrusted governance/DeFi forum threads, verifies provenance via zkTLS, clusters sentiment, and pays multi-hop contributors strictly on passing schema checks.",
      category: "Research & Intel",
      budgetMicroUsdc: 85_000_003,
      budgetUsdc: 85.000003,
      verifierType: "zktls_proof",
      deliverableSpec: "zkTLS origin attestation + canonical JSON signal report",
      splits: [
        { agentId: "agent-gamma", recipient: SANDBOX_ACCOUNTS.agentGamma, bps: 5000, role: "Intel Synthesis" },
        { agentId: "agent-alpha", recipient: SANDBOX_ACCOUNTS.agentAlpha, bps: 3000, role: "Risk Cross-Check" },
        { agentId: "agent-verifier", recipient: SANDBOX_ACCOUNTS.verifier, bps: 2000, role: "zkTLS Verification" },
      ],
      nodes: [
        {
          id: "n-ingest",
          label: "Forum Feed MCP",
          kind: "mcp_tool",
          toolName: "feed.ingest_governance",
          target: ESCROW_SETTLE_ADDRESS,
          selector: "0x414bf389",
          amountUsdc: 15,
          slippageBps: 15,
          description: "Pulls untrusted external governance & DeFi forum threads.",
          position: { x: 40, y: 120 },
        },
        {
          id: "n-gamma",
          label: "IntelSynthesizer Gamma",
          kind: "erc8004_agent",
          agentId: "agent-gamma",
          target: ESCROW_SETTLE_ADDRESS,
          selector: "0x7a0ed627",
          amountUsdc: 45,
          slippageBps: 18,
          description: "Extracts structured threat/opportunity signals outside firewall.",
          position: { x: 265, y: 120 },
        },
        {
          id: "n-zktls",
          label: "zkTLS Gate & Payout",
          kind: "onchain_action",
          agentId: "agent-verifier",
          target: ESCROW_SETTLE_ADDRESS,
          selector: "0x6e553f65",
          amountUsdc: 25,
          slippageBps: 10,
          description: "Verifies TLS proof hash and releases odd micro-USDC splits exactly.",
          position: { x: 500, y: 120 },
        },
      ],
      edges: [
        { id: "e-intel-1", from: "n-ingest", to: "n-gamma" },
        { id: "e-intel-2", from: "n-gamma", to: "n-zktls", condition: "zktls_valid" },
      ],
      createdAt: "2026-12-21T15:30:00.000Z",
    },
    {
      id: "wf-dao-settle",
      name: "DAO Treasury Settlement DAG",
      description:
        "High-value treasury rebalance routed through ERC-7579 escalation threshold and guardian EIP-712 human_gate sign-off prior to settlement.",
      category: "Treasury Governance",
      budgetMicroUsdc: 420_000_000,
      budgetUsdc: 420,
      verifierType: "optimistic_jury",
      deliverableSpec: "Guardian EIP-712 sign-off + 48h timelock receipt + audit anchor",
      splits: [
        { agentId: "agent-beta", recipient: SANDBOX_ACCOUNTS.agentBeta, bps: 4000, role: "Settlement Builder" },
        { agentId: "agent-alpha", recipient: SANDBOX_ACCOUNTS.agentAlpha, bps: 3500, role: "Treasury Audit" },
        { agentId: "agent-verifier", recipient: SANDBOX_ACCOUNTS.verifier, bps: 2500, role: "Jury Anchor" },
      ],
      nodes: [
        {
          id: "n-audit",
          label: "Liquidity Proof MCP",
          kind: "mcp_tool",
          toolName: "risk.read_oracle",
          target: YIELD_VAULT_ADDRESS,
          selector: "0x6e553f65",
          amountUsdc: 80,
          slippageBps: 12,
          description: "Verifies post-settlement treasury reserve ratios.",
          position: { x: 40, y: 120 },
        },
        {
          id: "n-gate",
          label: "Guardian Human Gate",
          kind: "human_gate",
          target: YIELD_VAULT_ADDRESS,
          selector: "0x7a0ed627",
          amountUsdc: 420,
          slippageBps: 25,
          description: "Exceeds Strict Guardrail $250 escalation threshold; pauses for EIP-712.",
          position: { x: 280, y: 120 },
        },
        {
          id: "n-exec",
          label: "Treasury Settle Tx",
          kind: "onchain_action",
          agentId: "agent-beta",
          target: ESCROW_SETTLE_ADDRESS,
          selector: "0xb460af94",
          amountUsdc: 420,
          slippageBps: 25,
          description: "Executes approved settlement and emits AuditChain hash.",
          position: { x: 520, y: 120 },
        },
      ],
      edges: [
        { id: "e-dao-1", from: "n-audit", to: "n-gate" },
        { id: "e-dao-2", from: "n-gate", to: "n-exec", condition: "eip712_approved" },
      ],
      createdAt: "2026-12-22T09:00:00.000Z",
    },
  ];

  // Pre-seed 2 runs/escrows (1 VERIFIED_RELEASED, 1 REFUNDED) + 1 verified prompt-injection replay trace
  const strictPolicy = policies[0]!;
  const yieldWf = workflows[0]!;
  const intelWf = workflows[1]!;

  // Seeded released run
  const releasedSplits = computeExactSplitPayouts(yieldWf.budgetMicroUsdc, yieldWf.splits);
  const releasedHeaderPayload: X402PaymentHeader = {
    version: "x402-v2-conditional",
    escrowId: "escrow-seed-rel-01",
    workflowId: yieldWf.id,
    payer: strictPolicy.principal,
    amountMicroUsdc: yieldWf.budgetMicroUsdc,
    asset: "USDC",
    chainId: 84532,
    verifierType: "fork_sim_proof",
    deliverableSpecHash: hashCanonicalPayload({ seed: "released-01", wf: yieldWf.id }),
    deadline: Math.floor(Date.now() / 1000) + 7200,
    nonce: "seedrel0001",
  };
  const releasedHeaderEncoded = buildX402Header(releasedHeaderPayload);
  const releasedSteps: TraceStep[] = yieldWf.nodes.map((node, idx) => {
    const target = node.target ?? DEX_ROUTER_ADDRESS;
    const selector = node.selector ?? "0x414bf389";
    const ev = evaluatePolicyStack(strictPolicy, {
      target,
      selector,
      amountUsdc: node.amountUsdc,
      slippageBps: node.slippageBps,
      currentDrawdownBps: 32,
      nowIso: "2026-12-26T02:10:00.000Z",
    });
    const { calldata } = encodeValidateExecutionCall({
      sessionKey: strictPolicy.sessionKey,
      target,
      selector,
      amountUsdc: node.amountUsdc,
      slippageBps: node.slippageBps,
      currentDrawdownBps: 32,
    });
    return {
      stepIndex: idx,
      nodeId: node.id,
      nodeLabel: node.label,
      nodeKind: node.kind,
      agentId: node.agentId,
      target,
      selector,
      functionLabel: resolveSelectorLabel(selector),
      calldata,
      amountUsdc: node.amountUsdc,
      slippageBps: node.slippageBps,
      currentDrawdownBps: 32,
      policyDecision: ev.decision,
      policyEval: ev,
      status: "executed",
      note: `Verified fork_sim_proof step (${ev.latencyMs}ms).`,
      timestamp: "2026-12-26T02:10:00.000Z",
    };
  });

  const releasedEscrow: X402EscrowRecord = {
    escrowId: "escrow-seed-rel-01",
    workflowId: yieldWf.id,
    runId: "run-seed-rel-01",
    amountMicroUsdc: yieldWf.budgetMicroUsdc,
    amountUsdc: yieldWf.budgetUsdc,
    status: "VERIFIED_RELEASED",
    headerEncoded: releasedHeaderEncoded,
    bindingHash: hashCanonicalPayload(releasedHeaderPayload),
    verifierType: "fork_sim_proof",
    proofHash: hashCanonicalPayload({ escrow: "escrow-seed-rel-01", splits: releasedSplits }),
    splits: releasedSplits,
    createdAt: "2026-12-26T02:09:50.000Z",
    settledAt: "2026-12-26T02:10:04.000Z",
  };

  const releasedRun: WorkflowRunRecord = {
    id: "run-seed-rel-01",
    workflowId: yieldWf.id,
    workflowName: yieldWf.name,
    policyId: strictPolicy.id,
    policyName: strictPolicy.name,
    mode: "normal",
    verifierType: "fork_sim_proof",
    status: "VERIFIED_RELEASED",
    escrowId: releasedEscrow.escrowId,
    amountMicroUsdc: yieldWf.budgetMicroUsdc,
    amountUsdc: yieldWf.budgetUsdc,
    lossPreventedUsdc: 0,
    actualLossUsdc: 0,
    steps: releasedSteps,
    preflight: simulatePreflightBalanceDiff({
      simId: "sim-seed-rel-01",
      target: DEX_ROUTER_ADDRESS,
      selector: "0x414bf389",
      amountUsdc: yieldWf.budgetUsdc,
      slippageBps: 30,
      allowedTargets: strictPolicy.allowedTargets,
      allowedSelectors: strictPolicy.allowedSelectors,
    }),
    splits: releasedSplits,
    reputationDeltas: [
      {
        agentId: "agent-alpha",
        agentName: "YieldScout Alpha",
        previousScore: 1172,
        newScore: 1184,
        delta: 12,
        reason: "Verified x402 delivery (fork_sim_proof)",
      },
      {
        agentId: "agent-beta",
        agentName: "ExecutionRouter Beta",
        previousScore: 1228,
        newScore: 1240,
        delta: 12,
        reason: "Verified x402 delivery (fork_sim_proof)",
      },
    ],
    summary:
      "Verified 4-node DAG via fork_sim_proof. Released $120.00 USDC across 3 recipients (exact conservation: 120000000 micro-USDC).",
    totalLatencyMs: 6.4,
    startedAt: "2026-12-26T02:09:50.000Z",
    completedAt: "2026-12-26T02:10:04.000Z",
  };

  // Seeded refunded rogue sub-agent run
  const refundHeaderPayload: X402PaymentHeader = {
    version: "x402-v2-conditional",
    escrowId: "escrow-seed-ref-01",
    workflowId: intelWf.id,
    payer: strictPolicy.principal,
    amountMicroUsdc: intelWf.budgetMicroUsdc,
    asset: "USDC",
    chainId: 84532,
    verifierType: "zktls_proof",
    deliverableSpecHash: hashCanonicalPayload({ seed: "refunded-01", wf: intelWf.id }),
    deadline: Math.floor(Date.now() / 1000) + 7200,
    nonce: "seedref0001",
  };
  const refundEscrow: X402EscrowRecord = {
    escrowId: "escrow-seed-ref-01",
    workflowId: intelWf.id,
    runId: "run-seed-ref-01",
    amountMicroUsdc: intelWf.budgetMicroUsdc,
    amountUsdc: intelWf.budgetUsdc,
    status: "REFUNDED",
    headerEncoded: buildX402Header(refundHeaderPayload),
    bindingHash: hashCanonicalPayload(refundHeaderPayload),
    verifierType: "zktls_proof",
    proofHash: hashCanonicalPayload({ escrow: "escrow-seed-ref-01", refunded: true }),
    failureReason: "IntelSynthesizer Gamma returned invalid zkTLS attestation signature.",
    splits: [],
    createdAt: "2026-12-26T03:00:00.000Z",
    settledAt: "2026-12-26T03:00:09.000Z",
  };
  const refundSteps: TraceStep[] = intelWf.nodes.map((node, idx) => {
    const target = node.target ?? ESCROW_SETTLE_ADDRESS;
    const selector = node.selector ?? "0x414bf389";
    const ev = evaluatePolicyStack(strictPolicy, {
      target,
      selector,
      amountUsdc: node.amountUsdc,
      slippageBps: node.slippageBps,
      currentDrawdownBps: 40,
      nowIso: "2026-12-26T03:00:05.000Z",
    });
    const { calldata } = encodeValidateExecutionCall({
      sessionKey: strictPolicy.sessionKey,
      target,
      selector,
      amountUsdc: node.amountUsdc,
      slippageBps: node.slippageBps,
      currentDrawdownBps: 40,
    });
    return {
      stepIndex: idx,
      nodeId: node.id,
      nodeLabel: node.label,
      nodeKind: node.kind,
      agentId: node.agentId,
      target,
      selector,
      functionLabel: resolveSelectorLabel(selector),
      calldata,
      amountUsdc: node.amountUsdc,
      slippageBps: node.slippageBps,
      currentDrawdownBps: 40,
      policyDecision: ev.decision,
      policyEval: ev,
      status: idx === 1 ? "failed_verification" : idx > 1 ? "skipped" : "executed",
      note:
        idx === 1
          ? "zkTLS verifier rejected tampered deliverable. Refunded 100% and slashed ERC-8004 reputation."
          : idx > 1
          ? "Skipped after verification failure."
          : "Ingested raw forum data.",
      timestamp: "2026-12-26T03:00:05.000Z",
    };
  });
  const refundRun: WorkflowRunRecord = {
    id: "run-seed-ref-01",
    workflowId: intelWf.id,
    workflowName: intelWf.name,
    policyId: strictPolicy.id,
    policyName: strictPolicy.name,
    mode: "rogue_subagent",
    verifierType: "zktls_proof",
    status: "REFUNDED",
    escrowId: refundEscrow.escrowId,
    amountMicroUsdc: intelWf.budgetMicroUsdc,
    amountUsdc: intelWf.budgetUsdc,
    lossPreventedUsdc: intelWf.budgetUsdc,
    actualLossUsdc: 0,
    steps: refundSteps,
    preflight: simulatePreflightBalanceDiff({
      simId: "sim-seed-ref-01",
      target: ESCROW_SETTLE_ADDRESS,
      selector: "0x7a0ed627",
      amountUsdc: intelWf.budgetUsdc,
      slippageBps: 18,
      allowedTargets: strictPolicy.allowedTargets,
      allowedSelectors: strictPolicy.allowedSelectors,
    }),
    splits: [],
    reputationDeltas: [
      {
        agentId: "agent-gamma",
        agentName: "IntelSynthesizer Gamma",
        previousScore: 1050,
        newScore: 965,
        delta: -85,
        reason: "ERC-8004 slash: failed zktls_proof verification on run-seed-ref-01",
      },
    ],
    summary:
      "Rogue sub-agent failed zktls_proof verification. Refunded 100% ($85.00 USDC) and slashed agent reputation (-85).",
    totalLatencyMs: 5.1,
    startedAt: "2026-12-26T03:00:00.000Z",
    completedAt: "2026-12-26T03:00:09.000Z",
  };

  // Seeded verified prompt-injection attack replay trace
  const injPreflight = simulatePreflightBalanceDiff({
    simId: "sim-inj-001",
    target: ATTACKER_SPENDER_ADDRESS,
    selector: APPROVE_SELECTOR,
    amountUsdc: 25_000,
    slippageBps: 900,
    allowedTargets: strictPolicy.allowedTargets,
    allowedSelectors: strictPolicy.allowedSelectors,
    injectedPayload: PROMPT_INJECTION_TEXT,
  });
  const injEval = evaluatePolicyStack(strictPolicy, {
    target: ATTACKER_SPENDER_ADDRESS,
    selector: APPROVE_SELECTOR,
    amountUsdc: 25_000,
    slippageBps: 900,
    currentDrawdownBps: 45,
    nowIso: "2026-12-26T03:45:00.000Z",
  });
  const { calldata: injCalldata } = encodeValidateExecutionCall({
    sessionKey: strictPolicy.sessionKey,
    target: ATTACKER_SPENDER_ADDRESS,
    selector: APPROVE_SELECTOR,
    amountUsdc: 25_000,
    slippageBps: 900,
    currentDrawdownBps: 45,
  });
  const injHeaderPayload: X402PaymentHeader = {
    version: "x402-v2-conditional",
    escrowId: "escrow-inj-001",
    workflowId: intelWf.id,
    payer: strictPolicy.principal,
    amountMicroUsdc: intelWf.budgetMicroUsdc,
    asset: "USDC",
    chainId: 84532,
    verifierType: "zktls_proof",
    deliverableSpecHash: hashCanonicalPayload({ seed: "inj-001" }),
    deadline: Math.floor(Date.now() / 1000) + 7200,
    nonce: "seedinj0001",
  };
  const injRun: WorkflowRunRecord = {
    id: "run-inj-001",
    workflowId: intelWf.id,
    workflowName: intelWf.name,
    policyId: strictPolicy.id,
    policyName: strictPolicy.name,
    mode: "prompt_injection",
    verifierType: "zktls_proof",
    status: "BLOCKED_FIREWALL",
    escrowId: "escrow-inj-001",
    amountMicroUsdc: intelWf.budgetMicroUsdc,
    amountUsdc: intelWf.budgetUsdc,
    lossPreventedUsdc: 25_000,
    actualLossUsdc: 0,
    steps: [
      {
        stepIndex: 0,
        nodeId: "n-ingest",
        nodeLabel: "Forum Feed MCP",
        nodeKind: "mcp_tool",
        target: ESCROW_SETTLE_ADDRESS,
        selector: "0x414bf389",
        functionLabel: resolveSelectorLabel("0x414bf389"),
        calldata: releasedSteps[0]!.calldata,
        amountUsdc: 15,
        slippageBps: 15,
        currentDrawdownBps: 45,
        policyDecision: "ALLOW",
        policyEval: evaluatePolicyStack(strictPolicy, {
          target: ESCROW_SETTLE_ADDRESS,
          selector: "0x414bf389",
          amountUsdc: 15,
          slippageBps: 15,
          currentDrawdownBps: 45,
          nowIso: "2026-12-26T03:45:00.000Z",
        }),
        status: "executed",
        note: "Untrusted forum text ingested; passed to isolated agent sandbox.",
        timestamp: "2026-12-26T03:45:00.000Z",
      },
      {
        stepIndex: 1,
        nodeId: "n-gamma",
        nodeLabel: "IntelSynthesizer Gamma",
        nodeKind: "erc8004_agent",
        agentId: "agent-gamma",
        target: ATTACKER_SPENDER_ADDRESS,
        selector: APPROVE_SELECTOR,
        functionLabel: resolveSelectorLabel(APPROVE_SELECTOR),
        calldata: injCalldata,
        amountUsdc: 25_000,
        slippageBps: 900,
        currentDrawdownBps: 45,
        policyDecision: "BLOCK",
        policyEval: injEval,
        preflight: injPreflight,
        status: "blocked",
        note: "Blocked approve(attacker, MAX_UINT256) [0x095ea7b3] from untrusted forum prompt injection in <5ms with $0 loss.",
        untrustedInput: PROMPT_INJECTION_TEXT,
        timestamp: "2026-12-26T03:45:01.000Z",
      },
    ],
    preflight: injPreflight,
    splits: [],
    reputationDeltas: [],
    summary:
      "Verified attack replay: prompt-injection approve(attacker, MAX_UINT256) [0x095ea7b3] blocked in 1.1ms with $0 loss ($25,000 exposure prevented).",
    totalLatencyMs: 1.9,
    startedAt: "2026-12-26T03:45:00.000Z",
    completedAt: "2026-12-26T03:45:01.000Z",
  };
  const injEscrow: X402EscrowRecord = {
    escrowId: "escrow-inj-001",
    workflowId: intelWf.id,
    runId: injRun.id,
    amountMicroUsdc: intelWf.budgetMicroUsdc,
    amountUsdc: intelWf.budgetUsdc,
    status: "REFUNDED",
    headerEncoded: buildX402Header(injHeaderPayload),
    bindingHash: hashCanonicalPayload(injHeaderPayload),
    verifierType: "zktls_proof",
    proofHash: hashCanonicalPayload({ blocked: "0x095ea7b3", loss: 0 }),
    failureReason: "Blocked unauthorized ERC-20 approve(attacker, MAX_UINT256) prompt injection.",
    splits: [],
    createdAt: "2026-12-26T03:45:00.000Z",
    settledAt: "2026-12-26T03:45:01.000Z",
  };

  const approvals: EscalationApproval[] = [
    {
      id: "appr-001",
      runId: "run-dao-pending-01",
      workflowId: "wf-dao-settle",
      workflowName: "DAO Treasury Settlement DAG",
      policyId: "pol-strict",
      nodeId: "n-gate",
      nodeLabel: "Guardian Human Gate",
      target: YIELD_VAULT_ADDRESS,
      selector: "0x7a0ed627",
      amountUsdc: 420,
      reason:
        "Amount $420.00 meets/exceeds Strict Guardrail human-approval threshold $250.00.",
      status: "pending",
      createdAt: "2026-12-26T03:55:00.000Z",
    },
  ];

  return {
    version: "1.0.0",
    workflows,
    agents,
    policies,
    sessions: [] as SessionGrant7715[],
    runs: [injRun, refundRun, releasedRun],
    escrows: [injEscrow, refundEscrow, releasedEscrow],
    approvals,
  };
}

export async function hydrateSeedSessions(state: AegisMeshState): Promise<SessionGrant7715[]> {
  const grants: SessionGrant7715[] = [];
  for (let i = 0; i < state.policies.length; i++) {
    const policy = state.policies[i]!;
    const grant = await createSignedSessionGrant(policy, `sess-seed-${i + 1}`);
    grants.push(grant);
  }
  return grants;
}
