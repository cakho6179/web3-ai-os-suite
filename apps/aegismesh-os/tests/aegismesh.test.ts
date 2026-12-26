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
import {
  computeMissionTour,
  formatGas,
  formatUnixTimestamp,
  summarizeReceiptOutcome,
  type MissionStepId,
} from "../src/client/telemetry.js";
import type {
  AegisEvmStatusResponse,
  AegisMeshSnapshot,
  AiArchitectResponse,
  ComposableWorkflow,
  ContractsBundleResponse,
  CrossOsAuthorizeResponse,
  EscalationApproval,
  ReplayDiffResult,
  SessionGrant7715,
  WorkflowRunRecord,
  X402ChallengeInvoice,
} from "../src/shared/types.js";
import type {
  AgentCard8004,
  EvmExecutionReceipt,
  PolicyRule7579,
  X402EscrowRecord,
} from "@hackathon/web3-core";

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

describe("AegisMesh OS — Production v2 (Real EVM, Live x402, AI Architect, Middleware)", () => {
  it("GET /api/evm/status reports EthereumJS Cancun state, deployed contracts, balances, and ERC-8004 reputations", async () => {
    const app = createApp({ dataDir: ":memory:" });
    const res = await app.request("/api/evm/status");
    expect(res.status).toBe(200);
    const body = await jsonOf<AegisEvmStatusResponse>(res);
    expect(body.ok).toBe(true);
    expect(body.data?.hardfork.toLowerCase()).toContain("cancun");
    expect(body.data?.blockNumber).toBeGreaterThan(0);
    expect(body.data?.txCount).toBeGreaterThan(0);
    expect(Number(body.data?.totalGasUsed)).toBeGreaterThan(0);
    expect(body.data?.addresses.policyGuard).toMatch(/^0x[0-9a-fA-F]{40}$/);
    expect(body.data?.addresses.conditionalEscrow).toMatch(/^0x[0-9a-fA-F]{40}$/);
    expect(body.data?.addresses.agentRegistry).toMatch(/^0x[0-9a-fA-F]{40}$/);
    expect(body.data?.principalUsdcBalance).toBe("10000000000");
    expect(body.data?.agentReputations.length).toBe(4);
    expect(body.data?.deployments.length).toBe(3);
  });

  it("enforces real EVM SelectorNotAllowed revert on unauthorized approve(0x095ea7b3)", async () => {
    const app = createApp({ dataDir: ":memory:" });
    // First test prompt_injection workflow run produces a real EVM revert receipt
    const runRes = await app.request("/api/workflows/wf-yield-dag/run", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mode: "prompt_injection", policyId: "pol-strict" }),
    });
    expect(runRes.status).toBe(200);
    const body = await jsonOf<{
      run: WorkflowRunRecord;
      evmReceipts: EvmExecutionReceipt[];
    }>(runRes);
    const revertReceipt = body.data?.evmReceipts.find((r) => r.status === "REVERTED");
    expect(revertReceipt).toBeDefined();
    expect(revertReceipt?.contractName).toBe("ERC7579PolicyGuard");
    expect(revertReceipt?.functionName).toBe("validateExecution");
    expect(revertReceipt?.decodedError).toContain("SelectorNotAllowed");
    expect(revertReceipt?.txHash).toMatch(/^0x[0-9a-fA-F]{64}$/);
  });

  it("enforces real EVM SessionRevoked revert after emergency kill switch", async () => {
    const app = createApp({ dataDir: ":memory:" });
    const revokeRes = await app.request("/api/sessions/sess-seed-1/revoke", { method: "POST" });
    expect(revokeRes.status).toBe(200);
    const revokeBody = await jsonOf<{ evmReceipt: EvmExecutionReceipt }>(revokeRes);
    expect(revokeBody.data?.evmReceipt.status).toBe("SUCCESS");
    expect(revokeBody.data?.evmReceipt.functionName).toBe("revokeSessionKey");

    const runRes = await app.request("/api/workflows/wf-yield-dag/run", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mode: "normal", policyId: "pol-strict" }),
    });
    expect(runRes.status).toBe(200);
    const body = await jsonOf<{
      run: WorkflowRunRecord;
      evmReceipts: EvmExecutionReceipt[];
    }>(runRes);
    const revertReceipt = body.data?.evmReceipts.find((r) => r.status === "REVERTED");
    expect(revertReceipt).toBeDefined();
    expect(revertReceipt?.decodedError).toContain("SessionRevoked");
  });

  it("conserves exact micro-USDC escrow splits on real EthereumJS EVM storage", async () => {
    const app = createApp({ dataDir: ":memory:" });
    const before = await jsonOf<AegisEvmStatusResponse>(await app.request("/api/evm/status"));
    const principalBefore = BigInt(before.data!.principalUsdcBalance);
    const agentsBefore = Object.values(before.data!.agentUsdcBalances).reduce(
      (sum, v) => sum + BigInt(v),
      0n
    );

    const runRes = await app.request("/api/workflows/wf-intel-pipe/run", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mode: "normal", policyId: "pol-strict" }),
    });
    expect(runRes.status).toBe(200);
    const runBody = await jsonOf<{
      run: WorkflowRunRecord;
      evmReceipts: EvmExecutionReceipt[];
    }>(runRes);
    expect(runBody.data?.evmReceipts.some((r) => r.functionName === "openEscrow" && r.status === "SUCCESS")).toBe(true);
    expect(runBody.data?.evmReceipts.some((r) => r.functionName === "releaseWithSplit" && r.status === "SUCCESS")).toBe(true);

    const after = await jsonOf<AegisEvmStatusResponse>(await app.request("/api/evm/status"));
    const principalAfter = BigInt(after.data!.principalUsdcBalance);
    const agentsAfter = Object.values(after.data!.agentUsdcBalances).reduce(
      (sum, v) => sum + BigInt(v),
      0n
    );
    expect(principalBefore - principalAfter).toBe(85_000_003n);
    expect(agentsAfter - agentsBefore).toBe(85_000_003n);
  });

  it("executes 100% escrow refund on real EVM storage in rogue_subagent mode", async () => {
    const app = createApp({ dataDir: ":memory:" });
    const before = await jsonOf<AegisEvmStatusResponse>(await app.request("/api/evm/status"));
    const principalBefore = BigInt(before.data!.principalUsdcBalance);

    const runRes = await app.request("/api/workflows/wf-yield-dag/run", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mode: "rogue_subagent", policyId: "pol-strict" }),
    });
    expect(runRes.status).toBe(200);
    const runBody = await jsonOf<{
      run: WorkflowRunRecord;
      evmReceipts: EvmExecutionReceipt[];
    }>(runRes);
    expect(
      runBody.data?.evmReceipts.some(
        (r) => r.functionName === "refundOnVerificationFailure" && r.status === "SUCCESS"
      )
    ).toBe(true);

    const after = await jsonOf<AegisEvmStatusResponse>(await app.request("/api/evm/status"));
    const principalAfter = BigInt(after.data!.principalUsdcBalance);
    expect(principalAfter).toBe(principalBefore);
    expect(after.data!.agentReputations.some((rep) => rep.failedTasks > 0)).toBe(true);
  });

  it("completes real HTTP 402 Payment Required -> X-PAYMENT -> 200 OK handshake on EVM", async () => {
    const app = createApp({ dataDir: ":memory:" });
    const challengeRes = await app.request("/api/x402/resource/agent-alpha");
    expect(challengeRes.status).toBe(402);
    const reqHeader = challengeRes.headers.get("x-payment-required");
    expect(reqHeader).toBeTruthy();

    const challengeJson = (await challengeRes.json()) as {
      paymentRequired: boolean;
      invoice: X402ChallengeInvoice;
    };
    expect(challengeJson.paymentRequired).toBe(true);
    const inv = challengeJson.invoice;

    const xPayment = buildX402Header({
      version: inv.version,
      escrowId: inv.escrowId,
      workflowId: inv.workflowId,
      payer: inv.payer,
      amountMicroUsdc: inv.amountMicroUsdc,
      asset: inv.asset,
      chainId: inv.chainId,
      verifierType: inv.verifierType,
      deliverableSpecHash: inv.deliverableSpecHash,
      deadline: inv.deadline,
      nonce: inv.nonce,
    });

    const settleRes = await app.request("/api/x402/resource/agent-alpha", {
      headers: { "X-PAYMENT": xPayment },
    });
    expect(settleRes.status).toBe(200);
    expect(settleRes.headers.get("x-payment-response")).toBeTruthy();
    const settleBody = await jsonOf<{
      escrow: X402EscrowRecord;
      evmReceipts: EvmExecutionReceipt[];
    }>(settleRes);
    expect(settleBody.data?.escrow.status).toBe("VERIFIED_RELEASED");
    expect(settleBody.data?.evmReceipts.every((r) => r.status === "SUCCESS")).toBe(true);
    expect(settleBody.data?.evmReceipts.some((r) => r.functionName === "releaseWithSplit")).toBe(true);
  });

  it("POST /api/workflows/ai-architect synthesizes and persists a valid 10,000 bps DAG", async () => {
    const app = createApp({ dataDir: ":memory:" });
    const res = await app.request("/api/workflows/ai-architect", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        prompt: "Security audit $120 with human guardian gate and fork simulation proof",
        policyId: "pol-strict",
      }),
    });
    expect(res.status).toBe(201);
    const body = await jsonOf<AiArchitectResponse>(res);
    expect(body.ok).toBe(true);
    expect(body.data?.workflow.nodes.length).toBeGreaterThanOrEqual(2);
    const bpsSum = body.data!.workflow.splits.reduce((acc, s) => acc + s.bps, 0);
    expect(bpsSum).toBe(10_000);
    expect(["live", "deterministic-fallback"]).toContain(body.data?.aiMode);

    const stateRes = await jsonOf<AegisMeshSnapshot>(await app.request("/api/state"));
    expect(stateRes.data?.workflows.some((w) => w.id === body.data?.workflow.id)).toBe(true);
  });

  it("POST /api/cross-os/authorize allows valid calls and blocks unauthorized selectors via EVM", async () => {
    const app = createApp({ dataDir: ":memory:" });
    const allowRes = await app.request("/api/cross-os/authorize", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        originOs: "sentineltwin-os",
        target: "0x2626664c2603336E57B271c5C0b26F421741e481",
        selector: "0x414bf389",
        amountUsdc: 45,
        slippageBps: 20,
        currentDrawdownBps: 25,
        policyId: "pol-strict",
      }),
    });
    expect(allowRes.status).toBe(200);
    const allowBody = await jsonOf<CrossOsAuthorizeResponse>(allowRes);
    expect(allowBody.data?.authorized).toBe(true);
    expect(allowBody.data?.decision).toBe("ALLOW");
    expect(allowBody.data?.evmReceipt.status).toBe("SUCCESS");

    const blockRes = await app.request("/api/cross-os/authorize", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        originOs: "crew-os",
        target: ATTACKER_SPENDER_ADDRESS,
        selector: APPROVE_SELECTOR,
        amountUsdc: 1000,
        slippageBps: 300,
        currentDrawdownBps: 50,
        policyId: "pol-strict",
      }),
    });
    expect(blockRes.status).toBe(200);
    const blockBody = await jsonOf<CrossOsAuthorizeResponse>(blockRes);
    expect(blockBody.data?.authorized).toBe(false);
    expect(blockBody.data?.decision).toBe("BLOCK");
    expect(blockBody.data?.evmReceipt.status).toBe("REVERTED");
  });

  it("GET /api/openapi.json exposes a valid OpenAPI 3.1.0 specification", async () => {
    const app = createApp({ dataDir: ":memory:" });
    const res = await app.request("/api/openapi.json");
    expect(res.status).toBe(200);
    const spec = (await res.json()) as {
      openapi: string;
      info: { title: string; version: string };
      paths: Record<string, unknown>;
    };
    expect(spec.openapi).toBe("3.1.0");
    expect(spec.info.title).toContain("AegisMesh OS");
    expect(spec.paths["/api/evm/status"]).toBeDefined();
    expect(spec.paths["/api/workflows/ai-architect"]).toBeDefined();
    expect(spec.paths["/api/x402/resource/{agentId}"]).toBeDefined();
    expect(spec.paths["/api/cross-os/authorize"]).toBeDefined();
  });

  it("API_KEY middleware guards mutating routes with 401 while keeping health/read open", async () => {
    const app = createApp({ dataDir: ":memory:", apiKey: "aegis-prod-secret-key" });

    const healthRes = await app.request("/api/health");
    expect(healthRes.status).toBe(200);

    const unauthorizedRes = await app.request("/api/workflows/ai-architect", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ prompt: "Unauthorized test workflow prompt" }),
    });
    expect(unauthorizedRes.status).toBe(401);

    const wrongKeyRes = await app.request("/api/workflows/ai-architect", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-API-Key": "wrong-key",
      },
      body: JSON.stringify({ prompt: "Wrong key test workflow prompt" }),
    });
    expect(wrongKeyRes.status).toBe(401);

    const authorizedRes = await app.request("/api/workflows/ai-architect", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-API-Key": "aegis-prod-secret-key",
      },
      body: JSON.stringify({ prompt: "Authorized test security audit $80" }),
    });
    expect(authorizedRes.status).toBe(201);
  });
});

describe("AegisMesh OS — UI Telemetry & Mission Tour Helpers", () => {
  it("computes live 4-step mission tour progress ignoring static seed runs", () => {
    const seed = createBaseSeedState();
    const seededOnlyTour = computeMissionTour({
      runs: seed.runs,
      escrows: seed.escrows,
      sessionCompleted: new Set<MissionStepId>(),
    });
    expect(seededOnlyTour.completedCount).toBe(0);
    expect(seededOnlyTour.totalCount).toBe(4);
    expect(seededOnlyTour.percent).toBe(0);

    const liveInjRun: WorkflowRunRecord = {
      ...seed.runs[0]!,
      id: "run-live-inj-999",
      mode: "prompt_injection",
      status: "BLOCKED_FIREWALL",
    };

    const partialTour = computeMissionTour({
      runs: [liveInjRun, ...seed.runs],
      escrows: seed.escrows,
      sessionCompleted: new Set<MissionStepId>(["verified_dag", "x402_handshake"]),
    });
    expect(partialTour.steps.find((s) => s.id === "verified_dag")?.done).toBe(true);
    expect(partialTour.steps.find((s) => s.id === "x402_handshake")?.done).toBe(true);
    expect(partialTour.steps.find((s) => s.id === "prompt_injection")?.done).toBe(true);
    expect(partialTour.steps.find((s) => s.id === "rogue_refund")?.done).toBe(false);
    expect(partialTour.completedCount).toBe(3);
    expect(partialTour.percent).toBe(75);
  });

  it("formats EVM gas, unix timestamps, and revert summaries safely", () => {
    expect(formatGas("142850")).toBe("142,850");
    expect(formatGas("not-a-number")).toBe("not-a-number");
    expect(formatUnixTimestamp(1735200000)).toBe("2024-12-26 08:00:00Z");
    expect(formatUnixTimestamp(0)).toBe("n/a");
    expect(summarizeReceiptOutcome("SUCCESS")).toBe("MINED · SUCCESS");
    expect(summarizeReceiptOutcome("REVERTED", "SelectorNotAllowed")).toBe(
      "REVERTED · SelectorNotAllowed"
    );
    expect(summarizeReceiptOutcome("REVERTED")).toBe("REVERTED");
  });
});
