import type {
  ArchitectureGraphResponse,
  BlastRadiusResult,
  DependencyEdge,
  ExecutableSpec,
  PullRequestRecord,
  ServiceNode,
} from "../shared/types.js";

function bfsTraverse(
  seeds: string[],
  adjacency: Map<string, string[]>,
  excluded: Set<string>
): string[] {
  const visited = new Set<string>(excluded);
  const queue: string[] = [...seeds];
  const discovered: string[] = [];

  while (queue.length > 0) {
    const current = queue.shift();
    if (!current) continue;
    const neighbors = adjacency.get(current) ?? [];
    for (const next of neighbors) {
      if (!visited.has(next)) {
        visited.add(next);
        discovered.push(next);
        queue.push(next);
      }
    }
  }

  return discovered.sort();
}

export function computeBlastRadius(
  services: ServiceNode[],
  edges: DependencyEdge[],
  focusType: "spec" | "pr",
  focusId: string,
  focusTitle: string,
  directServiceIds: string[]
): BlastRadiusResult {
  const validServiceIds = new Set(services.map((s) => s.id));
  const directServices = [...new Set(directServiceIds.filter((id) => validServiceIds.has(id)))].sort();
  const directSet = new Set(directServices);

  // Downstream: services that directServices call/depend on (from -> to)
  const forwardAdj = new Map<string, string[]>();
  // Upstream: services that call/depend on directServices (to -> from)
  const reverseAdj = new Map<string, string[]>();

  for (const edge of edges) {
    if (!validServiceIds.has(edge.from) || !validServiceIds.has(edge.to)) continue;
    const fwd = forwardAdj.get(edge.from) ?? [];
    fwd.push(edge.to);
    forwardAdj.set(edge.from, fwd);

    const rev = reverseAdj.get(edge.to) ?? [];
    rev.push(edge.from);
    reverseAdj.set(edge.to, rev);
  }

  const downstreamServices = bfsTraverse(directServices, forwardAdj, new Set(directSet));
  const upstreamServices = bfsTraverse(directServices, reverseAdj, new Set(directSet));

  const impactedSet = new Set<string>([
    ...directServices,
    ...downstreamServices,
    ...upstreamServices,
  ]);

  const impactedEdges = edges
    .filter((edge) => impactedSet.has(edge.from) && impactedSet.has(edge.to))
    .map((edge) => edge.id);

  // Weighted criticality score (0..100)
  const criticalEdgeCount = edges.filter(
    (edge) => impactedEdges.includes(edge.id) && edge.criticality === "critical"
  ).length;
  const highEdgeCount = edges.filter(
    (edge) => impactedEdges.includes(edge.id) && edge.criticality === "high"
  ).length;

  const rawScore =
    directServices.length * 18 +
    upstreamServices.length * 14 +
    downstreamServices.length * 10 +
    criticalEdgeCount * 12 +
    highEdgeCount * 6;
  const riskScore = Math.min(100, rawScore);

  const riskLevel: BlastRadiusResult["riskLevel"] =
    riskScore >= 75
      ? "critical"
      : riskScore >= 50
        ? "high"
        : riskScore >= 25
          ? "medium"
          : "low";

  const summary =
    directServices.length === 0
      ? `${focusType.toUpperCase()} ${focusId} does not reference registered services.`
      : `${focusType.toUpperCase()} ${focusId} touches ${directServices.length} direct service(s), propagating to ${upstreamServices.length} upstream caller(s) and ${downstreamServices.length} downstream dependency node(s) across ${impactedEdges.length} contract edge(s).`;

  return {
    focusType,
    focusId,
    focusTitle,
    directServices,
    upstreamServices,
    downstreamServices,
    impactedEdges,
    riskScore,
    riskLevel,
    summary,
  };
}

export function buildArchitectureGraph(params: {
  services: ServiceNode[];
  edges: DependencyEdge[];
  specs: ExecutableSpec[];
  prs: PullRequestRecord[];
  specId?: string;
  prId?: string;
}): ArchitectureGraphResponse {
  const { services, edges, specs, prs, specId, prId } = params;
  let blastRadius: BlastRadiusResult | null = null;

  if (prId) {
    const pr = prs.find((item) => item.id === prId);
    if (pr) {
      blastRadius = computeBlastRadius(
        services,
        edges,
        "pr",
        pr.id,
        pr.title,
        pr.linkedServices
      );
    }
  } else if (specId) {
    const spec = specs.find((item) => item.id === specId);
    if (spec) {
      blastRadius = computeBlastRadius(
        services,
        edges,
        "spec",
        spec.id,
        spec.title,
        spec.linkedServices
      );
    }
  }

  return {
    services,
    edges,
    blastRadius,
  };
}

export function syncDocsOnMerge(
  services: ServiceNode[],
  pr: PullRequestRecord
): ServiceNode[] {
  return services.map((service) => {
    if (!pr.linkedServices.includes(service.id)) {
      return service;
    }
    const updatedContracts = service.contracts.map((contract) => ({
      ...contract,
      lastUpdatedByPr: pr.id,
    }));
    const note = `Last updated via ${pr.id} (${pr.title}).`;
    const baseDocs = service.docsSummary.replace(/\s*Last updated via PR-[^\.]+\./g, "").trim();
    return {
      ...service,
      contracts: updatedContracts,
      docsSummary: `${baseDocs} ${note}`,
    };
  });
}
