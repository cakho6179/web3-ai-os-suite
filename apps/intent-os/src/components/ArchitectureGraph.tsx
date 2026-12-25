import { useEffect, useState } from "react";
import { AlertTriangle, Layers, Radio } from "lucide-react";
import type {
  ArchitectureGraphResponse,
  ExecutableSpec,
  PullRequestRecord,
  ServiceNode,
} from "../shared/types";

interface ArchitectureGraphProps {
  graph: ArchitectureGraphResponse | null;
  specs: ExecutableSpec[];
  prs: PullRequestRecord[];
  initialFocus?: { type: "spec" | "pr"; id: string } | null;
  onQueryFocus: (params: { specId?: string; prId?: string }) => Promise<void>;
}

export function ArchitectureGraph({
  graph,
  specs,
  prs,
  initialFocus,
  onQueryFocus,
}: ArchitectureGraphProps) {
  const [focusMode, setFocusMode] = useState<"none" | "spec" | "pr">(
    initialFocus ? initialFocus.type : "pr"
  );
  const [focusId, setFocusId] = useState<string>(
    initialFocus?.id ?? prs[0]?.id ?? specs[0]?.id ?? ""
  );
  const [selectedServiceId, setSelectedServiceId] = useState<string>("checkout-svc");

  useEffect(() => {
    if (initialFocus) {
      setFocusMode(initialFocus.type);
      setFocusId(initialFocus.id);
    }
  }, [initialFocus]);

  if (!graph) {
    return <div className="empty-state">Loading live architecture graph...</div>;
  }

  const blast = graph.blastRadius;
  const serviceMap = new Map<string, ServiceNode>(graph.services.map((s) => [s.id, s]));
  const selectedService = serviceMap.get(selectedServiceId) ?? graph.services[0];

  const getNodeRole = (serviceId: string): "direct" | "upstream" | "downstream" | "neutral" => {
    if (!blast) return "neutral";
    if (blast.directServices.includes(serviceId)) return "direct";
    if (blast.upstreamServices.includes(serviceId)) return "upstream";
    if (blast.downstreamServices.includes(serviceId)) return "downstream";
    return "neutral";
  };

  const roleColor = (role: ReturnType<typeof getNodeRole>) => {
    switch (role) {
      case "direct":
        return "#F2545B";
      case "upstream":
        return "#F5A524";
      case "downstream":
        return "#2CE5A7";
      default:
        return "#313C4B";
    }
  };

  const handleFocusChange = async (mode: "none" | "spec" | "pr", nextId?: string) => {
    setFocusMode(mode);
    if (mode === "none") {
      setFocusId("");
      await onQueryFocus({});
      return;
    }
    const target = nextId ?? (mode === "spec" ? specs[0]?.id : prs[0]?.id) ?? "";
    setFocusId(target);
    if (target) {
      await onQueryFocus(mode === "spec" ? { specId: target } : { prId: target });
    }
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <div className="panel" style={{ padding: "14px 18px" }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <span className="mono" style={{ fontSize: 11, color: "var(--text-muted)", textTransform: "uppercase" }}>
              Blast Radius Focus:
            </span>
            <button
              type="button"
              className={`btn btn-sm ${focusMode === "pr" ? "btn-primary" : ""}`}
              onClick={() => handleFocusChange("pr", prs[0]?.id)}
            >
              PR Analysis
            </button>
            <button
              type="button"
              className={`btn btn-sm ${focusMode === "spec" ? "btn-primary" : ""}`}
              onClick={() => handleFocusChange("spec", specs[0]?.id)}
            >
              Spec Analysis
            </button>
            <button
              type="button"
              className={`btn btn-sm ${focusMode === "none" ? "btn-primary" : ""}`}
              onClick={() => handleFocusChange("none")}
            >
              Full Graph
            </button>
            {focusMode === "pr" && (
              <select
                className="select"
                style={{ width: 280, padding: "5px 9px", fontSize: 12 }}
                value={focusId}
                onChange={(e) => handleFocusChange("pr", e.target.value)}
              >
                {prs.map((pr) => (
                  <option key={pr.id} value={pr.id}>
                    {pr.id} — {pr.title.slice(0, 38)}
                  </option>
                ))}
              </select>
            )}
            {focusMode === "spec" && (
              <select
                className="select"
                style={{ width: 280, padding: "5px 9px", fontSize: 12 }}
                value={focusId}
                onChange={(e) => handleFocusChange("spec", e.target.value)}
              >
                {specs.map((spec) => (
                  <option key={spec.id} value={spec.id}>
                    {spec.id} — {spec.title.slice(0, 38)}
                  </option>
                ))}
              </select>
            )}
          </div>

          <div style={{ display: "flex", gap: 10, fontFamily: "var(--font-mono)", fontSize: 11 }}>
            <span style={{ display: "inline-flex", alignItems: "center", gap: 5, color: "#ff8a90" }}>
              <span style={{ width: 8, height: 8, borderRadius: 2, background: "#F2545B" }} /> Direct
            </span>
            <span style={{ display: "inline-flex", alignItems: "center", gap: 5, color: "#ffc562" }}>
              <span style={{ width: 8, height: 8, borderRadius: 2, background: "#F5A524" }} /> Upstream
            </span>
            <span style={{ display: "inline-flex", alignItems: "center", gap: 5, color: "#2CE5A7" }}>
              <span style={{ width: 8, height: 8, borderRadius: 2, background: "#2CE5A7" }} /> Downstream
            </span>
          </div>
        </div>
      </div>

      {blast && (
        <div className={`inline-banner ${blast.riskLevel === "critical" || blast.riskLevel === "high" ? "amber" : "mint"}`}>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <AlertTriangle size={16} />
            <div>
              <strong className="mono">{blast.focusId}</strong> · {blast.summary}
            </div>
          </div>
          <div style={{ display: "flex", gap: 8 }}>
            <span className={`badge ${blast.riskLevel === "critical" ? "crimson" : blast.riskLevel === "high" ? "amber" : "mint"}`}>
              Risk Score: {blast.riskScore}/100 ({blast.riskLevel.toUpperCase()})
            </span>
          </div>
        </div>
      )}

      <div className="grid-split-wide">
        <div className="panel" style={{ padding: 14 }}>
          <div className="panel-header" style={{ marginBottom: 10 }}>
            <div>
              <h2 className="panel-title">Living Service & Contract Topology</h2>
              <p className="panel-subtitle">Click any node to inspect live auto-synced API contracts and docs</p>
            </div>
          </div>

          <div className="graph-stage">
            <svg viewBox="0 0 940 390" className="graph-svg" role="img" aria-label="PulseCart living service dependency graph">
              <defs>
                <marker id="arrow-muted" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                  <path d="M 0 0 L 10 5 L 0 10 z" fill="#4B5868" />
                </marker>
                <marker id="arrow-hot" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                  <path d="M 0 0 L 10 5 L 0 10 z" fill="#2CE5A7" />
                </marker>
                <marker id="arrow-warn" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                  <path d="M 0 0 L 10 5 L 0 10 z" fill="#F5A524" />
                </marker>
                <pattern id="gridDots" width="24" height="24" patternUnits="userSpaceOnUse">
                  <circle cx="1" cy="1" r="0.8" fill="#1C2430" />
                </pattern>
              </defs>

              <rect width="940" height="390" fill="url(#gridDots)" />

              {/* Edges drawn before nodes */}
              {graph.edges.map((edge) => {
                const from = serviceMap.get(edge.from);
                const to = serviceMap.get(edge.to);
                if (!from || !to) return null;
                const impacted = blast ? blast.impactedEdges.includes(edge.id) : false;
                const midX = (from.x + to.x) / 2;
                const midY = (from.y + to.y) / 2;
                const stroke = impacted
                  ? edge.criticality === "critical"
                    ? "#F5A524"
                    : "#2CE5A7"
                  : "#334152";
                const marker = impacted
                  ? edge.criticality === "critical"
                    ? "url(#arrow-warn)"
                    : "url(#arrow-hot)"
                  : "url(#arrow-muted)";
                const dx = to.x - from.x;
                const dy = to.y - from.y;
                const dist = Math.hypot(dx, dy) || 1;
                const x1 = from.x + (dx / dist) * 66;
                const y1 = from.y + (dy / dist) * 32;
                const x2 = to.x - (dx / dist) * 70;
                const y2 = to.y - (dy / dist) * 34;

                return (
                  <g key={edge.id} opacity={blast && !impacted ? 0.35 : 1}>
                    <line
                      x1={x1}
                      y1={y1}
                      x2={x2}
                      y2={y2}
                      stroke={stroke}
                      strokeWidth={impacted ? 2.2 : 1.4}
                      strokeDasharray={edge.protocol === "Kafka" ? "5 4" : undefined}
                      markerEnd={marker}
                    />
                    <rect
                      x={midX - 44}
                      y={midY - 9}
                      width="88"
                      height="18"
                      rx="4"
                      fill="#090C10"
                      stroke={impacted ? stroke : "#242C37"}
                      strokeWidth="1"
                    />
                    <text
                      x={midX}
                      y={midY + 3.5}
                      textAnchor="middle"
                      fill={impacted ? "#ECEFF4" : "#8D99A8"}
                      fontSize="9.5"
                      fontFamily="JetBrains Mono, monospace"
                    >
                      {edge.label}
                    </text>
                  </g>
                );
              })}

              {/* Service Nodes */}
              {graph.services.map((service) => {
                const role = getNodeRole(service.id);
                const border = roleColor(role);
                const isSelected = selectedService?.id === service.id;
                const dimmed = blast !== null && role === "neutral";

                return (
                  <g
                    key={service.id}
                    transform={`translate(${service.x - 74}, ${service.y - 34})`}
                    onClick={() => setSelectedServiceId(service.id)}
                    style={{ cursor: "pointer" }}
                    opacity={dimmed ? 0.48 : 1}
                  >
                    {isSelected && (
                      <rect
                        x="-4"
                        y="-4"
                        width="156"
                        height="76"
                        rx="12"
                        fill="none"
                        stroke="#ECEFF4"
                        strokeWidth="1.2"
                        strokeDasharray="3 3"
                      />
                    )}
                    <rect
                      width="148"
                      height="68"
                      rx="9"
                      fill="#151A21"
                      stroke={border}
                      strokeWidth={role === "neutral" ? 1.3 : 2}
                    />
                    <rect
                      x="0"
                      y="0"
                      width="148"
                      height="5"
                      rx="3"
                      fill={border === "#313C4B" ? "#242C37" : border}
                    />
                    <text
                      x="11"
                      y="25"
                      fill="#ECEFF4"
                      fontSize="11.5"
                      fontWeight="700"
                      fontFamily="JetBrains Mono, monospace"
                    >
                      {service.name}
                    </text>
                    <text
                      x="11"
                      y="42"
                      fill="#8D99A8"
                      fontSize="9.5"
                      fontFamily="Plus Jakarta Sans, sans-serif"
                    >
                      {service.kind.toUpperCase()} · {service.avgLatencyMs}ms avg
                    </text>
                    <text
                      x="11"
                      y="57"
                      fill={role === "direct" ? "#FF8A90" : role === "upstream" ? "#FFC562" : "#2CE5A7"}
                      fontSize="9"
                      fontFamily="JetBrains Mono, monospace"
                    >
                      {role === "neutral" ? `${service.uptimePct}% SLA` : role.toUpperCase()}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>
        </div>

        <div className="panel">
          {selectedService && (
            <div style={{ display: "flex", flexDirection: "column", gap: 13 }}>
              <div>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                  <span className="badge cyan">{selectedService.kind}</span>
                  <span className="mono" style={{ fontSize: 11, color: "var(--accent-mint)" }}>
                    {selectedService.uptimePct}% SLA
                  </span>
                </div>
                <h2 className="panel-title mono" style={{ fontSize: 17, marginTop: 6 }}>
                  {selectedService.name}
                </h2>
                <p className="panel-subtitle">{selectedService.description}</p>
              </div>

              <div className="grid-2" style={{ gap: 8 }}>
                <div className="token-meter">
                  <div className="kpi-label">Owner</div>
                  <div style={{ fontWeight: 600, fontSize: 12.5, marginTop: 2 }}>{selectedService.owner}</div>
                </div>
                <div className="token-meter">
                  <div className="kpi-label">Runtime</div>
                  <div className="mono" style={{ fontSize: 11.5, marginTop: 2 }}>{selectedService.language}</div>
                </div>
                <div className="token-meter">
                  <div className="kpi-label">Latency</div>
                  <div className="mono" style={{ fontSize: 13, marginTop: 2 }}>{selectedService.avgLatencyMs}ms</div>
                </div>
                <div className="token-meter">
                  <div className="kpi-label">AI Spend / mo</div>
                  <div className="mono" style={{ fontSize: 13, color: "var(--accent-amber)", marginTop: 2 }}>
                    ${selectedService.monthlyAiCostUsd.toLocaleString()}
                  </div>
                </div>
              </div>

              <div className="token-meter">
                <div className="kpi-label" style={{ marginBottom: 4 }}>
                  <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                    <Radio size={11} /> Auto-Synced Documentation
                  </span>
                </div>
                <div style={{ fontSize: 12.5, color: "var(--text-secondary)" }}>
                  {selectedService.docsSummary}
                </div>
              </div>

              <div>
                <div className="kpi-label" style={{ marginBottom: 6 }}>
                  <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                    <Layers size={11} /> Published Contracts
                  </span>
                </div>
                {selectedService.contracts.map((contract) => (
                  <div key={contract.id} className="inspector-card" style={{ marginBottom: 8 }}>
                    <div className="inspector-head" style={{ padding: "8px 11px" }}>
                      <span style={{ fontWeight: 600, fontSize: 12.5 }}>{contract.name}</span>
                      <span className="badge">{contract.protocol}</span>
                    </div>
                    <div style={{ padding: "9px 11px", display: "flex", flexDirection: "column", gap: 6 }}>
                      <pre className="code-well" style={{ padding: "6px 8px", fontSize: 11 }}>
                        {contract.schemaSummary}
                      </pre>
                      <div style={{ display: "flex", justifyContent: "space-between", fontFamily: "var(--font-mono)", fontSize: 10.5, color: "var(--text-muted)" }}>
                        <span>SLA: {contract.slaLatencyMs}ms</span>
                        <span>Last PR: {contract.lastUpdatedByPr}</span>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
