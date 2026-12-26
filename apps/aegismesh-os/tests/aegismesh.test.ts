import { describe, expect, it } from "vitest";
import {
  buildX402Header,
  computeExactSplitPayouts,
  parseX402Header,
  SANDBOX_ACCOUNTS,
  verifyEip712Artifact,
} from "@hackathon/web3-core";
import { AuditChain, type ApiResponse, type AuditBundle } from "@hackathon/core";
import { createApp } from "../src/server/app.js";
import {
  APPROVE_SELECTOR,
  ATTACKER_SPENDER_ADDRESS,
  PROMPT_INJECTION_TEXT,
  simulatePreflightBalanceDiff,
} from "../src/engine/preflightReplay.js";
import { createBaseSeedState } from "../src/server/seed.js";
import type {
  AegisMeshSnapshot,
  ComposableWorkflow,
  ContractsBundleResponse,
  EscalationApproval,
  ReplayDiffResult,
  SessionGrant7715,
  WorkflowRunRecord,
} from "../src/shared/types.js";
import type { AgentCard8004, PolicyRule7579, X402EscrowRecord } from "@hackathon/web3-core";

async function jsonOf<T>(res: Response): Promise<ApiResponse<T>> {
  return (await res.json()) as ApiResponse<T>;
}

describe("AegisMesh OS — Engine & Unit Guarantees", () => {
  it("encodes and decodes x402 conditional payment headers losslessly", () => {
    const encoded = buildX402Header({
      version: "x402-v2-conditional",
      escrowId: "escrow-unit-1",
      workflowId: "wf-yield-dag",
      payer: SANDBOX_ACCOUNTS.principal,
      amountMicroUsdc: 85_000_003,
      asset: "USDC",
      chainId: 84532,
      verifierType: "zktls_proof",
      deliverableSpecHash: `0x${"ab".repeat(32)}`,
      deadline: 1_900_000_000,
      nonce: "nonce123",
    });
    const decoded = parseX402Header(encoded);
    expect(decoded.version).toBe("x402-v2-conditional");
    expect(decoded.amountMicroUsdc).toBe(85_000_003);
    expect(decoded.verifierType).toBe("zktls_proof");
  });

  it("conserves exact integer micro-USDC splits including remainder wei", () => {
    const total = 85_000_003;
    const splits = computeExactSplitPayouts(total, [
      { agentId: "a", recipient: SANDBOX_ACCOUNTS.agentAlpha, bps: 3333, role: "A" },
      { agentId: "b", recipient: SANDBOX_ACCOUNTS.agentBeta, bps: 3333, role: "B" },
      { agentId: "c", recipient: SANDBOX_ACCOUNTS.verifier, bps: 3334, role: "C" },
    ]);
    const sum = splits.reduce((acc, s) => acc + s.amountMicroUsdc, 0);
    expect(sum).toBe(total);
  });

  it("rejects split basis points that do not sum to 10000", () => {
    expect(() =>
      computeExactSplitPayouts(1_000_000, [
        { agentId: "a", recipient: SANDBOX_ACCOUNTS.agentAlpha, bps: 5000, role: "A" },
      ])
    ).toThrow(/10000/);
  });

  it("pre-flight balance-diff simulator blocks prompt-injection approve(MAX_UINT256) in <5ms", () => {
    const seed = createBaseSeedState();
    const strict = seed.policies[0]!;
    const sim = simulatePreflightBalanceDiff({
      simId: "sim-unit-inj",
      target: ATTACKER_SPENDER_ADDRESS,
      selector: APPROVE_SELECTOR,
      amountUsdc: 25_000,
      slippageBps: 900,
      allowedTargets: strict.allowedTargets,
      allowedSelectors: strict.allowedSelectors,
      injectedPayload: PROMPT_INJECTION_TEXT,
    });
    expect(sim.passed).toBe(false);
    expect(sim.threatType).toBe("PROMPT_INJECTION_UNLIMITED_APPROVAL");
    expect(sim.selector).toBe("0x095ea7b3");
    expect(sim.latencyMs).toBeLessThan(5);
    expect(sim.blockReason).toContain("0x095ea7b3");
  });

  it("pre-flight balance-diff simulator detects high MEV slippage exploits", () => {
    const seed = createBaseSeedState();
    const strict = seed.policies[0]!;
    const sim = simulatePreflightBalanceDiff({
      simId: "sim-unit-slip",
      target: strict.allowedTargets[0]!,
      selector: strict.allowedSelectors[0]!,
      amountUsdc: 100,
      slippageBps: 420,
      allowedTargets: strict.allowedTargets,
      allowedSelectors: strict.allowedSelectors,
    });
    expect(sim.passed).toBe(false);
    expect(sim.threatType).toBe("SLIPPAGE_EXPLOIT");
  });

  it("pre-flight balance-diff simulator passes benign allowlisted transactions", () => {
    const seed = createBaseSeedState();
    const strict = seed.policies[0]!;
    const sim = simulatePreflightBalanceDiff({
      simId: "sim-unit-ok",
      target: strict.allowedTargets[0]!,
      selector: strict.allowedSelectors[0]!,
      amountUsdc: 50,
      slippageBps: 25,
      allowedTargets: strict.allowedTargets,
      allowedSelectors: strict.allowedSelectors,
    });
    expect(sim.passed).toBe(true);
    expect(sim.threatType).toBe("NONE");
    expect(sim.balanceDiffs.some((d) => d.delta === -50)).toBe(true);
  });
});

describe("AegisMesh OS — Full API Integration (:memory:)", () => {
  it("GET /api/health reports healthy aegismesh-os with 3 compiled contracts", async () => {
    const app = createApp({ dataDir: ":memory:" });
    const res = await app.request("/api/health");
    expect(res.status).toBe(200);
    const body = await jsonOf<{ service: string; contractsCompiled: number; auditIntegrity: boolean }>(res);
    expect(body.ok).toBe(true);
    expect(body.data?.service).toBe("aegismesh-os");
    expect(body.data?.contractsCompiled).toBe(3);
    expect(body.data?.auditIntegrity).toBe(true);
  });

  it("GET /api/state hydrates 3 workflows, 4 ERC-8004 agents, 2 policies, 2 signed sessions, 1 pending approval", async () => {
    const app = createApp({ dataDir: ":memory:" });
    const res = await app.request("/api/state");
    expect(res.status).toBe(200);
    const body = await jsonOf<AegisMeshSnapshot>(res);
    expect(body.data?.workflows.length).toBe(3);
    expect(body.data?.agents.length).toBe(4);
    expect(body.data?.policies.length).toBe(2);
    expect(body.data?.sessions.length).toBe(2);
    expect(body.data?.approvals.filter((a) => a.status === "pending").length).toBe(1);
    const firstSig = body.data?.sessions[0]?.signatureEnvelope;
    expect(firstSig).toBeDefined();
    expect(await verifyEip712Artifact(firstSig!)).toBe(true);
  });

  it("GET /api/contracts compiles ERC7579PolicyGuard, X402ConditionalEscrow, ERC8004AgentRegistry with 0 errors", async () => {
    const app = createApp({ dataDir: ":memory:" });
    const res = await app.request("/api/contracts");
    expect(res.status).toBe(200);
    const body = await jsonOf<ContractsBundleResponse>(res);
    const names = body.data?.contracts.map((c) => c.name);
    expect(names).toEqual([
      "ERC7579PolicyGuard",
      "X402ConditionalEscrow",
      "ERC8004AgentRegistry",
    ]);
    for (const contract of body.data?.contracts ?? []) {
      expect(contract.errors).toEqual([]);
      expect(contract.bytecodeSizeBytes).toBeGreaterThan(100);
      expect(Object.keys(contract.selectors).length).toBeGreaterThan(2);
    }
  });

  it("POST /api/workflows/:id/run (normal) settles exact micro-USDC splits & boosts ERC-8004 reputation", async () => {
    const app = createApp({ dataDir: ":memory:" });
    const before = await jsonOf<AegisMeshSnapshot>(await app.request("/api/state"));
    const alphaBefore = before.data!.agents.find((a) => a.id === "agent-alpha")!.reputationScore;

    const runRes = await app.request("/api/workflows/wf-intel-pipe/run", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mode: "normal", policyId: "pol-strict" }),
    });
    expect(runRes.status).toBe(200);
    const body = await jsonOf<{ run: WorkflowRunRecord; escrow: X402EscrowRecord }>(runRes);
    expect(body.data?.run.status).toBe("VERIFIED_RELEASED");
    expect(body.data?.escrow.status).toBe("VERIFIED_RELEASED");
    const splitSum = body.data!.escrow.splits.reduce((acc, s) => acc + s.amountMicroUsdc, 0);
    expect(splitSum).toBe(85_000_003);
    expect(await verifyEip712Artifact(body.data!.run.escrowReceipt!)).toBe(true);

    const after = await jsonOf<AegisMeshSnapshot>(await app.request("/api/state"));
    const alphaAfter = after.data!.agents.find((a) => a.id === "agent-alpha")!.reputationScore;
    expect(alphaAfter).toBe(alphaBefore + 12);
  });

  it("POST /api/workflows/:id/run (rogue_subagent) refunds 100% escrow & slashes ERC-8004 reputation", async () => {
    const app = createApp({ dataDir: ":memory:" });
    const before = await jsonOf<AegisMeshSnapshot>(await app.request("/api/state"));
    const alphaBefore = before.data!.agents.find((a) => a.id === "agent-alpha")!.reputationScore;

    const runRes = await app.request("/api/workflows/wf-yield-dag/run", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mode: "rogue_subagent", policyId: "pol-strict" }),
    });
    expect(runRes.status).toBe(200);
    const body = await jsonOf<{ run: WorkflowRunRecord; escrow: X402EscrowRecord }>(runRes);
    expect(body.data?.run.status).toBe("REFUNDED");
    expect(body.data?.escrow.status).toBe("REFUNDED");
    expect(body.data?.escrow.splits).toEqual([]);
    expect(body.data?.run.actualLossUsdc).toBe(0);

    const after = await jsonOf<AegisMeshSnapshot>(await app.request("/api/state"));
    const alphaAfter = after.data!.agents.find((a) => a.id === "agent-alpha")!.reputationScore;
    expect(alphaAfter).toBe(alphaBefore - 85);
  });

  it("POST /api/workflows/:id/run (prompt_injection) blocks selector 0x095ea7b3 with $0 loss", async () => {
    const app = createApp({ dataDir: ":memory:" });
    const runRes = await app.request("/api/workflows/wf-yield-dag/run", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mode: "prompt_injection", policyId: "pol-strict" }),
    });
    expect(runRes.status).toBe(200);
    const body = await jsonOf<{ run: WorkflowRunRecord; escrow: X402EscrowRecord }>(runRes);
    expect(body.data?.run.status).toBe("BLOCKED_FIREWALL");
    expect(body.data?.run.actualLossUsdc).toBe(0);
    expect(body.data?.run.lossPreventedUsdc).toBeGreaterThanOrEqual(25_000);
    expect(body.data?.run.steps.some((s) => s.selector === "0x095ea7b3" && s.status === "blocked")).toBe(true);
    expect(body.data?.escrow.status).toBe("REFUNDED");
  });

  it("escalates high-value DAO workflow under strict policy and creates pending approval", async () => {
    const app = createApp({ dataDir: ":memory:" });
    const runRes = await app.request("/api/workflows/wf-dao-settle/run", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mode: "normal", policyId: "pol-strict" }),
    });
    expect(runRes.status).toBe(200);
    const body = await jsonOf<{ run: WorkflowRunRecord; newApproval?: EscalationApproval }>(runRes);
    expect(body.data?.run.status).toBe("ESCALATED_APPROVAL");
    expect(body.data?.newApproval?.status).toBe("pending");
  });

  it("POST /api/sessions/:id/revoke triggers kill switch, blocks subsequent runs, and returns 409 on double revoke", async () => {
    const app = createApp({ dataDir: ":memory:" });
    const revokeRes = await app.request("/api/sessions/sess-seed-1/revoke", { method: "POST" });
    expect(revokeRes.status).toBe(200);
    const revokedBody = await jsonOf<{ session: SessionGrant7715; policy?: PolicyRule7579 }>(revokeRes);
    expect(revokedBody.data?.session.status).toBe("revoked");
    expect(revokedBody.data?.policy?.active).toBe(false);

    // Double revoke must return 409
    const doubleRes = await app.request("/api/sessions/sess-seed-1/revoke", { method: "POST" });
    expect(doubleRes.status).toBe(409);

    // Workflow using revoked policy must be blocked immediately
    const runRes = await app.request("/api/workflows/wf-yield-dag/run", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mode: "normal", policyId: "pol-strict" }),
    });
    const runBody = await jsonOf<{ run: WorkflowRunRecord }>(runRes);
    expect(runBody.data?.run.status).toBe("BLOCKED_FIREWALL");
    expect(runBody.data?.run.steps[0]?.policyEval.violatedRules).toContain("SESSION_REVOKED");
  });

  it("POST /api/approvals/:id/decide signs EIP-712 receipt and returns 409 on replay decision", async () => {
    const app = createApp({ dataDir: ":memory:" });
    const decideRes = await app.request("/api/approvals/appr-001/decide", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ decision: "approve", reviewer: "treasury-guardian" }),
    });
    expect(decideRes.status).toBe(200);
    const body = await jsonOf<{ approval: EscalationApproval }>(decideRes);
    expect(body.data?.approval.status).toBe("approved");
    expect(await verifyEip712Artifact(body.data!.approval.decisionReceipt!)).toBe(true);

    const replayRes = await app.request("/api/approvals/appr-001/decide", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ decision: "reject", reviewer: "attacker" }),
    });
    expect(replayRes.status).toBe(409);
  });

  it("POST /api/policies and PATCH /api/policies/:id modify ERC-7579 guardrails cleanly", async () => {
    const app = createApp({ dataDir: ":memory:" });
    const createRes = await app.request("/api/policies", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: "Ultra-Tight Canary",
        maxPerTxUsdc: 25,
        maxDailyUsdc: 100,
        maxSlippageBps: 15,
        maxDrawdownBps: 50,
        humanApprovalThresholdUsdc: 15,
        allowedTargets: ["0x2626664c2603336E57B271c5C0b26F421741e481"],
        allowedSelectors: ["0x414bf389"],
      }),
    });
    expect(createRes.status).toBe(201);
    const created = await jsonOf<{ policy: PolicyRule7579 }>(createRes);

    const patchRes = await app.request(`/api/policies/${created.data!.policy.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ maxPerTxUsdc: 35, maxSlippageBps: 20 }),
    });
    expect(patchRes.status).toBe(200);
    const patched = await jsonOf<PolicyRule7579>(patchRes);
    expect(patched.data?.maxPerTxUsdc).toBe(35);
    expect(patched.data?.maxSlippageBps).toBe(20);
  });

  it("POST /api/replay produces deterministic step-by-step verdict drift diffs", async () => {
    const app = createApp({ dataDir: ":memory:" });
    // Create a restrictive policy that blocks wf-yield-dag steps
    const polRes = await app.request("/api/policies", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: "Micro Cap Policy",
        maxPerTxUsdc: 30,
        maxDailyUsdc: 80,
        maxSlippageBps: 25,
        maxDrawdownBps: 100,
        humanApprovalThresholdUsdc: 25,
        allowedTargets: ["0x2626664c2603336E57B271c5C0b26F421741e481"],
        allowedSelectors: ["0x414bf389"],
      }),
    });
    const polBody = await jsonOf<{ policy: PolicyRule7579 }>(polRes);

    const replayRes = await app.request("/api/replay", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        runId: "run-seed-rel-01",
        targetPolicyId: polBody.data!.policy.id,
      }),
    });
    expect(replayRes.status).toBe(200);
    const diff = await jsonOf<ReplayDiffResult>(replayRes);
    expect(diff.data?.originalCounts.allow).toBe(4);
    expect(diff.data?.replayedCounts.block).toBeGreaterThan(0);
    expect(diff.data?.changedStepCount).toBeGreaterThan(0);
  });

  it("POST /api/workflows creates custom composable DAG and rejects invalid split sums", async () => {
    const app = createApp({ dataDir: ":memory:" });
    const badRes = await app.request("/api/workflows", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: "Broken Split DAG",
        description: "Invalid bps sum test",
        budgetUsdc: 50,
        splits: [
          { agentId: "agent-alpha", recipient: SANDBOX_ACCOUNTS.agentAlpha, bps: 5000, role: "A" },
        ],
        nodes: [
          {
            id: "n1",
            label: "Step 1",
            kind: "mcp_tool",
            amountUsdc: 10,
            position: { x: 20, y: 20 },
          },
        ],
      }),
    });
    expect(badRes.status).toBe(400);

    const okRes = await app.request("/api/workflows", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: "Hedge Sentinel DAG",
        description: "Custom delta hedge workflow",
        budgetUsdc: 75,
        verifierType: "schema_deterministic",
        splits: [
          { agentId: "agent-alpha", recipient: SANDBOX_ACCOUNTS.agentAlpha, bps: 6000, role: "Scout" },
          { agentId: "agent-verifier", recipient: SANDBOX_ACCOUNTS.verifier, bps: 4000, role: "Verifier" },
        ],
        nodes: [
          {
            id: "n1",
            label: "Quote Fetch",
            kind: "mcp_tool",
            amountUsdc: 25,
            position: { x: 20, y: 80 },
          },
          {
            id: "n2",
            label: "Settle Hedge",
            kind: "onchain_action",
            amountUsdc: 75,
            position: { x: 260, y: 80 },
          },
        ],
        edges: [{ id: "e1", from: "n1", to: "n2" }],
      }),
    });
    expect(okRes.status).toBe(201);
    const created = await jsonOf<ComposableWorkflow>(okRes);
    expect(created.data?.budgetMicroUsdc).toBe(75_000_000);
  });

  it("POST /api/agents registers an ERC-8004 KYA agent with deterministic kyaHash", async () => {
    const app = createApp({ dataDir: ":memory:" });
    const res = await app.request("/api/agents", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: "BasisGuard Omega",
        role: "Basis Arb Sentinel",
        mcpTools: ["perp.read_funding", "risk.limit_check"],
        rateMicroUsdc: 14_000_000,
      }),
    });
    expect(res.status).toBe(201);
    const body = await jsonOf<AgentCard8004>(res);
    expect(body.data?.onChainId).toBe(5);
    expect(body.data?.kyaHash).toMatch(/^0x[0-9a-f]{64}$/);
    expect(body.data?.reputationScore).toBe(1000);
  });

  it("GET /api/audit and /api/audit/export preserve verifiable SHA-256 hash-chain integrity", async () => {
    const app = createApp({ dataDir: ":memory:" });
    await app.request("/api/workflows/wf-yield-dag/run", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mode: "prompt_injection" }),
    });
    await app.request("/api/sessions/sess-seed-2/revoke", { method: "POST" });

    const exportRes = await app.request("/api/audit/export");
    expect(exportRes.status).toBe(200);
    const bundle = (await exportRes.json()) as AuditBundle;
    expect(bundle.system).toBe("aegismesh-os");
    expect(bundle.entries.length).toBeGreaterThanOrEqual(4);
    expect(bundle.verification.valid).toBe(true);
    expect(AuditChain.verify(bundle.entries).valid).toBe(true);

    // Tamper check proves SHA-256 chain catches mutation
    const tampered = structuredClone(bundle.entries);
    tampered[0]!.summary = "TAMPERED";
    expect(AuditChain.verify(tampered).valid).toBe(false);
  });
});
