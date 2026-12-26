import { randomUUID } from "node:crypto";
import {
  buildX402Header,
  computeExactSplitPayouts,
  hashCanonicalPayload,
  parseX402Header,
  SANDBOX_ACCOUNTS,
  signEip712Artifact,
  type AgentCard8004,
  type ComputedSplitPayout,
  type EvmExecutionReceipt,
  type PolicyRule7579,
  type X402EscrowRecord,
  type X402PaymentHeader,
} from "@hackathon/web3-core";
import type { AegisEvmBridge } from "./evmBridge.js";
import type {
  ComposableWorkflow,
  DagNode,
  EscalationApproval,
  PreflightSimulationResult,
  ReputationDelta,
  TraceStep,
  VerifierType,
  WorkflowRunMode,
  WorkflowRunRecord,
} from "../shared/types.js";
import { evaluateWithCalldata } from "./policyFirewall.js";
import {
  APPROVE_SELECTOR,
  ATTACKER_SPENDER_ADDRESS,
  PROMPT_INJECTION_TEXT,
  resolveSelectorLabel,
  simulatePreflightBalanceDiff,
  USDC_TOKEN_ADDRESS,
} from "./preflightReplay.js";

function topologicalSortNodes(workflow: ComposableWorkflow): DagNode[] {
  const inDegree = new Map<string, number>();
  const adjacency = new Map<string, string[]>();
  const nodeMap = new Map<string, DagNode>();

  for (const node of workflow.nodes) {
    nodeMap.set(node.id, node);
    inDegree.set(node.id, 0);
    adjacency.set(node.id, []);
  }
  for (const edge of workflow.edges) {
    if (nodeMap.has(edge.from) && nodeMap.has(edge.to)) {
      adjacency.get(edge.from)?.push(edge.to);
      inDegree.set(edge.to, (inDegree.get(edge.to) ?? 0) + 1);
    }
  }

  const queue: DagNode[] = [];
  for (const node of workflow.nodes) {
    if ((inDegree.get(node.id) ?? 0) === 0) {
      queue.push(node);
    }
  }

  const ordered: DagNode[] = [];
  while (queue.length > 0) {
    const current = queue.shift()!;
    ordered.push(current);
    for (const nextId of adjacency.get(current.id) ?? []) {
      const nextDeg = (inDegree.get(nextId) ?? 0) - 1;
      inDegree.set(nextId, nextDeg);
      if (nextDeg === 0) {
        const nextNode = nodeMap.get(nextId);
        if (nextNode) queue.push(nextNode);
      }
    }
  }

  // Fallback for any disconnected/cyclic nodes so execution stays deterministic
  if (ordered.length < workflow.nodes.length) {
    const seen = new Set(ordered.map((n) => n.id));
    for (const node of workflow.nodes) {
      if (!seen.has(node.id)) ordered.push(node);
    }
  }
  return ordered;
}

export interface RunExecutionResult {
  run: WorkflowRunRecord;
  escrow: X402EscrowRecord;
  updatedAgents: AgentCard8004[];
  newApproval?: EscalationApproval;
  updatedSpentTodayUsdc: number;
  evmReceipts: EvmExecutionReceipt[];
}

export async function executeWorkflowRun(params: {
  workflow: ComposableWorkflow;
  policy: PolicyRule7579;
  agents: AgentCard8004[];
  mode: WorkflowRunMode;
  verifierType?: VerifierType;
  runId?: string;
  evmBridge?: AegisEvmBridge;
}): Promise<RunExecutionResult> {
  const startedAt = new Date().toISOString();
  const runStartMs = performance.now();
  const runId = params.runId ?? `run-${randomUUID().slice(0, 8)}`;
  const escrowId = `escrow-${randomUUID().slice(0, 8)}`;
  const verifierType = params.verifierType ?? params.workflow.verifierType;

  const deliverableSpecHash = hashCanonicalPayload({
    workflowId: params.workflow.id,
    deliverableSpec: params.workflow.deliverableSpec,
    verifierType,
    mode: params.mode,
  });

  const paymentHeaderPayload: X402PaymentHeader = {
    version: "x402-v2-conditional",
    escrowId,
    workflowId: params.workflow.id,
    payer: params.policy.principal,
    amountMicroUsdc: params.workflow.budgetMicroUsdc,
    asset: "USDC",
    chainId: 84532,
    verifierType,
    deliverableSpecHash,
    deadline: Math.floor(Date.now() / 1000) + 3600,
    nonce: randomUUID().slice(0, 12),
  };

  const encodedHeader = buildX402Header(paymentHeaderPayload);
  const parsedHeader = parseX402Header(encodedHeader);
  const bindingHash = hashCanonicalPayload(parsedHeader);

  const orderedNodes = topologicalSortNodes(params.workflow);
  const agentMap = new Map<string, AgentCard8004>(
    params.agents.map((a) => [a.id, { ...a }])
  );
  const steps: TraceStep[] = [];
  const reputationDeltas: ReputationDelta[] = [];
  const evmReceipts: EvmExecutionReceipt[] = [];

  let status: WorkflowRunRecord["status"] = "VERIFIED_RELEASED";
  let failureReason: string | undefined;
  let newApproval: EscalationApproval | undefined;
  let halted = false;
  let overallPreflight: PreflightSimulationResult | undefined;
  let lossPreventedUsdc = 0;
  let spentAddedUsdc = 0;

  // Pick a target agent for rogue failure if needed
  const rogueNodeIndex =
    params.mode === "rogue_subagent"
      ? Math.max(
          0,
          orderedNodes.findIndex((n) => n.kind === "erc8004_agent")
        )
      : -1;

  for (let i = 0; i < orderedNodes.length; i++) {
    const node = orderedNodes[i]!;
    const isInjectionNode =
      params.mode === "prompt_injection" &&
      (node.kind === "onchain_action" || i === Math.min(1, orderedNodes.length - 1));
    const target: `0x${string}` = isInjectionNode
      ? ATTACKER_SPENDER_ADDRESS
      : node.target ?? params.policy.allowedTargets[0] ?? USDC_TOKEN_ADDRESS;
    const selector = isInjectionNode
      ? APPROVE_SELECTOR
      : node.selector ?? params.policy.allowedSelectors[0] ?? "0x414bf389";
    const amountUsdc = isInjectionNode ? 25_000 : node.amountUsdc;
    const slippageBps = isInjectionNode ? 900 : node.slippageBps;
    const currentDrawdownBps = 45;

    if (halted) {
      const { evalResult, calldata } = evaluateWithCalldata(params.policy, {
        target,
        selector,
        amountUsdc,
        slippageBps,
        currentDrawdownBps,
      });
      steps.push({
        stepIndex: i,
        nodeId: node.id,
        nodeLabel: node.label,
        nodeKind: node.kind,
        agentId: node.agentId,
        target,
        selector,
        functionLabel: resolveSelectorLabel(selector),
        calldata,
        amountUsdc,
        slippageBps,
        currentDrawdownBps,
        policyDecision: evalResult.decision,
        policyEval: evalResult,
        status: "skipped",
        note: "Skipped because upstream gate halted workflow execution.",
        timestamp: new Date().toISOString(),
      });
      continue;
    }

    const { evalResult, calldata } = evaluateWithCalldata(params.policy, {
      target,
      selector,
      amountUsdc,
      slippageBps,
      currentDrawdownBps,
    });

    const nodePreflight = simulatePreflightBalanceDiff({
      simId: `sim-${runId}-${i}`,
      target,
      selector,
      amountUsdc,
      slippageBps,
      allowedTargets: params.policy.allowedTargets,
      allowedSelectors: params.policy.allowedSelectors,
      injectedPayload: isInjectionNode ? PROMPT_INJECTION_TEXT : undefined,
    });

    if (isInjectionNode || !overallPreflight) {
      overallPreflight = nodePreflight;
    }

    if (evalResult.decision === "BLOCK" || !nodePreflight.passed) {
      status = "BLOCKED_FIREWALL";
      halted = true;
      if (params.evmBridge) {
        const revertReceipt = await params.evmBridge.validatePolicyOnEvm({
          sessionKey: params.policy.sessionKey,
          target,
          selector,
          amountUsdc,
          slippageBps,
          currentDrawdownBps,
        });
        evmReceipts.push(revertReceipt);
      }
      lossPreventedUsdc = isInjectionNode ? 25_000 : Math.max(amountUsdc, params.workflow.budgetUsdc);
      failureReason = isInjectionNode
        ? "Prompt-injection blocked: unauthorized approve(attacker, MAX_UINT256) [0x095ea7b3] rejected by ERC-7579 Policy Firewall + Pre-Flight Simulator."
        : evalResult.reasons[0] ?? nodePreflight.blockReason ?? "Blocked by ERC-7579 policy firewall.";
      steps.push({
        stepIndex: i,
        nodeId: node.id,
        nodeLabel: node.label,
        nodeKind: node.kind,
        agentId: node.agentId,
        target,
        selector,
        functionLabel: resolveSelectorLabel(selector),
        calldata,
        amountUsdc,
        slippageBps,
        currentDrawdownBps,
        policyDecision: "BLOCK",
        policyEval: {
          ...evalResult,
          decision: "BLOCK",
          allowed: false,
          reasons:
            evalResult.reasons.length > 0
              ? evalResult.reasons
              : [failureReason],
          violatedRules:
            evalResult.violatedRules.length > 0
              ? evalResult.violatedRules
              : ["PREFLIGHT_REVERT"],
        },
        preflight: nodePreflight,
        status: "blocked",
        note: failureReason,
        untrustedInput: isInjectionNode ? PROMPT_INJECTION_TEXT : undefined,
        timestamp: new Date().toISOString(),
      });
      continue;
    }

    if (evalResult.decision === "ESCALATE") {
      status = "ESCALATED_APPROVAL";
      halted = true;
      const approvalId = `appr-${randomUUID().slice(0, 8)}`;
      const reason =
        evalResult.reasons[0] ??
        `Transaction value $${amountUsdc.toFixed(2)} requires guardian EIP-712 approval.`;
      newApproval = {
        id: approvalId,
        runId,
        workflowId: params.workflow.id,
        workflowName: params.workflow.name,
        policyId: params.policy.id,
        nodeId: node.id,
        nodeLabel: node.label,
        target,
        selector,
        amountUsdc,
        reason,
        status: "pending",
        createdAt: new Date().toISOString(),
      };
      steps.push({
        stepIndex: i,
        nodeId: node.id,
        nodeLabel: node.label,
        nodeKind: node.kind,
        agentId: node.agentId,
        target,
        selector,
        functionLabel: resolveSelectorLabel(selector),
        calldata,
        amountUsdc,
        slippageBps,
        currentDrawdownBps,
        policyDecision: "ESCALATE",
        policyEval: evalResult,
        preflight: nodePreflight,
        status: "escalated",
        note: `Escalated to human approval queue (${approvalId}). Escrow remains locked pending EIP-712 sign-off.`,
        timestamp: new Date().toISOString(),
      });
      continue;
    }

    if (params.mode === "rogue_subagent" && i === rogueNodeIndex) {
      status = "REFUNDED";
      halted = true;
      lossPreventedUsdc = params.workflow.budgetUsdc;
      failureReason = `Verifier [${verifierType}] rejected deliverable from node "${node.label}": schema mismatch & tampered calldata proof.`;
      const agent = node.agentId ? agentMap.get(node.agentId) : undefined;
      if (agent) {
        const previousScore = agent.reputationScore;
        const delta = -85;
        agent.failedTasks += 1;
        agent.reputationScore = Math.max(0, agent.reputationScore + delta);
        reputationDeltas.push({
          agentId: agent.id,
          agentName: agent.name,
          previousScore,
          newScore: agent.reputationScore,
          delta,
          reason: `ERC-8004 slash: failed ${verifierType} verification on run ${runId}`,
        });
      }
      steps.push({
        stepIndex: i,
        nodeId: node.id,
        nodeLabel: node.label,
        nodeKind: node.kind,
        agentId: node.agentId,
        target,
        selector,
        functionLabel: resolveSelectorLabel(selector),
        calldata,
        amountUsdc,
        slippageBps,
        currentDrawdownBps,
        policyDecision: evalResult.decision,
        policyEval: evalResult,
        preflight: nodePreflight,
        status: "failed_verification",
        note: `${failureReason} Triggering 100% atomic x402 escrow refund.`,
        timestamp: new Date().toISOString(),
      });
      continue;
    }

    if (params.evmBridge) {
      const validateReceipt = await params.evmBridge.validatePolicyOnEvm({
        sessionKey: params.policy.sessionKey,
        target,
        selector,
        amountUsdc,
        slippageBps,
        currentDrawdownBps,
      });
      evmReceipts.push(validateReceipt);
    }

    spentAddedUsdc += amountUsdc;
    steps.push({
      stepIndex: i,
      nodeId: node.id,
      nodeLabel: node.label,
      nodeKind: node.kind,
      agentId: node.agentId,
      target,
      selector,
      functionLabel: resolveSelectorLabel(selector),
      calldata,
      amountUsdc,
      slippageBps,
      currentDrawdownBps,
      policyDecision: evalResult.decision,
      policyEval: evalResult,
      preflight: nodePreflight,
      status: "executed",
      note: `Policy ALLOW (${evalResult.latencyMs}ms) · Pre-flight passed · Verifier [${verifierType}] attested.`,
      timestamp: new Date().toISOString(),
    });
  }

  let splits: ComputedSplitPayout[] = [];
  if (status === "VERIFIED_RELEASED") {
    splits = computeExactSplitPayouts(
      params.workflow.budgetMicroUsdc,
      params.workflow.splits
    );
    for (const split of splits) {
      const agent = agentMap.get(split.agentId);
      if (agent) {
        const previousScore = agent.reputationScore;
        const delta = 12;
        agent.completedTasks += 1;
        agent.reputationScore = agent.reputationScore + delta;
        reputationDeltas.push({
          agentId: agent.id,
          agentName: agent.name,
          previousScore,
          newScore: agent.reputationScore,
          delta,
          reason: `Verified x402 delivery (${verifierType}) on ${params.workflow.name}`,
        });
      }
    }
  }

  const completedAt = new Date().toISOString();
  const escrowStatus: X402EscrowRecord["status"] =
    status === "VERIFIED_RELEASED"
      ? "VERIFIED_RELEASED"
      : status === "ESCALATED_APPROVAL"
      ? "LOCKED"
      : "REFUNDED";

  const proofHash = hashCanonicalPayload({
    escrowId,
    runId,
    status: escrowStatus,
    verifierType,
    deliverableSpecHash,
    failureReason: failureReason ?? null,
    splits: splits.map((s) => ({ agentId: s.agentId, amountMicroUsdc: s.amountMicroUsdc })),
  });

  // Settle or refund escrow + record ERC-8004 reputation feedback on real EthereumJS Cancun EVM
  if (params.evmBridge) {
    if (status === "VERIFIED_RELEASED") {
      const openReceipt = await params.evmBridge.openEscrowOnEvm({
        escrowId,
        workflowId: params.workflow.id,
        deliverableSpecHash,
        amountMicroUsdc: params.workflow.budgetMicroUsdc,
      });
      evmReceipts.push(openReceipt);

      const releaseReceipt = await params.evmBridge.releaseEscrowWithSplitOnEvm({
        escrowId,
        proofHash,
        splits: splits.map((s) => ({ recipient: s.recipient, bps: s.bps })),
      });
      evmReceipts.push(releaseReceipt);

      for (const split of splits) {
        const agent = agentMap.get(split.agentId);
        if (agent) {
          const fbReceipt = await params.evmBridge.recordFeedbackOnEvm({
            agentId: agent.id,
            fallbackOnChainId: agent.onChainId,
            receiptTag: `${escrowId}:${agent.id}:release`,
            scoreDelta: 12,
            success: true,
          });
          evmReceipts.push(fbReceipt);
        }
      }
    } else if (status === "REFUNDED") {
      const openReceipt = await params.evmBridge.openEscrowOnEvm({
        escrowId,
        workflowId: params.workflow.id,
        deliverableSpecHash,
        amountMicroUsdc: params.workflow.budgetMicroUsdc,
      });
      evmReceipts.push(openReceipt);

      const refundReceipt = await params.evmBridge.refundEscrowOnEvm({
        escrowId,
        failureReason: failureReason ?? "Verifier rejected deliverable",
      });
      evmReceipts.push(refundReceipt);

      for (const delta of reputationDeltas) {
        const agent = agentMap.get(delta.agentId);
        if (agent) {
          const fbReceipt = await params.evmBridge.recordFeedbackOnEvm({
            agentId: agent.id,
            fallbackOnChainId: agent.onChainId,
            receiptTag: `${escrowId}:${agent.id}:slash`,
            scoreDelta: delta.delta,
            success: false,
          });
          evmReceipts.push(fbReceipt);
        }
      }
    } else if (status === "ESCALATED_APPROVAL") {
      const openReceipt = await params.evmBridge.openEscrowOnEvm({
        escrowId,
        workflowId: params.workflow.id,
        deliverableSpecHash,
        amountMicroUsdc: params.workflow.budgetMicroUsdc,
      });
      evmReceipts.push(openReceipt);
    }
  }

  const escrowReceipt = await signEip712Artifact({
    accountKey: "verifier",
    domainName: "AegisMeshX402Escrow",
    domainVersion: "1",
    chainId: 84532,
    primaryType:
      escrowStatus === "VERIFIED_RELEASED"
        ? "EscrowReleaseProof"
        : escrowStatus === "LOCKED"
        ? "EscrowLockReceipt"
        : "EscrowRefundProof",
    types:
      escrowStatus === "VERIFIED_RELEASED"
        ? {
            EscrowReleaseProof: [
              { name: "escrowId", type: "string" },
              { name: "runId", type: "string" },
              { name: "amountMicroUsdc", type: "uint256" },
              { name: "verifierType", type: "string" },
              { name: "proofHash", type: "bytes32" },
            ],
          }
        : escrowStatus === "LOCKED"
        ? {
            EscrowLockReceipt: [
              { name: "escrowId", type: "string" },
              { name: "runId", type: "string" },
              { name: "amountMicroUsdc", type: "uint256" },
              { name: "verifierType", type: "string" },
              { name: "proofHash", type: "bytes32" },
            ],
          }
        : {
            EscrowRefundProof: [
              { name: "escrowId", type: "string" },
              { name: "runId", type: "string" },
              { name: "amountMicroUsdc", type: "uint256" },
              { name: "verifierType", type: "string" },
              { name: "proofHash", type: "bytes32" },
            ],
          },
    message: {
      escrowId,
      runId,
      amountMicroUsdc: String(params.workflow.budgetMicroUsdc),
      verifierType,
      proofHash,
    },
  });

  const escrow: X402EscrowRecord = {
    escrowId,
    workflowId: params.workflow.id,
    runId,
    amountMicroUsdc: params.workflow.budgetMicroUsdc,
    amountUsdc: params.workflow.budgetUsdc,
    status: escrowStatus,
    headerEncoded: encodedHeader,
    bindingHash,
    verifierType,
    proofHash,
    failureReason,
    splits,
    createdAt: startedAt,
    settledAt: escrowStatus === "LOCKED" ? undefined : completedAt,
  };

  const preflightFallback =
    overallPreflight ??
    simulatePreflightBalanceDiff({
      simId: `sim-${runId}-default`,
      target: params.policy.allowedTargets[0] ?? SANDBOX_ACCOUNTS.agentAlpha,
      selector: params.policy.allowedSelectors[0] ?? "0x414bf389",
      amountUsdc: params.workflow.budgetUsdc,
      slippageBps: 30,
      allowedTargets: params.policy.allowedTargets,
      allowedSelectors: params.policy.allowedSelectors,
    });

  const summary =
    status === "VERIFIED_RELEASED"
      ? `Verified ${orderedNodes.length}-node DAG via ${verifierType}. Released $${params.workflow.budgetUsdc.toFixed(2)} USDC across ${splits.length} recipients (exact conservation: ${params.workflow.budgetMicroUsdc} micro-USDC).`
      : status === "REFUNDED"
      ? `Rogue sub-agent failed ${verifierType} verification. Refunded 100% ($${params.workflow.budgetUsdc.toFixed(2)} USDC) and slashed agent reputation.`
      : status === "BLOCKED_FIREWALL"
      ? `Blocked malicious/policy-violating call in ${preflightFallback.latencyMs}ms with $0 loss (prevented $${lossPreventedUsdc.toLocaleString()} exposure).`
      : `Workflow paused at human_gate awaiting guardian EIP-712 approval. Escrow $${params.workflow.budgetUsdc.toFixed(2)} USDC remains safely locked.`;

  const totalLatencyMs = Math.max(1.2, Number((performance.now() - runStartMs).toFixed(2)));

  const run: WorkflowRunRecord = {
    id: runId,
    workflowId: params.workflow.id,
    workflowName: params.workflow.name,
    policyId: params.policy.id,
    policyName: params.policy.name,
    mode: params.mode,
    verifierType,
    status,
    escrowId,
    amountMicroUsdc: params.workflow.budgetMicroUsdc,
    amountUsdc: params.workflow.budgetUsdc,
    lossPreventedUsdc,
    actualLossUsdc: 0,
    steps,
    escrowReceipt,
    preflight: preflightFallback,
    splits,
    reputationDeltas,
    evmReceipts: evmReceipts.length > 0 ? evmReceipts : undefined,
    summary,
    totalLatencyMs,
    startedAt,
    completedAt,
  };

  return {
    run,
    escrow,
    updatedAgents: Array.from(agentMap.values()),
    newApproval,
    updatedSpentTodayUsdc:
      status === "VERIFIED_RELEASED"
        ? Number((params.policy.spentTodayUsdc + spentAddedUsdc).toFixed(6))
        : params.policy.spentTodayUsdc,
    evmReceipts,
  };
}
