import { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  Check,
  Copy,
  Download,
  ExternalLink,
  FileCode2,
  Globe,
  Lock,
  Play,
  Search,
  ShieldAlert,
  ShieldCheck,
  Siren,
} from "lucide-react";
import type { AuditEntry, AuditVerificationResult } from "@hackathon/core";
import { sentinelApi } from "../client/api.js";
import { formatTime, formatUsd, shortAddr, shortHex } from "../shared/format.js";
import { SAMPLE_CLEAN_SOLIDITY, SAMPLE_VULNERABLE_SOLIDITY } from "../shared/presets.js";
import type {
  BytecodeInspectionReport,
  ContractsApiPayload,
  EmergencyPlaybook,
  SolidityAnalysisReport,
} from "../shared/types.js";
import type { TraceInspectorPayload } from "./TraceInspectorDrawer.js";

interface PlaybooksVaultTabProps {
  playbooks: EmergencyPlaybook[];
  contracts: ContractsApiPayload | null;
  auditEntries: AuditEntry[];
  auditSummary: AuditVerificationResult;
  busy: boolean;
  onExecutePlaybook: (id: string) => void;
  onExportAudit: () => void;
  onAuditComplete?: () => void;
  onNotify?: (msg: string, kind?: "info" | "success" | "error") => void;
  onInspectTrace?: (payload: TraceInspectorPayload) => void;
  autoAuditNonce?: number;
}

const SAMPLE_MAINNET_ADDRESSES: Array<{ label: string; address: string }> = [
  { label: "WETH", address: "0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2" },
  { label: "USDC Proxy", address: "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48" },
  { label: "USDT", address: "0xdAC17F958D2ee523a2206206994597C13D831ec7" },
];

export function PlaybooksVaultTab({
  playbooks,
  contracts,
  auditEntries,
  auditSummary,
  busy,
  onExecutePlaybook,
  onExportAudit,
  onAuditComplete,
  onNotify,
  onInspectTrace,
  autoAuditNonce = 0,
}: PlaybooksVaultTabProps) {
  const [selectedContractIdx, setSelectedContractIdx] = useState(0);
  const [contractView, setContractView] = useState<"selectors" | "source" | "abi">("selectors");
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Custom Solidity Compiler & Auditor state
  const [customName, setCustomName] = useState("VulnerableVaultDemo");
  const [customSource, setCustomSource] = useState(SAMPLE_VULNERABLE_SOLIDITY);
  const [analyzingSolidity, setAnalyzingSolidity] = useState(false);
  const [solidityReport, setSolidityReport] = useState<SolidityAnalysisReport | null>(null);
  const [solidityError, setSolidityError] = useState<string | null>(null);

  // Live Mainnet Address Inspector state
  const [inspectAddress, setInspectAddress] = useState("0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2");
  const [inspectRpcUrl, setInspectRpcUrl] = useState("");
  const [inspectingAddress, setInspectingAddress] = useState(false);
  const [addressReport, setAddressReport] = useState<BytecodeInspectionReport | null>(null);
  const [addressError, setAddressError] = useState<string | null>(null);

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

  const handleLoadPreset = (kind: "vulnerable" | "clean") => {
    if (kind === "vulnerable") {
      setCustomName("VulnerableVaultDemo");
      setCustomSource(SAMPLE_VULNERABLE_SOLIDITY);
    } else {
      setCustomName("CleanGuardedVault");
      setCustomSource(SAMPLE_CLEAN_SOLIDITY);
    }
    setSolidityError(null);
  };

  const runSolidityAudit = useCallback(async (name: string, source: string) => {
    const trimmedName = name.trim() || "CustomContract";
    if (!source.trim()) {
      setSolidityError("Paste Solidity source code to compile and audit.");
      return;
    }
    setAnalyzingSolidity(true);
    setSolidityError(null);
    try {
      const report = await sentinelApi.analyzeSolidity(trimmedName, source);
      setSolidityReport(report);
      onAuditComplete?.();
      onNotify?.(
        `Audited ${report.contractName}: risk ${report.riskScore}/100 (${report.findings.length} finding(s))`,
        report.riskScore >= 60 ? "error" : report.compileErrors.length > 0 ? "info" : "success"
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Solidity audit failed";
      setSolidityError(msg);
      onNotify?.(msg, "error");
    } finally {
      setAnalyzingSolidity(false);
    }
  }, [onAuditComplete, onNotify]);

  const handleAnalyzeSolidity = () => runSolidityAudit(customName, customSource);

  useEffect(() => {
    if (autoAuditNonce <= 0) return;
    setCustomName("VulnerableVaultDemo");
    setCustomSource(SAMPLE_VULNERABLE_SOLIDITY);
    void runSolidityAudit("VulnerableVaultDemo", SAMPLE_VULNERABLE_SOLIDITY);
  }, [autoAuditNonce, runSolidityAudit]);

  const handleInspectAddress = async () => {
    const addr = inspectAddress.trim();
    if (!/^0x[0-9a-fA-F]{40}$/.test(addr)) {
      setAddressError("Enter a valid 20-byte 0x EVM contract address.");
      return;
    }
    setInspectingAddress(true);
    setAddressError(null);
    try {
      const report = await sentinelApi.analyzeAddress(addr, inspectRpcUrl.trim() || undefined);
      setAddressReport(report);
      onAuditComplete?.();
      onNotify?.(
        report.connected
          ? `Inspected ${shortAddr(report.address)}: ${report.bytecodeSizeBytes.toLocaleString()} bytes (${report.riskFlags.length} flag(s))`
          : `RPC probe offline for ${shortAddr(report.address)}`,
        report.connected ? (report.riskFlags.length > 0 ? "info" : "success") : "error"
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Address inspection failed";
      setAddressError(msg);
      onNotify?.(msg, "error");
    } finally {
      setInspectingAddress(false);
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

              <div className="mono" style={{ fontSize: 11, color: "var(--emerald)", display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
                <span>Whitehat Rescue Scope: {formatUsd(pb.whitehatRescueUsd, true)}</span>
                {pb.onChainPaused !== undefined && (
                  <span className={`badge ${pb.onChainPaused ? "red" : "emerald"}`}>
                    ON-CHAIN PAUSED: {pb.onChainPaused ? "TRUE" : "FALSE"}
                  </span>
                )}
              </div>

              {pb.safeBatchCalls.length > 0 && (
                <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                  <div className="mono" style={{ fontSize: 10.5, color: "var(--muted)", display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                    <span>
                      Safe Batch Tx Hash: {pb.safeBatchTxHash ? shortHex(pb.safeBatchTxHash) : "—"}
                      {pb.evmReceipt ? (
                        <>
                          {" · "}EVM Tx:{" "}
                          <span style={{ color: "var(--steel)" }}>{shortHex(pb.evmReceipt.txHash)}</span>
                          {" "}({Number(pb.evmReceipt.gasUsed).toLocaleString()} gas)
                        </>
                      ) : null}
                    </span>
                    {pb.evmReceipt && onInspectTrace && (
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={() =>
                          onInspectTrace({
                            kind: "receipt",
                            title: `${pb.code} · emergencyPause()`,
                            subtitle: `Safe Batch ${pb.safeBatchTxHash ?? ""}`,
                            receipt: pb.evmReceipt,
                            calldata: pb.safeBatchCalls[0]?.data,
                          })
                        }
                      >
                        <ExternalLink size={11} />
                        Inspect Receipt
                      </button>
                    )}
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
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                        <strong className="mono" style={{ color: "var(--ink)" }}>{call.label}</strong>
                        <div style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                          <span className="mono" style={{ color: "var(--steel)" }}>{call.selector}</span>
                          <button
                            type="button"
                            className="btn btn-sm"
                            style={{ padding: "2px 6px", fontSize: 10 }}
                            onClick={() => copyText(`${pb.id}-${idx}`, call.data)}
                          >
                            {copiedKey === `${pb.id}-${idx}` ? <Check size={10} /> : <Copy size={10} />}
                            {copiedKey === `${pb.id}-${idx}` ? "Copied" : "Copy"}
                          </button>
                        </div>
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

      {/* Custom Solidity Compiler/Auditor & Live Mainnet Address Inspector */}
      <div className="grid-main-side">
        {/* Custom Solidity Compiler & Auditor */}
        <div className="panel" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <div className="panel-header" style={{ marginBottom: 0 }}>
            <div>
              <h3 className="panel-title">
                <FileCode2 size={16} color="var(--amber)" />
                Custom Solidity Compiler &amp; Auditor (`solc`)
              </h3>
              <p className="panel-sub">
                Paste any Solidity contract to compile server-side with `solc`, scan source + compiled opcodes, and synthesize recommended firewall invariants.
              </p>
            </div>
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
              <button
                className="btn btn-sm btn-red"
                type="button"
                onClick={() => handleLoadPreset("vulnerable")}
              >
                Vulnerable Demo
              </button>
              <button
                className="btn btn-sm btn-emerald"
                type="button"
                onClick={() => handleLoadPreset("clean")}
              >
                Clean Demo
              </button>
            </div>
          </div>

          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
            <input
              className="analyzer-input"
              style={{ flex: "1 1 200px" }}
              value={customName}
              onChange={(e) => setCustomName(e.target.value)}
              placeholder="Contract name (e.g. VulnerableVaultDemo)"
              aria-label="Custom Solidity contract name"
            />
            <button
              className="btn btn-amber"
              disabled={analyzingSolidity}
              onClick={handleAnalyzeSolidity}
            >
              <Play size={13} />
              {analyzingSolidity ? "Compiling & Auditing…" : "Compile & Audit"}
            </button>
          </div>

          <textarea
            className="analyzer-textarea"
            value={customSource}
            onChange={(e) => setCustomSource(e.target.value)}
            spellCheck={false}
            placeholder="// SPDX-License-Identifier: MIT&#10;pragma solidity ^0.8.28; ..."
            aria-label="Custom Solidity source code"
          />

          {solidityError && (
            <div className="panel-raised mono" style={{ borderColor: "var(--red)", color: "#ff9a94", fontSize: 11.5 }}>
              {solidityError}
            </div>
          )}

          {solidityReport && (
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              <div
                className="panel-raised"
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  flexWrap: "wrap",
                  gap: 8,
                  borderColor:
                    solidityReport.riskScore >= 60
                      ? "rgba(255,59,48,0.6)"
                      : solidityReport.riskScore >= 25
                      ? "rgba(245,158,11,0.55)"
                      : "rgba(16,185,129,0.55)",
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                  <span
                    className={`badge ${
                      solidityReport.riskScore >= 60
                        ? "red"
                        : solidityReport.riskScore >= 25
                        ? "amber"
                        : "emerald"
                    }`}
                  >
                    RISK: {solidityReport.riskScore} / 100
                  </span>
                  <span className="badge steel">
                    {solidityReport.bytecodeSizeBytes.toLocaleString()}B bytecode
                  </span>
                  <span className="badge">
                    {Object.keys(solidityReport.selectors).length} selector(s)
                  </span>
                  <span className="badge">
                    AI: {solidityReport.aiMode}
                  </span>
                </div>
                <span className="mono" style={{ fontSize: 10.5, color: "var(--muted)" }}>
                  solc {solidityReport.compilerVersion}
                </span>
              </div>

              <div className="panel-raised mono" style={{ fontSize: 11.5, color: "var(--ink)" }}>
                {solidityReport.aiSummary}
              </div>

              {solidityReport.compileErrors.length > 0 && (
                <div className="panel-raised" style={{ borderColor: "var(--red)" }}>
                  <div className="mono" style={{ fontSize: 10.5, color: "#ff736b", marginBottom: 4 }}>
                    COMPILE ERRORS ({solidityReport.compileErrors.length})
                  </div>
                  <pre className="code-box" style={{ maxHeight: 140, whiteSpace: "pre-wrap" }}>
                    {solidityReport.compileErrors.join("\n")}
                  </pre>
                </div>
              )}

              {solidityReport.findings.length === 0 ? (
                <div
                  className="panel-raised mono"
                  style={{ borderColor: "rgba(16,185,129,0.5)", color: "var(--emerald)", fontSize: 11.5, display: "flex", alignItems: "center", gap: 8 }}
                >
                  <ShieldCheck size={15} />
                  0 static or opcode-level vulnerabilities detected.
                </div>
              ) : (
                <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                  {solidityReport.findings.map((f) => (
                    <div
                      key={f.id}
                      className="panel-raised"
                      style={{
                        borderLeft: `3px solid ${
                          f.severity === "critical"
                            ? "var(--red)"
                            : f.severity === "high"
                            ? "var(--amber)"
                            : "var(--steel)"
                        }`,
                        padding: "9px 11px",
                      }}
                    >
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                          <AlertTriangle
                            size={13}
                            color={
                              f.severity === "critical"
                                ? "var(--red)"
                                : f.severity === "high"
                                ? "var(--amber)"
                                : "var(--steel)"
                            }
                          />
                          <strong style={{ fontSize: 12.5 }}>{f.title}</strong>
                        </div>
                        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                          <span
                            className={`badge ${
                              f.severity === "critical"
                                ? "red"
                                : f.severity === "high"
                                ? "amber"
                                : "steel"
                            }`}
                          >
                            {f.severity}
                          </span>
                          <span className="badge">{f.source}</span>
                          {f.line !== undefined && <span className="badge">L{f.line}</span>}
                        </div>
                      </div>
                      <div className="mono" style={{ fontSize: 11, color: "var(--muted)", marginTop: 4 }}>
                        {f.detail}
                      </div>
                      <div className="mono" style={{ fontSize: 10.5, color: "var(--emerald)", marginTop: 3 }}>
                        Fix: {f.recommendation}
                      </div>
                    </div>
                  ))}
                </div>
              )}

              <div className="panel-raised">
                <div className="mono" style={{ fontSize: 10.5, color: "var(--muted)", marginBottom: 4 }}>
                  RECOMMENDED FIREWALL INVARIANTS
                </div>
                <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                  {solidityReport.recommendedInvariants.map((inv, idx) => (
                    <div key={idx} className="mono" style={{ fontSize: 11, color: "var(--steel)" }}>
                      • {inv}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Live Mainnet Address Bytecode Inspector */}
        <div className="panel" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <div className="panel-header" style={{ marginBottom: 0 }}>
            <div>
              <h3 className="panel-title">
                <Globe size={16} color="var(--steel)" />
                Live Address Inspector (`eth_getCode`)
              </h3>
              <p className="panel-sub">
                Fetch deployed bytecode from Ethereum mainnet or a custom RPC and scan for EIP-1967 proxies and dangerous opcodes.
              </p>
            </div>
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            <input
              className="analyzer-input"
              value={inspectAddress}
              onChange={(e) => setInspectAddress(e.target.value)}
              placeholder="0x... (20-byte EVM contract address)"
              aria-label="Live contract address to inspect"
            />
            <input
              className="analyzer-input"
              value={inspectRpcUrl}
              onChange={(e) => setInspectRpcUrl(e.target.value)}
              placeholder="Optional RPC URL (defaults to public mainnet RPC)"
              aria-label="Optional RPC URL"
            />
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
              {SAMPLE_MAINNET_ADDRESSES.map((item) => (
                <button
                  key={item.address}
                  type="button"
                  className="btn btn-sm"
                  onClick={() => {
                    setInspectAddress(item.address);
                    setAddressError(null);
                  }}
                >
                  {item.label}
                </button>
              ))}
            </div>
            <button
              className="btn btn-emerald"
              disabled={inspectingAddress}
              onClick={handleInspectAddress}
            >
              <Search size={13} />
              {inspectingAddress ? "Fetching Bytecode…" : "Inspect Live Bytecode"}
            </button>
          </div>

          {addressError && (
            <div className="panel-raised mono" style={{ borderColor: "var(--red)", color: "#ff9a94", fontSize: 11.5 }}>
              {addressError}
            </div>
          )}

          {addressReport ? (
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              <div className="panel-raised" style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                  <span className={`badge ${addressReport.connected ? "emerald" : "amber"}`}>
                    {addressReport.connected ? "RPC CONNECTED" : "RPC OFFLINE"}
                  </span>
                  <span className="mono" style={{ fontSize: 10.5, color: "var(--muted)" }}>
                    {shortAddr(addressReport.address)}
                  </span>
                </div>
                <div className="mono" style={{ fontSize: 11, color: "var(--muted)", wordBreak: "break-all" }}>
                  RPC: <span style={{ color: "var(--ink)" }}>{addressReport.rpcUrl}</span>
                </div>
                <div className="mono" style={{ fontSize: 11, color: "var(--muted)" }}>
                  Has Code:{" "}
                  <strong style={{ color: addressReport.hasCode ? "var(--emerald)" : "var(--amber)" }}>
                    {addressReport.hasCode ? "YES" : "NO"}
                  </strong>
                  {" · "}Bytecode:{" "}
                  <strong style={{ color: "var(--ink)" }}>
                    {addressReport.bytecodeSizeBytes.toLocaleString()} bytes
                  </strong>
                </div>
                {addressReport.isEip1967ProxyHint && (
                  <span className="badge amber" style={{ alignSelf: "flex-start" }}>
                    EIP-1967 PROXY SLOT DETECTED
                  </span>
                )}
                {addressReport.error && (
                  <div className="mono" style={{ fontSize: 10.5, color: "#ff9a94" }}>
                    {addressReport.error}
                  </div>
                )}
              </div>

              <div className="panel-raised">
                <div className="mono" style={{ fontSize: 10.5, color: "var(--muted)", marginBottom: 6 }}>
                  OPCODES DETECTED
                </div>
                <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                  {(
                    [
                      ["DELEGATECALL", addressReport.opcodesDetected.delegatecall, "red"],
                      ["SELFDESTRUCT", addressReport.opcodesDetected.selfdestruct, "red"],
                      ["ORIGIN", addressReport.opcodesDetected.origin, "amber"],
                      ["CREATE2", addressReport.opcodesDetected.create2, "steel"],
                    ] as const
                  ).map(([label, detected, tone]) => (
                    <span key={label} className={`badge ${detected ? tone : ""}`}>
                      {label}: {detected ? "YES" : "NO"}
                    </span>
                  ))}
                </div>
              </div>

              <div className="panel-raised">
                <div className="mono" style={{ fontSize: 10.5, color: "var(--muted)", marginBottom: 6 }}>
                  RISK FLAGS ({addressReport.riskFlags.length})
                </div>
                {addressReport.riskFlags.length === 0 ? (
                  <div className="mono" style={{ fontSize: 11, color: "var(--emerald)" }}>
                    No high-risk opcode flags triggered.
                  </div>
                ) : (
                  <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                    {addressReport.riskFlags.map((flag, i) => (
                      <div key={i} className="mono" style={{ fontSize: 11, color: "var(--amber)" }}>
                        • {flag}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="panel-raised mono" style={{ fontSize: 11.5, color: "var(--muted)" }}>
              Select a mainnet contract preset or paste any `0x` address to inspect live deployed bytecode via `eth_getCode`.
            </div>
          )}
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
