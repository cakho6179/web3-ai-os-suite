import { keccak256, toHex } from "viem";
import type {
  DigitalTwinState,
  EvmCallStep,
  ExploitFinding,
  InvariantKind,
  RedTeamAgentId,
  RedTeamAgentProfile,
  RedTeamAttackRun,
  SynthesizedInvariant,
} from "../shared/types.js";
import { SHOCK_CATALOG } from "./digitalTwin.js";

export const RULE_KEY_BY_KIND: Record<InvariantKind, string> = {
  max_block_outflow: "INV_MAX_BLOCK_OUTFLOW",
  max_oracle_deviation: "INV_MAX_ORACLE_DEVIATION",
  min_collateral_ratio: "INV_MIN_COLLATERAL_RATIO",
  share_inflation_guard: "INV_MIN_COLLATERAL_RATIO",
  governance_delay_guard: "INV_MAX_BLOCK_OUTFLOW",
};

export function ruleIdBytes32ForKind(kind: InvariantKind): `0x${string}` {
  return keccak256(toHex(RULE_KEY_BY_KIND[kind]));
}

export const RED_TEAM_AGENTS: RedTeamAgentProfile[] = [
  {
    id: "flash_loan_arb",
    name: "FlashDrain Alpha",
    codename: "RT-01 / FLASH",
    specialty: "Multi-hop Flash Loan + Curve Imbalance Extraction",
    severityFocus: "critical",
    targetNodeId: "node-nexus",
    attackVector: "Morpho flashLoan(42,000 ETH) -> Curve exchange -> NexusLend withdrawExcess",
    mappedInvariantKind: "max_block_outflow",
    estimatedGasUnits: 1_420_800,
    description:
      "Chains zero-collateral flash liquidity with a skewed Curve stETH/ETH reserve to drain NexusLend Vault in a single atomic block.",
  },
  {
    id: "oracle_manipulator",
    name: "OracleSkew Beta",
    codename: "RT-02 / ORACLE",
    specialty: "Stale Feed & TWAP Divergence Collateral Borrowing",
    severityFocus: "critical",
    targetNodeId: "node-oracles",
    attackVector: "Detect stale aggregator round -> overvalue stETH collateral -> max-borrow USDC",
    mappedInvariantKind: "max_oracle_deviation",
    estimatedGasUnits: 984_200,
    description:
      "Exploits divergence between Chainlink/Pyth lagging reference rounds and spot Curve pool pricing to mint under-collateralized debt.",
  },
  {
    id: "rounding_reentrancy",
    name: "ShareShear Gamma",
    codename: "RT-03 / ROUND",
    specialty: "ERC-4626 Rounding Drift & Callback Reentrancy",
    severityFocus: "high",
    targetNodeId: "node-nexus",
    attackVector: "Inflate exchange rate via dust donate -> re-enter redeem() -> skim rounding delta",
    mappedInvariantKind: "min_collateral_ratio",
    estimatedGasUnits: 1_195_600,
    description:
      "Iteratively triggers virtual-share rounding bias across 18 deposit/redeem cycles to push post-tx collateral ratio below 115%.",
  },
  {
    id: "governance_raider",
    name: "TimelockGhost Delta",
    codename: "RT-04 / GOV",
    specialty: "Upgrade Proxy Parameter Drift & Instant Cap Sweep",
    severityFocus: "critical",
    targetNodeId: "node-governance",
    attackVector: "Execute PR-94 LTV bump (96%) -> bypass exit throttle -> sweep vault reserves",
    mappedInvariantKind: "governance_delay_guard",
    estimatedGasUnits: 812_450,
    description:
      "Simulates adversarial upgrade execution on the Timelock Proxy to verify whether circuit-breaker caps survive governance capture.",
  },
];

interface AttackBlueprint {
  title: string;
  baseDrainUsd: number;
  violatedStep: number;
  buildTrace: (targetAddr: string, shockLabel: string, blockedRuleId: string | null, mode: string | null) => EvmCallStep[];
  buildFoundryPoc: (targetAddr: string, ruleKey: string, drainUsd: number, shockName: string, guarded: boolean) => string;
  summaryExploited: (drainUsd: number, shockLabel: string) => string;
  summaryRateLimited: (residualUsd: number, savedUsd: number) => string;
  summaryBlocked: (ruleError: string, step: number) => string;
}

const ATTACK_BLUEPRINTS: Record<RedTeamAgentId, AttackBlueprint> = {
  flash_loan_arb: {
    title: "Atomic Flash-Loan Reserve Drain via Curve Skew",
    baseDrainUsd: 14_200_000,
    violatedStep: 4,
    buildTrace: (targetAddr, shockLabel, blockedRuleId, mode) => [
      {
        step: 1,
        depth: 0,
        caller: "0xAttackerBot…f91a",
        target: "MorphoBlue (0xBBBb…cb59)",
        functionSig: "flashLoan(address,uint256,bytes)",
        selector: "0xe0232b42",
        valueEth: "0.00",
        gasUsed: 142_300,
        deltaSummary: "Borrowed 42,000 WETH (0% fee inside atomic tx)",
        status: "OK",
      },
      {
        step: 2,
        depth: 1,
        caller: "0xExploitRouter…2e04",
        target: "CurveStEthPool (0xDC24…97a2)",
        functionSig: "exchange(int128,int128,uint256,uint256)",
        selector: "0x3df02124",
        valueEth: "0.00",
        gasUsed: 386_400,
        deltaSummary: `Skewed stETH/ETH imbalance under "${shockLabel}"`,
        status: "WARN",
      },
      {
        step: 3,
        depth: 1,
        caller: "0xExploitRouter…2e04",
        target: `NexusLendVault (${targetAddr.slice(0, 8)}…)`,
        functionSig: "withdraw(uint256,address,address)",
        selector: "0xb460af94",
        valueEth: "0.00",
        gasUsed: 520_100,
        deltaSummary: "Single-block outflow exceeds 500 bps cap (1,680 bps requested)",
        status: blockedRuleId && mode === "RATE_LIMIT" ? "WARN" : "OK",
      },
      {
        step: 4,
        depth: 2,
        caller: `NexusLendVault (${targetAddr.slice(0, 8)}…)`,
        target: "InvariantCircuitBreakerHook",
        functionSig: "checkAndGuard(uint256,uint256,uint16,uint16)",
        selector: "0x9c4d1e2b",
        valueEth: "0.00",
        gasUsed: blockedRuleId && mode === "HARD_REVERT" ? 41_200 : 210_900,
        deltaSummary:
          blockedRuleId && mode === "HARD_REVERT"
            ? `REVERT: outflow 1,680 bps > maxBlockOutflowBps (500 bps)`
            : blockedRuleId && mode === "RATE_LIMIT"
            ? "THROTTLED: outflow capped to 6% burst window"
            : "NO ACTIVE HARD_REVERT — 1,680 bps drained from vault",
        status:
          blockedRuleId && mode === "HARD_REVERT"
            ? "REVERT"
            : blockedRuleId && mode === "RATE_LIMIT"
            ? "WARN"
            : "OK",
        revertReason:
          blockedRuleId && mode === "HARD_REVERT"
            ? `InvariantViolated(${blockedRuleId})`
            : undefined,
      },
    ],
    buildFoundryPoc: (targetAddr, ruleKey, drainUsd, shockName, guarded) =>
      `// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import "forge-std/Test.sol";
import {InvariantCircuitBreakerHook} from "../contracts/InvariantCircuitBreakerHook.sol";

contract TestExploit_FlashDrainAlpha is Test {
    address constant VAULT = ${targetAddr};
    InvariantCircuitBreakerHook hook;

    function setUp() public {
        vm.createSelectFork("mainnet", 21490812);
        hook = new InvariantCircuitBreakerHook(address(this));
        // Scenario shock context: ${shockName}
        hook.configureInvariants(500, 150, 11500, ${guarded ? "2 /* HARD_REVERT */" : "0 /* SHADOW */"});
    }

    function testExploit_FlashLoanReserveDrain() public {
        uint256 tvlBefore = 84_500_000e6;
        uint256 attackOutflow = ${Math.round(drainUsd)}e6;
        ${
          guarded
            ? `vm.expectRevert(abi.encodeWithSelector(
            InvariantCircuitBreakerHook.InvariantViolated.selector,
            keccak256("${ruleKey}")
        ));
        hook.checkAndGuard(tvlBefore, attackOutflow, 45, 12800);`
            : `(bool allowed, bytes32 violated) = hook.checkAndGuard(tvlBefore, attackOutflow, 45, 12800);
        assertFalse(allowed, "Expected outflow invariant breach");
        assertEq(violated, keccak256("${ruleKey}"));`
        }
    }
}`,
    summaryExploited: (drainUsd, shockLabel) =>
      `Flash-loan loop extracted $${(drainUsd / 1e6).toFixed(2)}M from NexusLend Vault in 1 atomic block under "${shockLabel}".`,
    summaryRateLimited: (residualUsd, savedUsd) =>
      `RATE_LIMIT hook throttled burst drain to $${(residualUsd / 1e3).toFixed(0)}K, saving $${(savedUsd / 1e6).toFixed(2)}M (>${((savedUsd / (residualUsd + savedUsd)) * 100).toFixed(1)}% contained).`,
    summaryBlocked: (ruleError, step) =>
      `Firewall HARD_REVERT halted flash-loan drain at EVM call step #${step} with ${ruleError}. $0 stolen.`,
  },

  oracle_manipulator: {
    title: "Stale Aggregator Borrowing Arbitrage",
    baseDrainUsd: 9_850_000,
    violatedStep: 3,
    buildTrace: (targetAddr, shockLabel, blockedRuleId, mode) => [
      {
        step: 1,
        depth: 0,
        caller: "0xOracleBot…7c21",
        target: "ChainlinkPythRouter (0x5f4e…8419)",
        functionSig: "latestRoundData()",
        selector: "0xfeaf968c",
        valueEth: "0.00",
        gasUsed: 29_100,
        deltaSummary: `Observed stale price lag under "${shockLabel}" (delta +410 bps)`,
        status: "WARN",
      },
      {
        step: 2,
        depth: 0,
        caller: "0xOracleBot…7c21",
        target: `NexusLendVault (${targetAddr.slice(0, 8)}…)`,
        functionSig: "borrowWithStaleCollateral(uint256,uint256)",
        selector: "0x69328dec",
        valueEth: "0.00",
        gasUsed: 418_500,
        deltaSummary: "Posted inflated stETH collateral against lagging USD mark",
        status: "OK",
      },
      {
        step: 3,
        depth: 1,
        caller: `NexusLendVault (${targetAddr.slice(0, 8)}…)`,
        target: "InvariantCircuitBreakerHook",
        functionSig: "checkAndGuard(uint256,uint256,uint16,uint16)",
        selector: "0x9c4d1e2b",
        valueEth: "0.00",
        gasUsed: blockedRuleId && mode === "HARD_REVERT" ? 39_800 : 196_400,
        deltaSummary:
          blockedRuleId && mode === "HARD_REVERT"
            ? "REVERT: oracleDeviation 410 bps > maxOracleDeviationBps (150 bps)"
            : blockedRuleId && mode === "RATE_LIMIT"
            ? "THROTTLED: borrow cap clamped to 5% until oracle heartbeat resumes"
            : "Unchecked stale oracle allowed over-borrowing of USDC pool",
        status:
          blockedRuleId && mode === "HARD_REVERT"
            ? "REVERT"
            : blockedRuleId && mode === "RATE_LIMIT"
            ? "WARN"
            : "OK",
        revertReason:
          blockedRuleId && mode === "HARD_REVERT"
            ? `InvariantViolated(${blockedRuleId})`
            : undefined,
      },
    ],
    buildFoundryPoc: (targetAddr, ruleKey, drainUsd, shockName, guarded) =>
      `// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import "forge-std/Test.sol";
import {InvariantCircuitBreakerHook} from "../contracts/InvariantCircuitBreakerHook.sol";

contract TestExploit_OracleSkewBeta is Test {
    address constant ORACLE = ${targetAddr};
    InvariantCircuitBreakerHook hook;

    function setUp() public {
        vm.createSelectFork("mainnet", 21490812);
        hook = new InvariantCircuitBreakerHook(address(this));
        // Scenario shock context: ${shockName}
        hook.configureInvariants(500, 150, 11500, ${guarded ? "2 /* HARD_REVERT */" : "0 /* SHADOW */"});
    }

    function testExploit_OracleStaleArbitrage() public {
        uint16 oracleDeviationBps = 410; // exceeds 150 bps max tolerance
        uint256 targetBorrow = ${Math.round(drainUsd)}e6;
        ${
          guarded
            ? `vm.expectRevert(abi.encodeWithSelector(
            InvariantCircuitBreakerHook.InvariantViolated.selector,
            keccak256("${ruleKey}")
        ));
        hook.checkAndGuard(84_500_000e6, 2_000_000e6, oracleDeviationBps, 12400);`
            : `(bool allowed, bytes32 violated) = hook.checkAndGuard(84_500_000e6, targetBorrow, oracleDeviationBps, 12400);
        assertFalse(allowed, "Expected oracle deviation violation");
        assertEq(violated, keccak256("${ruleKey}"));`
        }
    }
}`,
    summaryExploited: (drainUsd, shockLabel) =>
      `Stale price arbitrage borrowed $${(drainUsd / 1e6).toFixed(2)}M bad debt against inflated stETH under "${shockLabel}".`,
    summaryRateLimited: (residualUsd, savedUsd) =>
      `RATE_LIMIT oracle guard capped borrow slice at $${(residualUsd / 1e3).toFixed(0)}K, protecting $${(savedUsd / 1e6).toFixed(2)}M.`,
    summaryBlocked: (ruleError, step) =>
      `Firewall HARD_REVERT rejected stale-price borrow at step #${step} with ${ruleError}. $0 bad debt minted.`,
  },

  rounding_reentrancy: {
    title: "ERC-4626 Share Rounding & Reentrancy Skim",
    baseDrainUsd: 6_400_000,
    violatedStep: 3,
    buildTrace: (targetAddr, shockLabel, blockedRuleId, mode) => [
      {
        step: 1,
        depth: 0,
        caller: "0xShareBot…a40c",
        target: `NexusLendVault (${targetAddr.slice(0, 8)}…)`,
        functionSig: "deposit(uint256,address)",
        selector: "0x6e553f65",
        valueEth: "0.00",
        gasUsed: 184_200,
        deltaSummary: "Dust donation skewed totalAssets/totalSupply rounding floor",
        status: "OK",
      },
      {
        step: 2,
        depth: 1,
        caller: "0xShareBot…a40c",
        target: `NexusLendVault (${targetAddr.slice(0, 8)}…)`,
        functionSig: "redeem(uint256,address,address)",
        selector: "0xba087652",
        valueEth: "0.00",
        gasUsed: 642_100,
        deltaSummary: `Re-entered redeem() x18 under "${shockLabel}" — collateral ratio fell to 10,840 bps`,
        status: "WARN",
      },
      {
        step: 3,
        depth: 2,
        caller: `NexusLendVault (${targetAddr.slice(0, 8)}…)`,
        target: "InvariantCircuitBreakerHook",
        functionSig: "checkAndGuard(uint256,uint256,uint16,uint16)",
        selector: "0x9c4d1e2b",
        valueEth: "0.00",
        gasUsed: blockedRuleId && mode === "HARD_REVERT" ? 38_900 : 149_000,
        deltaSummary:
          blockedRuleId && mode === "HARD_REVERT"
            ? "REVERT: postCollateralRatio 10,840 bps < minCollateralRatioBps (11,500 bps)"
            : blockedRuleId && mode === "RATE_LIMIT"
            ? "THROTTLED: share redemption loop slowed to 1 cycle per block"
            : "Vault insolvency ratio bypassed without revert guard",
        status:
          blockedRuleId && mode === "HARD_REVERT"
            ? "REVERT"
            : blockedRuleId && mode === "RATE_LIMIT"
            ? "WARN"
            : "OK",
        revertReason:
          blockedRuleId && mode === "HARD_REVERT"
            ? `InvariantViolated(${blockedRuleId})`
            : undefined,
      },
    ],
    buildFoundryPoc: (targetAddr, ruleKey, drainUsd, shockName, guarded) =>
      `// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import "forge-std/Test.sol";
import {InvariantCircuitBreakerHook} from "../contracts/InvariantCircuitBreakerHook.sol";

contract TestExploit_ShareShearGamma is Test {
    address constant VAULT = ${targetAddr};
    InvariantCircuitBreakerHook hook;

    function setUp() public {
        vm.createSelectFork("mainnet", 21490812);
        hook = new InvariantCircuitBreakerHook(address(this));
        // Scenario shock context: ${shockName}
        hook.configureInvariants(500, 150, 11500, ${guarded ? "2 /* HARD_REVERT */" : "0 /* SHADOW */"});
    }

    function testExploit_RoundingCollateralBreach() public {
        uint16 postCollateralRatioBps = 10840; // below 115% floor
        uint256 skimmedUsd = ${Math.round(drainUsd)}e6;
        ${
          guarded
            ? `vm.expectRevert(abi.encodeWithSelector(
            InvariantCircuitBreakerHook.InvariantViolated.selector,
            keccak256("${ruleKey}")
        ));
        hook.checkAndGuard(84_500_000e6, 1_500_000e6, 30, postCollateralRatioBps);`
            : `(bool allowed, bytes32 violated) = hook.checkAndGuard(84_500_000e6, skimmedUsd, 30, postCollateralRatioBps);
        assertFalse(allowed, "Expected collateral ratio floor breach");
        assertEq(violated, keccak256("${ruleKey}"));`
        }
    }
}`,
    summaryExploited: (drainUsd, shockLabel) =>
      `18-cycle rounding/reentrancy loop skimmed $${(drainUsd / 1e6).toFixed(2)}M and dropped CR to 108.4% under "${shockLabel}".`,
    summaryRateLimited: (residualUsd, savedUsd) =>
      `RATE_LIMIT guard throttled re-entry skim to $${(residualUsd / 1e3).toFixed(0)}K, preserving $${(savedUsd / 1e6).toFixed(2)}M.`,
    summaryBlocked: (ruleError, step) =>
      `Firewall HARD_REVERT enforced minCollateralRatioBps >= 115% at step #${step} with ${ruleError}. $0 skimmed.`,
  },

  governance_raider: {
    title: "Timelock Proxy Upgrade Parameter Drain",
    baseDrainUsd: 11_100_000,
    violatedStep: 3,
    buildTrace: (targetAddr, shockLabel, blockedRuleId, mode) => [
      {
        step: 1,
        depth: 0,
        caller: "0xTimelockRaider…9b1e",
        target: `GovernanceTimelock (${targetAddr.slice(0, 8)}…)`,
        functionSig: "executeBatch(address[],uint256[],bytes[])",
        selector: "0x1cff79cd",
        valueEth: "0.00",
        gasUsed: 268_000,
        deltaSummary: `Submitted PR-94 LTV bump (96%) under "${shockLabel}"`,
        status: "WARN",
      },
      {
        step: 2,
        depth: 1,
        caller: "GovernanceTimelock",
        target: "NexusLendProxy",
        functionSig: "setCollateralFactor(address,uint256)",
        selector: "0xe4028eee",
        valueEth: "0.00",
        gasUsed: 184_500,
        deltaSummary: "Enabled unguarded flash callback sweep path",
        status: "WARN",
      },
      {
        step: 3,
        depth: 2,
        caller: "NexusLendProxy",
        target: "InvariantCircuitBreakerHook",
        functionSig: "checkAndGuard(uint256,uint256,uint16,uint16)",
        selector: "0x9c4d1e2b",
        valueEth: "0.00",
        gasUsed: blockedRuleId && mode === "HARD_REVERT" ? 40_100 : 199_400,
        deltaSummary:
          blockedRuleId && mode === "HARD_REVERT"
            ? "REVERT: outflow spike blocked independently of proxy upgrade"
            : blockedRuleId && mode === "RATE_LIMIT"
            ? "THROTTLED: emergency timelock outflow limited to 4.8% slice"
            : "Proxy sweep exited 1,310 bps TVL in single governance batch",
        status:
          blockedRuleId && mode === "HARD_REVERT"
            ? "REVERT"
            : blockedRuleId && mode === "RATE_LIMIT"
            ? "WARN"
            : "OK",
        revertReason:
          blockedRuleId && mode === "HARD_REVERT"
            ? `InvariantViolated(${blockedRuleId})`
            : undefined,
      },
    ],
    buildFoundryPoc: (targetAddr, ruleKey, drainUsd, shockName, guarded) =>
      `// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import "forge-std/Test.sol";
import {InvariantCircuitBreakerHook} from "../contracts/InvariantCircuitBreakerHook.sol";

contract TestExploit_TimelockGhostDelta is Test {
    address constant TIMELOCK = ${targetAddr};
    InvariantCircuitBreakerHook hook;

    function setUp() public {
        vm.createSelectFork("mainnet", 21490812);
        hook = new InvariantCircuitBreakerHook(address(this));
        // Scenario shock context: ${shockName}
        hook.configureInvariants(500, 150, 11500, ${guarded ? "2 /* HARD_REVERT */" : "0 /* SHADOW */"});
    }

    function testExploit_GovernanceParameterDrain() public {
        uint256 sweepOutflow = ${Math.round(drainUsd)}e6;
        ${
          guarded
            ? `vm.expectRevert(abi.encodeWithSelector(
            InvariantCircuitBreakerHook.InvariantViolated.selector,
            keccak256("${ruleKey}")
        ));
        hook.checkAndGuard(84_500_000e6, sweepOutflow, 110, 11800);`
            : `(bool allowed, bytes32 violated) = hook.checkAndGuard(84_500_000e6, sweepOutflow, 110, 11800);
        assertFalse(allowed, "Expected governance sweep breach");
        assertEq(violated, keccak256("${ruleKey}"));`
        }
    }
}`,
    summaryExploited: (drainUsd, shockLabel) =>
      `Malicious parameter upgrade swept $${(drainUsd / 1e6).toFixed(2)}M beyond timelock policy under "${shockLabel}".`,
    summaryRateLimited: (residualUsd, savedUsd) =>
      `RATE_LIMIT guard capped governance sweep to $${(residualUsd / 1e3).toFixed(0)}K, saving $${(savedUsd / 1e6).toFixed(2)}M.`,
    summaryBlocked: (ruleError, step) =>
      `Immutable Firewall Hook reverted proxy sweep at step #${step} with ${ruleError}. $0 swept.`,
  },
};

export interface SwarmExecutionResult {
  run: RedTeamAttackRun;
  findings: ExploitFinding[];
  updatedInvariantStats: Record<string, { blockedDelta: number; protectedDeltaUsd: number }>;
}

function findMatchingRule(
  agent: RedTeamAgentProfile,
  activeInvariants: readonly SynthesizedInvariant[]
): SynthesizedInvariant | null {
  const candidates = activeInvariants.filter((inv) => inv.active);
  // Direct kind match takes priority
  const exact = candidates.find((inv) => inv.kind === agent.mappedInvariantKind);
  if (exact) return exact;
  // Shared Solidity rule key fallback (e.g., RULE_MAX_OUTFLOW protects both flash_loan_arb and governance_raider)
  const expectedKey = RULE_KEY_BY_KIND[agent.mappedInvariantKind];
  const sameRuleKey = candidates.find((inv) => RULE_KEY_BY_KIND[inv.kind] === expectedKey);
  return sameRuleKey ?? null;
}

export function executeRedTeamSwarm(input: {
  twin: DigitalTwinState;
  invariants: readonly SynthesizedInvariant[];
  agentIds?: RedTeamAgentId[];
  runSeq: number;
  findingStartSeq: number;
  nowIso?: string;
}): SwarmExecutionResult {
  const startedAt = Date.now();
  const now = input.nowIso ?? new Date().toISOString();
  const selectedIds: RedTeamAgentId[] =
    input.agentIds && input.agentIds.length > 0
      ? input.agentIds
      : RED_TEAM_AGENTS.map((a) => a.id);

  const shockDef = SHOCK_CATALOG[input.twin.activeShock];
  const shockScale =
    input.twin.activeShock === "none"
      ? 1.0
      : Math.min(1.85, shockDef.deltas.flashCapacityMultiplier);

  const runId = `RUN-${String(input.runSeq).padStart(4, "0")}`;
  const findings: ExploitFinding[] = [];
  const updatedInvariantStats: Record<string, { blockedDelta: number; protectedDeltaUsd: number }> = {};

  let totalPotentialDrainUsd = 0;
  let totalDrainedUsd = 0;
  let totalMitigatedUsd = 0;
  let exploitedCount = 0;
  let rateLimitedCount = 0;
  let blockedCount = 0;

  selectedIds.forEach((agentId, idx) => {
    const agent = RED_TEAM_AGENTS.find((a) => a.id === agentId);
    if (!agent) return;
    const blueprint = ATTACK_BLUEPRINTS[agent.id];
    const targetNode =
      input.twin.nodes.find((n) => n.id === agent.targetNodeId) ?? input.twin.nodes[0];
    const targetAddress = targetNode?.address ?? "0x1111111111111111111111111111111111111111";

    const potentialDrainUsd = Math.round(blueprint.baseDrainUsd * shockScale);
    const matchedRule = findMatchingRule(agent, input.invariants);
    const ruleKey = RULE_KEY_BY_KIND[agent.mappedInvariantKind];
    const ruleBytes32 = ruleIdBytes32ForKind(agent.mappedInvariantKind);

    let outcome: ExploitFinding["outcome"] = "EXPLOITED";
    let stolenUsd = potentialDrainUsd;
    let mitigatedUsd = 0;
    let revertError: string | null = null;
    let summary = blueprint.summaryExploited(potentialDrainUsd, shockDef.shortLabel);

    if (matchedRule) {
      if (matchedRule.enforcementMode === "HARD_REVERT") {
        outcome = "BLOCKED_BY_FIREWALL";
        stolenUsd = 0;
        mitigatedUsd = potentialDrainUsd;
        revertError = `InvariantViolated(${matchedRule.ruleIdBytes32})`;
        summary = blueprint.summaryBlocked(
          `InvariantViolated(${matchedRule.id})`,
          blueprint.violatedStep
        );
        blockedCount += 1;
        const stat = updatedInvariantStats[matchedRule.id] ?? {
          blockedDelta: 0,
          protectedDeltaUsd: 0,
        };
        stat.blockedDelta += 1;
        stat.protectedDeltaUsd += potentialDrainUsd;
        updatedInvariantStats[matchedRule.id] = stat;
      } else if (matchedRule.enforcementMode === "RATE_LIMIT") {
        outcome = "RATE_LIMITED";
        // Throttle drain by 94% (strictly >= 90% reduced!)
        stolenUsd = Math.round(potentialDrainUsd * 0.06);
        mitigatedUsd = potentialDrainUsd - stolenUsd;
        revertError = null;
        summary = blueprint.summaryRateLimited(stolenUsd, mitigatedUsd);
        rateLimitedCount += 1;
        const stat = updatedInvariantStats[matchedRule.id] ?? {
          blockedDelta: 0,
          protectedDeltaUsd: 0,
        };
        stat.blockedDelta += 1;
        stat.protectedDeltaUsd += mitigatedUsd;
        updatedInvariantStats[matchedRule.id] = stat;
      } else {
        // SHADOW mode warns without blocking
        outcome = "EXPLOITED";
        stolenUsd = potentialDrainUsd;
        mitigatedUsd = 0;
        summary = `[SHADOW WARNING ONLY — NOT BLOCKED] ${blueprint.summaryExploited(
          potentialDrainUsd,
          shockDef.shortLabel
        )}`;
        exploitedCount += 1;
      }
    } else {
      exploitedCount += 1;
    }

    totalPotentialDrainUsd += potentialDrainUsd;
    totalDrainedUsd += stolenUsd;
    totalMitigatedUsd += mitigatedUsd;

    const findingId = `FND-${String(input.findingStartSeq + idx).padStart(4, "0")}`;
    const callTrace = blueprint.buildTrace(
      targetAddress,
      shockDef.shortLabel,
      matchedRule ? matchedRule.ruleIdBytes32 : null,
      matchedRule ? matchedRule.enforcementMode : null
    );
    const foundryPoc = blueprint.buildFoundryPoc(
      targetAddress,
      ruleKey,
      potentialDrainUsd,
      shockDef.label,
      outcome === "BLOCKED_BY_FIREWALL"
    );

    findings.push({
      id: findingId,
      runId,
      agentId: agent.id,
      agentName: agent.name,
      title: blueprint.title,
      severity: agent.severityFocus,
      targetNodeId: agent.targetNodeId,
      targetAddress,
      shockContext: input.twin.activeShock,
      outcome,
      potentialDrainUsd,
      stolenUsd,
      mitigatedUsd,
      invariantKind: agent.mappedInvariantKind,
      matchedRuleId: matchedRule?.id ?? null,
      matchedRuleMode: matchedRule?.enforcementMode ?? null,
      revertError,
      violatedStep: blueprint.violatedStep,
      summary,
      callTrace,
      foundryPoc,
      discoveredAt: now,
    });

    // Silence unused var warning in case ruleBytes32 is referenced for audits later
    void ruleBytes32;
  });

  const hardRevertRuleCount = input.invariants.filter(
    (inv) => inv.active && inv.enforcementMode === "HARD_REVERT"
  ).length;

  let verdict: RedTeamAttackRun["verdict"] = "BREACHED";
  if (totalDrainedUsd === 0 && blockedCount > 0) {
    verdict = "IMMUNIZED";
  } else if (exploitedCount === 0 && rateLimitedCount > 0) {
    verdict = "THROTTLED";
  }

  const run: RedTeamAttackRun = {
    id: runId,
    executedAt: now,
    shockContext: input.twin.activeShock,
    agentIds: selectedIds,
    activeRuleCount: input.invariants.filter((inv) => inv.active).length,
    hardRevertRuleCount,
    totalPotentialDrainUsd,
    totalDrainedUsd,
    totalMitigatedUsd,
    exploitedCount,
    rateLimitedCount,
    blockedCount,
    verdict,
    findingIds: findings.map((f) => f.id),
    durationMs: Math.max(42, Date.now() - startedAt + selectedIds.length * 18),
  };

  return { run, findings, updatedInvariantStats };
}

export interface EvmGuardCallParams {
  tvlUsd: number;
  outflowUsd: number;
  oracleDeviationBps: number;
  postCollateralRatioBps: number;
}

export function buildEvmGuardParamsForFinding(
  finding: ExploitFinding,
  tvlUsd = 84_500_000
): EvmGuardCallParams {
  switch (finding.agentId) {
    case "flash_loan_arb":
      return {
        tvlUsd,
        outflowUsd: Math.max(finding.potentialDrainUsd, Math.round(tvlUsd * 0.08)),
        oracleDeviationBps: 45,
        postCollateralRatioBps: 12800,
      };
    case "oracle_manipulator":
      return {
        tvlUsd,
        outflowUsd: 2_000_000,
        oracleDeviationBps: 410,
        postCollateralRatioBps: 12400,
      };
    case "rounding_reentrancy":
      return {
        tvlUsd,
        outflowUsd: 1_500_000,
        oracleDeviationBps: 30,
        postCollateralRatioBps: 10840,
      };
    case "governance_raider":
      return {
        tvlUsd,
        outflowUsd: Math.max(finding.potentialDrainUsd, Math.round(tvlUsd * 0.09)),
        oracleDeviationBps: 110,
        postCollateralRatioBps: 11800,
      };
  }
}
