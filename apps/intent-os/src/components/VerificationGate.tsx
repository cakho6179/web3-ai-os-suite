import { useEffect, useState } from "react";
import {
  CheckCircle2,
  Copy,
  GitMerge,
  Lock,
  Network,
  Play,
  ShieldAlert,
  ShieldCheck,
  Wrench,
} from "lucide-react";
import type { PullRequestRecord } from "../shared/types";

interface VerificationGateProps {
  prs: PullRequestRecord[];
  selectedPrId?: string | null;
  busy: boolean;
  onSelectPr: (prId: string) => void;
  onVerify: (prId: string) => Promise<void>;
  onApplyFix: (prId: string) => Promise<void>;
  onMerge: (prId: string) => Promise<void>;
  onInspectBlastRadius: (prId: string) => void;
}

export function VerificationGate({
  prs,
  selectedPrId,
  busy,
  onSelectPr,
  onVerify,
  onApplyFix,
  onMerge,
  onInspectBlastRadius,
}: VerificationGateProps) {
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const activePr = prs.find((p) => p.id === selectedPrId) ?? prs[0];

  useEffect(() => {
    if (!selectedPrId && prs[0]) {
      onSelectPr(prs[0].id);
    }
  }, [selectedPrId, prs, onSelectPr]);

  const report = activePr?.latestReport;
  const gatePassed = report?.overallStatus === "pass";
  const canMerge = Boolean(activePr && activePr.status !== "merged" && gatePassed);

  const copyReproducer = async (id: string, code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 1600);
    } catch {
      setCopiedId(null);
    }
  };

  return (
    <div className="grid-split">
      <div className="panel">
        <div className="panel-header">
          <div>
            <h2 className="panel-title">Pull Request Gate Queue</h2>
            <p className="panel-subtitle">Unit-test green ≠ behaviorally safe</p>
          </div>
        </div>
        <div className="item-list">
          {prs.map((pr) => {
            const st = pr.status;
            const rpt = pr.latestReport;
            const badgeCls =
              st === "merged"
                ? "mint"
                : rpt?.overallStatus === "fail"
                  ? "crimson"
                  : rpt?.overallStatus === "pass"
                    ? "mint"
                    : "amber";
            const badgeLabel =
              st === "merged"
                ? "merged"
                : rpt?.overallStatus === "fail"
                  ? `blocked (${rpt.failedInvariants})`
                  : rpt?.overallStatus === "pass"
                    ? "gate green"
                    : "unverified";

            return (
              <button
                type="button"
                key={pr.id}
                className={`list-card ${activePr?.id === pr.id ? "selected" : ""}`}
                onClick={() => onSelectPr(pr.id)}
              >
                <div className="list-card-top">
                  <span className="mono" style={{ fontSize: 11.5, color: "var(--accent-mint)" }}>
                    {pr.id}
                  </span>
                  <span className={`badge ${badgeCls}`}>{badgeLabel}</span>
                </div>
                <div className="list-card-title">{pr.title}</div>
                <div className="list-card-meta">
                  <span>Tests {pr.unitTestsPassed}/{pr.unitTestsTotal}</span>
                  <span>•</span>
                  <span>${pr.aiCostUsd.toFixed(3)}</span>
                  <span>•</span>
                  <span>{pr.authorType}</span>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      <div className="panel" style={{ display: "flex", flexDirection: "column", gap: 15 }}>
        {!activePr ? (
          <div className="empty-state">Select a Pull Request to inspect behavioral diffs.</div>
        ) : (
          <>
            <div className="panel-header" style={{ marginBottom: 0 }}>
              <div style={{ minWidth: 0 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", marginBottom: 4 }}>
                  <span className="mono" style={{ fontSize: 12.5, color: "var(--accent-mint)", fontWeight: 700 }}>
                    {activePr.id}
                  </span>
                  <span className="badge">{activePr.specId}</span>
                  <span className="badge cyan">{activePr.authorType}</span>
                  <span className="badge mint">
                    Unit Tests {activePr.unitTestsPassed}/{activePr.unitTestsTotal} PASS
                  </span>
                  {activePr.fixApplied && <span className="badge mint">verified patch applied</span>}
                </div>
                <h2 className="panel-title" style={{ fontSize: 18 }}>{activePr.title}</h2>
                <p className="panel-subtitle mono">
                  Branch: {activePr.branch} · Services: {activePr.linkedServices.join(", ")}
                </p>
              </div>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => onInspectBlastRadius(activePr.id)}
                >
                  <Network size={14} /> Blast Radius
                </button>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  disabled={busy || activePr.status === "merged"}
                  onClick={() => onVerify(activePr.id)}
                >
                  <Play size={14} /> Run Behavioral Gate
                </button>
                {report?.overallStatus === "fail" && activePr.status !== "merged" && (
                  <button
                    type="button"
                    className="btn btn-amber btn-sm"
                    disabled={busy}
                    onClick={() => onApplyFix(activePr.id)}
                  >
                    <Wrench size={14} /> Apply Verified Fix
                  </button>
                )}
                <button
                  type="button"
                  className={`btn btn-sm ${canMerge ? "btn-primary" : ""}`}
                  disabled={busy || !canMerge}
                  onClick={() => onMerge(activePr.id)}
                  title={canMerge ? "Merge verified PR" : "Locked until Behavioral Gate passes"}
                >
                  {activePr.status === "merged" ? (
                    <>
                      <CheckCircle2 size={14} /> Merged
                    </>
                  ) : canMerge ? (
                    <>
                      <GitMerge size={14} /> Merge PR
                    </>
                  ) : (
                    <>
                      <Lock size={14} /> Merge Locked
                    </>
                  )}
                </button>
              </div>
            </div>

            {!report ? (
              <div className="inline-banner amber">
                <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                  <ShieldAlert size={18} />
                  <div>
                    <strong>Shadow-Traffic Replay Pending:</strong> Although unit tests report{" "}
                    <span className="mono">{activePr.unitTestsPassed}/{activePr.unitTestsTotal} PASS</span>,
                    behavioral invariants and FinOps token budgets have not been replayed. Click{" "}
                    <strong>Run Behavioral Gate</strong> to inspect <span className="mono">main</span> vs{" "}
                    <span className="mono">{activePr.id}</span>.
                  </div>
                </div>
              </div>
            ) : (
              <>
                <div className={`inline-banner ${gatePassed ? "mint" : "crimson"}`}>
                  <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                    {gatePassed ? <ShieldCheck size={18} /> : <ShieldAlert size={18} />}
                    <div>
                      <strong>{gatePassed ? "BEHAVIORAL GATE GREEN:" : "MERGE BLOCKED:"}</strong>{" "}
                      {report.summary}
                    </div>
                  </div>
                  <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                    <span className="badge">{report.tracesReplayed} traces replayed</span>
                    <span className="badge">{report.adversarialMutations} adversarial mutations</span>
                    <span className="badge">{report.latencyMs}ms</span>
                    {report.estimatedSavingsUsd > 0 && (
                      <span className="badge amber">
                        ${report.estimatedSavingsUsd.toLocaleString()} risk blocked
                      </span>
                    )}
                  </div>
                </div>

                {/* Behavioral Diff & Token-Cost Gate Inspector */}
                <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                  {report.comparisons.map((cmp) => (
                    <div
                      key={cmp.invariantId}
                      className={`inspector-card ${cmp.passed ? "passed" : "failed"}`}
                    >
                      <div className="inspector-head">
                        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                          <span className={`badge ${cmp.passed ? "mint" : "crimson"}`}>
                            {cmp.passed ? "PASS" : "FAIL"}
                          </span>
                          <span className="mono" style={{ fontSize: 12, fontWeight: 700 }}>
                            {cmp.ruleId}
                          </span>
                          <span style={{ fontSize: 13, color: "var(--text-primary)", fontWeight: 600 }}>
                            {cmp.title}
                          </span>
                        </div>
                        <span className="mono" style={{ fontSize: 11, color: "var(--text-muted)" }}>
                          {cmp.expression}
                        </span>
                      </div>

                      <div className="inspector-body">
                        <div style={{ fontSize: 12.8, color: "var(--text-secondary)" }}>
                          {cmp.explanation}
                        </div>

                        {cmp.tokenDelta && (
                          <div className="token-meter">
                            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontFamily: "var(--font-mono)", fontSize: 11.5, flexWrap: "wrap", gap: 6 }}>
                              <span>
                                FinOps Token-Cost Delta ({cmp.tokenDelta.multiplier.toFixed(1)}x baseline)
                              </span>
                              <span style={{ color: cmp.passed ? "var(--accent-mint)" : "var(--accent-crimson)" }}>
                                main ${cmp.tokenDelta.mainCostUsd.toFixed(3)} → PR ${cmp.tokenDelta.prCostUsd.toFixed(3)} (cap ${cmp.tokenDelta.budgetUsd.toFixed(2)})
                              </span>
                            </div>
                            <div className="meter-bar-track">
                              <div
                                className="meter-bar-fill"
                                style={{
                                  width: `${Math.min(100, (cmp.tokenDelta.prCostUsd / (cmp.tokenDelta.budgetUsd * 3.2)) * 100)}%`,
                                  background: cmp.passed ? "var(--accent-mint)" : "var(--accent-crimson)",
                                }}
                              />
                              <div
                                title={`Budget cap $${cmp.tokenDelta.budgetUsd.toFixed(2)}`}
                                style={{
                                  position: "absolute",
                                  left: `${Math.min(98, (cmp.tokenDelta.budgetUsd / (cmp.tokenDelta.budgetUsd * 3.2)) * 100)}%`,
                                  top: 0,
                                  bottom: 0,
                                  width: 2,
                                  background: "var(--accent-amber)",
                                }}
                              />
                            </div>
                            <div style={{ display: "flex", justifyContent: "space-between", fontFamily: "var(--font-mono)", fontSize: 10.5, color: "var(--text-muted)" }}>
                              <span>{cmp.tokenDelta.mainTokens.toLocaleString()} tok (main)</span>
                              <span style={{ color: "var(--accent-amber)" }}>Budget cap ${cmp.tokenDelta.budgetUsd.toFixed(2)}</span>
                              <span>{cmp.tokenDelta.prTokens.toLocaleString()} tok (PR)</span>
                            </div>
                          </div>
                        )}

                        {cmp.failingInput && (
                          <div>
                            <div className="kpi-label" style={{ marginBottom: 5 }}>
                              Exact Failing Shadow-Trace Input
                            </div>
                            <pre className="code-well" style={{ padding: "8px 11px", fontSize: 11.5 }}>
                              {JSON.stringify(cmp.failingInput, null, 2)}
                            </pre>
                          </div>
                        )}

                        {cmp.mainOutput && cmp.prOutput && (
                          <div className="compare-grid">
                            <div className="compare-col main-col">
                              <div className="compare-col-label" style={{ color: "var(--accent-mint)" }}>
                                <span>main (baseline contract)</span>
                                <span>EXPECTED</span>
                              </div>
                              <pre className="code-well" style={{ border: "none", padding: 0, background: "transparent", fontSize: 11.5 }}>
                                {JSON.stringify(cmp.mainOutput, null, 2)}
                              </pre>
                            </div>
                            <div className="compare-col pr-col-fail">
                              <div className="compare-col-label" style={{ color: "var(--accent-crimson)" }}>
                                <span>{activePr.id} (candidate)</span>
                                <span>VIOLATION</span>
                              </div>
                              <pre className="code-well" style={{ border: "none", padding: 0, background: "transparent", fontSize: 11.5, color: "#ffd0d2" }}>
                                {JSON.stringify(cmp.prOutput, null, 2)}
                              </pre>
                            </div>
                          </div>
                        )}

                        {cmp.reproducerTest && (
                          <div>
                            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 5 }}>
                              <span className="kpi-label">Minimal Vitest Reproducer</span>
                              <button
                                type="button"
                                className="btn btn-sm"
                                onClick={() => copyReproducer(cmp.invariantId, cmp.reproducerTest ?? "")}
                              >
                                <Copy size={12} /> {copiedId === cmp.invariantId ? "Copied" : "Copy Test"}
                              </button>
                            </div>
                            <pre className="code-well" style={{ fontSize: 11.2 }}>
                              {cmp.reproducerTest}
                            </pre>
                          </div>
                        )}

                        {cmp.verifiedFixDiff && (
                          <div>
                            <div className="kpi-label" style={{ marginBottom: 5, color: "var(--accent-amber)" }}>
                              Verified Fix Candidate — {cmp.verifiedFixSummary}
                            </div>
                            <pre className="code-well" style={{ fontSize: 11.2 }}>
                              {cmp.verifiedFixDiff.split("\n").map((line, i) => (
                                <div
                                  key={`${i}-${line.slice(0, 8)}`}
                                  className={
                                    line.startsWith("+")
                                      ? "diff-line-add"
                                      : line.startsWith("-")
                                        ? "diff-line-rem"
                                        : line.startsWith("@@")
                                          ? "diff-line-hunk"
                                          : ""
                                  }
                                >
                                  {line}
                                </div>
                              ))}
                            </pre>
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </>
            )}

            <div>
              <div className="kpi-label" style={{ marginBottom: 6 }}>
                PR Diff Surface ({activePr.changedFiles.length} files · +{activePr.linesAdded} / -{activePr.linesRemoved})
              </div>
              <pre className="code-well" style={{ fontSize: 11.2, maxHeight: 220 }}>
                {activePr.diff.split("\n").map((line, i) => (
                  <div
                    key={`${i}-${line.slice(0, 8)}`}
                    className={
                      line.startsWith("+") && !line.startsWith("+++")
                        ? "diff-line-add"
                        : line.startsWith("-") && !line.startsWith("---")
                          ? "diff-line-rem"
                          : line.startsWith("@@") || line.startsWith("diff --git")
                            ? "diff-line-hunk"
                            : ""
                    }
                  >
                    {line || " "}
                  </div>
                ))}
              </pre>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
