import { describe, expect, it } from "vitest";
import { verifyEip712Artifact } from "@hackathon/web3-core";
import { createApp } from "../src/server/app.js";
import { applyShockToTwin } from "../src/engine/digitalTwin.js";
import { runBenignReplayBenchmark } from "../src/engine/invariantCompiler.js";
import { createSeedState } from "../src/server/seed.js";
import { SAMPLE_CLEAN_SOLIDITY, SAMPLE_VULNERABLE_SOLIDITY } from "../src/shared/presets.js";
import type {
  AuditExportResponse,
  ContractsApiPayload,
  CrossOsVerifyTxResult,
  EmergencyPlaybook,
  ExploitFinding,
  RedTeamAttackRun,
  SentinelEvmStatus,
  SentinelTwinState,
  SolidityAnalysisReport,
  SynthesizedInvariant,
  UpgradeClearanceCertificate,
  UpgradeProposal,
} from "../src/shared/types.js";

async function jsonOf<T>(res: Response): Promise<{ ok: boolean; data?: T; error?: string }> {
  return (await res.json()) as { ok: boolean; data?: T; error?: string };
}

describe("SentinelTwin OS — Closed-Loop Digital Twin, Red-Team & Firewall Suite", () => {
  it("1. Health endpoint reports healthy service, valid audit chain, and 2 compiled contracts", async () => {
    const app = createApp({ dataDir: ":memory:" });
    const res = await app.request("/api/health");
    expect(res.status).toBe(200);
    const body = await jsonOf<{
      service: string;
      status: string;
      auditIntegrity: boolean;
      contractsCompiled: number;
    }>(res);
    expect(body.ok).toBe(true);
    expect(body.data?.service).toBe("sentineltwin-os");
    expect(body.data?.status).toBe("healthy");
    expect(body.data?.auditIntegrity).toBe(true);
    expect(body.data?.contractsCompiled).toBe(2);
  });

  it("2. Initial state seeds NexusLend Vault $84.5M TVL, 6 nodes, 7 edges, 4 agents, 2 upgrades, 2 playbooks", async () => {
    const app = createApp({ dataDir: ":memory:" });
    const res = await app.request("/api/state");
    expect(res.status).toBe(200);
    const body = await jsonOf<SentinelTwinState>(res);
    expect(body.ok).toBe(true);
    const state = body.data!;
    const nexus = state.twin.nodes.find((n) => n.id === "node-nexus");
    expect(nexus?.tvlUsd).toBe(84_500_000);
    expect(state.twin.nodes).toHaveLength(6);
    expect(state.twin.edges).toHaveLength(7);
    expect(state.agents).toHaveLength(4);
    expect(state.upgrades.map((u) => u.code)).toEqual(["PR-94", "Upgrade-42"]);
    expect(state.playbooks).toHaveLength(2);
    expect(state.twin.status).toBe("NOMINAL");
  });

  it("3. GET /api/contracts returns 2 zero-error Solidity artifacts compiled with solc", async () => {
    const app = createApp({ dataDir: ":memory:" });
    const res = await app.request("/api/contracts");
    expect(res.status).toBe(200);
    const body = await jsonOf<ContractsApiPayload>(res);
    expect(body.ok).toBe(true);
    expect(body.data?.contracts).toHaveLength(2);
    const names = body.data!.contracts.map((c) => c.name);
    expect(names).toContain("InvariantCircuitBreakerHook");
    expect(names).toContain("ERC7579PolicyGuard");
    for (const artifact of body.data!.contracts) {
      expect(artifact.errors).toEqual([]);
      expect(artifact.bytecodeSizeBytes).toBeGreaterThan(200);
      expect(Object.keys(artifact.selectors).length).toBeGreaterThan(3);
    }
  });

  it("4. Upstream shock contagion propagates to connected nodes and raises TVL at risk", async () => {
    const app = createApp({ dataDir: ":memory:" });
    const res = await app.request("/api/twin/shock", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ shock: "lst_depeg_18pct" }),
    });
    expect(res.status).toBe(200);
    const body = await jsonOf<{ state: SentinelTwinState }>(res);
    const twin = body.data!.state.twin;
    expect(twin.activeShock).toBe("lst_depeg_18pct");
    expect(twin.status).toBe("BREACHED");
    expect(twin.totalTvlAtRiskUsd).toBeGreaterThan(10_000_000);
    const curve = twin.nodes.find((n) => n.id === "node-curve")!;
    const nexus = twin.nodes.find((n) => n.id === "node-nexus")!;
    expect(curve.shockDirect).toBe(true);
    expect(nexus.contagionRiskPct).toBeGreaterThan(40);
    expect(twin.edges.some((e) => e.amplified)).toBe(true);
  });

  it("5. Resetting shock back to 'none' restores baseline NOMINAL state", async () => {
    const seed = createSeedState();
    const shocked = applyShockToTwin(seed.twin, "oracle_stale");
    expect(shocked.totalTvlAtRiskUsd).toBeGreaterThan(0);
    const reset = applyShockToTwin(shocked, "none");
    expect(reset.status).toBe("NOMINAL");
    expect(reset.totalTvlAtRiskUsd).toBe(0);
    expect(reset.edges.every((e) => !e.amplified)).toBe(true);
  });

  it("6. Invalid shock payload returns 400 validation error", async () => {
    const app = createApp({ dataDir: ":memory:" });
    const res = await app.request("/api/twin/shock", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ shock: "meteor_strike" }),
    });
    expect(res.status).toBe(400);
    const body = await jsonOf(res);
    expect(body.ok).toBe(false);
  });

  it("7. Unguarded Red-Team Swarm drains the Digital Twin and emits Foundry PoCs", async () => {
    const app = createApp({ dataDir: ":memory:" });
    const res = await app.request("/api/redteam/run", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({}),
    });
    expect(res.status).toBe(200);
    const body = await jsonOf<{ run: RedTeamAttackRun; findings: ExploitFinding[] }>(res);
    expect(body.data!.run.verdict).toBe("BREACHED");
    expect(body.data!.run.totalDrainedUsd).toBeGreaterThan(30_000_000);
    expect(body.data!.findings).toHaveLength(4);
    for (const f of body.data!.findings) {
      expect(f.outcome).toBe("EXPLOITED");
      expect(f.callTrace.length).toBeGreaterThanOrEqual(3);
      expect(f.foundryPoc).toContain("pragma solidity ^0.8.28");
      expect(f.foundryPoc).toContain("testExploit_");
    }
  });

  it("8. Benign replay benchmark evaluates 200 historical transactions with 0.0% FP", () => {
    const kinds = [
      "max_block_outflow",
      "max_oracle_deviation",
      "min_collateral_ratio",
      "governance_delay_guard",
    ] as const;
    for (const kind of kinds) {
      const sample = runBenignReplayBenchmark(kind);
      expect(sample.checked).toBe(200);
      expect(sample.passed).toBe(200);
      expect(sample.falsePositives).toBe(0);
      expect(sample.falsePositiveRatePct).toBe(0);
    }
  });

  it("9. Synthesizing invariant compiles Foundry test, real ABI calldata, and Mempool JSON", async () => {
    const app = createApp({ dataDir: ":memory:" });
    const swarmRes = await app.request("/api/redteam/run", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ agentIds: ["flash_loan_arb"] }),
    });
    const swarmBody = await jsonOf<{ findings: ExploitFinding[] }>(swarmRes);
    const findingId = swarmBody.data!.findings[0]!.id;

    const synthRes = await app.request("/api/invariants/synthesize", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ findingId, enforcementMode: "HARD_REVERT" }),
    });
    expect(synthRes.status).toBe(201);
    const synthBody = await jsonOf<{ invariant: SynthesizedInvariant }>(synthRes);
    const inv = synthBody.data!.invariant;
    expect(inv.benignReplayCount).toBe(200);
    expect(inv.falsePositiveRatePct).toBe(0);
    expect(inv.foundrySnippet).toContain("StdInvariant");
    expect(inv.hookCalldata.startsWith("0x")).toBe(true);
    expect(inv.configureCalldata.startsWith("0x")).toBe(true);
    expect(inv.configureSelector).toMatch(/^0x[0-9a-f]{8}$/);
    const parsedJson = JSON.parse(inv.firewallRuleJson) as { schema: string };
    expect(parsedJson.schema).toBe("sentineltwin.mempool-firewall/v1");
  });

  it("10. Unknown findingId returns 404 on invariant synthesis", async () => {
    const app = createApp({ dataDir: ":memory:" });
    const res = await app.request("/api/invariants/synthesize", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ findingId: "FND-DOES-NOT-EXIST" }),
    });
    expect(res.status).toBe(404);
  });

  it("11. FULL CLOSED LOOP: HARD_REVERT blocks exact re-attack with $0 stolen & InvariantViolated error", async () => {
    const app = createApp({ dataDir: ":memory:" });

    // Step 1: Unguarded full swarm drains twin
    const run1 = await jsonOf<{ run: RedTeamAttackRun; findings: ExploitFinding[] }>(
      await app.request("/api/redteam/run", { method: "POST" })
    );
    expect(run1.data!.run.totalDrainedUsd).toBeGreaterThan(0);

    // Step 2: Synthesize HARD_REVERT rules for all 4 findings
    for (const f of run1.data!.findings) {
      await app.request("/api/invariants/synthesize", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ findingId: f.id, enforcementMode: "HARD_REVERT" }),
      });
    }

    // Step 3: Re-attack exact same twin
    const run2 = await jsonOf<{
      run: RedTeamAttackRun;
      findings: ExploitFinding[];
      state: SentinelTwinState;
    }>(await app.request("/api/redteam/run", { method: "POST" }));

    expect(run2.data!.run.verdict).toBe("IMMUNIZED");
    expect(run2.data!.run.totalDrainedUsd).toBe(0);
    expect(run2.data!.run.blockedCount).toBe(4);
    expect(run2.data!.state.twin.status).toBe("IMMUNIZED");
    for (const f of run2.data!.findings) {
      expect(f.outcome).toBe("BLOCKED_BY_FIREWALL");
      expect(f.stolenUsd).toBe(0);
      expect(f.revertError).toMatch(/^InvariantViolated\(0x[0-9a-f]{64}\)$/);
      expect(f.callTrace.some((step) => step.status === "REVERT")).toBe(true);
    }
  });

  it("12. SHADOW mode warns without blocking exploit drain", async () => {
    const app = createApp({ dataDir: ":memory:" });
    const run1 = await jsonOf<{ findings: ExploitFinding[] }>(
      await app.request("/api/redteam/run", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ agentIds: ["oracle_manipulator"] }),
      })
    );
    const findingId = run1.data!.findings[0]!.id;

    const synth = await jsonOf<{ invariant: SynthesizedInvariant }>(
      await app.request("/api/invariants/synthesize", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ findingId, enforcementMode: "SHADOW" }),
      })
    );
    expect(synth.data!.invariant.enforcementMode).toBe("SHADOW");

    const run2 = await jsonOf<{ run: RedTeamAttackRun; findings: ExploitFinding[] }>(
      await app.request("/api/redteam/run", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ agentIds: ["oracle_manipulator"] }),
      })
    );
    expect(run2.data!.findings[0]!.outcome).toBe("EXPLOITED");
    expect(run2.data!.findings[0]!.summary).toContain("SHADOW WARNING ONLY");
    expect(run2.data!.run.totalDrainedUsd).toBeGreaterThan(0);
  });

  it("13. RATE_LIMIT mode slashes exploit drain by >= 90%", async () => {
    const app = createApp({ dataDir: ":memory:" });
    const run1 = await jsonOf<{ run: RedTeamAttackRun; findings: ExploitFinding[] }>(
      await app.request("/api/redteam/run", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ agentIds: ["flash_loan_arb"] }),
      })
    );
    const unguardedDrain = run1.data!.run.totalDrainedUsd;
    const synth = await jsonOf<{ invariant: SynthesizedInvariant }>(
      await app.request("/api/invariants/synthesize", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ findingId: run1.data!.findings[0]!.id, enforcementMode: "HARD_REVERT" }),
      })
    );

    // Toggle to RATE_LIMIT via PATCH
    const patched = await app.request(`/api/invariants/${synth.data!.invariant.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ enforcementMode: "RATE_LIMIT" }),
    });
    expect(patched.status).toBe(200);

    const run2 = await jsonOf<{ run: RedTeamAttackRun; findings: ExploitFinding[] }>(
      await app.request("/api/redteam/run", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ agentIds: ["flash_loan_arb"] }),
      })
    );
    expect(run2.data!.run.verdict).toBe("THROTTLED");
    expect(run2.data!.findings[0]!.outcome).toBe("RATE_LIMITED");
    expect(run2.data!.run.totalDrainedUsd).toBeLessThanOrEqual(unguardedDrain * 0.1);
  });

  it("14. PATCH /api/invariants/:id returns 404 for unknown rule ID", async () => {
    const app = createApp({ dataDir: ":memory:" });
    const res = await app.request("/api/invariants/INV-NOPE-99", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ enforcementMode: "HARD_REVERT" }),
    });
    expect(res.status).toBe(404);
  });

  it("15. Upgrade Gate BLOCKS unsafe PR-94 with verifiable EIP-712 signature", async () => {
    const app = createApp({ dataDir: ":memory:" });
    const res = await app.request("/api/upgrades/upg-pr94/evaluate", { method: "POST" });
    expect(res.status).toBe(200);
    const body = await jsonOf<{
      upgrade: UpgradeProposal;
      certificate: UpgradeClearanceCertificate;
    }>(res);
    expect(body.data!.upgrade.status).toBe("BLOCKED");
    expect(body.data!.certificate.decision).toBe("BLOCKED");
    expect(body.data!.certificate.exploitsFound).toBeGreaterThan(0);
    expect(body.data!.certificate.totalDrainedUsd).toBeGreaterThan(0);
    const validSig = await verifyEip712Artifact(body.data!.certificate.eip712Envelope);
    expect(validSig).toBe(true);
  });

  it("16. Upgrade Gate APPROVES safe Upgrade-42 with verifiable EIP-712 signature", async () => {
    const app = createApp({ dataDir: ":memory:" });
    const res = await app.request("/api/upgrades/upg-42/evaluate", { method: "POST" });
    expect(res.status).toBe(200);
    const body = await jsonOf<{
      upgrade: UpgradeProposal;
      certificate: UpgradeClearanceCertificate;
    }>(res);
    expect(body.data!.upgrade.status).toBe("APPROVED");
    expect(body.data!.certificate.decision).toBe("APPROVED");
    expect(body.data!.certificate.exploitsFound).toBe(0);
    expect(body.data!.certificate.totalDrainedUsd).toBe(0);
    const validSig = await verifyEip712Artifact(body.data!.certificate.eip712Envelope);
    expect(validSig).toBe(true);
  });

  it("17. Emergency playbook executes Safe batch calldata and blocks duplicate execution with 409", async () => {
    const app = createApp({ dataDir: ":memory:" });
    const exec1 = await app.request("/api/playbooks/pb-pause-rescue/execute", { method: "POST" });
    expect(exec1.status).toBe(200);
    const body1 = await jsonOf<{ playbook: EmergencyPlaybook }>(exec1);
    expect(body1.data!.playbook.status).toBe("EXECUTED");
    expect(body1.data!.playbook.safeBatchCalls.length).toBeGreaterThanOrEqual(2);
    expect(body1.data!.playbook.safeBatchTxHash).toMatch(/^0x[0-9a-f]{64}$/);
    for (const call of body1.data!.playbook.safeBatchCalls) {
      expect(call.data.startsWith(call.selector)).toBe(true);
    }

    // Immediate duplicate execution for exact same state must return 409
    const exec2 = await app.request("/api/playbooks/pb-pause-rescue/execute", { method: "POST" });
    expect(exec2.status).toBe(409);
  });

  it("18. SHA-256 AuditChain maintains full cryptographic integrity across end-to-end flow", async () => {
    const app = createApp({ dataDir: ":memory:" });
    await app.request("/api/twin/shock", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ shock: "oracle_stale" }),
    });
    const run1 = await jsonOf<{ findings: ExploitFinding[] }>(
      await app.request("/api/redteam/run", { method: "POST" })
    );
    await app.request("/api/invariants/synthesize", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ findingId: run1.data!.findings[0]!.id }),
    });
    await app.request("/api/upgrades/upg-pr94/evaluate", { method: "POST" });
    await app.request("/api/upgrades/upg-42/evaluate", { method: "POST" });
    await app.request("/api/playbooks/pb-revoke-cap/execute", { method: "POST" });

    const expRes = await app.request("/api/audit/export");
    expect(expRes.status).toBe(200);
    const body = await jsonOf<AuditExportResponse>(expRes);
    expect(body.ok).toBe(true);
    expect(body.data!.verification.valid).toBe(true);
    expect(body.data!.entries.length).toBeGreaterThanOrEqual(7);
    expect(body.data!.entries[0]!.prevHash).toBe("0".repeat(64));
  });

  it("19. Re-applying shock after full HARD_REVERT immunization keeps Twin in IMMUNIZED state", async () => {
    const app = createApp({ dataDir: ":memory:" });
    const run1 = await jsonOf<{ findings: ExploitFinding[] }>(
      await app.request("/api/redteam/run", { method: "POST" })
    );
    for (const f of run1.data!.findings) {
      await app.request("/api/invariants/synthesize", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ findingId: f.id, enforcementMode: "HARD_REVERT" }),
      });
    }
    const run2 = await jsonOf<{ run: RedTeamAttackRun }>(
      await app.request("/api/redteam/run", { method: "POST" })
    );
    expect(run2.data!.run.verdict).toBe("IMMUNIZED");

    const shockRes = await jsonOf<{ state: SentinelTwinState }>(
      await app.request("/api/twin/shock", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ shock: "flash_liquidity_drop" }),
      })
    );
    expect(shockRes.data!.state.twin.status).toBe("IMMUNIZED");
  });

  it("20. Playbook re-arms cleanly after protocol enters a new shock state", async () => {
    const app = createApp({ dataDir: ":memory:" });
    const first = await app.request("/api/playbooks/pb-revoke-cap/execute", { method: "POST" });
    expect(first.status).toBe(200);
    const dup = await app.request("/api/playbooks/pb-revoke-cap/execute", { method: "POST" });
    expect(dup.status).toBe(409);

    // State changes (new shock applied)
    await app.request("/api/twin/shock", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ shock: "oracle_stale" }),
    });
    const rearmed = await app.request("/api/playbooks/pb-revoke-cap/execute", { method: "POST" });
    expect(rearmed.status).toBe(200);
  });

  it("21. Real embedded EVM returns InvariantViolated hard-revert receipts on guarded re-attack", async () => {
    const app = createApp({ dataDir: ":memory:" });
    const run1 = await jsonOf<{ findings: ExploitFinding[] }>(
      await app.request("/api/redteam/run", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ agentIds: ["flash_loan_arb"] }),
      })
    );
    const findingId = run1.data!.findings[0]!.id;

    await app.request("/api/invariants/synthesize", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ findingId, enforcementMode: "HARD_REVERT" }),
    });

    const run2 = await jsonOf<{ run: RedTeamAttackRun; findings: ExploitFinding[] }>(
      await app.request("/api/redteam/run", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ agentIds: ["flash_loan_arb"] }),
      })
    );
    expect(run2.data!.run.evmRevertCount).toBeGreaterThanOrEqual(1);
    expect(BigInt(run2.data!.run.evmTotalGasUsed ?? "0")).toBeGreaterThan(0n);
    const receipt = run2.data!.findings[0]!.evmReceipt;
    expect(receipt).toBeDefined();
    expect(receipt!.status).toBe("REVERTED");
    expect(receipt!.decodedError).toBe("InvariantViolated");
    expect(receipt!.txHash).toMatch(/^0x[0-9a-f]{64}$/);
  });

  it("22. Playbook execution sets on-chain emergencyPause and GET /api/evm/status reads paused === true", async () => {
    const app = createApp({ dataDir: ":memory:" });
    const before = await jsonOf<SentinelEvmStatus>(await app.request("/api/evm/status"));
    expect(before.ok).toBe(true);
    expect(before.data!.config.paused).toBe(false);

    const exec = await app.request("/api/playbooks/pb-pause-rescue/execute", { method: "POST" });
    expect(exec.status).toBe(200);
    const execBody = await jsonOf<{ playbook: EmergencyPlaybook; onChainPaused: boolean }>(exec);
    expect(execBody.data!.onChainPaused).toBe(true);
    expect(execBody.data!.playbook.onChainPaused).toBe(true);
    expect(execBody.data!.playbook.evmReceipt?.status).toBe("SUCCESS");

    const after = await jsonOf<SentinelEvmStatus>(await app.request("/api/evm/status"));
    expect(after.data!.config.paused).toBe(true);
  });

  it("23. POST /api/analyze/solidity compiles vulnerable demo with solc and detects critical flaws", async () => {
    const app = createApp({ dataDir: ":memory:" });
    const res = await app.request("/api/analyze/solidity", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contractName: "VulnerableVaultDemo",
        source: SAMPLE_VULNERABLE_SOLIDITY,
      }),
    });
    expect(res.status).toBe(200);
    const body = await jsonOf<SolidityAnalysisReport>(res);
    expect(body.ok).toBe(true);
    const report = body.data!;
    expect(report.compileErrors).toEqual([]);
    expect(report.bytecodeSizeBytes).toBeGreaterThan(200);
    expect(report.riskScore).toBeGreaterThanOrEqual(60);
    const ids = report.findings.map((f) => f.id);
    expect(ids).toContain("SOL-TX-ORIGIN");
    expect(ids).toContain("SOL-DELEGATECALL");
    expect(ids).toContain("SOL-SELFDESTRUCT");
    expect(ids.some((id) => id.startsWith("SOL-CEI-"))).toBe(true);
  });

  it("24. POST /api/analyze/solidity compiles clean guarded vault with zero findings and riskScore 0", async () => {
    const app = createApp({ dataDir: ":memory:" });
    const res = await app.request("/api/analyze/solidity", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contractName: "CleanGuardedVault",
        source: SAMPLE_CLEAN_SOLIDITY,
      }),
    });
    expect(res.status).toBe(200);
    const body = await jsonOf<SolidityAnalysisReport>(res);
    expect(body.ok).toBe(true);
    expect(body.data!.compileErrors).toEqual([]);
    expect(body.data!.bytecodeSizeBytes).toBeGreaterThan(200);
    expect(body.data!.findings).toHaveLength(0);
    expect(body.data!.riskScore).toBe(0);
  });

  it("25. Cross-OS POST /api/cross-os/verify-tx approves safe tx and blocks excessive drain under HARD_REVERT", async () => {
    const app = createApp({ dataDir: ":memory:" });

    // Arm HARD_REVERT rule via synthesize
    const run1 = await jsonOf<{ findings: ExploitFinding[] }>(
      await app.request("/api/redteam/run", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ agentIds: ["flash_loan_arb"] }),
      })
    );
    await app.request("/api/invariants/synthesize", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        findingId: run1.data!.findings[0]!.id,
        enforcementMode: "HARD_REVERT",
      }),
    });

    // Safe tx: 1% outflow, 20bps oracle dev, 130% collateral ratio
    const safeRes = await app.request("/api/cross-os/verify-tx", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        originOs: "aegismesh-os",
        tvlUsd: 100_000_000,
        outflowUsd: 1_000_000,
        oracleDeviationBps: 20,
        postCollateralRatioBps: 13000,
      }),
    });
    expect(safeRes.status).toBe(200);
    const safeBody = await jsonOf<CrossOsVerifyTxResult>(safeRes);
    expect(safeBody.data!.safe).toBe(true);
    expect(safeBody.data!.blocked).toBe(false);
    expect(safeBody.data!.evmReceipt.status).toBe("SUCCESS");

    // Dangerous tx: 40% outflow triggers InvariantViolated revert
    const badRes = await app.request("/api/cross-os/verify-tx", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        originOs: "aegismesh-os",
        tvlUsd: 100_000_000,
        outflowUsd: 40_000_000,
        oracleDeviationBps: 450,
        postCollateralRatioBps: 9800,
      }),
    });
    expect(badRes.status).toBe(200);
    const badBody = await jsonOf<CrossOsVerifyTxResult>(badRes);
    expect(badBody.data!.safe).toBe(false);
    expect(badBody.data!.blocked).toBe(true);
    expect(badBody.data!.evmReceipt.status).toBe("REVERTED");
  });

  it("26. GET /api/evm/status reports live Cancun EVM deployment snapshot", async () => {
    const app = createApp({ dataDir: ":memory:" });
    const res = await app.request("/api/evm/status");
    expect(res.status).toBe(200);
    const body = await jsonOf<SentinelEvmStatus>(res);
    expect(body.ok).toBe(true);
    expect(body.data!.hookAddress).toMatch(/^0x[0-9a-fA-F]{40}$/);
    expect(body.data!.policyGuardAddress).toMatch(/^0x[0-9a-fA-F]{40}$/);
    expect(body.data!.guardianAddress).toMatch(/^0x[0-9a-fA-F]{40}$/);
    expect(typeof body.data!.blockNumber).toBe("number");
    expect(body.data!.config.enforcementModeLabel).toMatch(/SHADOW|RATE_LIMIT|HARD_REVERT/);
  });

  it("27. GET /api/openapi.json serves valid OpenAPI 3.1.0 specification", async () => {
    const app = createApp({ dataDir: ":memory:" });
    const res = await app.request("/api/openapi.json");
    expect(res.status).toBe(200);
    const spec = (await res.json()) as {
      openapi: string;
      info: { title: string; version: string };
      paths: Record<string, unknown>;
    };
    expect(spec.openapi).toBe("3.1.0");
    expect(spec.info.title).toContain("SentinelTwin");
    expect(spec.paths["/api/evm/status"]).toBeDefined();
    expect(spec.paths["/api/analyze/solidity"]).toBeDefined();
    expect(spec.paths["/api/cross-os/verify-tx"]).toBeDefined();
  });

  it("28. API_KEY middleware guards mutating routes with 401 and accepts x-api-key", async () => {
    const app = createApp({ dataDir: ":memory:", apiKey: "sentinel-secret-123" });

    // Read-only health check remains open
    const health = await app.request("/api/health");
    expect(health.status).toBe(200);

    // Mutating route without key -> 401
    const unauth = await app.request("/api/twin/shock", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ shock: "oracle_stale" }),
    });
    expect(unauth.status).toBe(401);

    // Mutating route with valid x-api-key -> 200
    const auth = await app.request("/api/twin/shock", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": "sentinel-secret-123",
      },
      body: JSON.stringify({ shock: "oracle_stale" }),
    });
    expect(auth.status).toBe(200);

    // Mutating route with wrong Bearer key -> 401
    const wrong = await app.request("/api/twin/shock", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer wrong-key",
      },
      body: JSON.stringify({ shock: "none" }),
    });
    expect(wrong.status).toBe(401);
  });

  it("29. POST /api/analyze/solidity reports compile errors cleanly for invalid Solidity", async () => {
    const app = createApp({ dataDir: ":memory:" });
    const res = await app.request("/api/analyze/solidity", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contractName: "BrokenDemo",
        source: "pragma solidity ^0.8.28; contract BrokenDemo { uint256 x = ; }",
      }),
    });
    expect(res.status).toBe(200);
    const body = await jsonOf<SolidityAnalysisReport>(res);
    expect(body.ok).toBe(true);
    expect(body.data!.compileErrors.length).toBeGreaterThan(0);
    expect(body.data!.riskScore).toBeGreaterThanOrEqual(35);
  });
});
