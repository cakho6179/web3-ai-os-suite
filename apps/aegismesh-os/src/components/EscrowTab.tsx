import { useEffect, useState } from "react";
import { ArrowRight, Check, Copy, ExternalLink, Lock, ReceiptText, Zap } from "lucide-react";
import type { AgentCard8004, EvmExecutionReceipt, X402EscrowRecord } from "@hackathon/web3-core";
import type { ClientX402HandshakeResult } from "../client/api.js";
import {
  decisionBadgeClass,
  decodeX402HeaderClient,
  formatMicroUsdc,
  formatTime,
  formatUsdc,
  shortAddr,
  shortHex,
} from "../client/format.js";

interface EscrowTabProps {
  escrows: X402EscrowRecord[];
  agents: AgentCard8004[];
  busy: boolean;
  lastHandshake: ClientX402HandshakeResult | null;
  onX402Handshake: (agentId: string) => Promise<ClientX402HandshakeResult | null>;
  onInspectReceipt: (receipt: EvmExecutionReceipt) => void;
}

const SPLIT_COLORS = ["#00d4ff", "#10b981", "#f5a623", "#60a5fa"];

function CopyMini({ value, label }: { value: string; label: string }) {
  const [copied, setCopied] = useState(false);
  const handle = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1400);
    } catch {
      setCopied(false);
    }
  };
  return (
    <button
      type="button"
      className={`copy-btn ${copied ? "copied" : ""}`}
      onClick={() => void handle()}
      aria-label={`Copy ${label}`}
    >
      {copied ? <Check size={10} aria-hidden="true" /> : <Copy size={10} aria-hidden="true" />}
      {copied ? "Copied" : "Copy"}
    </button>
  );
}

export function EscrowTab({
  escrows,
  agents,
  busy,
  lastHandshake,
  onX402Handshake,
  onInspectReceipt,
}: EscrowTabProps) {
  const [selectedId, setSelectedId] = useState<string>(escrows[0]?.escrowId ?? "");
  const [handshakeAgentId, setHandshakeAgentId] = useState<string>(agents[0]?.id ?? "agent-alpha");
  const [handshake, setHandshake] = useState<ClientX402HandshakeResult | null>(lastHandshake);

  useEffect(() => {
    if (lastHandshake) {
      setHandshake(lastHandshake);
      setSelectedId(lastHandshake.escrow.escrowId);
    }
  }, [lastHandshake]);

  useEffect(() => {
    if (escrows.length > 0 && !escrows.some((e) => e.escrowId === selectedId)) {
      setSelectedId(escrows[0]!.escrowId);
    }
  }, [escrows, selectedId]);

  const selected = escrows.find((e) => e.escrowId === selectedId) ?? escrows[0];
  const decodedHeader = selected ? decodeX402HeaderClient(selected.headerEncoded) : null;
  const allocatedMicro = selected
    ? selected.splits.reduce((acc, s) => acc + s.amountMicroUsdc, 0)
    : 0;

  const handleHandshake = async () => {
    const res = await onX402Handshake(handshakeAgentId);
    if (res) {
      setHandshake(res);
      setSelectedId(res.escrow.escrowId);
    }
  };

  return (
    <div className="panel-grid">
      <div className="panel">
        <div className="panel-header">
          <div>
            <h2 className="panel-title">
              <Lock size={16} color="var(--cyan)" /> x402 Conditional Escrow Ledger
            </h2>
            <p className="panel-subtitle">
              Click any escrow order to inspect its base64url HTTP X-PAYMENT header, verifier proof hash, and exact integer micro-USDC split conservation.
            </p>
          </div>
          <span className="badge badge-cyan">{escrows.length} orders</span>
        </div>

        <div className="handshake-panel">
          <div className="row between">
            <div>
              <div className="mono" style={{ fontSize: "0.74rem", fontWeight: 700, color: "var(--amber)" }}>
                LIVE HTTP 402 <ArrowRight size={11} style={{ verticalAlign: "middle" }} /> 200 HANDSHAKE
              </div>
              <div className="muted" style={{ fontSize: "0.72rem", marginTop: 2 }}>
                Requests GET /api/x402/resource/:agentId (402 + X-PAYMENT-REQUIRED), signs X-PAYMENT, then settles on X402ConditionalEscrow.
              </div>
            </div>
            <div className="row">
              <select
                className="select"
                style={{ width: "auto", minWidth: 190 }}
                value={handshakeAgentId}
                onChange={(e) => setHandshakeAgentId(e.target.value)}
              >
                {agents.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name} ({formatMicroUsdc(a.rateMicroUsdc)})
                  </option>
                ))}
              </select>
              <button
                type="button"
                className="btn btn-amber"
                disabled={busy || agents.length === 0}
                onClick={handleHandshake}
              >
                <Zap size={13} /> Test Live HTTP 402 → 200 Handshake
              </button>
            </div>
          </div>

          {handshake && (
            <div className="handshake-grid">
              <div className="handshake-step step-402 stack" style={{ gap: 6 }}>
                <div className="row between">
                  <span className="badge badge-amber">HTTP {handshake.challengeStatus} Payment Required</span>
                  <span className="mono muted" style={{ fontSize: "0.66rem" }}>
                    {formatMicroUsdc(handshake.invoice.amountMicroUsdc)}
                  </span>
                </div>
                <div className="mono muted" style={{ fontSize: "0.65rem" }}>
                  escrowId: <strong style={{ color: "var(--ink)" }}>{handshake.invoice.escrowId}</strong> ·{" "}
                  contract {shortAddr(handshake.invoice.escrowContract)}
                </div>
                <div className="field">
                  <div className="row between">
                    <label>X-PAYMENT-REQUIRED Header</label>
                    <CopyMini value={handshake.challengeHeader} label="X-PAYMENT-REQUIRED header" />
                  </div>
                  <pre className="code-box code-wrap" style={{ maxHeight: 74, fontSize: "0.65rem" }}>
                    {handshake.challengeHeader}
                  </pre>
                </div>
              </div>

              <div className="handshake-step step-200 stack" style={{ gap: 6 }}>
                <div className="row between">
                  <span className="badge badge-emerald">HTTP {handshake.settlementStatus} OK · Settled</span>
                  <span className="mono muted" style={{ fontSize: "0.66rem" }}>
                    {handshake.evmReceipts.length} EVM tx(s)
                  </span>
                </div>
                <div className="field">
                  <div className="row between">
                    <label>X-PAYMENT-RESPONSE Header</label>
                    <CopyMini value={handshake.settlementHeader} label="X-PAYMENT-RESPONSE header" />
                  </div>
                  <pre className="code-box code-wrap" style={{ maxHeight: 62, fontSize: "0.65rem" }}>
                    {handshake.settlementHeader}
                  </pre>
                </div>
                <div className="evm-receipt-list">
                  {handshake.evmReceipts.map((r, i) => (
                    <button
                      type="button"
                      key={`${r.txHash}-${i}`}
                      className={`evm-receipt-item clickable ${r.status === "REVERTED" ? "reverted" : ""}`}
                      style={{ padding: "6px 8px" }}
                      onClick={() => onInspectReceipt(r)}
                      aria-label={`Inspect ${r.contractName}.${r.functionName} receipt`}
                    >
                      <div className="row between">
                        <span>{r.contractName}.{r.functionName}</span>
                        <span style={{ color: r.status === "REVERTED" ? "var(--crimson)" : "var(--emerald)" }}>
                          {r.status}
                        </span>
                      </div>
                      <div className="row between muted" style={{ fontSize: "0.63rem", marginTop: 2 }}>
                        <span>
                          tx {shortHex(r.txHash)} · blk #{r.blockNumber} · gas {Number(r.gasUsed).toLocaleString()}
                        </span>
                        <span className="inspect-hint">
                          Inspect <ExternalLink size={9} aria-hidden="true" />
                        </span>
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>

        <div className="table-wrap">
          <table className="ledger-table">
            <thead>
              <tr>
                <th>Escrow / Run</th>
                <th>Verifier</th>
                <th>Escrowed Value</th>
                <th>Status</th>
                <th>Proof Hash</th>
                <th>Created</th>
              </tr>
            </thead>
            <tbody>
              {escrows.map((e) => (
                <tr
                  key={e.escrowId}
                  className={`clickable ${e.escrowId === selected?.escrowId ? "selected" : ""}`}
                  onClick={() => setSelectedId(e.escrowId)}
                >
                  <td className="mono">
                    <div style={{ fontWeight: 600 }}>{e.escrowId}</div>
                    <div className="muted" style={{ fontSize: "0.68rem" }}>{e.runId}</div>
                  </td>
                  <td>
                    <span className="badge badge-muted">{e.verifierType}</span>
                  </td>
                  <td className="mono">
                    <div>{formatUsdc(e.amountUsdc)}</div>
                    <div className="muted" style={{ fontSize: "0.68rem" }}>
                      {formatMicroUsdc(e.amountMicroUsdc)}
                    </div>
                  </td>
                  <td>
                    <span className={`badge ${decisionBadgeClass(e.status)}`}>{e.status}</span>
                  </td>
                  <td className="mono muted" style={{ fontSize: "0.7rem" }}>
                    {shortHex(e.proofHash)}
                  </td>
                  <td className="mono muted" style={{ fontSize: "0.69rem" }}>
                    {formatTime(e.createdAt)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {selected && (
        <div className="grid-2" style={{ display: "grid", gap: 14 }}>
          <div className="panel stack">
            <div className="panel-header" style={{ marginBottom: 4 }}>
              <div>
                <h3 className="panel-title">
                  <ReceiptText size={16} color="var(--cyan)" /> HTTP x402 X-PAYMENT Decoder
                </h3>
                <p className="panel-subtitle">
                  Binding Hash: <span className="mono">{shortHex(selected.bindingHash)}</span>
                </p>
              </div>
              <span className={`badge ${decisionBadgeClass(selected.status)}`}>
                {selected.status}
              </span>
            </div>

            <div className="field">
              <div className="row between">
                <label>Encoded Header (base64url)</label>
                <CopyMini value={selected.headerEncoded} label="encoded X-PAYMENT header" />
              </div>
              <pre className="code-box code-wrap" style={{ maxHeight: 100 }}>
                {selected.headerEncoded}
              </pre>
            </div>
            <div className="field">
              <label>Decoded Payload JSON</label>
              <pre className="code-box" style={{ maxHeight: 240 }}>
                {decodedHeader ? JSON.stringify(decodedHeader, null, 2) : "Unable to decode header"}
              </pre>
            </div>
          </div>

          <div className="panel stack">
            <div className="panel-header" style={{ marginBottom: 4 }}>
              <div>
                <h3 className="panel-title">Atomic Micro-USDC Split Breakdown</h3>
                <p className="panel-subtitle">
                  Integer conservation check: allocated {formatMicroUsdc(allocatedMicro)} /{" "}
                  {formatMicroUsdc(selected.amountMicroUsdc)}
                </p>
              </div>
              {selected.splits.length > 0 && allocatedMicro === selected.amountMicroUsdc ? (
                <span className="badge badge-emerald">EXACT MATCH</span>
              ) : selected.status === "REFUNDED" ? (
                <span className="badge badge-amber">100% REFUNDED</span>
              ) : (
                <span className="badge badge-muted">{selected.status}</span>
              )}
            </div>

            {selected.splits.length > 0 ? (
              <>
                <div className="split-bar">
                  {selected.splits.map((s, idx) => (
                    <div
                      key={s.agentId + idx}
                      className="split-segment"
                      style={{
                        width: `${s.bps / 100}%`,
                        background: SPLIT_COLORS[idx % SPLIT_COLORS.length],
                      }}
                      title={`${s.agentId}: ${s.bps / 100}% (${formatMicroUsdc(s.amountMicroUsdc)})`}
                    >
                      {s.bps / 100}%
                    </div>
                  ))}
                </div>
                <div className="table-wrap">
                  <table className="ledger-table">
                    <thead>
                      <tr>
                        <th>Agent / Role</th>
                        <th>Recipient</th>
                        <th>BPS</th>
                        <th>Payout</th>
                      </tr>
                    </thead>
                    <tbody>
                      {selected.splits.map((s, idx) => (
                        <tr key={s.agentId + idx}>
                          <td>
                            <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                              <span
                                style={{
                                  width: 8,
                                  height: 8,
                                  background: SPLIT_COLORS[idx % SPLIT_COLORS.length],
                                  display: "inline-block",
                                }}
                              />
                              <strong>{s.agentId}</strong>
                            </div>
                            <div className="muted" style={{ fontSize: "0.7rem" }}>{s.role}</div>
                          </td>
                          <td className="mono muted" style={{ fontSize: "0.7rem" }}>
                            {shortAddr(s.recipient)}
                          </td>
                          <td className="mono">{s.bps}</td>
                          <td className="mono">
                            <div>{formatUsdc(s.amountUsdc, 6)}</div>
                            <div className="muted" style={{ fontSize: "0.68rem" }}>
                              {formatMicroUsdc(s.amountMicroUsdc)}
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            ) : (
              <div className="panel-raised">
                <div style={{ fontSize: "0.82rem", color: "var(--amber)", fontWeight: 600 }}>
                  {selected.status === "REFUNDED"
                    ? "Zero funds released to agents — 100% returned to payer."
                    : "Escrow locked pending guardian EIP-712 approval."}
                </div>
                {selected.failureReason && (
                  <p className="muted" style={{ fontSize: "0.76rem", marginBottom: 0 }}>
                    Reason: {selected.failureReason}
                  </p>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
