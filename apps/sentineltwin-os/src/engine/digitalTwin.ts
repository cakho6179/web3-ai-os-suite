import type {
  DigitalTwinState,
  ShockDefinition,
  ShockType,
  TwinGraphEdge,
  TwinGraphNode,
} from "../shared/types.js";

export const SHOCK_CATALOG: Record<ShockType, ShockDefinition> = {
  none: {
    id: "none",
    label: "Baseline Live Fork",
    shortLabel: "Baseline",
    description: "Unperturbed mainnet fork snapshot at block #21,490,812. All pools balanced.",
    originNodeId: null,
    severity: "info",
    deltas: {
      oracleDeviationBps: 0,
      collateralRatioDeltaBps: 0,
      liquidityDropPct: 0,
      flashCapacityMultiplier: 1,
      adminRiskBoost: 0,
    },
  },
  oracle_stale: {
    id: "oracle_stale",
    label: "Chainlink/Pyth Stale Oracle Feed",
    shortLabel: "Oracle Stale",
    description:
      "Upstream stETH/USD aggregator stalls 48 minutes while spot price drifts +380 bps across Curve.",
    originNodeId: "node-oracles",
    severity: "high",
    deltas: {
      oracleDeviationBps: 380,
      collateralRatioDeltaBps: -1100,
      liquidityDropPct: 12,
      flashCapacityMultiplier: 1.35,
      adminRiskBoost: 0.15,
    },
  },
  lst_depeg_18pct: {
    id: "lst_depeg_18pct",
    label: "stETH Secondary Market -18% Depeg",
    shortLabel: "LST Depeg -18%",
    description:
      "Large validator exit queue drains Curve stETH/ETH pool liquidity, triggering -18% secondary depeg contagion.",
    originNodeId: "node-curve",
    severity: "critical",
    deltas: {
      oracleDeviationBps: 640,
      collateralRatioDeltaBps: -2400,
      liquidityDropPct: 46,
      flashCapacityMultiplier: 1.65,
      adminRiskBoost: 0.25,
    },
  },
  proxy_upgrade_pr94: {
    id: "proxy_upgrade_pr94",
    label: "Unchecked Governance Proxy Upgrade (PR-94)",
    shortLabel: "Proxy PR-94",
    description:
      "Timelock receives PR-94 raising stETH LTV to 96% and enabling an unguarded external flash callback.",
    originNodeId: "node-governance",
    severity: "critical",
    deltas: {
      oracleDeviationBps: 210,
      collateralRatioDeltaBps: -1850,
      liquidityDropPct: 18,
      flashCapacityMultiplier: 1.5,
      adminRiskBoost: 0.85,
    },
  },
  flash_liquidity_drop: {
    id: "flash_liquidity_drop",
    label: "Morpho & Curve Flash Liquidity Crunch (-60%)",
    shortLabel: "Flash Crunch",
    description:
      "Synchronized LP withdrawal removes 60% of instant exit liquidity, amplifying slippage and rounding arbitrage.",
    originNodeId: "node-morpho",
    severity: "high",
    deltas: {
      oracleDeviationBps: 290,
      collateralRatioDeltaBps: -1450,
      liquidityDropPct: 60,
      flashCapacityMultiplier: 1.8,
      adminRiskBoost: 0.2,
    },
  },
};

export function listShocks(): ShockDefinition[] {
  return Object.values(SHOCK_CATALOG);
}

interface BaseNodeMetrics {
  healthScore: number;
  utilizationPct: number;
  oracleDeviationBps: number;
  collateralRatioBps: number;
  blockOutflowBps: number;
}

const BASE_NODE_METRICS: Record<string, BaseNodeMetrics> = {
  "node-nexus": {
    healthScore: 94,
    utilizationPct: 68,
    oracleDeviationBps: 22,
    collateralRatioBps: 13200,
    blockOutflowBps: 140,
  },
  "node-oracles": {
    healthScore: 97,
    utilizationPct: 31,
    oracleDeviationBps: 18,
    collateralRatioBps: 14000,
    blockOutflowBps: 0,
  },
  "node-curve": {
    healthScore: 91,
    utilizationPct: 54,
    oracleDeviationBps: 26,
    collateralRatioBps: 12800,
    blockOutflowBps: 210,
  },
  "node-morpho": {
    healthScore: 92,
    utilizationPct: 71,
    oracleDeviationBps: 24,
    collateralRatioBps: 12600,
    blockOutflowBps: 195,
  },
  "node-governance": {
    healthScore: 96,
    utilizationPct: 12,
    oracleDeviationBps: 0,
    collateralRatioBps: 15000,
    blockOutflowBps: 0,
  },
  "node-router": {
    healthScore: 90,
    utilizationPct: 62,
    oracleDeviationBps: 28,
    collateralRatioBps: 12900,
    blockOutflowBps: 175,
  },
};

/**
 * Computes transitive contagion propagation across the dependency graph using
 * BFS shortest-amplification decay over weighted edges.
 */
function computeContagionFactors(
  nodes: readonly TwinGraphNode[],
  edges: readonly TwinGraphEdge[],
  originNodeId: string | null
): Map<string, number> {
  const factors = new Map<string, number>();
  for (const node of nodes) {
    factors.set(node.id, 0);
  }
  if (!originNodeId) return factors;

  const adjacency = new Map<string, TwinGraphEdge[]>();
  for (const edge of edges) {
    const out = adjacency.get(edge.source) ?? [];
    out.push(edge);
    adjacency.set(edge.source, out);
    // Reverse propagation for mutual liquidity / solvency stress at reduced weight
    const rev = adjacency.get(edge.target) ?? [];
    rev.push({ ...edge, source: edge.target, target: edge.source, weight: edge.weight * 0.65 });
    adjacency.set(edge.target, rev);
  }

  factors.set(originNodeId, 1);
  // Relax edges (Bellman-Ford style for max contagion path up to 4 hops)
  for (let hop = 0; hop < 4; hop++) {
    let changed = false;
    for (const [src, outgoing] of adjacency.entries()) {
      const srcFactor = factors.get(src) ?? 0;
      if (srcFactor <= 0.05) continue;
      for (const edge of outgoing) {
        const candidate = Math.min(1, srcFactor * edge.weight * 0.92);
        const existing = factors.get(edge.target) ?? 0;
        if (candidate > existing + 0.001) {
          factors.set(edge.target, candidate);
          changed = true;
        }
      }
    }
    if (!changed) break;
  }

  return factors;
}

export function applyShockToTwin(
  twin: DigitalTwinState,
  shock: ShockType,
  options?: { immunized?: boolean; hasActiveExploit?: boolean; nowIso?: string }
): DigitalTwinState {
  const def = SHOCK_CATALOG[shock];
  const now = options?.nowIso ?? new Date().toISOString();
  const contagion = computeContagionFactors(twin.nodes, twin.edges, def.originNodeId);
  const immunized = options?.immunized ?? false;
  const hasActiveExploit = options?.hasActiveExploit ?? false;

  const nextNodes: TwinGraphNode[] = twin.nodes.map((node) => {
    const base = BASE_NODE_METRICS[node.id] ?? {
      healthScore: node.baseHealthScore,
      utilizationPct: node.metrics.utilizationPct,
      oracleDeviationBps: 20,
      collateralRatioBps: 13000,
      blockOutflowBps: 150,
    };

    const rawFactor = contagion.get(node.id) ?? 0;
    const isDirect = def.originNodeId === node.id;

    // When firewall rules are active in HARD_REVERT, shock impact is contained
    const containmentScale = immunized ? 0.22 : 1.0;
    const effectiveFactor = Number((rawFactor * containmentScale).toFixed(4));

    const oracleDev = Math.round(
      base.oracleDeviationBps + def.deltas.oracleDeviationBps * effectiveFactor
    );
    const collateralRatio = Math.max(
      9200,
      Math.round(base.collateralRatioBps + def.deltas.collateralRatioDeltaBps * effectiveFactor)
    );
    const utilization = Math.min(
      99,
      Math.round(base.utilizationPct + def.deltas.liquidityDropPct * 0.42 * effectiveFactor)
    );
    const blockOutflow = Math.round(
      base.blockOutflowBps +
        (def.deltas.liquidityDropPct * 14 + def.deltas.oracleDeviationBps * 1.4) * effectiveFactor
    );

    const healthPenalty =
      shock === "none"
        ? 0
        : Math.round(
            (def.severity === "critical" ? 54 : 38) * effectiveFactor +
              (isDirect ? (immunized ? 6 : 12) : 0)
          );
    const healthScore = Math.max(12, Math.min(99, base.healthScore - healthPenalty));

    const contagionRiskPct =
      shock === "none" ? 0 : Math.min(100, Math.round(rawFactor * (immunized ? 18 : 100)));
    const riskShare =
      shock === "none"
        ? 0
        : Number(
            (
              rawFactor *
              (def.severity === "critical" ? 0.46 : 0.31) *
              (immunized ? 0.08 : 1)
            ).toFixed(4)
          );
    const tvlAtRiskUsd = Math.round(node.tvlUsd * riskShare);

    let status: TwinGraphNode["status"] = "NOMINAL";
    if (immunized && shock !== "none") {
      status = "IMMUNIZED";
    } else if (hasActiveExploit && node.id === "node-nexus") {
      status = "BREACHED";
    } else if (healthScore < 52 || contagionRiskPct >= 70) {
      status = "BREACHED";
    } else if (healthScore < 80 || contagionRiskPct >= 28) {
      status = "AT_RISK";
    }

    const shockNote =
      shock === "none"
        ? undefined
        : isDirect
        ? `Direct shock origin: ${def.shortLabel}`
        : rawFactor > 0.1
        ? `Transitive contagion (${Math.round(rawFactor * 100)}% exposure)`
        : undefined;

    return {
      ...node,
      healthScore,
      contagionRiskPct,
      tvlAtRiskUsd,
      status,
      shockDirect: isDirect,
      shockNote,
      metrics: {
        utilizationPct: utilization,
        oracleDeviationBps: oracleDev,
        collateralRatioBps: collateralRatio,
        blockOutflowBps: blockOutflow,
      },
    };
  });

  const nextEdges: TwinGraphEdge[] = twin.edges.map((edge) => {
    const srcExposure = contagion.get(edge.source) ?? 0;
    const dstExposure = contagion.get(edge.target) ?? 0;
    const amplified = shock !== "none" && !immunized && Math.max(srcExposure, dstExposure) >= 0.35;
    return {
      ...edge,
      amplified,
    };
  });

  const totalTvlUsd = nextNodes.reduce((sum, n) => sum + n.tvlUsd, 0);
  const nexusNode = nextNodes.find((n) => n.id === "node-nexus");
  const totalTvlAtRiskUsd =
    shock === "none"
      ? 0
      : Math.min(
          nexusNode ? nexusNode.tvlUsd : totalTvlUsd,
          nextNodes.reduce((sum, n) => sum + (n.id === "node-nexus" ? n.tvlAtRiskUsd : Math.round(n.tvlAtRiskUsd * 0.18)), 0)
        );
  const overallHealthScore =
    nextNodes.length === 0
      ? 100
      : Math.round(nextNodes.reduce((sum, n) => sum + n.healthScore, 0) / nextNodes.length);

  let status: DigitalTwinState["status"] = "NOMINAL";
  if (immunized) {
    status = "IMMUNIZED";
  } else if (hasActiveExploit || nextNodes.some((n) => n.status === "BREACHED")) {
    status = "BREACHED";
  } else if (nextNodes.some((n) => n.status === "AT_RISK")) {
    status = "AT_RISK";
  }

  return {
    ...twin,
    lastSyncedAt: now,
    activeShock: shock,
    shockAppliedAt: shock === "none" ? null : now,
    shockSummary:
      immunized && shock !== "none"
        ? `Firewall HARD_REVERT contained "${def.label}" — contagion isolated below circuit-breaker thresholds.`
        : def.description,
    totalTvlUsd,
    totalTvlAtRiskUsd,
    overallHealthScore,
    status,
    nodes: nextNodes,
    edges: nextEdges,
  };
}
