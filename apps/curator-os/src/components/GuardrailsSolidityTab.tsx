import { useEffect, useState } from "react";
import { Download, FileCode2, Lock, Save, ShieldCheck } from "lucide-react";
import type { AuditEntry, AuditVerificationResult } from "@hackathon/core";
import type {
  CompiledContractArtifact,
  VaultGuardrailConfig,
} from "@hackathon/web3-core";
import { fmtTime, shortHex } from "../client/format.js";
import { CopyButton } from "./CopyButton.js";

interface Props {
  guardrails: VaultGuardrailConfig;
  contracts: CompiledContractArtifact[];
  auditVerification: AuditVerificationResult | null;
  auditEntries: AuditEntry[];
  busy: boolean;
  onUpdateGuardrails: (patch: Partial<VaultGuardrailConfig>) => Promise<void>;
  onExportAudit: () => Promise<void>;
}

export function GuardrailsSolidityTab({
  guardrails,
  contracts,
  auditVerification,
  auditEntries,
  busy,
  onUpdateGuardrails,
  onExportAudit,
}: Props) {
  const [maxCol, setMaxCol] = useState(guardrails.maxSingleCollateralPct);
  const [minLiq, setMinLiq] = useState(guardrails.minInstantLiquidityPct);
  const [maxDebt, setMaxDebt] = useState(guardrails.maxProjectedBadDebtBps);
  const [selectedContractName, setSelectedContractName] = useState(
    "GuardedERC4626Vault"
  );

  useEffect(() => {
    setMaxCol(guardrails.maxSingleCollateralPct);
    setMinLiq(guardrails.minInstantLiquidityPct);
    setMaxDebt(guardrails.maxProjectedBadDebtBps);
  }, [guardrails]);

  const activeContract =
    contracts.find((c) => c.name === selectedContractName) ?? contracts[0];

  return (
    <div className="stack-md">
      <div className="section-head">
        <div>
          <h2 className="section-title">Guardrails, Solidity Artifacts &amp; Audit Ledger</h2>
          <p className="section-sub">
            Institutional policy thresholds enforced deterministically off-LLM, live{" "}
            <span className="mono">solc</span>-compiled smart contract inspector, and
            tamper-evident SHA-256 hash-chained audit trail.
          </p>
        </div>
        <button className="btn" disabled={busy} onClick={onExportAudit}>
          <Download size={14} />
          Export Audit JSON
        </button>
      </div>

      {/* Guardrail Editor */}
      <div className="panel">
        <div className="panel-header">
          <h3 className="panel-title">
            <Lock size={13} />
            Deterministic Institutional Guardrails
          </h3>
          <span className="pill pill-emerald">Hard Revert on Breach (422)</span>
        </div>
        <div className="panel-body">
          <div className="grid-3">
            <div className="control-group">
              <label className="control-label" htmlFor="guard-max-col">
                <span>Max Single-Collateral Cap (%)</span>
                <span className="mono">{maxCol}%</span>
              </label>
              <input
                id="guard-max-col"
                type="number"
                className="text-input"
                min={5}
                max={90}
                value={maxCol}
                onChange={(e) => setMaxCol(Number(e.target.value))}
              />
            </div>
            <div className="control-group">
              <label className="control-label" htmlFor="guard-min-liq">
                <span>Min Instant Liquidity Floor (%)</span>
                <span className="mono">{minLiq}%</span>
              </label>
              <input
                id="guard-min-liq"
                type="number"
                className="text-input"
                min={0}
                max={60}
                value={minLiq}
                onChange={(e) => setMinLiq(Number(e.target.value))}
              />
            </div>
            <div className="control-group">
              <label className="control-label" htmlFor="guard-max-debt">
                <span>Max Projected Bad Debt (bps)</span>
                <span className="mono">{maxDebt} bps</span>
              </label>
              <input
                id="guard-max-debt"
                type="number"
                className="text-input"
                min={0}
                max={500}
                value={maxDebt}
                onChange={(e) => setMaxDebt(Number(e.target.value))}
              />
            </div>
          </div>
          <div className="row-between" style={{ marginTop: 12 }}>
            <span style={{ fontSize: 12, color: "var(--muted)" }}>
              Applies immediately to custom proposals, synthesis, and stress guardrail audits.
            </span>
            <button
              className="btn btn-primary btn-sm"
              disabled={busy}
              onClick={() =>
                onUpdateGuardrails({
                  maxSingleCollateralPct: maxCol,
                  minInstantLiquidityPct: minLiq,
                  maxProjectedBadDebtBps: maxDebt,
                })
              }
            >
              <Save size={13} />
              Save Guardrails
            </button>
          </div>
        </div>
      </div>

      {/* Solidity Compiler Inspector */}
      <div className="panel">
        <div className="panel-header">
          <div className="row-wrap">
            <h3 className="panel-title">
              <FileCode2 size={13} />
              Compiled Solidity Artifacts (solc)
            </h3>
            {contracts.map((c) => (
              <button
                key={c.name}
                className={`btn btn-sm ${
                  activeContract?.name === c.name ? "btn-primary" : ""
                }`}
                onClick={() => setSelectedContractName(c.name)}
              >
                {c.name}.sol
              </button>
            ))}
          </div>
          {activeContract && (
            <span className="pill pill-emerald mono">
              {activeContract.errors.length} errors · {activeContract.bytecodeSizeBytes} B
            </span>
          )}
        </div>
        {activeContract && (
          <div className="panel-body grid-main-side">
            <div className="stack-sm">
              <div className="row-between">
                <span className="kpi-label">Contract Source ({activeContract.filename})</span>
                <div className="row-wrap" style={{ gap: 8 }}>
                  <span className="mono" style={{ fontSize: 10.5, color: "var(--muted)" }}>
                    {activeContract.compilerVersion}
                  </span>
                  <CopyButton
                    value={activeContract.source}
                    label="Copy Sol"
                    compact
                    ariaLabel="Copy Solidity source code"
                  />
                </div>
              </div>
              <pre className="code-box">{activeContract.source}</pre>
            </div>
            <div className="stack-sm">
              <span className="kpi-label">
                4-Byte Function Selectors ({Object.keys(activeContract.selectors).length})
              </span>
              <div className="table-wrap" style={{ border: "1px solid var(--border)" }}>
                <table className="ledger-table">
                  <thead>
                    <tr>
                      <th>Signature</th>
                      <th className="num-col">Selector</th>
                    </tr>
                  </thead>
                  <tbody>
                    {Object.entries(activeContract.selectors).map(([sig, sel]) => (
                      <tr key={sig}>
                        <td className="mono" style={{ fontSize: 11 }}>
                          {sig}
                        </td>
                        <td className="num-col" style={{ fontSize: 11, color: "var(--cobalt)" }}>
                          {sel}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* AuditChain Ledger */}
      <div className="panel">
        <div className="panel-header">
          <h3 className="panel-title">
            <ShieldCheck size={13} />
            SHA-256 Hash-Chained Audit Ledger
          </h3>
          {auditVerification && (
            <span
              className={`pill ${
                auditVerification.valid ? "pill-emerald" : "pill-crimson"
              } mono`}
            >
              {auditVerification.valid
                ? `INTEGRITY VERIFIED (${auditVerification.count} entries)`
                : `BROKEN AT #${auditVerification.brokenAtIndex}`}
            </span>
          )}
        </div>
        <div className="table-wrap">
          <table className="ledger-table">
            <thead>
              <tr>
                <th>#</th>
                <th>Time</th>
                <th>Actor</th>
                <th>Action</th>
                <th>Outcome</th>
                <th>Summary</th>
                <th className="num-col">Entry Hash</th>
              </tr>
            </thead>
            <tbody>
              {auditEntries.map((entry) => (
                <tr key={entry.id}>
                  <td className="mono">{entry.index}</td>
                  <td className="mono" style={{ fontSize: 11, whiteSpace: "nowrap" }}>
                    {fmtTime(entry.timestamp)}
                  </td>
                  <td style={{ whiteSpace: "nowrap", fontWeight: 500 }}>{entry.actor}</td>
                  <td className="mono" style={{ fontSize: 11 }}>
                    {entry.action}
                  </td>
                  <td>
                    <span
                      className={`pill ${
                        entry.outcome === "blocked" || entry.outcome === "rejected"
                          ? "pill-crimson"
                          : entry.outcome === "approved" || entry.outcome === "allowed"
                            ? "pill-emerald"
                            : "pill-neutral"
                      }`}
                    >
                      {entry.outcome}
                    </span>
                  </td>
                  <td style={{ fontSize: 12, maxWidth: 420 }}>{entry.summary}</td>
                  <td className="num-col" style={{ fontSize: 11, color: "var(--muted)" }}>
                    {shortHex(entry.hash, 8, 6)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
