import { useEffect, useState } from "react";
import { AlertOctagon, Check, CheckCircle2, Copy, Cpu, X } from "lucide-react";
import type { EvmExecutionReceipt } from "@hackathon/web3-core";
import { shortAddr } from "../client/format.js";
import { formatGas, formatUnixTimestamp, summarizeReceiptOutcome } from "../client/telemetry.js";

interface EvmReceiptDrawerProps {
  receipt: EvmExecutionReceipt | null;
  onClose: () => void;
}

function CopyButton({ value, label }: { value: string; label: string }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      setCopied(false);
    }
  };

  return (
    <button
      type="button"
      className={`copy-btn ${copied ? "copied" : ""}`}
      onClick={() => void handleCopy()}
      aria-label={`Copy ${label}`}
    >
      {copied ? <Check size={11} aria-hidden="true" /> : <Copy size={11} aria-hidden="true" />}
      {copied ? "Copied" : "Copy"}
    </button>
  );
}

export function EvmReceiptDrawer({ receipt, onClose }: EvmReceiptDrawerProps) {
  useEffect(() => {
    if (!receipt) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [receipt, onClose]);

  if (!receipt) return null;

  const isReverted = receipt.status === "REVERTED";
  const safeReturnData =
    receipt.returnData !== undefined
      ? typeof receipt.returnData === "string"
        ? receipt.returnData
        : JSON.stringify(receipt.returnData, null, 2)
      : null;

  return (
    <div
      className="drawer-backdrop"
      role="presentation"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <aside
        className="evm-drawer"
        role="dialog"
        aria-modal="true"
        aria-label={`EVM Receipt Inspector for ${receipt.contractName}.${receipt.functionName}`}
      >
        <div className="drawer-header">
          <div>
            <div className="row" style={{ gap: 6 }}>
              <Cpu size={14} color="var(--amber)" aria-hidden="true" />
              <span className="mono" style={{ fontSize: "0.7rem", color: "var(--muted)" }}>
                EVM TRANSACTION INSPECTOR
              </span>
            </div>
            <h2 className="drawer-title">
              {receipt.contractName}.{receipt.functionName}()
            </h2>
          </div>
          <button
            type="button"
            className="icon-btn"
            onClick={onClose}
            aria-label="Close transaction inspector"
          >
            <X size={16} />
          </button>
        </div>

        <div className={`drawer-status-banner ${isReverted ? "reverted" : "success"}`}>
          <div className="row" style={{ gap: 8 }}>
            {isReverted ? (
              <AlertOctagon size={18} aria-hidden="true" />
            ) : (
              <CheckCircle2 size={18} aria-hidden="true" />
            )}
            <div>
              <div className="mono" style={{ fontWeight: 700, fontSize: "0.8rem" }}>
                {summarizeReceiptOutcome(receipt.status, receipt.decodedError)}
              </div>
              {isReverted && receipt.decodedErrorArgs && receipt.decodedErrorArgs.length > 0 && (
                <div className="mono" style={{ fontSize: "0.69rem", opacity: 0.9, marginTop: 2 }}>
                  Args: {receipt.decodedErrorArgs.join(", ")}
                </div>
              )}
              {!isReverted && (
                <div className="mono" style={{ fontSize: "0.69rem", opacity: 0.85, marginTop: 2 }}>
                  {receipt.staticCall
                    ? "Executed via read-only staticcall on Cancun VM"
                    : "State committed to EthereumJS Cancun VM"}
                </div>
              )}
            </div>
          </div>
          <span className={`badge ${isReverted ? "badge-crimson" : "badge-emerald"}`}>
            {receipt.staticCall ? "STATICCALL" : "STATE TX"}
          </span>
        </div>

        <div className="drawer-body">
          <div className="drawer-kv-grid">
            <div className="drawer-kv">
              <span className="drawer-kv-label">Block #</span>
              <span className="drawer-kv-val val-cyan">#{receipt.blockNumber.toLocaleString()}</span>
            </div>
            <div className="drawer-kv">
              <span className="drawer-kv-label">Gas Used</span>
              <span className="drawer-kv-val">{formatGas(receipt.gasUsed)}</span>
            </div>
            <div className="drawer-kv">
              <span className="drawer-kv-label">4-Byte Selector</span>
              <span className="drawer-kv-val val-amber">{receipt.selector}</span>
            </div>
            <div className="drawer-kv">
              <span className="drawer-kv-label">Block Time</span>
              <span className="drawer-kv-val" style={{ fontSize: "0.7rem" }}>
                {formatUnixTimestamp(receipt.blockTimestamp)}
              </span>
            </div>
          </div>

          <div className="drawer-section">
            <div className="drawer-section-head">
              <span className="drawer-section-title">Transaction Hash</span>
              <CopyButton value={receipt.txHash} label="transaction hash" />
            </div>
            <pre className="code-box code-wrap" style={{ fontSize: "0.69rem" }}>
              {receipt.txHash}
            </pre>
          </div>

          <div className="drawer-section">
            <div className="drawer-section-head">
              <span className="drawer-section-title">Addresses</span>
            </div>
            <div className="drawer-addr-list">
              <div className="drawer-addr-row">
                <span className="muted mono">Contract</span>
                <div className="row" style={{ gap: 6 }}>
                  <span className="mono" title={receipt.contractAddress}>
                    {shortAddr(receipt.contractAddress)}
                  </span>
                  <CopyButton value={receipt.contractAddress} label="contract address" />
                </div>
              </div>
              <div className="drawer-addr-row">
                <span className="muted mono">Caller</span>
                <div className="row" style={{ gap: 6 }}>
                  <span className="mono" title={receipt.caller}>
                    {shortAddr(receipt.caller)}
                  </span>
                  <CopyButton value={receipt.caller} label="caller address" />
                </div>
              </div>
            </div>
          </div>

          <div className="drawer-section">
            <div className="drawer-section-head">
              <span className="drawer-section-title">
                ABI-Encoded Calldata ({Math.max(0, (receipt.calldata.length - 2) / 2)} bytes)
              </span>
              <CopyButton value={receipt.calldata} label="calldata" />
            </div>
            <pre className="code-box code-wrap" style={{ maxHeight: 160, fontSize: "0.67rem" }}>
              {receipt.calldata}
            </pre>
          </div>

          {safeReturnData !== null && (
            <div className="drawer-section">
              <div className="drawer-section-head">
                <span className="drawer-section-title">Return Data</span>
                <CopyButton value={safeReturnData} label="return data" />
              </div>
              <pre className="code-box code-wrap" style={{ maxHeight: 120, fontSize: "0.68rem" }}>
                {safeReturnData}
              </pre>
            </div>
          )}

          <div className="drawer-section">
            <div className="drawer-section-head">
              <span className="drawer-section-title">
                Decoded Solidity Events ({receipt.events.length})
              </span>
            </div>
            {receipt.events.length === 0 ? (
              <div className="panel-raised mono muted" style={{ fontSize: "0.7rem" }}>
                {isReverted
                  ? "No events emitted — EVM reverted state cleanly."
                  : "No events emitted for this call."}
              </div>
            ) : (
              <div className="stack" style={{ gap: 8 }}>
                {receipt.events.map((ev, idx) => (
                  <div key={`${ev.eventName}-${idx}`} className="drawer-event-card">
                    <div className="row between" style={{ marginBottom: 5 }}>
                      <strong className="mono" style={{ fontSize: "0.73rem", color: "var(--cyan)" }}>
                        {ev.eventName}
                      </strong>
                      <CopyButton value={JSON.stringify(ev.args, null, 2)} label={`${ev.eventName} args`} />
                    </div>
                    <pre className="code-box code-wrap" style={{ fontSize: "0.65rem", maxHeight: 120 }}>
                      {JSON.stringify(ev.args, null, 2)}
                    </pre>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </aside>
    </div>
  );
}
