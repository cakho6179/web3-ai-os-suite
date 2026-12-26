import type { ComposableWorkflow, DagNode, TraceStep } from "../shared/types.js";

interface DagCanvasProps {
  workflow: ComposableWorkflow;
  traceSteps?: TraceStep[];
  selectedNodeId?: string | null;
  onSelectNode?: (node: DagNode) => void;
}

const NODE_W = 192;
const NODE_H = 74;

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

export function DagCanvas({ workflow, traceSteps, selectedNodeId, onSelectNode }: DagCanvasProps) {
  const stepByNodeId = new Map<string, TraceStep>();
  for (const s of traceSteps ?? []) {
    stepByNodeId.set(s.nodeId, s);
  }

  const maxX = Math.max(760, ...workflow.nodes.map((n) => n.position.x + NODE_W + 44));
  const maxY = Math.max(290, ...workflow.nodes.map((n) => n.position.y + NODE_H + 56));
  const nodeMap = new Map(workflow.nodes.map((n) => [n.id, n]));

  return (
    <div className="dag-stage">
      <svg
        className="dag-svg"
        viewBox={`0 0 ${maxX} ${maxY}`}
        role="img"
        aria-label={`${workflow.name} composable DAG`}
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

        {/* Edges drawn before nodes */}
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
          const stroke =
            targetStep?.status === "blocked"
              ? "#ef4444"
              : targetStep?.status === "executed"
              ? "#10b981"
              : targetStep?.status === "failed_verification" || targetStep?.status === "escalated"
              ? "#f5a623"
              : "#4f6b8a";
          const markerEnd =
            targetStep?.status === "blocked"
              ? "url(#arrow-block)"
              : targetStep?.status === "executed"
              ? "url(#arrow-ok)"
              : "url(#arrow-default)";

          const d = `M ${x1} ${y1} L ${midX} ${y1} L ${midX} ${y2} L ${x2 - 2} ${y2}`;
          const labelX = midX;
          const labelY = (y1 + y2) / 2;

          return (
            <g key={edge.id}>
              <path
                d={d}
                fill="none"
                stroke={stroke}
                strokeWidth="2"
                strokeLinejoin="round"
                markerEnd={markerEnd}
              />
              {edge.condition && (
                <g transform={`translate(${labelX}, ${labelY})`}>
                  <rect
                    x="-42"
                    y="-9"
                    width="84"
                    height="18"
                    rx="2"
                    fill="#0b0f14"
                    stroke="#243142"
                  />
                  <text
                    textAnchor="middle"
                    dominantBaseline="central"
                    fill="#8b9bb0"
                    fontSize="9"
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

          return (
            <g
              key={node.id}
              transform={`translate(${node.position.x}, ${node.position.y})`}
              style={{ cursor: onSelectNode ? "pointer" : "default" }}
              onClick={() => onSelectNode?.(node)}
            >
              <rect
                width={NODE_W}
                height={NODE_H}
                rx="3"
                fill="#111720"
                stroke={border}
                strokeWidth={isSelected || statusStroke ? 2 : 1.25}
              />
              <rect width={NODE_W} height="3" fill={statusStroke ?? meta.color} />
              <text
                x="10"
                y="19"
                fill={statusStroke ?? meta.color}
                fontSize="9"
                fontWeight="700"
                fontFamily="JetBrains Mono, monospace"
              >
                {meta.tag}
              </text>
              {step && (
                <text
                  x={NODE_W - 10}
                  y="19"
                  textAnchor="end"
                  fill={statusStroke ?? "#8b9bb0"}
                  fontSize="8.5"
                  fontWeight="700"
                  fontFamily="JetBrains Mono, monospace"
                >
                  {step.policyDecision}
                </text>
              )}
              <text
                x="10"
                y="38"
                fill="#e8eef6"
                fontSize="11.5"
                fontWeight="700"
                fontFamily="Plus Jakarta Sans, sans-serif"
              >
                {node.label.length > 22 ? `${node.label.slice(0, 21)}…` : node.label}
              </text>
              <text
                x="10"
                y="57"
                fill="#8b9bb0"
                fontSize="9.2"
                fontFamily="JetBrains Mono, monospace"
              >
                {node.selector ?? "0x00000000"} · ${node.amountUsdc.toFixed(0)}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}
