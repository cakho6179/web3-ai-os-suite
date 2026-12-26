import type { ComposableWorkflow, DagNode, TraceStep } from "../shared/types.js";

interface DagCanvasProps {
  workflow: ComposableWorkflow;
  traceSteps?: TraceStep[];
  selectedNodeId?: string | null;
  onSelectNode?: (node: DagNode) => void;
}

const NODE_W = 204;
const NODE_H = 82;

function kindMeta(kind: DagNode["kind"]): { tag: string; color: string } {
  switch (kind) {
    case "mcp_tool":
      return { tag: "MCP TOOL", color: "#00d4ff" };
    case "erc8004_agent":
      return { tag: "ERC-8004", color: "#10b981" };
    case "onchain_action":
      return { tag: "ON-CHAIN", color: "#f5a623" };
    case "human_gate":
      return { tag: "HUMAN GATE", color: "#ef4444" };
  }
}

function stepStatusStroke(status?: TraceStep["status"]): string | null {
  switch (status) {
    case "executed":
      return "#10b981";
    case "blocked":
      return "#ef4444";
    case "failed_verification":
    case "escalated":
      return "#f5a623";
    case "skipped":
      return "#475569";
    default:
      return null;
  }
}

function statusPillLabel(step: TraceStep): string {
  if (step.status === "blocked") return "BLOCKED";
  if (step.status === "failed_verification") return "REFUND";
  if (step.status === "escalated") return "ESCALATE";
  return step.policyDecision;
}

export function DagCanvas({ workflow, traceSteps, selectedNodeId, onSelectNode }: DagCanvasProps) {
  const stepByNodeId = new Map<string, TraceStep>();
  for (const s of traceSteps ?? []) {
    stepByNodeId.set(s.nodeId, s);
  }

  const maxX = Math.max(780, ...workflow.nodes.map((n) => n.position.x + NODE_W + 48));
  const maxY = Math.max(300, ...workflow.nodes.map((n) => n.position.y + NODE_H + 58));
  const nodeMap = new Map(workflow.nodes.map((n) => [n.id, n]));

  return (
    <div className="dag-stage">
      <div className="dag-legend" aria-hidden="true">
        <span className="dag-legend-item">
          <span className="dag-dot" style={{ background: "#00d4ff" }} /> MCP Tool
        </span>
        <span className="dag-legend-item">
          <span className="dag-dot" style={{ background: "#10b981" }} /> ERC-8004 / Executed
        </span>
        <span className="dag-legend-item">
          <span className="dag-dot" style={{ background: "#f5a623" }} /> On-Chain / Escalate
        </span>
        <span className="dag-legend-item">
          <span className="dag-dot" style={{ background: "#ef4444" }} /> Blocked / Revert
        </span>
      </div>
      <svg
        className="dag-svg"
        viewBox={`0 0 ${maxX} ${maxY}`}
        role="img"
        aria-label={`${workflow.name} composable DAG with ${workflow.nodes.length} nodes and ${workflow.edges.length} edges`}
      >
        <defs>
          <marker
            id="arrow-default"
            markerWidth="9"
            markerHeight="9"
            refX="8"
            refY="4.5"
            orient="auto"
          >
            <path d="M0,1 L8,4.5 L0,8 Z" fill="#4f6b8a" />
          </marker>
          <marker
            id="arrow-ok"
            markerWidth="9"
            markerHeight="9"
            refX="8"
            refY="4.5"
            orient="auto"
          >
            <path d="M0,1 L8,4.5 L0,8 Z" fill="#10b981" />
          </marker>
          <marker
            id="arrow-warn"
            markerWidth="9"
            markerHeight="9"
            refX="8"
            refY="4.5"
            orient="auto"
          >
            <path d="M0,1 L8,4.5 L0,8 Z" fill="#f5a623" />
          </marker>
          <marker
            id="arrow-block"
            markerWidth="9"
            markerHeight="9"
            refX="8"
            refY="4.5"
            orient="auto"
          >
            <path d="M0,1 L8,4.5 L0,8 Z" fill="#ef4444" />
          </marker>
          <pattern id="dag-dots" width="24" height="24" patternUnits="userSpaceOnUse">
            <circle cx="2" cy="2" r="1" fill="#1d2a3a" />
          </pattern>
        </defs>

        <rect width={maxX} height={maxY} fill="url(#dag-dots)" />

        {/* Edges drawn before nodes with animated packet flow */}
        {workflow.edges.map((edge) => {
          const from = nodeMap.get(edge.from);
          const to = nodeMap.get(edge.to);
          if (!from || !to) return null;

          const x1 = from.position.x + NODE_W;
          const y1 = from.position.y + NODE_H / 2;
          const x2 = to.position.x;
          const y2 = to.position.y + NODE_H / 2;
          const midX = (x1 + x2) / 2;

          const targetStep = stepByNodeId.get(to.id);
          const isBlocked = targetStep?.status === "blocked";
          const isExecuted = targetStep?.status === "executed";
          const isWarn =
            targetStep?.status === "failed_verification" || targetStep?.status === "escalated";

          const stroke = isBlocked
            ? "#ef4444"
            : isExecuted
            ? "#10b981"
            : isWarn
            ? "#f5a623"
            : "#3d536c";
          const markerEnd = isBlocked
            ? "url(#arrow-block)"
            : isExecuted
            ? "url(#arrow-ok)"
            : isWarn
            ? "url(#arrow-warn)"
            : "url(#arrow-default)";

          const d = `M ${x1} ${y1} L ${midX} ${y1} L ${midX} ${y2} L ${x2 - 2} ${y2}`;
          const labelX = midX;
          const labelY = (y1 + y2) / 2;

          return (
            <g key={edge.id}>
              {/* Base structural rail */}
              <path
                d={d}
                fill="none"
                stroke={stroke}
                strokeWidth="2"
                strokeOpacity={isExecuted || isBlocked || isWarn ? 0.45 : 0.7}
                strokeLinejoin="round"
                markerEnd={markerEnd}
              />
              {/* Animated cryogenic packet flow */}
              <path
                d={d}
                fill="none"
                stroke={isExecuted ? "#34d399" : isBlocked ? "#f87171" : isWarn ? "#fbbf24" : "#00d4ff"}
                strokeWidth={isExecuted || isBlocked || isWarn ? 2.4 : 1.4}
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeDasharray={isBlocked ? "4 7" : "7 11"}
                className={`dag-flow-edge ${
                  isBlocked ? "blocked" : isExecuted ? "active" : isWarn ? "warn" : "idle"
                }`}
              />
              {edge.condition && (
                <g transform={`translate(${labelX}, ${labelY})`}>
                  <rect
                    x="-46"
                    y="-10"
                    width="92"
                    height="20"
                    rx="2"
                    fill="#0b0f14"
                    stroke={isBlocked ? "rgba(239,68,68,0.55)" : isExecuted ? "rgba(16,185,129,0.5)" : "#243142"}
                  />
                  <text
                    textAnchor="middle"
                    dominantBaseline="central"
                    fill={isBlocked ? "#fecaca" : isExecuted ? "#a7f3d0" : "#8b9bb0"}
                    fontSize="8.8"
                    fontWeight="600"
                    fontFamily="JetBrains Mono, monospace"
                  >
                    {edge.condition}
                  </text>
                </g>
              )}
            </g>
          );
        })}

        {/* Nodes */}
        {workflow.nodes.map((node) => {
          const meta = kindMeta(node.kind);
          const step = stepByNodeId.get(node.id);
          const statusStroke = stepStatusStroke(step?.status);
          const isSelected = selectedNodeId === node.id;
          const border = statusStroke ?? (isSelected ? "#00d4ff" : "#2d3f54");
          const accent = statusStroke ?? meta.color;

          return (
            <g
              key={node.id}
              transform={`translate(${node.position.x}, ${node.position.y})`}
              className={`dag-node ${isSelected ? "selected" : ""} ${
                step?.status === "blocked" ? "blocked" : ""
              }`}
              role={onSelectNode ? "button" : undefined}
              tabIndex={onSelectNode ? 0 : undefined}
              aria-label={`${node.label}, ${meta.tag}, $${node.amountUsdc.toFixed(0)} USDC${
                step ? `, status ${statusPillLabel(step)}, latency ${step.policyEval.latencyMs}ms` : ""
              }`}
              onClick={() => onSelectNode?.(node)}
              onKeyDown={(e) => {
                if (onSelectNode && (e.key === "Enter" || e.key === " ")) {
                  e.preventDefault();
                  onSelectNode(node);
                }
              }}
            >
              {(isSelected || step?.status === "blocked") && (
                <rect
                  x="-3"
                  y="-3"
                  width={NODE_W + 6}
                  height={NODE_H + 6}
                  rx="4"
                  fill="none"
                  stroke={accent}
                  strokeWidth="1"
                  strokeOpacity="0.4"
                />
              )}
              <rect
                width={NODE_W}
                height={NODE_H}
                rx="3"
                fill="#111720"
                stroke={border}
                strokeWidth={isSelected || statusStroke ? 2 : 1.25}
              />
              <rect width={NODE_W} height="3" fill={accent} />

              {/* Top row: kind tag + status pill */}
              <text
                x="10"
                y="19"
                fill={accent}
                fontSize="8.8"
                fontWeight="700"
                fontFamily="JetBrains Mono, monospace"
              >
                {meta.tag}
              </text>
              {step && (
                <g transform={`translate(${NODE_W - 10}, 10)`}>
                  <rect
                    x="-54"
                    y="-1"
                    width="54"
                    height="14"
                    rx="2"
                    fill="#0b0f14"
                    stroke={accent}
                    strokeOpacity="0.65"
                  />
                  <text
                    x="-27"
                    y="9"
                    textAnchor="middle"
                    fill={accent}
                    fontSize="7.4"
                    fontWeight="700"
                    fontFamily="JetBrains Mono, monospace"
                  >
                    {statusPillLabel(step)}
                  </text>
                </g>
              )}

              {/* Title */}
              <text
                x="10"
                y="40"
                fill="#e8eef6"
                fontSize="11.5"
                fontWeight="700"
                fontFamily="Plus Jakarta Sans, sans-serif"
              >
                {node.label.length > 23 ? `${node.label.slice(0, 22)}…` : node.label}
              </text>

              {/* Telemetry strip */}
              <rect
                x="8"
                y="52"
                width={NODE_W - 16}
                height="22"
                rx="2"
                fill="#070a0e"
                stroke="#1e2a39"
              />
              <text
                x="14"
                y="66.5"
                fill="#8b9bb0"
                fontSize="8.6"
                fontFamily="JetBrains Mono, monospace"
              >
                {node.selector ?? "0x00000000"}
              </text>
              <text
                x={NODE_W - 14}
                y="66.5"
                textAnchor="end"
                fill="#00d4ff"
                fontSize="8.6"
                fontWeight="600"
                fontFamily="JetBrains Mono, monospace"
              >
                ${node.amountUsdc.toFixed(0)}
                {step ? ` · ${step.policyEval.latencyMs}ms` : ""}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}
