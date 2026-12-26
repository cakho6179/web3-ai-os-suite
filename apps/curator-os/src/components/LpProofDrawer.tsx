import { useEffect, useRef } from "react";
import {
  CheckCircle2,
  Download,
  FileCheck2,
  Landmark,
  PenLine,
  ShieldCheck,
  Sparkles,
  X,
  XCircle,
} from "lucide-react";
import { fmtPct, fmtTime, fmtUsd, shortHex } from "../client/format.js";
import {
  buildProofDossierJson,
  type ProofVerificationSnapshot,
} from "../client/workflow.js";
import type { LpRiskProofCard } from "../shared/types.js";
import { CopyButton } from "./CopyButton.js";

interface LpProofDrawerProps {
  card: LpRiskProofCard | null;
  verification?: ProofVerificationSnapshot;
  walletAddress: string | null;
  busy: boolean;
  onClose: () => void;
  onVerifyProof: (id: string) => Promise<void>;
  onGenerateMemo: (id: string) => Promise<void>;
  onCoSignProof: (card: LpRiskProofCard) => Promise<void>;
}

export function LpProofDrawer({
  card,
  verification,
  walletAddress,
  busy,
  onClose,
  onVerifyProof,
  onGenerateMemo,
  onCoSignProof,
}: LpProofDrawerProps) {
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (card) {
      requestAnimationFrame(() => closeBtnRef.current?.focus());
    }
  }, [card]);

  if (!card) return null;

  const dossierPayload = buildProofDossierJson(card, verification);
  const dossierJson = JSON.stringify(dossierPayload, null, 2);

  const handleExportJson = () => {
    const blob = new Blob([dossierJson], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `curator-proof-dossier-${card.id}.json`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div
      className="drawer-backdrop"
      role="presentation"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <aside
        className="dossier-drawer"
        role="dialog"
        aria-modal="true"
        aria-labelledby="dossier-drawer-title"
      >
        {/* Swiss Private-Bank Letterhead */}
        <header className="dossier-header">
          <div>
            <div className="dossier-eyebrow">
              <Landmark size={12} aria-hidden="true" />
              <span>CuratorOS Private-Bank Fiduciary Dossier</span>
            </div>
            <h2 id="dossier-drawer-title" className="dossier-title">
              {card.vaultName} · <span className="mono">{card.id}</span>
            </h2>
            <div className="dossier-meta mono">
              Issued {fmtTime(card.createdAt)} · Proposal {card.proposalId} · Chain{" "}
              {card.envelope.chainId}
            </div>
          </div>
          <button
            ref={closeBtnRef}
            type="button"
            className="btn btn-sm"
            onClick={onClose}
            aria-label="Close fiduciary dossier drawer"
          >
            <X size={14} />
            Close
          </button>
        </header>

        <div className="dossier-body">
          {/* Seal / Verification Stamp */}
          <div className="dossier-seal-row">
            <div className="row-wrap">
              <span className="pill pill-cobalt mono">
                {card.envelope.signerRole.toUpperCase()} SIGNED
              </span>
              {card.evmAnchoredOnChain && (
                <span className="pill pill-emerald mono">
                  EVM anchoredProofs CONFIRMED
                </span>
              )}
              {verification && (
                <span
                  className={`pill ${
                    verification.valid ? "pill-emerald" : "pill-crimson"
                  }`}
                >
                  {verification.valid ? (
                    <>
                      <CheckCircle2 size={11} /> EIP-712 VALID
                    </>
                  ) : (
                    <>
                      <XCircle size={11} /> SIGNATURE INVALID
                    </>
                  )}
                </span>
              )}
            </div>
            <span className="mono" style={{ fontSize: 11, color: "var(--muted)" }}>
              Scenario: {card.scenarioId}
            </span>
          </div>

          {/* Executive Summary */}
          <section className="dossier-section">
            <h3 className="dossier-section-title">I. Mandated Risk Action</h3>
            <p className="dossier-lead">{card.actionSummary}</p>
            <div className="dossier-sub">
              Reference Stress Vector: <strong>{card.scenarioName}</strong>
            </div>

            <div className="dossier-kpi-grid">
              <div className="dossier-kpi">
                <span className="kpi-label">Bad Debt Before</span>
                <span className="mono dossier-kpi-val crimson">
                  {fmtUsd(card.projectedBadDebtBeforeUsd, true)}
                </span>
              </div>
              <div className="dossier-kpi">
                <span className="kpi-label">Bad Debt After</span>
                <span className="mono dossier-kpi-val emerald">
                  {fmtUsd(card.projectedBadDebtAfterUsd, true)}
                </span>
                <span className="mono dossier-kpi-note">
                  -{fmtUsd(card.badDebtReductionUsd, true)} ({card.badDebtReductionPct.toFixed(0)}%)
                </span>
              </div>
              <div className="dossier-kpi">
                <span className="kpi-label">Liquidity Buffer</span>
                <span className="mono dossier-kpi-val cobalt">
                  {fmtPct(card.instantLiquidityPctAfter, 1)}
                </span>
                <span className="mono dossier-kpi-note">
                  from {fmtPct(card.instantLiquidityPctBefore, 1)}
                </span>
              </div>
              <div className="dossier-kpi">
                <span className="kpi-label">Max Collateral</span>
                <span className="mono dossier-kpi-val">
                  {fmtPct(card.maxCollateralAfterPct, 1)}
                </span>
                <span className="mono dossier-kpi-note">post-action</span>
              </div>
            </div>
          </section>

          {/* EIP-712 Signer & Co-Signers */}
          <section className="dossier-section">
            <div className="row-between">
              <h3 className="dossier-section-title">
                II. EIP-712 Cryptographic Attestation &amp; Co-Signers
              </h3>
              <button
                type="button"
                className="btn btn-cobalt btn-sm"
                disabled={busy}
                onClick={() => void onCoSignProof(card)}
                title={
                  walletAddress
                    ? `Co-sign using ${walletAddress}`
                    : "Connect EIP-1193 wallet first"
                }
              >
                <PenLine size={12} />
                Co-Sign with MetaMask
              </button>
            </div>

            <div className="dossier-kv-grid">
              <div className="dossier-kv">
                <span className="kpi-label">Domain</span>
                <span className="mono">
                  {card.envelope.domainName} (v{card.envelope.domainVersion})
                </span>
              </div>
              <div className="dossier-kv">
                <span className="kpi-label">Primary Signer ({card.envelope.signerRole})</span>
                <div className="row-between" style={{ gap: 6 }}>
                  <span className="mono">{shortHex(card.envelope.signer, 10, 8)}</span>
                  <CopyButton
                    value={card.envelope.signer}
                    compact
                    ariaLabel="Copy primary signer address"
                  />
                </div>
              </div>
              <div className="dossier-kv">
                <span className="kpi-label">Payload Hash</span>
                <div className="row-between" style={{ gap: 6 }}>
                  <span className="mono">{shortHex(card.envelope.payloadHash, 12, 8)}</span>
                  <CopyButton
                    value={card.envelope.payloadHash}
                    compact
                    ariaLabel="Copy payload hash"
                  />
                </div>
              </div>
              <div className="dossier-kv">
                <span className="kpi-label">Stress Scenario Hash</span>
                <div className="row-between" style={{ gap: 6 }}>
                  <span className="mono">{shortHex(card.stressScenarioHash, 12, 8)}</span>
                  <CopyButton
                    value={card.stressScenarioHash}
                    compact
                    ariaLabel="Copy scenario hash"
                  />
                </div>
              </div>
            </div>

            <div className="calldata-line">
              <div className="row-between">
                <span className="kpi-label">secp256k1 Signature</span>
                <CopyButton
                  value={card.envelope.signature}
                  label="Copy Sig"
                  compact
                  ariaLabel="Copy EIP-712 signature"
                />
              </div>
              <div className="calldata-hex">{card.envelope.signature}</div>
            </div>

            <div className="dossier-cosigners">
              <div className="kpi-label">
                Verified Wallet Co-Signers ({card.coSigners?.length ?? 0})
              </div>
              {card.coSigners && card.coSigners.length > 0 ? (
                <div className="table-wrap" style={{ border: "1px solid var(--border)" }}>
                  <table className="ledger-table">
                    <thead>
                      <tr>
                        <th>Co-Signer Address</th>
                        <th>Signed At</th>
                        <th className="num-col">Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {card.coSigners.map((cs) => (
                        <tr key={`${cs.signer}-${cs.signedAt}`}>
                          <td className="mono" style={{ fontSize: 11.5 }}>
                            {shortHex(cs.signer, 10, 8)}
                          </td>
                          <td className="mono" style={{ fontSize: 11 }}>
                            {fmtTime(cs.signedAt)}
                          </td>
                          <td className="num-col">
                            <span className="pill pill-emerald">Verified</span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="dossier-empty-note">
                  No additional wallet co-signers attached yet. Use MetaMask / Rabby to
                  append an EIP-712 co-signature verified server-side.
                </div>
              )}
            </div>
          </section>

          {/* On-Chain EVM Receipt */}
          <section className="dossier-section">
            <h3 className="dossier-section-title">
              III. GuardedERC4626Vault anchoredProofs Receipt
            </h3>
            {card.evmAnchorReceipt ? (
              <div className="stack-sm">
                <div className="dossier-kv-grid">
                  <div className="dossier-kv">
                    <span className="kpi-label">Transaction Hash</span>
                    <div className="row-between" style={{ gap: 6 }}>
                      <span className="mono">
                        {shortHex(card.evmAnchorReceipt.txHash, 12, 8)}
                      </span>
                      <CopyButton
                        value={card.evmAnchorReceipt.txHash}
                        compact
                        ariaLabel="Copy EVM transaction hash"
                      />
                    </div>
                  </div>
                  <div className="dossier-kv">
                    <span className="kpi-label">Contract Address</span>
                    <div className="row-between" style={{ gap: 6 }}>
                      <span className="mono">
                        {shortHex(card.evmAnchorReceipt.contractAddress, 10, 6)}
                      </span>
                      <CopyButton
                        value={card.evmAnchorReceipt.contractAddress}
                        compact
                        ariaLabel="Copy vault contract address"
                      />
                    </div>
                  </div>
                  <div className="dossier-kv">
                    <span className="kpi-label">Block / Gas Used</span>
                    <span className="mono">
                      #{card.evmAnchorReceipt.blockNumber} ·{" "}
                      {Number(card.evmAnchorReceipt.gasUsed).toLocaleString()} gas
                    </span>
                  </div>
                  <div className="dossier-kv">
                    <span className="kpi-label">Function / Selector</span>
                    <span className="mono">
                      {card.evmAnchorReceipt.functionName}() ·{" "}
                      {card.evmAnchorReceipt.selector}
                    </span>
                  </div>
                </div>
                <div className="calldata-line">
                  <div className="row-between">
                    <span className="kpi-label">Anchored Calldata</span>
                    <CopyButton
                      value={card.evmAnchorReceipt.calldata}
                      label="Copy Calldata"
                      compact
                      ariaLabel="Copy anchorRiskProof calldata"
                    />
                  </div>
                  <div className="calldata-hex">{card.evmAnchorReceipt.calldata}</div>
                </div>
              </div>
            ) : (
              <div className="dossier-empty-note">
                Historical pre-boot proof card. Execute a Sentinel Fast-Path proposal to
                emit a live <span className="mono">anchorRiskProof()</span> transaction
                on the embedded EthereumJS Cancun EVM.
              </div>
            )}
          </section>

          {/* AI LP Risk Memo */}
          <section className="dossier-section">
            <div className="row-between">
              <h3 className="dossier-section-title">
                IV. Institutional AI LP Risk Memo
              </h3>
              <button
                type="button"
                className="btn btn-sm"
                disabled={busy}
                onClick={() => void onGenerateMemo(card.id)}
              >
                <Sparkles size={12} />
                {card.memo ? "Regenerate Memo" : "Generate AI LP Memo"}
              </button>
            </div>
            {card.memo ? (
              <div className="memo-panel">
                <div className="row-between">
                  <span className="kpi-label">Executive Risk Assessment</span>
                  <span
                    className={`pill mono ${
                      card.memo.mode === "live" ? "pill-emerald" : "pill-cobalt"
                    }`}
                  >
                    {card.memo.provider} · {card.memo.mode}
                  </span>
                </div>
                <p style={{ fontSize: 12.5, margin: "8px 0" }}>{card.memo.summary}</p>
                <div className="grid-2" style={{ gap: 10, marginTop: 8 }}>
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
                <div style={{ marginTop: 8, fontSize: 11.5, color: "var(--muted)" }}>
                  <strong>Cryptographic Attestation:</strong>{" "}
                  {card.memo.cryptographicAttestation}
                </div>
                <div style={{ marginTop: 8 }}>
                  <div className="kpi-label">Next Monitoring Triggers</div>
                  <ul className="memo-list">
                    {card.memo.nextMonitoringTriggers.map((item, i) => (
                      <li key={i}>{item}</li>
                    ))}
                  </ul>
                </div>
              </div>
            ) : (
              <div className="dossier-empty-note">
                No AI LP Risk Memo drafted for this dossier yet. Click{" "}
                <strong>Generate AI LP Memo</strong> to synthesize an executive report via
                Gemini/OpenAI or the deterministic local risk engine.
              </div>
            )}
          </section>
        </div>

        {/* Sticky Footer */}
        <footer className="dossier-footer">
          <button
            type="button"
            className="btn btn-primary btn-sm"
            disabled={busy}
            onClick={() => void onVerifyProof(card.id)}
          >
            <ShieldCheck size={13} />
            Verify EIP-712
          </button>
          <div className="row-wrap">
            <CopyButton
              value={dossierJson}
              label="Copy JSON"
              ariaLabel="Copy proof dossier JSON"
            />
            <button
              type="button"
              className="btn btn-sm"
              onClick={handleExportJson}
            >
              <Download size={13} />
              Export JSON
            </button>
          </div>
        </footer>
      </aside>
    </div>
  );
}

export function ProofCardHint() {
  return (
    <span className="pill pill-neutral" style={{ fontSize: 10 }}>
      <FileCheck2 size={10} /> Open Dossier
    </span>
  );
}
