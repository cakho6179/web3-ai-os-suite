import type {
  CuratorTabId,
  HydratedVaultView,
  LpRiskProofCard,
  RebalanceProposal,
} from "../shared/types.js";

export interface ProofVerificationSnapshot {
  valid: boolean;
  evmAnchoredVerified?: boolean;
  signer: string;
  signerRole: string;
  payloadHash: string;
  verifiedAt: string;
}

export interface FiduciaryStep {
  id: "stress" | "guardrail" | "sentinel" | "proof";
  index: number;
  label: string;
  detail: string;
  targetTab: CuratorTabId;
  completed: boolean;
  status: "done" | "active" | "pending";
}

export interface FiduciaryWorkflowProgress {
  steps: FiduciaryStep[];
  completedCount: number;
  totalCount: 4;
  pctComplete: number;
  allComplete: boolean;
}

export function computeFiduciaryWorkflow(input: {
  vault: HydratedVaultView;
  proposals: RebalanceProposal[];
  proofs: LpRiskProofCard[];
  verifications: Record<string, ProofVerificationSnapshot>;
}): FiduciaryWorkflowProgress {
  const { vault, proposals, proofs, verifications } = input;
  const vaultProposals = proposals.filter((p) => p.vaultId === vault.id);
  const vaultProofs = proofs.filter((p) => p.vaultId === vault.id);

  // Step 1: Stress Exposed
  const latestScenario = vault.latestScenario;
  const hasExposedStress = Boolean(latestScenario);
  const stressDetail = latestScenario
    ? latestScenario.result.withdrawalQueueFrozen
      ? `Queue freeze · $${(latestScenario.result.totalBadDebtUsd / 1_000_000).toFixed(2)}M bad debt`
      : `${latestScenario.result.badDebtBps} bps bad debt`
    : "Run Black-Swan shock";

  // Step 2: Guardrail Verified (explicit 422 block proven or verified proposal checked)
  const blockedProposal = vaultProposals.find((p) => p.status === "BLOCKED");
  const passedProposal = vaultProposals.find((p) => p.guardrailCheck.passed);
  const guardrailDone = Boolean(blockedProposal);
  const guardrailDetail = blockedProposal
    ? `422 block proven (${blockedProposal.id})`
    : passedProposal
      ? "Run 55% unsafe block test"
      : "No guardrail test run";

  // Step 3: Sentinel EVM Rebalanced
  const sentinelExecuted = vaultProposals.find(
    (p) =>
      p.rolePath === "SENTINEL_FAST_PATH" &&
      p.status === "EXECUTED" &&
      (p.evmReceipts?.length ?? 0) > 0
  );
  const sentinelDone = Boolean(sentinelExecuted);
  const firstBlock = sentinelExecuted?.evmReceipts?.[0]?.blockNumber;
  const sentinelDetail = sentinelExecuted
    ? `${sentinelExecuted.evmReceipts!.length} EVM tx · blk #${firstBlock ?? "?"}`
    : "Execute emergency cut";

  // Step 4: LP Proof Signed & Anchored
  const anchoredProof = vaultProofs.find((p) => p.evmAnchoredOnChain);
  const verifiedProof = vaultProofs.find((p) => verifications[p.id]?.valid);
  const proofDone = Boolean(anchoredProof && verifiedProof) || Boolean(anchoredProof);
  const proofDetail =
    anchoredProof && verifiedProof
      ? `Anchored & verified (${anchoredProof.id})`
      : anchoredProof
        ? `Anchored · verify EIP-712`
        : verifiedProof
          ? `Signed & verified (${verifiedProof.id})`
          : vaultProofs.length > 0
            ? `${vaultProofs.length} signed · anchor via EVM`
            : "Emit signed receipt";

  const rawSteps: Array<Omit<FiduciaryStep, "status">> = [
    {
      id: "stress",
      index: 1,
      label: "Stress Exposed",
      detail: stressDetail,
      targetTab: "stress",
      completed: hasExposedStress,
    },
    {
      id: "guardrail",
      index: 2,
      label: "Guardrail Verified",
      detail: guardrailDetail,
      targetTab: "agents",
      completed: guardrailDone,
    },
    {
      id: "sentinel",
      index: 3,
      label: "Sentinel EVM Rebalanced",
      detail: sentinelDetail,
      targetTab: "timelock",
      completed: sentinelDone,
    },
    {
      id: "proof",
      index: 4,
      label: "LP Proof Signed & Anchored",
      detail: proofDetail,
      targetTab: "proofs",
      completed: proofDone,
    },
  ];

  const firstIncompleteIndex = rawSteps.findIndex((s) => !s.completed);
  const steps: FiduciaryStep[] = rawSteps.map((s, idx) => ({
    ...s,
    status: s.completed
      ? "done"
      : idx === firstIncompleteIndex
        ? "active"
        : "pending",
  }));

  const completedCount = steps.filter((s) => s.completed).length;

  return {
    steps,
    completedCount,
    totalCount: 4,
    pctComplete: Math.round((completedCount / 4) * 100),
    allComplete: completedCount === 4,
  };
}

export function buildProofDossierJson(
  card: LpRiskProofCard,
  verification?: ProofVerificationSnapshot
) {
  return {
    schema: "curator-os.fiduciary-proof-dossier.v2",
    exportedAt: new Date().toISOString(),
    proofId: card.id,
    vault: {
      id: card.vaultId,
      name: card.vaultName,
    },
    proposalId: card.proposalId,
    scenario: {
      id: card.scenarioId,
      name: card.scenarioName,
      hash: card.stressScenarioHash,
    },
    quantReceipt: {
      actionSummary: card.actionSummary,
      projectedBadDebtBeforeUsd: card.projectedBadDebtBeforeUsd,
      projectedBadDebtAfterUsd: card.projectedBadDebtAfterUsd,
      badDebtReductionUsd: card.badDebtReductionUsd,
      badDebtReductionPct: card.badDebtReductionPct,
      instantLiquidityPctBefore: card.instantLiquidityPctBefore,
      instantLiquidityPctAfter: card.instantLiquidityPctAfter,
      maxCollateralAfterPct: card.maxCollateralAfterPct,
    },
    eip712Attestation: card.envelope,
    coSigners: card.coSigners ?? [],
    evmAnchor: {
      anchoredOnChain: Boolean(card.evmAnchoredOnChain),
      receipt: card.evmAnchorReceipt ?? null,
    },
    verification: verification ?? null,
    aiLpRiskMemo: card.memo ?? null,
    issuedAt: card.createdAt,
  };
}
