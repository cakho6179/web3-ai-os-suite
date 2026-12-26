import { useEffect, useState } from "react";
import { Check, Code2, Copy, Cpu, ShieldCheck, X } from "lucide-react";
import { formatUsd, shortAddr } from "../shared/format.js";
import type { EvmExecutionReceipt, ExploitFinding } from "../shared/types.js";

export interface TraceInspectorPayload {
  kind: "finding" | "receipt";
  title: string;
  subtitle?: string;
  finding?: ExploitFinding;
  receipt?: EvmExecutionReceipt;
  calldata?: string;
  revertError?: string | null;
  foundryPoc?: string;
}

interface TraceInspectorDrawerProps {
  payload: TraceInspectorPayload | null;
  onClose: () => void;
  onSynthesize?: (findingId: string) => void;
  busy?: boolean;
}

type DrawerTab = "trace" | "poc" | "evm";

export function TraceInspectorDrawer({
  payload,
  onClose,
  onSynthesize,
  busy = false,
}: TraceInspectorDrawerProps) {
  const [activeTab, setActiveTab] = useState<DrawerTab>("trace");
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  useEffect(() => {
    if (!payload) return;
    setActiveTab(payload.kind === "finding" ? "trace" : "evm");
    setCopiedKey(null);
  }, [payload]);

  useEffect(() => {
    if (!payload) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [payload, onClose]);

  if (!payload) return null;

  const finding = payload.finding;
  const receipt = payload.receipt ?? finding?.evmReceipt;
  const revertText =
    payload.revertError ??
    (receipt?.status === "REVERTED"
      ? `${receipt.decodedError ?? "InvariantViolated"}${
          receipt.decodedErrorArgs?.length ? `(${receipt.decodedErrorArgs.join(", ")})` : ""
        }`
      : finding?.revertError ?? null);
  const pocText = payload.foundryPoc ?? finding?.foundryPoc ?? "";
  const calldataText = payload.calldata ?? receipt?.calldata ?? "";

  const copyValue = async (key: string, text: string) => {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => {
        setCopiedKey((prev) => (prev === key ? null : prev));
      }, 1800);
    } catch {
      // Clipboard optional in sandboxed contexts
    }
  };

  return (
    <div
      className="drawer-backdrop"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <aside
        className="drawer-panel"
        role="dialog"
        aria-modal="true"
        aria-label="EVM Trace and Foundry PoC Inspector"
      >
        <div className="drawer-header">
          <div style={{ minWidth: 0 }}>
            <div className="mono" style={{ fontSize: 10.5, color: "var(--steel)", letterSpacing: "0.06em" }}>
              EVM TRACE &amp; FOUNDRY POC INSPECTOR
            </div>
            <h2 className="display" style={{ margin: "4px 0 0", fontSize: 18, lineHeight: 1.2 }}>
              {payload.title}
            </h2>
            {payload.subtitle && (
              <div className="mono" style={{ fontSize: 11, color: "var(--muted)", marginTop: 3 }}>
                {payload.subtitle}
              </div>
            )}
          </div>
          <button
            type="button"
            className="btn btn-sm"
            onClick={onClose}
            aria-label="Close inspector drawer"
          >
            <X size={14} />
            Close
          </button>
        </div>

        {/* Revert / Outcome Highlight Bar */}
        <div
          className="panel-raised mono"
          style={{
            borderColor:
              receipt?.status === "REVERTED" || revertText
                ? "rgba(16,185,129,0.65)"
                : finding?.outcome === "EXPLOITED"
                ? "rgba(255,59,48,0.65)"
                : "var(--border-strong)",
            background:
              receipt?.status === "REVERTED" || revertText
                ? "rgba(16,185,129,0.08)"
                : finding?.outcome === "EXPLOITED"
                ? "rgba(255,59,48,0.08)"
                : "#0c1016",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            gap: 10,
            flexWrap: "wrap",
            fontSize: 11.5,
          }}
        >
          <div style={{ minWidth: 0, flex: 1 }}>
            {revertText ? (
              <span style={{ color: "var(--emerald)" }}>
                ✔ REVERT ERROR: <strong style={{ wordBreak: "break-all" }}>{revertText}</strong>
              </span>
            ) : finding ? (
              <span style={{ color: finding.outcome === "EXPLOITED" ? "#ff736b" : "var(--amber)" }}>
                {finding.outcome} · Drained {formatUsd(finding.stolenUsd, true)} / Potential{" "}
                {formatUsd(finding.potentialDrainUsd, true)}
              </span>
            ) : (
              <span>
                Status: <strong>{receipt?.status ?? "RECORDED"}</strong>
              </span>
            )}
          </div>
          {revertText && (
            <button
              type="button"
              className="btn btn-sm btn-emerald"
              onClick={() => void copyValue("revert", revertText)}
            >
              {copiedKey === "revert" ? <Check size={11} /> : <Copy size={11} />}
              {copiedKey === "revert" ? "Copied Error" : "Copy Revert"}
            </button>
          )}
        </div>

        {/* Drawer Tabs */}
        <div className="drawer-tabs" role="tablist" aria-label="Inspector sections">
          {finding && (
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "trace"}
              className={`seg-btn ${activeTab === "trace" ? "active-HARD_REVERT" : ""}`}
              onClick={() => setActiveTab("trace")}
            >
              Call Trace ({finding.callTrace.length})
            </button>
          )}
          {pocText && (
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "poc"}
              className={`seg-btn ${activeTab === "poc" ? "active-HARD_REVERT" : ""}`}
              onClick={() => setActiveTab("poc")}
            >
              <Code2 size={11} style={{ verticalAlign: "middle", marginRight: 4 }} />
              Foundry PoC
            </button>
          )}
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "evm"}
            className={`seg-btn ${activeTab === "evm" ? "active-HARD_REVERT" : ""}`}
            onClick={() => setActiveTab("evm")}
          >
            <Cpu size={11} style={{ verticalAlign: "middle", marginRight: 4 }} />
            EVM Receipt &amp; Calldata
          </button>
        </div>

        <div className="drawer-body">
          {activeTab === "trace" && finding && (
            <div className="trace-list">
              {finding.callTrace.map((step) => (
                <div
                  key={step.step}
                  className={`trace-row ${step.status}`}
                  style={{ marginLeft: Math.min(step.depth * 14, 42) }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                    <span className="mono" style={{ fontSize: 11.5 }}>
                      <strong style={{ color: "var(--steel)" }}>#{step.step}</strong>{" "}
                      {step.caller} → <strong>{step.target}</strong>.{step.functionSig}
                    </span>
                    <span className={`badge ${step.status === "REVERT" ? "red" : step.status === "WARN" ? "amber" : "emerald"}`}>
                      {step.status}
                    </span>
                  </div>
                  <div className="mono" style={{ fontSize: 10.5, color: "var(--muted)" }}>
                    selector {step.selector} · {step.gasUsed.toLocaleString()} gas · value {step.valueEth} ETH
                  </div>
                  <div className="mono" style={{ fontSize: 11, color: step.status === "REVERT" ? "#ff8e88" : "var(--ink)" }}>
                    {step.deltaSummary}
                    {step.revertReason ? ` — ${step.revertReason}` : ""}
                  </div>
                </div>
              ))}
            </div>
          )}

          {activeTab === "poc" && pocText && (
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                <span className="mono" style={{ fontSize: 11, color: "var(--muted)" }}>
                  {finding ? `testExploit_${finding.agentId}.t.sol` : "ExploitPoC.t.sol"}
                </span>
                <button
                  type="button"
                  className="btn btn-sm btn-emerald"
                  onClick={() => void copyValue("poc", pocText)}
                >
                  {copiedKey === "poc" ? <Check size={12} /> : <Copy size={12} />}
                  {copiedKey === "poc" ? "Copied PoC" : "Copy Foundry PoC"}
                </button>
              </div>
              <pre className="code-box" style={{ maxHeight: 460 }}>{pocText}</pre>
            </div>
          )}

          {activeTab === "evm" && (
            <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              {receipt ? (
                <>
                  <div className="grid-2" style={{ gap: 8 }}>
                    <div className="panel-raised" style={{ padding: 10 }}>
                      <div className="kpi-label">Execution Status</div>
                      <div
                        className="display"
                        style={{
                          fontSize: 16,
                          color: receipt.status === "REVERTED" ? "var(--emerald)" : "var(--steel)",
                        }}
                      >
                        {receipt.status}
                      </div>
                    </div>
                    <div className="panel-raised" style={{ padding: 10 }}>
                      <div className="kpi-label">Gas Used</div>
                      <div className="display" style={{ fontSize: 16 }}>
                        {Number(receipt.gasUsed).toLocaleString()}
                      </div>
                    </div>
                    <div className="panel-raised" style={{ padding: 10 }}>
                      <div className="kpi-label">Block #</div>
                      <div className="mono" style={{ fontSize: 13, fontWeight: 600 }}>
                        #{receipt.blockNumber.toLocaleString()}
                      </div>
                    </div>
                    <div className="panel-raised" style={{ padding: 10 }}>
                      <div className="kpi-label">Function</div>
                      <div className="mono" style={{ fontSize: 12, color: "var(--steel)" }}>
                        {receipt.functionName}()
                      </div>
                    </div>
                  </div>

                  <div className="panel-raised" style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                      <span className="kpi-label">Transaction Hash</span>
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={() => void copyValue("tx", receipt.txHash)}
                      >
                        {copiedKey === "tx" ? <Check size={11} /> : <Copy size={11} />}
                        {copiedKey === "tx" ? "Copied" : "Copy Tx"}
                      </button>
                    </div>
                    <div className="mono" style={{ fontSize: 11, wordBreak: "break-all", color: "var(--steel)" }}>
                      {receipt.txHash}
                    </div>
                    <div className="mono" style={{ fontSize: 10.5, color: "var(--muted)" }}>
                      caller {shortAddr(receipt.caller)} → {receipt.contractName} ({shortAddr(receipt.contractAddress)}) · selector {receipt.selector}
                    </div>
                  </div>

                  <div className="panel-raised" style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                      <span className="kpi-label">Decoded Events ({receipt.events.length})</span>
                    </div>
                    {receipt.events.length === 0 ? (
                      <div className="mono" style={{ fontSize: 11, color: "var(--muted)" }}>
                        No events emitted (state rolled back or pure read).
                      </div>
                    ) : (
                      <pre className="code-box" style={{ maxHeight: 160, whiteSpace: "pre-wrap" }}>
                        {JSON.stringify(receipt.events, null, 2)}
                      </pre>
                    )}
                  </div>
                </>
              ) : (
                <div className="panel-raised mono" style={{ fontSize: 11.5, color: "var(--muted)" }}>
                  No live EVM receipt attached to this record.
                </div>
              )}

              {calldataText && (
                <div className="panel-raised" style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                    <span className="kpi-label">Encoded ABI Calldata</span>
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => void copyValue("calldata", calldataText)}
                    >
                      {copiedKey === "calldata" ? <Check size={11} /> : <Copy size={11} />}
                      {copiedKey === "calldata" ? "Copied Calldata" : "Copy Calldata"}
                    </button>
                  </div>
                  <pre className="code-box" style={{ maxHeight: 170, whiteSpace: "pre-wrap", wordBreak: "break-all" }}>
                    {calldataText}
                  </pre>
                </div>
              )}

              {receipt && (
                <div style={{ display: "flex", justifyContent: "flex-end" }}>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => void copyValue("json", JSON.stringify(receipt, null, 2))}
                  >
                    {copiedKey === "json" ? <Check size={11} /> : <Copy size={11} />}
                    {copiedKey === "json" ? "Copied JSON" : "Copy Full Receipt JSON"}
                  </button>
                </div>
              )}
            </div>
          )}
        </div>

        <div className="drawer-footer">
          {finding && onSynthesize && (
            <button
              type="button"
              className="btn btn-emerald"
              disabled={busy}
              onClick={() => {
                onClose();
                onSynthesize(finding.id);
              }}
            >
              <ShieldCheck size={14} />
              Synthesize HARD_REVERT Guard
            </button>
          )}
          <button type="button" className="btn" onClick={onClose}>
            Done
          </button>
        </div>
      </aside>
    </div>
  );
}
