import { useState } from "react";
import { Check, Copy, Download, FileCode2, ShieldCheck } from "lucide-react";
import type { AuditEntry, AuditVerificationResult } from "@hackathon/core";
import type { ContractsBundleResponse } from "../shared/types.js";
import { decisionBadgeClass, formatTime, shortHex } from "../client/format.js";

interface VaultTabProps {
  contractsBundle: ContractsBundleResponse | null;
  auditEntries: AuditEntry[];
  auditVerification: AuditVerificationResult;
  onVerifyAudit: () => Promise<void>;
  onExportAudit: () => Promise<void>;
}

export function VaultTab({
  contractsBundle,
  auditEntries,
  auditVerification,
  onVerifyAudit,
  onExportAudit,
}: VaultTabProps) {
  const contracts = contractsBundle?.contracts ?? [];
  const [selectedContractName, setSelectedContractName] = useState<string>(
    contracts[0]?.name ?? "ERC7579PolicyGuard"
  );
  const [codeView, setCodeView] = useState<"source" | "abi" | "selectors">("source");
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const selected =
    contracts.find((c) => c.name === selectedContractName) ?? contracts[0];

  const handleCopyArtifact = async (key: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 1500);
    } catch {
      setCopiedKey(null);
    }
  };

  return (
    <div className="panel-grid">
      <div className="panel">
        <div className="panel-header">
          <div>
            <h2 className="panel-title">
              <FileCode2 size={16} color="var(--cyan)" /> Solidity 0.8.28 Contract Artifacts
            </h2>
            <p className="panel-subtitle">
              Real in-process `solc` compilation ({contractsBundle?.compilerVersion ?? "loading…"}) — zero compiler errors.
            </p>
          </div>
          <div className="row">
            {contracts.map((c) => (
              <button
                key={c.name}
                className={`btn btn-sm ${c.name === selected?.name ? "btn-cyan" : ""}`}
                onClick={() => setSelectedContractName(c.name)}
              >
                {c.name}
              </button>
            ))}
          </div>
        </div>

        {selected ? (
          <div className="stack">
            <div className="row between">
              <div className="row">
                <span className="badge badge-emerald">
                  {selected.errors.length} errors
                </span>
                <span className="badge badge-muted">
                  {selected.warnings.length} warnings
                </span>
                <span className="badge badge-cyan">
                  {selected.bytecodeSizeBytes.toLocaleString()} bytes
                </span>
                <span className="badge badge-muted">
                  {Object.keys(selected.selectors).length} selectors
                </span>
              </div>
              <div className="row">
                <button
                  className={`btn btn-sm ${codeView === "source" ? "btn-cyan" : ""}`}
                  onClick={() => setCodeView("source")}
                >
                  .sol Source
                </button>
                <button
                  className={`btn btn-sm ${codeView === "selectors" ? "btn-cyan" : ""}`}
                  onClick={() => setCodeView("selectors")}
                >
                  4-Byte Selectors
                </button>
                <button
                  type="button"
                  className={`btn btn-sm ${codeView === "abi" ? "btn-cyan" : ""}`}
                  onClick={() => setCodeView("abi")}
                >
                  ABI JSON
                </button>
                {codeView !== "selectors" && (
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() =>
                      void handleCopyArtifact(
                        `${selected.name}-${codeView}`,
                        codeView === "source"
                          ? selected.source
                          : JSON.stringify(selected.abi, null, 2)
                      )
                    }
                  >
                    {copiedKey === `${selected.name}-${codeView}` ? (
                      <>
                        <Check size={12} aria-hidden="true" /> Copied
                      </>
                    ) : (
                      <>
                        <Copy size={12} aria-hidden="true" /> Copy {codeView === "source" ? ".sol" : "ABI"}
                      </>
                    )}
                  </button>
                )}
              </div>
            </div>

            {codeView === "source" && <pre className="code-box">{selected.source}</pre>}
            {codeView === "abi" && (
              <pre className="code-box">{JSON.stringify(selected.abi, null, 2)}</pre>
            )}
            {codeView === "selectors" && (
              <div className="table-wrap">
                <table className="ledger-table">
                  <thead>
                    <tr>
                      <th>Function Signature</th>
                      <th>4-Byte Selector</th>
                    </tr>
                  </thead>
                  <tbody>
                    {Object.entries(selected.selectors).map(([sig, sel]) => (
                      <tr key={sig}>
                        <td className="mono">{sig}</td>
                        <td className="mono" style={{ color: "var(--cyan)", fontWeight: 700 }}>
                          {sel}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        ) : (
          <div className="muted mono" style={{ fontSize: "0.78rem" }}>
            Loading compiled Solidity artifacts from `/api/contracts`…
          </div>
        )}
      </div>

      <div className="panel">
        <div className="panel-header">
          <div>
            <h2 className="panel-title">
              <ShieldCheck size={16} color="var(--emerald)" /> SHA-256 Hash-Chained Audit Ledger
            </h2>
            <p className="panel-subtitle">
              Tamper-evident AuditChain spanning every workflow run, kill-switch event, policy update, and EIP-712 approval.
            </p>
          </div>
          <div className="row">
            <span className={`badge ${auditVerification.valid ? "badge-emerald" : "badge-crimson"}`}>
              {auditVerification.valid
                ? `CHAIN VALID (${auditVerification.count})`
                : `BROKEN @ ${auditVerification.brokenAtIndex ?? "?"}`}
            </span>
            <button className="btn btn-emerald btn-sm" onClick={onVerifyAudit}>
              <ShieldCheck size={13} /> Verify Integrity
            </button>
            <button className="btn btn-cyan btn-sm" onClick={onExportAudit}>
              <Download size={13} /> Export JSON
            </button>
          </div>
        </div>

        <div className="table-wrap">
          <table className="ledger-table">
            <thead>
              <tr>
                <th>#</th>
                <th>Timestamp</th>
                <th>Actor / Action</th>
                <th>Outcome</th>
                <th>Summary</th>
                <th>Hash</th>
              </tr>
            </thead>
            <tbody>
              {auditEntries.map((entry) => (
                <tr key={entry.id}>
                  <td className="mono muted">{entry.index}</td>
                  <td className="mono muted" style={{ fontSize: "0.68rem", whiteSpace: "nowrap" }}>
                    {formatTime(entry.timestamp)}
                  </td>
                  <td className="mono" style={{ fontSize: "0.71rem" }}>
                    <div>{entry.action}</div>
                    <div className="muted" style={{ fontSize: "0.66rem" }}>{entry.actor}</div>
                  </td>
                  <td>
                    <span className={`badge ${decisionBadgeClass(entry.outcome)}`}>
                      {entry.outcome}
                    </span>
                  </td>
                  <td style={{ maxWidth: 420, fontSize: "0.74rem" }}>{entry.summary}</td>
                  <td className="mono muted" style={{ fontSize: "0.68rem" }}>
                    {shortHex(entry.hash)}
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
