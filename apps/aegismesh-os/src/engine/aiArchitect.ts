import { randomUUID } from "node:crypto";
import { AiAdapter } from "@hackathon/core";
import type { AgentCard8004, PolicyRule7579 } from "@hackathon/web3-core";
import { z } from "zod";
import type { ComposableWorkflow, VerifierType } from "../shared/types.js";

const AiWorkflowNodeSchema = z.object({
  id: z.string().min(1).max(40),
  label: z.string().min(2).max(90),
  kind: z.enum(["mcp_tool", "erc8004_agent", "onchain_action", "human_gate"]),
  amountRatio: z.number().min(0).max(1),
  slippageBps: z.number().int().min(0).max(150).default(25),
  description: z.string().min(3).max(240),
});

const AiWorkflowPlanSchema = z.object({
  name: z.string().min(3).max(120),
  description: z.string().min(8).max(420),
  category: z.string().min(2).max(60),
  budgetUsdc: z.number().positive().max(2500),
  verifierType: z.enum([
    "schema_deterministic",
    "fork_sim_proof",
    "zktls_proof",
    "optimistic_jury",
  ]),
  deliverableSpec: z.string().min(4).max(240),
  nodes: z.array(AiWorkflowNodeSchema).min(2).max(5),
});

type AiWorkflowPlan = z.infer<typeof AiWorkflowPlanSchema>;

function pickVerifier(prompt: string): VerifierType {
  const p = prompt.toLowerCase();
  if (p.includes("zktls") || p.includes("tls") || p.includes("intel") || p.includes("news") || p.includes("forum")) {
    return "zktls_proof";
  }
  if (p.includes("dao") || p.includes("jury") || p.includes("governance") || p.includes("treasury")) {
    return "optimistic_jury";
  }
  if (p.includes("schema") || p.includes("json") || p.includes("report") || p.includes("index")) {
    return "schema_deterministic";
  }
  return "fork_sim_proof";
}

function buildDeterministicPlan(prompt: string): AiWorkflowPlan {
  const lower = prompt.toLowerCase();
  const verifierType = pickVerifier(prompt);
  const amountMatch = prompt.match(/\$\s*(\d+(?:\.\d+)?)/) ?? prompt.match(/(\d+(?:\.\d+)?)\s*usdc/i);
  const parsedBudget = amountMatch ? Number(amountMatch[1]) : 90;
  const budgetUsdc = Math.max(10, Math.min(450, Number.isFinite(parsedBudget) ? parsedBudget : 90));

  const isSecurity = lower.includes("audit") || lower.includes("security") || lower.includes("exploit") || lower.includes("mev");
  const isArb = lower.includes("arb") || lower.includes("swap") || lower.includes("dex") || lower.includes("hedge") || lower.includes("yield");
  const isIntel = lower.includes("intel") || lower.includes("research") || lower.includes("sentiment") || lower.includes("feed");
  const needsHumanGate = lower.includes("human") || lower.includes("approval") || lower.includes("guardian") || budgetUsdc >= 250;

  const category = isSecurity
    ? "Security Ops"
    : isArb
    ? "DeFi Execution"
    : isIntel
    ? "Research & Intel"
    : "AI Architected DAG";

  const trimmedPrompt = prompt.trim().slice(0, 72);
  const titlePrefix = isSecurity
    ? "Guardian Audit DAG"
    : isArb
    ? "Adaptive Liquidity DAG"
    : isIntel
    ? "Verified Intel DAG"
    : "Autonomous Mesh DAG";

  const nodes: AiWorkflowPlan["nodes"] = [
    {
      id: "n-intake",
      label: isSecurity ? "Bytecode Scan MCP" : isIntel ? "Source Feed MCP" : "Market Quote MCP",
      kind: "mcp_tool",
      amountRatio: 0.2,
      slippageBps: 18,
      description: `Ingests verified state inputs for: ${trimmedPrompt}`,
    },
    {
      id: "n-analyze",
      label: isSecurity ? "Threat Triage Agent" : isArb ? "Route Optimizer Agent" : "Signal Synthesizer",
      kind: "erc8004_agent",
      amountRatio: 0.45,
      slippageBps: 24,
      description: "Executes bounded synthesis inside ERC-7579 sandbox session.",
    },
  ];

  if (needsHumanGate) {
    nodes.push({
      id: "n-gate",
      label: "Guardian Human Gate",
      kind: "human_gate",
      amountRatio: 0.85,
      slippageBps: 20,
      description: "Pauses for guardian EIP-712 sign-off before capital settlement.",
    });
  }

  nodes.push({
    id: "n-settle",
    label: "x402 Verify & Settle",
    kind: "onchain_action",
    amountRatio: 1,
    slippageBps: 25,
    description: `Verifies ${verifierType} attestation and distributes exact micro-USDC splits.`,
  });

  return {
    name: `${titlePrefix} — ${trimmedPrompt.slice(0, 36)}`,
    description: `AI-architected composable DAG generated from prompt: "${prompt.trim()}". Enforces ERC-7579 guardrails and ${verifierType} escrow release.`,
    category,
    budgetUsdc,
    verifierType,
    deliverableSpec: `Verified ${verifierType} proof + deterministic output bundle for ${category}`,
    nodes,
  };
}

export interface AiArchitectResult {
  workflow: ComposableWorkflow;
  aiMode: "live" | "deterministic-fallback";
  provider: "gemini" | "openai" | "local-engine";
  note?: string;
}

export async function architectWorkflowWithAi(params: {
  prompt: string;
  agents: AgentCard8004[];
  policy: PolicyRule7579;
}): Promise<AiArchitectResult> {
  const ai = new AiAdapter();
  const result = await ai.analyzeStructured<AiWorkflowPlan>({
    systemPrompt:
      "You are the AegisMesh OS DAG Architect. Output ONLY valid JSON matching: { name, description, category, budgetUsdc, verifierType ('schema_deterministic'|'fork_sim_proof'|'zktls_proof'|'optimistic_jury'), deliverableSpec, nodes: [{ id, label, kind ('mcp_tool'|'erc8004_agent'|'onchain_action'|'human_gate'), amountRatio (0..1), slippageBps (0..150), description }] (2-5 nodes) }. Ensure budgetUsdc <= 450.",
    userPrompt: `Design a safe ERC-7579 guarded multi-agent workflow DAG for: ${params.prompt}`,
    fallback: () => buildDeterministicPlan(params.prompt),
    validate: (raw) => AiWorkflowPlanSchema.parse(raw),
  });

  const plan = result.output;
  const agentA = params.agents[0]!;
  const agentB = params.agents[1] ?? agentA;
  const agentV = params.agents[3] ?? params.agents[2] ?? agentA;

  const targetDefault = params.policy.allowedTargets[0] ?? "0x2626664c2603336E57B271c5C0b26F421741e481";
  const selectors = params.policy.allowedSelectors.filter((s) => s.toLowerCase() !== "0x095ea7b3");
  const budgetMicroUsdc = Math.round(plan.budgetUsdc * 1_000_000);
  const budgetUsdc = Number((budgetMicroUsdc / 1_000_000).toFixed(6));

  const xStep = plan.nodes.length > 1 ? Math.floor(480 / (plan.nodes.length - 1)) : 0;
  const nodes = plan.nodes.map((n, idx) => ({
    id: n.id || `n-${idx + 1}`,
    label: n.label,
    kind: n.kind,
    agentId:
      n.kind === "erc8004_agent"
        ? idx % 2 === 0
          ? agentA.id
          : agentB.id
        : n.kind === "onchain_action"
        ? agentV.id
        : undefined,
    toolName: n.kind === "mcp_tool" ? "dex.quote_depth" : undefined,
    target: targetDefault,
    selector: selectors[idx % Math.max(1, selectors.length)] ?? "0x414bf389",
    amountUsdc: Number(Math.max(1, budgetUsdc * n.amountRatio).toFixed(2)),
    slippageBps: n.slippageBps,
    description: n.description,
    position: {
      x: 40 + idx * xStep,
      y: idx % 2 === 0 ? 115 : 85,
    },
  }));

  const edges = nodes.slice(0, -1).map((node, idx) => ({
    id: `e-ai-${idx + 1}`,
    from: node.id,
    to: nodes[idx + 1]!.id,
    condition: idx === nodes.length - 2 ? "proof_valid" : "schema_ok",
  }));

  const workflow: ComposableWorkflow = {
    id: `wf-ai-${randomUUID().slice(0, 8)}`,
    name: plan.name,
    description: plan.description,
    category: plan.category,
    budgetMicroUsdc,
    budgetUsdc,
    verifierType: plan.verifierType,
    deliverableSpec: plan.deliverableSpec,
    splits: [
      { agentId: agentA.id, recipient: agentA.operator, bps: 4000, role: "Primary Agent" },
      { agentId: agentB.id, recipient: agentB.operator, bps: 4000, role: "Executor Agent" },
      { agentId: agentV.id, recipient: agentV.operator, bps: 2000, role: "Attestation Verifier" },
    ],
    nodes,
    edges,
    createdAt: new Date().toISOString(),
  };

  return {
    workflow,
    aiMode: result.mode,
    provider: result.provider,
    note: result.note,
  };
}
