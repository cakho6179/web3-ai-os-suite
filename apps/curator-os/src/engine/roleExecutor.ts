import { encodeAbiCall, hashCanonicalPayload, signEip712Artifact } from "@hackathon/web3-core";
import { compileContractByName } from "@hackathon/web3-core/contracts";
import type { Abi, Hex } from "viem";
import type {
  CuratedVault,
  EncodedCallStep,
  LpRiskProofCard,
  RebalanceProposal,
  StressScenarioRecord,
  TimelockQueueEntry,
} from "../shared/types.js";
import { recalculateMarketDerivedFields } from "./vaultEngine.js";

const ZERO_BYTES32: Hex = `0x${"0".repeat(64)}`;
const USDC_SCALE = 1_000_000n;

function toBytes32Id(id: string): Hex {
  return hashCanonicalPayload({ marketId: id });
}

function toTokenAmount(usd: number): bigint {
  return BigInt(Math.max(0, Math.round(usd))) * USDC_SCALE;
}

export function getGuardedVaultAbi(): Abi {
  const artifact = compileContractByName("GuardedERC4626Vault");
  return artifact.abi as Abi;
}

export function encodeSubmitCapCall(marketId: string, newCapUsd: number): EncodedCallStep {
  const abi = getGuardedVaultAbi();
  const marketKey = toBytes32Id(marketId);
  const capRaw = toTokenAmount(newCapUsd);
  const { calldata, selector } = encodeAbiCall({
    abi,
    functionName: "submitCap",
    args: [marketKey, capRaw],
  });
  return {
    label: `submitCap(${marketId})`,
    contract: "GuardedERC4626Vault",
    functionName: "submitCap",
    selector,
    calldata,
    argsSummary: `marketId=${marketKey.slice(0, 10)}…, newCap=$${newCapUsd.toLocaleString("en-US")}`,
  };
}

export function encodeAcceptCapCall(marketId: string): EncodedCallStep {
  const abi = getGuardedVaultAbi();
  const marketKey = toBytes32Id(marketId);
  const { calldata, selector } = encodeAbiCall({
    abi,
    functionName: "acceptCap",
    args: [marketKey],
  });
  return {
    label: `acceptCap(${marketId})`,
    contract: "GuardedERC4626Vault",
    functionName: "acceptCap",
    selector,
    calldata,
    argsSummary: `marketId=${marketKey.slice(0, 10)}…`,
  };
}

export function encodeRevokeCapEmergencyCall(marketId: string): EncodedCallStep {
  const abi = getGuardedVaultAbi();
  const marketKey = toBytes32Id(marketId);
  const { calldata, selector } = encodeAbiCall({
    abi,
    functionName: "revokeCapEmergency",
    args: [marketKey],
  });
  return {
    label: `revokeCapEmergency(${marketId})`,
    contract: "GuardedERC4626Vault",
    functionName: "revokeCapEmergency",
    selector,
    calldata,
    argsSummary: `marketId=${marketKey.slice(0, 10)}…`,
  };
}

export function encodeReallocateCall(
  fromMarketId: string | null,
  toMarketId: string | null,
  amountUsd: number
): EncodedCallStep {
  const abi = getGuardedVaultAbi();
  const fromKey = fromMarketId ? toBytes32Id(fromMarketId) : ZERO_BYTES32;
  const toKey = toMarketId ? toBytes32Id(toMarketId) : ZERO_BYTES32;
  const amountRaw = toTokenAmount(amountUsd);
  const { calldata, selector } = encodeAbiCall({
    abi,
    functionName: "reallocate",
    args: [fromKey, toKey, amountRaw],
  });
  return {
    label: `reallocate(${fromMarketId ?? "IDLE"} → ${toMarketId ?? "IDLE"})`,
    contract: "GuardedERC4626Vault",
    functionName: "reallocate",
    selector,
    calldata,
    argsSummary: `amount=$${amountUsd.toLocaleString("en-US")}`,
  };
}

export function encodeAnchorRiskProofCall(
  proofHash: Hex,
  stressScenarioHash: Hex,
  projectedBadDebtAfterUsd: number
): EncodedCallStep {
  const abi = getGuardedVaultAbi();
  const badDebtRaw = toTokenAmount(projectedBadDebtAfterUsd);
  const { calldata, selector } = encodeAbiCall({
    abi,
    functionName: "anchorRiskProof",
    args: [proofHash, stressScenarioHash, badDebtRaw],
  });
  return {
    label: "anchorRiskProof",
    contract: "GuardedERC4626Vault",
    functionName: "anchorRiskProof",
    selector,
    calldata,
    argsSummary: `proofHash=${proofHash.slice(0, 10)}…, badDebtAfter=$${projectedBadDebtAfterUsd.toLocaleString("en-US")}`,
  };
}

export const LP_RISK_PROOF_TYPES: Record<string, Array<{ name: string; type: string }>> = {
  VaultRiskProof: [
    { name: "proofId", type: "string" },
    { name: "vaultId", type: "string" },
    { name: "scenarioId", type: "string" },
    { name: "proposalId", type: "string" },
    { name: "projectedBadDebtBeforeUsd", type: "uint256" },
    { name: "projectedBadDebtAfterUsd", type: "uint256" },
    { name: "instantLiquidityPctAfterBps", type: "uint256" },
    { name: "stressScenarioHash", type: "bytes32" },
    { name: "summary", type: "string" },
  ],
};

export async function signLpRiskProofCard(input: {
  proofId: string;
  vault: CuratedVault;
  scenario: StressScenarioRecord;
  proposal: RebalanceProposal;
  actionSummary: string;
  timestamp?: string;
}): Promise<LpRiskProofCard> {
  const timestamp = input.timestamp ?? new Date().toISOString();
  const stressScenarioHash = hashCanonicalPayload({
    vaultId: input.vault.id,
    scenarioId: input.scenario.id,
    shock: input.scenario.shock,
    badDebtBeforeUsd: input.proposal.badDebtBeforeUsd,
  });

  const beforeRounded = Math.max(0, Math.round(input.proposal.badDebtBeforeUsd));
  const afterRounded = Math.max(0, Math.round(input.proposal.badDebtAfterUsd));
  const reductionUsd = Math.max(0, beforeRounded - afterRounded);
  const reductionPct =
    beforeRounded > 0 ? Number(((reductionUsd / beforeRounded) * 100).toFixed(2)) : 0;

  const envelope = await signEip712Artifact({
    accountKey:
      input.proposal.rolePath === "SENTINEL_FAST_PATH" ? "sentinel" : "curator",
    domainName: "CuratorOS Risk Proof Registry",
    domainVersion: "1",
    chainId: input.vault.chainId,
    primaryType: "VaultRiskProof",
    types: LP_RISK_PROOF_TYPES,
    message: {
      proofId: input.proofId,
      vaultId: input.vault.id,
      scenarioId: input.scenario.id,
      proposalId: input.proposal.id,
      projectedBadDebtBeforeUsd: beforeRounded,
      projectedBadDebtAfterUsd: afterRounded,
      instantLiquidityPctAfterBps: Math.round(
        input.proposal.instantLiquidityPctAfter * 100
      ),
      stressScenarioHash,
      summary: input.actionSummary,
    },
  });

  const anchorCall = encodeAnchorRiskProofCall(
    envelope.payloadHash,
    stressScenarioHash,
    afterRounded
  );

  return {
    id: input.proofId,
    vaultId: input.vault.id,
    vaultName: input.vault.name,
    scenarioId: input.scenario.id,
    scenarioName: input.scenario.name,
    proposalId: input.proposal.id,
    actionSummary: input.actionSummary,
    projectedBadDebtBeforeUsd: input.proposal.badDebtBeforeUsd,
    projectedBadDebtAfterUsd: input.proposal.badDebtAfterUsd,
    badDebtReductionUsd: reductionUsd,
    badDebtReductionPct: reductionPct,
    instantLiquidityPctBefore: input.proposal.instantLiquidityPctBefore,
    instantLiquidityPctAfter: input.proposal.instantLiquidityPctAfter,
    maxCollateralAfterPct: input.proposal.guardrailCheck.maxCollateralObservedPct,
    stressScenarioHash,
    anchorCall,
    envelope,
    createdAt: timestamp,
  };
}

export async function executeProposal(input: {
  vault: CuratedVault;
  proposal: RebalanceProposal;
  scenario: StressScenarioRecord;
  proofId: string;
  timelockId: string;
  timestamp?: string;
}): Promise<{
  updatedVault: CuratedVault;
  updatedProposal: RebalanceProposal;
  timelockEntry?: TimelockQueueEntry;
  proofCard?: LpRiskProofCard;
}> {
  const timestamp = input.timestamp ?? new Date().toISOString();
  const { vault, proposal, scenario } = input;

  if (proposal.rolePath === "SENTINEL_FAST_PATH") {
    const encodedCalls: EncodedCallStep[] = [];
    const outgoing = proposal.allocations.filter((a) => a.deltaUsd < -0.01);
    const incoming = proposal.allocations.filter((a) => a.deltaUsd > 0.01);
    const idleGain = Math.max(
      0,
      proposal.idleLiquidityAfterUsd - proposal.idleLiquidityBeforeUsd
    );

    for (const out of outgoing) {
      if (out.proposedSupplyCapUsd === 0) {
        encodedCalls.push(encodeRevokeCapEmergencyCall(out.marketId));
      }
      if (idleGain > 0) {
        const toIdle = Math.min(Math.abs(out.deltaUsd), idleGain);
        encodedCalls.push(encodeReallocateCall(out.marketId, null, toIdle));
      }
      for (const inc of incoming) {
        encodedCalls.push(
          encodeReallocateCall(out.marketId, inc.marketId, inc.deltaUsd)
        );
      }
    }

    const proofCard = await signLpRiskProofCard({
      proofId: input.proofId,
      vault,
      scenario,
      proposal,
      actionSummary: proposal.title,
      timestamp,
    });
    if (proofCard.anchorCall) {
      encodedCalls.push(proofCard.anchorCall);
    }

    const updatedMarkets = recalculateMarketDerivedFields(
      vault.markets.map((m) => {
        const delta = proposal.allocations.find((a) => a.marketId === m.id);
        if (!delta) return { ...m };
        const nextAllocated = delta.proposedAllocatedUsd;
        const ratio = m.allocatedUsd > 0 ? m.borrowUsd / m.allocatedUsd : 0.7;
        return {
          ...m,
          allocatedUsd: nextAllocated,
          borrowUsd:
            nextAllocated === 0
              ? 0
              : Number(Math.min(nextAllocated * 0.85, nextAllocated * ratio).toFixed(2)),
          supplyCapUsd: delta.proposedSupplyCapUsd,
          lastActionNote:
            delta.proposedSupplyCapUsd === 0
              ? "Cap revoked via Sentinel fast-path"
              : delta.deltaUsd > 0
                ? `Received +$${(delta.deltaUsd / 1_000_000).toFixed(2)}M defensive rotation`
                : m.lastActionNote,
        };
      }),
      proposal.idleLiquidityAfterUsd
    );

    const updatedVault: CuratedVault = {
      ...vault,
      idleLiquidityUsd: proposal.idleLiquidityAfterUsd,
      markets: updatedMarkets,
      lastRebalancedAt: timestamp,
    };

    const updatedProposal: RebalanceProposal = {
      ...proposal,
      status: "EXECUTED",
      encodedCalls,
      proofId: proofCard.id,
      executedAt: timestamp,
    };

    return { updatedVault, updatedProposal, proofCard };
  }

  // CURATOR_TIMELOCK_PATH
  const capChange =
    proposal.allocations.find(
      (a) => Math.abs(a.proposedSupplyCapUsd - a.currentSupplyCapUsd) > 1
    ) ?? proposal.allocations[0]!;

  const submitCall = encodeSubmitCapCall(
    capChange.marketId,
    capChange.proposedSupplyCapUsd
  );
  const validAt = new Date(
    new Date(timestamp).getTime() + vault.timelockSeconds * 1000
  ).toISOString();

  const timelockEntry: TimelockQueueEntry = {
    id: input.timelockId,
    proposalId: proposal.id,
    vaultId: vault.id,
    vaultName: vault.name,
    marketId: capChange.marketId,
    marketLabel: capChange.label,
    previousCapUsd: capChange.currentSupplyCapUsd,
    proposedCapUsd: capChange.proposedSupplyCapUsd,
    status: "PENDING_TIMELOCK",
    timelockSeconds: vault.timelockSeconds,
    submittedAt: timestamp,
    validAt,
    submitCall,
  };

  const updatedMarkets = vault.markets.map((m) =>
    m.id === capChange.marketId
      ? {
          ...m,
          pendingCapUsd: capChange.proposedSupplyCapUsd,
          pendingCapValidAt: validAt,
          lastActionNote: `Pending timelock cap → $${(capChange.proposedSupplyCapUsd / 1_000_000).toFixed(2)}M`,
        }
      : { ...m }
  );

  const updatedVault: CuratedVault = {
    ...vault,
    markets: updatedMarkets,
  };

  const updatedProposal: RebalanceProposal = {
    ...proposal,
    status: "PENDING_TIMELOCK",
    encodedCalls: [submitCall],
    timelockId: timelockEntry.id,
  };

  return { updatedVault, updatedProposal, timelockEntry };
}

export function acceptTimelockEntry(input: {
  vault: CuratedVault;
  entry: TimelockQueueEntry;
  proposal?: RebalanceProposal;
  timestamp?: string;
}): {
  updatedVault: CuratedVault;
  updatedEntry: TimelockQueueEntry;
  updatedProposal?: RebalanceProposal;
} {
  const timestamp = input.timestamp ?? new Date().toISOString();
  const acceptCall = encodeAcceptCapCall(input.entry.marketId);

  const updatedEntry: TimelockQueueEntry = {
    ...input.entry,
    status: "ACCEPTED",
    acceptedAt: timestamp,
    acceptCall,
  };

  const updatedMarkets = vaultMarketsWithAcceptedCap(
    input.vault.markets,
    input.entry.marketId,
    input.entry.proposedCapUsd
  );

  const updatedVault: CuratedVault = {
    ...input.vault,
    markets: updatedMarkets,
    lastRebalancedAt: timestamp,
  };

  const updatedProposal = input.proposal
    ? {
        ...input.proposal,
        status: "EXECUTED" as const,
        encodedCalls: [...input.proposal.encodedCalls, acceptCall],
        executedAt: timestamp,
      }
    : undefined;

  return { updatedVault, updatedEntry, updatedProposal };
}

function vaultMarketsWithAcceptedCap(
  markets: CuratedVault["markets"],
  marketId: string,
  newCapUsd: number
): CuratedVault["markets"] {
  return markets.map((m) =>
    m.id === marketId
      ? {
          ...m,
          supplyCapUsd: newCapUsd,
          pendingCapUsd: undefined,
          pendingCapValidAt: undefined,
          lastActionNote: `Timelock cap accepted → $${(newCapUsd / 1_000_000).toFixed(2)}M`,
        }
      : { ...m }
  );
}
