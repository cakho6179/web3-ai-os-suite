import { useState } from "react";
import { Check, CheckCircle2, Copy, FileCheck2, GitPullRequest, ShieldAlert, XCircle } from "lucide-react";
import { formatUsd, shortAddr, shortHex } from "../shared/format.js";
import type { UpgradeProposal } from "../shared/types.js";

interface UpgradeGateTabProps {
  upgrades: UpgradeProposal[];
  busy: boolean;
  onEvaluateUpgrade: (id: string) => void;
}

export function UpgradeGateTab({
  upgrades,
  busy,
  onEvaluateUpgrade,
}: UpgradeGateTabProps) {
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const copySig = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 1800);
    } catch {
      // Optional clipboard
    }
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      <div className="panel" style={{ padding: "14px 16px" }}>
        <div className="panel-header" style={{ marginBottom: 0 }}>
          <div>
            <h3 className="panel-title">
              <GitPullRequest size={16} color="var(--steel)" />
              Upgrade &amp; Governance Verification Gate
            </h3>
            <p className="panel-sub">
              Every pending proxy upgrade or timelock batch is stress-tested by the full AI Red-Team Swarm and issued an EIP-712 signed Clearance Certificate.
            </p>
          </div>
          <span className="badge steel">{upgrades.length} PENDING / REVIEWED</span>
        </div>
      </div>

      <div className="grid-2">
        {upgrades.map((upg) => {
          const cert = upg.clearanceCertificate;
          return (
            <div
              key={upg.id}
              className="panel"
              style={{
                display: "flex",
                flexDirection: "column",
                gap: 12,
                borderColor:
                  upg.status === "BLOCKED"
                    ? "rgba(255,59,48,0.65)"
                    : upg.status === "APPROVED"
                    ? "rgba(16,185,129,0.65)"
                    : "var(--border)",
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 10 }}>
                <div>
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <span className="mono" style={{ fontSize: 11.5, color: "var(--steel)", fontWeight: 700 }}>
                      {upg.code}
                    </span>
                    <span
                      className={`badge ${
                        upg.status === "APPROVED"
                          ? "emerald"
                          : upg.status === "BLOCKED"
                          ? "red"
                          : "amber"
                      }`}
                    >
                      {upg.status}
                    </span>
                    <span className={`badge ${upg.riskProfile === "unsafe" ? "red" : "emerald"}`}>
                      {upg.riskProfile === "unsafe" ? "HIGH RISK DIFF" : "PATCH DIFF"}
                    </span>
                  </div>
                  <h4 className="display" style={{ margin: "6px 0 2px", fontSize: 17 }}>
                    {upg.title}
                  </h4>
                  <div className="mono" style={{ fontSize: 10.5, color: "var(--muted)" }}>
                    {upg.author} · {upg.branch} · {upg.commitSha}
                  </div>
                </div>
                <button
                  className={`btn btn-sm ${upg.riskProfile === "unsafe" ? "btn-red" : "btn-emerald"}`}
                  disabled={busy}
                  onClick={() => onEvaluateUpgrade(upg.id)}
                >
                  <FileCheck2 size={13} />
                  Evaluate Upgrade
                </button>
              </div>

              <div style={{ fontSize: 12.5, color: "#cbd5e1" }}>{upg.summary}</div>

              <pre className="code-box" style={{ maxHeight: 110 }}>
                {upg.diffHighlights.join("\n")}
              </pre>

              {/* EIP-712 Signed Certificate */}
              {cert ? (
                <div
                  className="panel-raised"
                  style={{
                    borderColor:
                      cert.decision === "APPROVED"
                        ? "rgba(16,185,129,0.55)"
                        : "rgba(255,59,48,0.55)",
                    background:
                      cert.decision === "APPROVED"
                        ? "rgba(16,185,129,0.06)"
                        : "rgba(255,59,48,0.06)",
                    display: "flex",
                    flexDirection: "column",
                    gap: 8,
                  }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 7 }}>
                      {cert.decision === "APPROVED" ? (
                        <CheckCircle2 size={16} color="var(--emerald)" />
                      ) : (
                        <XCircle size={16} color="var(--red)" />
                      )}
                      <span className="display" style={{ fontSize: 13, fontWeight: 700, textTransform: "uppercase" }}>
                        EIP-712 Certificate: {cert.decision} ({cert.certificateId})
                      </span>
                    </div>
                    <button
                      className="btn btn-sm"
                      onClick={() => copySig(cert.certificateId, cert.eip712Envelope.signature)}
                    >
                      {copiedId === cert.certificateId ? <Check size={11} /> : <Copy size={11} />}
                      {copiedId === cert.certificateId ? "Copied" : "Copy Sig"}
                    </button>
                  </div>

                  <div className="mono" style={{ fontSize: 11, color: "var(--muted)" }}>
                    Exploits: <strong style={{ color: cert.exploitsFound > 0 ? "var(--red)" : "var(--emerald)" }}>{cert.exploitsFound}</strong>
                    {" · "}Drained: <strong style={{ color: cert.totalDrainedUsd > 0 ? "var(--red)" : "var(--emerald)" }}>{formatUsd(cert.totalDrainedUsd, true)}</strong>
                    {" · "}Blocked: <strong>{cert.blockedByFirewall}</strong>
                    {" · "}Signer: {shortAddr(cert.eip712Envelope.signer)}
                  </div>

                  {cert.failedChecks.length > 0 && (
                    <ul style={{ margin: 0, paddingLeft: 18, fontSize: 11.5, color: "#ff9a94" }}>
                      {cert.failedChecks.map((chk) => (
                        <li key={chk}>{chk}</li>
                      ))}
                    </ul>
                  )}

                  {cert.reasons.length > 0 && (
                    <ul style={{ margin: 0, paddingLeft: 18, fontSize: 11.5, color: cert.decision === "APPROVED" ? "#6ee7b7" : "var(--muted)" }}>
                      {cert.reasons.map((r) => (
                        <li key={r}>{r}</li>
                      ))}
                    </ul>
                  )}

                  <div className="mono" style={{ fontSize: 10, color: "var(--steel)", background: "#0a0c0f", border: "1px solid var(--border)", padding: "6px 8px", wordBreak: "break-all" }}>
                    domain={cert.eip712Envelope.domainName} (chainId {cert.eip712Envelope.chainId}) · sig={shortHex(cert.eip712Envelope.signature)}
                  </div>
                </div>
              ) : (
                <div className="panel-raised mono" style={{ fontSize: 11, color: "var(--muted)", display: "flex", alignItems: "center", gap: 8 }}>
                  <ShieldAlert size={14} color="var(--amber)" />
                  Not yet evaluated. Click <strong>Evaluate Upgrade</strong> to run adversarial simulation and sign EIP-712 clearance.
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
