import { useState } from "react";
import { Check, Copy, Download, FileCode2, Lock, ShieldAlert, Siren } from "lucide-react";
import type { AuditEntry, AuditVerificationResult } from "@hackathon/core";
import { formatTime, formatUsd, shortHex } from "../shared/format.js";
import type { ContractsApiPayload, EmergencyPlaybook } from "../shared/types.js";

interface PlaybooksVaultTabProps {
  playbooks: EmergencyPlaybook[];
  contracts: ContractsApiPayload | null;
  auditEntries: AuditEntry[];
  auditSummary: AuditVerificationResult;
  busy: boolean;
  onExecutePlaybook: (id: string) => void;
  onExportAudit: () => void;
}

export function PlaybooksVaultTab({
  playbooks,
  contracts,
  auditEntries,
  auditSummary,
  busy,
  onExecutePlaybook,
  onExportAudit,
}: PlaybooksVaultTabProps) {
  const [selectedContractIdx, setSelectedContractIdx] = useState(0);
  const [contractView, setContractView] = useState<"selectors" | "source" | "abi">("selectors");
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const selectedContract = contracts?.contracts[selectedContractIdx] ?? null;

  const copyText = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      // Optional clipboard
    }
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      {/* Emergency Safe Playbooks */}
      <div className="panel">
        <div className="panel-header">
          <div>
            <h3 className="panel-title">
              <Siren size={16} color="var(--red)" />
              Emergency Safe Mitigation Playbooks
            </h3>
            <p className="panel-sub">
              Generate real ABI-encoded Safe MultiSend calldata (`emergencyPause`, crisis threshold lock, whitehat rescue simulation). Duplicate execution for identical state returns HTTP 409.
            </p>
          </div>
          <span className="badge amber">{playbooks.length} PLAYBOOKS</span>
        </div>

        <div className="grid-2">
          {playbooks.map((pb) => (
            <div
              key={pb.id}
              className="panel-raised"
              style={{
                display: "flex",
                flexDirection: "column",
                gap: 10,
                borderColor: pb.status === "EXECUTED" ? "rgba(16,185,129,0.55)" : "var(--border)",
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 8 }}>
                <div>
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <span className="mono" style={{ fontSize: 11, color: "var(--steel)" }}>
                      {pb.code}
                    </span>
                    <span className={`badge ${pb.status === "EXECUTED" ? "emerald" : pb.severity === "critical" ? "red" : "amber"}`}>
                      {pb.status}
                    </span>
                  </div>
                  <h4 className="display" style={{ margin: "4px 0 2px", fontSize: 16 }}>
                    {pb.name}
                  </h4>
                  <div className="mono" style={{ fontSize: 10.5, color: "var(--muted)" }}>
                    Trigger: {pb.triggerCondition}
                  </div>
                </div>
                <button
                  className={`btn btn-sm ${pb.status === "EXECUTED" ? "btn-emerald" : "btn-red"}`}
                  disabled={busy}
                  onClick={() => onExecutePlaybook(pb.id)}
                >
                  <ShieldAlert size={13} />
                  {pb.status === "EXECUTED" ? "Re-Execute" : "Execute Safe Batch"}
                </button>
              </div>

              <div className="mono" style={{ fontSize: 11, color: "var(--emerald)" }}>
                Whitehat Rescue Scope: {formatUsd(pb.whitehatRescueUsd, true)}
              </div>

              {pb.safeBatchCalls.length > 0 && (
                <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                  <div className="mono" style={{ fontSize: 10.5, color: "var(--muted)" }}>
                    Safe Batch Tx Hash: {pb.safeBatchTxHash ? shortHex(pb.safeBatchTxHash) : "—"}
                  </div>
                  {pb.safeBatchCalls.map((call, idx) => (
                    <div
                      key={`${pb.id}-${idx}`}
                      style={{
                        background: "#0a0c0f",
                        border: "1px solid var(--border)",
                        padding: "7px 9px",
                        fontSize: 11,
                      }}
                    >
                      <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
                        <strong className="mono" style={{ color: "var(--ink)" }}>{call.label}</strong>
                        <span className="mono" style={{ color: "var(--steel)" }}>{call.selector}</span>
                      </div>
                      <div className="mono" style={{ color: "var(--muted)", fontSize: 10, wordBreak: "break-all", marginTop: 2 }}>
                        {call.data.slice(0, 86)}…
                      </div>
                    </div>
                  ))}
                  {pb.rescueSimulationSummary && (
                    <div className="mono" style={{ fontSize: 10.5, color: "var(--emerald)" }}>
                      ✔ {pb.rescueSimulationSummary}
                    </div>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* Solidity Vault Inspector */}
      <div className="panel">
        <div className="panel-header">
          <div>
            <h3 className="panel-title">
              <FileCode2 size={16} color="var(--steel)" />
              Real `solc` Compiled Contract Vault
            </h3>
            <p className="panel-sub">
              Server-side compiled Solidity 0.8.28 artifacts with exact ABI, bytecode size, and 4-byte function selectors.
              {contracts ? ` Compiler: ${contracts.compilerVersion}` : ""}
            </p>
          </div>
          <div style={{ display: "flex", gap: 8 }}>
            {contracts?.contracts.map((ct, idx) => (
              <button
                key={ct.name}
                className={`btn btn-sm ${selectedContractIdx === idx ? "btn-emerald" : ""}`}
                onClick={() => setSelectedContractIdx(idx)}
              >
                {ct.name}
              </button>
            ))}
          </div>
        </div>

        {selectedContract ? (
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
              <div className="mono" style={{ fontSize: 11, color: "var(--muted)" }}>
                Bytecode: <strong style={{ color: "var(--ink)" }}>{selectedContract.bytecodeSizeBytes.toLocaleString()} bytes</strong>
                {" · "}Errors: <strong style={{ color: selectedContract.errors.length === 0 ? "var(--emerald)" : "var(--red)" }}>{selectedContract.errors.length}</strong>
                {" · "}Selectors: <strong style={{ color: "var(--steel)" }}>{Object.keys(selectedContract.selectors).length}</strong>
              </div>
              <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                <div className="seg-group">
                  <button
                    className={`seg-btn ${contractView === "selectors" ? "active-HARD_REVERT" : ""}`}
                    onClick={() => setContractView("selectors")}
                  >
                    Selectors
                  </button>
                  <button
                    className={`seg-btn ${contractView === "source" ? "active-HARD_REVERT" : ""}`}
                    onClick={() => setContractView("source")}
                  >
                    Solidity Source
                  </button>
                  <button
                    className={`seg-btn ${contractView === "abi" ? "active-HARD_REVERT" : ""}`}
                    onClick={() => setContractView("abi")}
                  >
                    ABI JSON
                  </button>
                </div>
                <button
                  className="btn btn-sm"
                  onClick={() =>
                    copyText(
                      "contract",
                      contractView === "source"
                        ? selectedContract.source
                        : JSON.stringify(
                            contractView === "abi" ? selectedContract.abi : selectedContract.selectors,
                            null,
                            2
                          )
                    )
                  }
                >
                  {copiedKey === "contract" ? <Check size={12} /> : <Copy size={12} />}
                  Copy
                </button>
              </div>
            </div>

            {contractView === "selectors" && (
              <div className="grid-3">
                {Object.entries(selectedContract.selectors).map(([sig, sel]) => (
                  <div
                    key={sig}
                    className="panel-raised mono"
                    style={{ fontSize: 11, padding: "8px 10px" }}
                  >
                    <div style={{ color: "var(--steel)", fontWeight: 700 }}>{sel}</div>
                    <div style={{ color: "var(--ink)", wordBreak: "break-word", marginTop: 2 }}>{sig}</div>
                  </div>
                ))}
              </div>
            )}

            {contractView === "source" && (
              <pre className="code-box">{selectedContract.source}</pre>
            )}

            {contractView === "abi" && (
              <pre className="code-box">{JSON.stringify(selectedContract.abi, null, 2)}</pre>
            )}
          </div>
        ) : (
          <div className="panel-raised mono" style={{ fontSize: 12, color: "var(--muted)" }}>
            Loading compiled contract artifacts…
          </div>
        )}
      </div>

      {/* SHA-256 Hash-Chained Audit Ledger */}
      <div className="panel">
        <div className="panel-header">
          <div>
            <h3 className="panel-title">
              <Lock size={16} color={auditSummary.valid ? "var(--emerald)" : "var(--red)"} />
              SHA-256 Hash-Chained Audit Ledger
            </h3>
            <p className="panel-sub">
              Every shock injection, Red-Team run, invariant synthesis, upgrade gate signature, and Safe playbook execution is cryptographically linked.
            </p>
          </div>
          <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
            <span className={`badge ${auditSummary.valid ? "emerald" : "red"}`}>
              {auditSummary.valid ? "INTEGRITY VERIFIED" : "CHAIN TAMPERED"} · {auditSummary.count} ENTRIES
            </span>
            <button className="btn btn-sm" onClick={onExportAudit}>
              <Download size={12} />
              Export JSON
            </button>
          </div>
        </div>

        <div style={{ overflowX: "auto", maxHeight: 320, overflowY: "auto" }}>
          <table className="war-table">
            <thead>
              <tr>
                <th>#</th>
                <th>Time</th>
                <th>Action</th>
                <th>Target</th>
                <th>Summary</th>
                <th>SHA-256 Hash</th>
              </tr>
            </thead>
            <tbody>
              {[...auditEntries].reverse().map((entry) => (
                <tr key={entry.id}>
                  <td className="mono">{entry.index}</td>
                  <td className="mono" style={{ whiteSpace: "nowrap", fontSize: 11, color: "var(--muted)" }}>
                    {formatTime(entry.timestamp)}
                  </td>
                  <td className="mono" style={{ fontSize: 11, color: "var(--steel)" }}>
                    {entry.action}
                  </td>
                  <td className="mono" style={{ fontSize: 11 }}>{entry.target}</td>
                  <td style={{ fontSize: 11.5 }}>{entry.summary}</td>
                  <td className="mono" style={{ fontSize: 10.5, color: "var(--emerald)" }}>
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
