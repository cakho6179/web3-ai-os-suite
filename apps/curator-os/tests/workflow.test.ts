import { describe, expect, it } from "vitest";
import {
  buildProofDossierJson,
  computeFiduciaryWorkflow,
} from "../src/client/workflow.js";
import { createHistoricalProofCard, createSeedState } from "../src/server/seed.js";
import { computeVaultMetrics } from "../src/engine/vaultEngine.js";
import type { HydratedVaultView, RebalanceProposal } from "../src/shared/types.js";

function makeVaultView(state: ReturnType<typeof createSeedState>): HydratedVaultView {
  const vault = state.vaults[0]!;
  return {
    ...vault,
    metrics: computeVaultMetrics(vault),
    latestScenario: state.stressScenarios.find((s) => s.vaultId === vault.id) ?? null,
  };
}

describe("CuratorOS Fiduciary Workflow & Proof Dossier helpers", () => {
  it("tracks step progression from seeded state (1/4 done, guardrail active)", () => {
    const state = createSeedState();
    const vault = makeVaultView(state);
    const progress = computeFiduciaryWorkflow({
      vault,
      proposals: state.proposals,
      proofs: [],
      verifications: {},
    });

    expect(progress.totalCount).toBe(4);
    expect(progress.completedCount).toBe(1);
    expect(progress.pctComplete).toBe(25);
    expect(progress.allComplete).toBe(false);
    expect(progress.steps[0]?.id).toBe("stress");
    expect(progress.steps[0]?.status).toBe("done");
    expect(progress.steps[1]?.id).toBe("guardrail");
    expect(progress.steps[1]?.status).toBe("active");
    expect(progress.steps[2]?.status).toBe("pending");
    expect(progress.steps[3]?.status).toBe("pending");
  });

  it("reaches 4/4 complete when guardrail blocked, Sentinel EVM executed, and proof anchored & verified", async () => {
    const state = createSeedState();
    const vault = makeVaultView(state);
    const proof = await createHistoricalProofCard(state);
    const anchoredProof = { ...proof, evmAnchoredOnChain: true };

    const blockedProposal: RebalanceProposal = {
      ...state.proposals[0]!,
      id: "prop-blocked-55",
      status: "BLOCKED",
    };
    const executedSentinel: RebalanceProposal = {
      ...state.proposals[0]!,
      id: "prop-sentinel-exec",
      rolePath: "SENTINEL_FAST_PATH",
      status: "EXECUTED",
      evmReceipts: [
        {
          status: "SUCCESS",
          contractName: "GuardedERC4626Vault",
          contractAddress: vault.vaultAddress,
          caller: vault.roles.sentinel,
          functionName: "revokeCapEmergency",
          selector: "0x12345678",
          calldata: "0x12345678",
          txHash: `0x${"a".repeat(64)}`,
          blockNumber: 12,
          blockTimestamp: 1700000000,
          gasUsed: "42000",
          staticCall: false,
          events: [],
        },
      ],
    };

    const progress = computeFiduciaryWorkflow({
      vault,
      proposals: [blockedProposal, executedSentinel],
      proofs: [anchoredProof],
      verifications: {
        [anchoredProof.id]: {
          valid: true,
          evmAnchoredVerified: true,
          signer: anchoredProof.envelope.signer,
          signerRole: anchoredProof.envelope.signerRole,
          payloadHash: anchoredProof.envelope.payloadHash,
          verifiedAt: "2026-12-26T08:00:00.000Z",
        },
      },
    });

    expect(progress.completedCount).toBe(4);
    expect(progress.pctComplete).toBe(100);
    expect(progress.allComplete).toBe(true);
    expect(progress.steps.every((s) => s.status === "done")).toBe(true);
    expect(progress.steps[3]?.detail).toContain("Anchored & verified");
  });

  it("builds a structured v2 fiduciary proof dossier JSON payload", async () => {
    const state = createSeedState();
    const card = await createHistoricalProofCard(state);
    const json = buildProofDossierJson(card, {
      valid: true,
      evmAnchoredVerified: false,
      signer: card.envelope.signer,
      signerRole: card.envelope.signerRole,
      payloadHash: card.envelope.payloadHash,
      verifiedAt: "2026-12-26T08:00:00.000Z",
    });

    expect(json.schema).toBe("curator-os.fiduciary-proof-dossier.v2");
    expect(json.proofId).toBe(card.id);
    expect(json.quantReceipt.projectedBadDebtBeforeUsd).toBe(card.projectedBadDebtBeforeUsd);
    expect(json.eip712Attestation.signature).toBe(card.envelope.signature);
    expect(json.verification?.valid).toBe(true);
  });
});
