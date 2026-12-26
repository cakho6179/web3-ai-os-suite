import { useState } from "react";
import { Lock, ReceiptText } from "lucide-react";
import type { X402EscrowRecord } from "@hackathon/web3-core";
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
}

const SPLIT_COLORS = ["#00d4ff", "#10b981", "#f5a623", "#60a5fa"];

export function EscrowTab({ escrows }: EscrowTabProps) {
  const [selectedId, setSelectedId] = useState<string>(escrows[0]?.escrowId ?? "");
  const selected = escrows.find((e) => e.escrowId === selectedId) ?? escrows[0];
  const decodedHeader = selected ? decodeX402HeaderClient(selected.headerEncoded) : null;
  const allocatedMicro = selected
    ? selected.splits.reduce((acc, s) => acc + s.amountMicroUsdc, 0)
    : 0;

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
              <label>Encoded Header (base64url)</label>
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
