import { CheckCircle2, FileCheck2, ShieldCheck, XCircle } from "lucide-react";
import type { LpRiskProofCard } from "../shared/types.js";
import { fmtPct, fmtTime, fmtUsd, shortHex } from "../client/format.js";

export interface ProofVerifyResult {
  valid: boolean;
  signer: string;
  signerRole: string;
  payloadHash: string;
  verifiedAt: string;
}

interface Props {
  proofs: LpRiskProofCard[];
  verifications: Record<string, ProofVerifyResult>;
  busy: boolean;
  onVerifyProof: (id: string) => Promise<void>;
}

export function LpTransparencyTab({
  proofs,
  verifications,
  busy,
  onVerifyProof,
}: Props) {
  return (
    <div className="stack-md">
      <div className="section-head">
        <div>
          <h2 className="section-title">LP Transparency &amp; EIP-712 Proof Hub</h2>
          <p className="section-sub">
            Every defensive rebalance emits a cryptographically signed EIP-712 Explainable
            Risk Proof Card for institutional LPs, fintech distributors, and compliance audits.
          </p>
        </div>
        <span className="pill pill-emerald mono">
          <FileCheck2 size={12} /> {proofs.length} Signed Proof Card(s)
        </span>
      </div>

      <div className="stack-md">
        {proofs.map((card) => {
          const check = verifications[card.id];
          return (
            <div
              className="panel"
              key={card.id}
              style={{
                borderLeft: `4px solid ${
                  check ? (check.valid ? "var(--emerald)" : "var(--crimson)") : "var(--cobalt)"
                }`,
              }}
            >
              <div className="panel-header">
                <div className="row-wrap">
                  <span className="mono" style={{ fontWeight: 700, fontSize: 12 }}>
                    {card.id}
                  </span>
                  <span className="pill pill-neutral">{card.vaultName}</span>
                  <span className="pill pill-cobalt mono">
                    {card.envelope.signerRole.toUpperCase()} SIGNED
                  </span>
                  {check && (
                    <span
                      className={`pill ${check.valid ? "pill-emerald" : "pill-crimson"}`}
                    >
                      {check.valid ? (
                        <>
                          <CheckCircle2 size={11} /> EIP-712 Verified
                        </>
                      ) : (
                        <>
                          <XCircle size={11} /> Signature Invalid
                        </>
                      )}
                    </span>
                  )}
                </div>
                <button
                  className="btn btn-primary btn-sm"
                  disabled={busy}
                  onClick={() => onVerifyProof(card.id)}
                >
                  <ShieldCheck size={13} />
                  Verify EIP-712 Signature
                </button>
              </div>

              <div className="panel-body stack-md">
                <div>
                  <div style={{ fontWeight: 700, fontSize: 15 }}>{card.actionSummary}</div>
                  <div style={{ fontSize: 12, color: "var(--muted)", marginTop: 2 }}>
                    Stress Reference: <strong>{card.scenarioName}</strong> · Issued{" "}
                    {fmtTime(card.createdAt)}
                  </div>
                </div>

                {/* Before / After Receipt */}
                <div
                  className="kpi-strip"
                  style={{ gridTemplateColumns: "repeat(4, minmax(0, 1fr))" }}
                >
                  <div className="kpi-cell">
                    <span className="kpi-label">Projected Bad Debt Before</span>
                    <span className="kpi-value crimson">
                      {fmtUsd(card.projectedBadDebtBeforeUsd, true)}
                    </span>
                  </div>
                  <div className="kpi-cell">
                    <span className="kpi-label">Projected Bad Debt After</span>
                    <span className="kpi-value emerald">
                      {fmtUsd(card.projectedBadDebtAfterUsd, true)}
                    </span>
                    <span className="kpi-note mono">
                      -{fmtUsd(card.badDebtReductionUsd, true)} ({card.badDebtReductionPct.toFixed(0)}% cut)
                    </span>
                  </div>
                  <div className="kpi-cell">
                    <span className="kpi-label">Instant Liquidity Buffer</span>
                    <span className="kpi-value" style={{ color: "var(--cobalt)" }}>
                      {fmtPct(card.instantLiquidityPctAfter, 1)}
                    </span>
                    <span className="kpi-note mono">
                      up from {fmtPct(card.instantLiquidityPctBefore, 1)}
                    </span>
                  </div>
                  <div className="kpi-cell">
                    <span className="kpi-label">Max Collateral Post-Action</span>
                    <span className="kpi-value">{fmtPct(card.maxCollateralAfterPct, 1)}</span>
                    <span className="kpi-note mono">Proposal {card.proposalId}</span>
                  </div>
                </div>

                {/* Cryptographic Envelope */}
                <div className="grid-2" style={{ gap: 10 }}>
                  <div className="calldata-line">
                    <span className="kpi-label">EIP-712 Domain &amp; Signer</span>
                    <span className="mono" style={{ fontSize: 11.5 }}>
                      {card.envelope.domainName} (v{card.envelope.domainVersion}, chainId{" "}
                      {card.envelope.chainId})
                    </span>
                    <span className="mono" style={{ fontSize: 11, color: "var(--muted)" }}>
                      Signer: {card.envelope.signer}
                    </span>
                  </div>
                  <div className="calldata-line">
                    <span className="kpi-label">Payload &amp; Scenario Hashes</span>
                    <span className="mono" style={{ fontSize: 11 }}>
                      payloadHash: {shortHex(card.envelope.payloadHash, 12, 8)}
                    </span>
                    <span className="mono" style={{ fontSize: 11, color: "var(--muted)" }}>
                      scenarioHash: {shortHex(card.stressScenarioHash, 12, 8)}
                    </span>
                  </div>
                </div>

                <div className="calldata-line">
                  <span className="kpi-label">ECDSA Signature (secp256k1 / EIP-712)</span>
                  <div className="calldata-hex">{card.envelope.signature}</div>
                </div>

                {check && (
                  <div className="ok-banner" style={{ padding: "8px 12px" }}>
                    <CheckCircle2 size={16} color="#047857" style={{ flexShrink: 0 }} />
                    <span className="mono" style={{ fontSize: 11.5 }}>
                      Live ECDSA recovery confirmed signer{" "}
                      <strong>{shortHex(check.signer, 10, 6)}</strong> matches{" "}
                      <strong>{card.envelope.signerRole}</strong> for payloadHash{" "}
                      {shortHex(check.payloadHash, 10, 6)} at {fmtTime(check.verifiedAt)}.
                    </span>
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
