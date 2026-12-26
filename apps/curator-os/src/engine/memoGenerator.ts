import { AiAdapter } from "@hackathon/core";
import type { LpRiskMemo, LpRiskProofCard, RebalanceProposal } from "../shared/types.js";

function buildDeterministicMemo(
  proof: LpRiskProofCard,
  proposal: RebalanceProposal | undefined,
  generatedAt: string
): LpRiskMemo {
  const reductionFmt = `$${(proof.badDebtReductionUsd / 1_000_000).toFixed(2)}M`;
  const beforeFmt = `$${(proof.projectedBadDebtBeforeUsd / 1_000_000).toFixed(2)}M`;
  const afterFmt = `$${(proof.projectedBadDebtAfterUsd / 1_000_000).toFixed(2)}M`;
  const coSignerCount = proof.coSigners?.length ?? 0;

  return {
    proofId: proof.id,
    mode: "deterministic-fallback",
    provider: "local-engine",
    generatedAt,
    summary: `Executive Risk Memo for ${proof.vaultName} (${proof.id}): Under "${proof.scenarioName}", proactive defensive execution reduced projected bad debt from ${beforeFmt} to ${afterFmt} (-${reductionFmt}, ${proof.badDebtReductionPct.toFixed(1)}% mitigation) while lifting instant redemption liquidity from ${proof.instantLiquidityPctBefore.toFixed(1)}% to ${proof.instantLiquidityPctAfter.toFixed(1)}%.`,
    riskFindings: [
      `Pre-action stress test exposed ${beforeFmt} projected bad debt concentration under correlated depeg and DEX depth contraction.`,
      `Maximum single-collateral exposure post-rebalance is contained at ${proof.maxCollateralAfterPct.toFixed(1)}%, restoring institutional policy compliance.`,
      proposal
        ? `Proposal ${proposal.id} executed via ${proposal.rolePath} with ${proposal.encodedCalls.length} ABI-encoded call(s) against GuardedERC4626Vault.`
        : `Linked proposal ${proof.proposalId} passed deterministic risk verification prior to signature issuance.`,
    ],
    actionsTaken: [
      proof.actionSummary,
      `Instant redemption liquidity raised from ${proof.instantLiquidityPctBefore.toFixed(1)}% to ${proof.instantLiquidityPctAfter.toFixed(1)}%.`,
      proof.evmAnchoredOnChain
        ? `Anchored proofHash ${proof.envelope.payloadHash.slice(0, 14)}… in GuardedERC4626Vault.anchoredProofs storage on Cancun EVM.`
        : `Prepared anchorRiskProof() calldata for on-chain registry settlement.`,
    ],
    cryptographicAttestation: `Signed under EIP-712 domain "${proof.envelope.domainName}" (v${proof.envelope.domainVersion}, chainId ${proof.envelope.chainId}) by ${proof.envelope.signerRole} (${proof.envelope.signer}). Scenario hash: ${proof.stressScenarioHash.slice(0, 14)}…. Verified co-signers: ${coSignerCount}.`,
    nextMonitoringTriggers: [
      "Escalate to Sentinel desk if any depeg-sensitive collateral pool exceeds 85% utilization or >2.5% oracle deviation.",
      "Re-run Black-Swan contagion simulation if instant liquidity buffer drifts within 150 bps of vault minimum floor.",
      "Verify DeFiLlama benchmark APY spreads weekly to detect unsustainable incentives or liquidity migration.",
    ],
  };
}

export async function generateLpRiskMemo(input: {
  proof: LpRiskProofCard;
  proposal?: RebalanceProposal;
}): Promise<LpRiskMemo> {
  const { proof, proposal } = input;
  const generatedAt = new Date().toISOString();
  const adapter = new AiAdapter();

  const fallback = () => buildDeterministicMemo(proof, proposal, generatedAt);

  const result = await adapter.analyzeStructured<
    Pick<
      LpRiskMemo,
      | "summary"
      | "riskFindings"
      | "actionsTaken"
      | "cryptographicAttestation"
      | "nextMonitoringTriggers"
    >
  >({
    systemPrompt:
      "You are an institutional DeFi vault risk officer drafting a concise, audit-grade LP Risk Memo for an ERC-4626 vault. Respond strictly as JSON with keys: summary (string), riskFindings (string[]), actionsTaken (string[]), cryptographicAttestation (string), nextMonitoringTriggers (string[]).",
    userPrompt: JSON.stringify({
      proofId: proof.id,
      vaultName: proof.vaultName,
      scenarioName: proof.scenarioName,
      actionSummary: proof.actionSummary,
      badDebtBeforeUsd: proof.projectedBadDebtBeforeUsd,
      badDebtAfterUsd: proof.projectedBadDebtAfterUsd,
      badDebtReductionPct: proof.badDebtReductionPct,
      instantLiquidityPctBefore: proof.instantLiquidityPctBefore,
      instantLiquidityPctAfter: proof.instantLiquidityPctAfter,
      maxCollateralAfterPct: proof.maxCollateralAfterPct,
      signerRole: proof.envelope.signerRole,
      signer: proof.envelope.signer,
      payloadHash: proof.envelope.payloadHash,
      stressScenarioHash: proof.stressScenarioHash,
      evmAnchoredOnChain: Boolean(proof.evmAnchoredOnChain),
      rolePath: proposal?.rolePath,
    }),
    fallback,
    validate: (raw) => {
      if (!raw || typeof raw !== "object") {
        throw new Error("Invalid memo JSON");
      }
      const obj = raw as Record<string, unknown>;
      const asStringArr = (v: unknown): string[] =>
        Array.isArray(v) ? v.map((x) => String(x)).filter(Boolean) : [];
      if (typeof obj.summary !== "string" || obj.summary.length < 10) {
        throw new Error("Missing summary");
      }
      return {
        summary: obj.summary,
        riskFindings: asStringArr(obj.riskFindings),
        actionsTaken: asStringArr(obj.actionsTaken),
        cryptographicAttestation:
          typeof obj.cryptographicAttestation === "string"
            ? obj.cryptographicAttestation
            : fallback().cryptographicAttestation,
        nextMonitoringTriggers: asStringArr(obj.nextMonitoringTriggers),
      };
    },
  });

  return {
    proofId: proof.id,
    mode: result.mode,
    provider: result.provider,
    summary: result.output.summary,
    riskFindings: result.output.riskFindings,
    actionsTaken: result.output.actionsTaken,
    cryptographicAttestation: result.output.cryptographicAttestation,
    nextMonitoringTriggers: result.output.nextMonitoringTriggers,
    generatedAt,
    note: result.note,
  };
}
