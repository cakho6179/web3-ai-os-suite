import {
  CheckCircle2,
  FileCheck2,
  PenLine,
  ShieldCheck,
  Sparkles,
  XCircle,
} from "lucide-react";
import type { LpRiskProofCard } from "../shared/types.js";
import { fmtPct, fmtTime, fmtUsd, shortHex } from "../client/format.js";

export interface ProofVerifyResult {
  valid: boolean;
  evmAnchoredVerified?: boolean;
  signer: string;
  signerRole: string;
  payloadHash: string;
  verifiedAt: string;
}

interface Props {
  proofs: LpRiskProofCard[];
  verifications: Record<string, ProofVerifyResult>;
  walletAddress: string | null;
  busy: boolean;
  onVerifyProof: (id: string) => Promise<void>;
  onGenerateMemo: (id: string) => Promise<void>;
  onCoSignProof: (card: LpRiskProofCard) => Promise<void>;
}

export function LpTransparencyTab({
  proofs,
  verifications,
  walletAddress,
  busy,
  onVerifyProof,
  onGenerateMemo,
  onCoSignProof,
}: Props) {
  return (
    <div className="stack-md">
      <div className="section-head">
        <div>
          <h2 className="section-title">LP Transparency &amp; EIP-712 Proof Hub</h2>
          <p className="section-sub">
            Every defensive rebalance emits a cryptographically signed EIP-712 Explainable
            Risk Proof Card anchored into <span className="mono">GuardedERC4626Vault.anchoredProofs</span>,
            with AI executive memos and live MetaMask co-signing.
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
              <div className="panel-header" style={{ flexWrap: "wrap" }}>
                <div className="row-wrap">
                  <span className="mono" style={{ fontWeight: 700, fontSize: 12 }}>
                    {card.id}
                  </span>
                  <span className="pill pill-neutral">{card.vaultName}</span>
                  <span className="pill pill-cobalt mono">
                    {card.envelope.signerRole.toUpperCase()} SIGNED
                  </span>
                  {card.evmAnchoredOnChain && (
                    <span className="pill pill-emerald mono">
                      EVM ANCHORED
                    </span>
                  )}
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
                <div className="row-wrap">
                  <button
                    className="btn btn-sm"
                    disabled={busy}
                    onClick={() => void onGenerateMemo(card.id)}
                  >
                    <Sparkles size={13} />
                    Generate AI LP Risk Memo
                  </button>
                  <button
                    className="btn btn-cobalt btn-sm"
                    disabled={busy}
                    onClick={() => void onCoSignProof(card)}
                    title={
                      walletAddress
                        ? `Co-sign using ${walletAddress}`
                        : "Connect MetaMask first to co-sign"
                    }
                  >
                    <PenLine size={13} />
                    Co-Sign with MetaMask
                  </button>
                  <button
                    className="btn btn-primary btn-sm"
                    disabled={busy}
                    onClick={() => void onVerifyProof(card.id)}
                  >
                    <ShieldCheck size={13} />
                    Verify EIP-712 Signature
                  </button>
                </div>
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

                {/* Real EVM anchoredProofs Receipt */}
                {card.evmAnchorReceipt && (
                  <div className="evm-strip" style={{ borderLeft: "3px solid var(--emerald)" }}>
                    <div className="row-wrap">
                      <span className="pill pill-emerald mono">anchoredProofs STORAGE CONFIRMED</span>
                      <span className="mono" style={{ fontSize: 11 }}>
                        tx: {shortHex(card.evmAnchorReceipt.txHash, 12, 8)} · blk #{card.evmAnchorReceipt.blockNumber} · {card.evmAnchorReceipt.gasUsed} gas
                      </span>
                    </div>
                    <span className="mono" style={{ fontSize: 10.5, color: "var(--muted)" }}>
                      contract: {shortHex(card.evmAnchorReceipt.contractAddress, 10, 6)}
                    </span>
                  </div>
                )}

                {/* Verified Co-Signers Badges */}
                {card.coSigners && card.coSigners.length > 0 && (
                  <div className="calldata-line">
                    <span className="kpi-label">Verified Wallet Co-Signers ({card.coSigners.length})</span>
                    <div className="row-wrap" style={{ marginTop: 4 }}>
                      {card.coSigners.map((cs) => (
                        <span key={`${cs.signer}-${cs.signedAt}`} className="pill pill-emerald mono">
                          <CheckCircle2 size={11} />
                          {shortHex(cs.signer, 8, 6)} · {fmtTime(cs.signedAt)}
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                {/* AI Institutional LP Risk Memo */}
                {card.memo && (
                  <div className="memo-panel">
                    <div className="row-between">
                      <strong style={{ fontSize: 12.5 }}>
                        Institutional LP Risk Memo
                      </strong>
                      <span className={`pill mono ${card.memo.mode === "live" ? "pill-emerald" : "pill-cobalt"}`}>
                        {card.memo.provider} · {card.memo.mode}
                      </span>
                    </div>
                    <p style={{ fontSize: 12.5, margin: "6px 0" }}>{card.memo.summary}</p>
                    <div className="grid-2" style={{ gap: 10, marginTop: 6 }}>
                      <div>
                        <div className="kpi-label">Risk Findings</div>
                        <ul className="memo-list">
                          {card.memo.riskFindings.map((item, i) => (
                            <li key={i}>{item}</li>
                          ))}
                        </ul>
                      </div>
                      <div>
                        <div className="kpi-label">Actions Taken</div>
                        <ul className="memo-list">
                          {card.memo.actionsTaken.map((item, i) => (
                            <li key={i}>{item}</li>
                          ))}
                        </ul>
                      </div>
                    </div>
                    <div style={{ marginTop: 6, fontSize: 11.5, color: "var(--muted)" }}>
                      <strong>Attestation:</strong> {card.memo.cryptographicAttestation}
                    </div>
                    <div style={{ marginTop: 6 }}>
                      <div className="kpi-label">Next Monitoring Triggers</div>
                      <ul className="memo-list">
                        {card.memo.nextMonitoringTriggers.map((item, i) => (
                          <li key={i}>{item}</li>
                        ))}
                      </ul>
                    </div>
                  </div>
                )}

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
                      {shortHex(check.payloadHash, 10, 6)}
                      {check.evmAnchoredVerified ? " · EVM anchoredProofs=TRUE" : ""} at{" "}
                      {fmtTime(check.verifiedAt)}.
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
