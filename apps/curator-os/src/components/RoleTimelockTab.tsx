import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Code2,
  Network,
  ShieldAlert,
  Zap,
} from "lucide-react";
import type {
  HydratedVaultView,
  RebalanceProposal,
  TimelockQueueEntry,
} from "../shared/types.js";
import { fmtTime, fmtUsd, shortHex } from "../client/format.js";
import { CopyButton } from "./CopyButton.js";

interface Props {
  vault: HydratedVaultView;
  proposals: RebalanceProposal[];
  timelocks: TimelockQueueEntry[];
  busy: boolean;
  onExecuteProposal: (id: string) => Promise<void>;
  onCrossVerify: (id: string) => Promise<void>;
  onAcceptTimelock: (id: string, advanceEvmClock: boolean) => Promise<void>;
}

export function RoleTimelockTab({
  vault,
  proposals,
  timelocks,
  busy,
  onExecuteProposal,
  onCrossVerify,
  onAcceptTimelock,
}: Props) {
  const vaultProposals = proposals.filter((p) => p.vaultId === vault.id);
  const sentinelProposals = vaultProposals.filter(
    (p) => p.rolePath === "SENTINEL_FAST_PATH"
  );
  const curatorProposals = vaultProposals.filter(
    (p) => p.rolePath === "CURATOR_TIMELOCK_PATH" && p.status !== "BLOCKED"
  );
  const vaultTimelocks = timelocks.filter((t) => t.vaultId === vault.id);

  const callsWithHex = vaultProposals.filter((p) => p.encodedCalls.length > 0);

  return (
    <div className="stack-md">
      <div className="section-head">
        <div>
          <h2 className="section-title">Role Separation &amp; Timelock Compiler</h2>
          <p className="section-sub">
            De-risking actions execute instantly via the <strong>Sentinel</strong> role;
            cap increases queue behind the <strong>{vault.timelockSeconds / 3600}h Curator Timelock</strong>.
            Every call runs on the embedded <strong>EthereumJS Cancun EVM</strong> against{" "}
            <span className="mono">GuardedERC4626Vault.sol</span>.
          </p>
        </div>
      </div>

      {/* Role Directory */}
      <div className="panel">
        <div className="panel-header">
          <h3 className="panel-title">On-Chain Role Matrix — {vault.symbol}</h3>
          <span className="pill pill-neutral mono">Chain {vault.chainId}</span>
        </div>
        <div className="grid-2" style={{ padding: 14, gap: 10 }}>
          {[
            {
              role: "Owner (Multisig)",
              addr: vault.roles.owner,
              scope: "Role assignment, timelock duration, global kill-switch",
            },
            {
              role: "Curator (Timelocked)",
              addr: vault.roles.curator,
              scope: `submitCap() / acceptCap() after ${vault.timelockSeconds / 3600}h exit window`,
            },
            {
              role: "Allocator (AI / Desk)",
              addr: vault.roles.allocator,
              scope: "Reallocates liquidity strictly inside pre-approved caps",
            },
            {
              role: "Sentinel (Emergency)",
              addr: vault.roles.sentinel,
              scope: "Instant revokeCapEmergency() + defensive rotation to buffer",
            },
          ].map((r) => (
            <div
              key={r.role}
              style={{
                padding: "10px 12px",
                border: "1px solid var(--border)",
                background: "#fbfaf7",
              }}
            >
              <div className="row-between">
                <strong style={{ fontSize: 12.5 }}>{r.role}</strong>
                <span className="mono" style={{ fontSize: 11, color: "var(--cobalt)" }}>
                  {shortHex(r.addr, 8, 6)}
                </span>
              </div>
              <div style={{ fontSize: 11.5, color: "var(--muted)", marginTop: 3 }}>
                {r.scope}
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="grid-2">
        {/* Sentinel Fast-Path */}
        <div className="panel">
          <div className="panel-header">
            <h3 className="panel-title">
              <Zap size={13} color="#b45309" />
              Sentinel Fast-Path (Instant De-Risk)
            </h3>
            <span className="pill pill-amber">0h Delay</span>
          </div>
          <div className="panel-body stack-sm">
            {sentinelProposals.length === 0 ? (
              <div style={{ fontSize: 12.5, color: "var(--muted)" }}>
                No Sentinel proposals queued for this vault.
              </div>
            ) : (
              sentinelProposals.map((p) => (
                <div
                  key={p.id}
                  style={{
                    padding: 12,
                    border: "1px solid var(--border)",
                    background: p.status === "EXECUTED" ? "#f4fbf8" : "#fff",
                  }}
                >
                  <div className="row-between">
                    <span className="mono" style={{ fontSize: 11, color: "var(--muted)" }}>
                      {p.id}
                    </span>
                    <span
                      className={`pill ${
                        p.status === "EXECUTED" ? "pill-emerald" : "pill-amber"
                      }`}
                    >
                      {p.status}
                    </span>
                  </div>
                  <div style={{ fontWeight: 600, fontSize: 13, marginTop: 4 }}>{p.title}</div>
                  <div className="row-between" style={{ marginTop: 8, gap: 6, flexWrap: "wrap" }}>
                    <span className="mono" style={{ fontSize: 11.5 }}>
                      Bad Debt: {fmtUsd(p.badDebtBeforeUsd, true)} → {fmtUsd(p.badDebtAfterUsd, true)}
                    </span>
                    <div className="row-wrap">
                      <button
                        className="btn btn-sm"
                        disabled={busy}
                        onClick={() => void onCrossVerify(p.id)}
                      >
                        <Network size={12} /> Cross-OS Verify
                      </button>
                      <button
                        className="btn btn-emerald btn-sm"
                        disabled={busy || p.status !== "PROPOSED"}
                        onClick={() => void onExecuteProposal(p.id)}
                      >
                        {p.status === "EXECUTED" ? (
                          <>
                            <CheckCircle2 size={12} /> Executed
                          </>
                        ) : (
                          <>
                            <ShieldAlert size={12} /> Execute Emergency Cut
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                  {p.crossOsVerification && (
                    <div className="row-wrap" style={{ marginTop: 8 }}>
                      <span
                        className={`pill ${
                          p.crossOsVerification.overallApproved ? "pill-emerald" : "pill-amber"
                        }`}
                      >
                        Cross-OS: {p.crossOsVerification.overallApproved ? "APPROVED" : "PARTIAL/OFFLINE"}
                      </span>
                      <span className="mono" style={{ fontSize: 10.5, color: "var(--muted)" }}>
                        Sentinel: {p.crossOsVerification.sentinelCheck.reachable ? (p.crossOsVerification.sentinelCheck.approved ? "OK" : "DENY") : "OFFLINE"} ·
                        Aegis: {p.crossOsVerification.aegisCheck.reachable ? (p.crossOsVerification.aegisCheck.approved ? "OK" : "DENY") : "OFFLINE"}
                      </span>
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        </div>

        {/* Curator Timelock Queue */}
        <div className="panel">
          <div className="panel-header">
            <h3 className="panel-title">
              <Clock size={13} color="#1d4ed8" />
              Curator Timelock Queue
            </h3>
            <span className="pill pill-cobalt">{vault.timelockSeconds / 3600}h Window</span>
          </div>
          <div className="panel-body stack-sm">
            {curatorProposals
              .filter((p) => p.status === "PROPOSED")
              .map((p) => (
                <div
                  key={p.id}
                  style={{ padding: 12, border: "1px solid var(--border)", background: "#fff" }}
                >
                  <div className="row-between">
                    <span className="mono" style={{ fontSize: 11, color: "var(--muted)" }}>
                      {p.id}
                    </span>
                    <span className="pill pill-neutral">Ready to Queue</span>
                  </div>
                  <div style={{ fontWeight: 600, fontSize: 13, marginTop: 4 }}>{p.title}</div>
                  <div className="row-between" style={{ marginTop: 8 }}>
                    <span style={{ fontSize: 11.5, color: "var(--muted)" }}>
                      Emits real EVM submitCap() tx
                    </span>
                    <button
                      className="btn btn-cobalt btn-sm"
                      disabled={busy}
                      onClick={() => void onExecuteProposal(p.id)}
                    >
                      Queue in Timelock
                    </button>
                  </div>
                </div>
              ))}

            {vaultTimelocks.length === 0 ? (
              <div style={{ fontSize: 12.5, color: "var(--muted)" }}>
                No cap changes currently waiting in the timelock queue.
              </div>
            ) : (
              vaultTimelocks.map((tl) => (
                <div
                  key={tl.id}
                  style={{
                    padding: 12,
                    border: "1px solid var(--border-strong)",
                    background: tl.status === "ACCEPTED" ? "#f4fbf8" : "#f8f9fc",
                  }}
                >
                  <div className="row-between">
                    <strong className="mono" style={{ fontSize: 12 }}>
                      {tl.id} · {tl.marketLabel}
                    </strong>
                    <span
                      className={`pill ${
                        tl.status === "ACCEPTED" ? "pill-emerald" : "pill-cobalt"
                      }`}
                    >
                      {tl.status}
                    </span>
                  </div>
                  <div className="mono" style={{ fontSize: 12, marginTop: 4 }}>
                    Supply Cap: {fmtUsd(tl.previousCapUsd, true)} →{" "}
                    <strong>{fmtUsd(tl.proposedCapUsd, true)}</strong>
                  </div>
                  <div style={{ fontSize: 11, color: "var(--muted)", marginTop: 3 }}>
                    {tl.status === "ACCEPTED"
                      ? `Accepted ${fmtTime(tl.acceptedAt ?? tl.validAt)}`
                      : `Matures at ${fmtTime(tl.validAt)}`}
                  </div>

                  {tl.evmSubmitReceipt && (
                    <div className="row-between" style={{ marginTop: 4, gap: 6 }}>
                      <span className="mono" style={{ fontSize: 10.5, color: "var(--cobalt)" }}>
                        submitCap tx: {shortHex(tl.evmSubmitReceipt.txHash, 10, 6)} · blk #{tl.evmSubmitReceipt.blockNumber} · {Number(tl.evmSubmitReceipt.gasUsed).toLocaleString()} gas
                      </span>
                      <CopyButton
                        value={tl.evmSubmitReceipt.txHash}
                        compact
                        ariaLabel="Copy submitCap tx hash"
                      />
                    </div>
                  )}
                  {tl.evmAcceptReceipt && (
                    <div className="row-between" style={{ marginTop: 2, gap: 6 }}>
                      <span className="mono" style={{ fontSize: 10.5, color: "var(--emerald)" }}>
                        acceptCap tx: {shortHex(tl.evmAcceptReceipt.txHash, 10, 6)} · blk #{tl.evmAcceptReceipt.blockNumber} · {Number(tl.evmAcceptReceipt.gasUsed).toLocaleString()} gas
                      </span>
                      <CopyButton
                        value={tl.evmAcceptReceipt.txHash}
                        compact
                        ariaLabel="Copy acceptCap tx hash"
                      />
                    </div>
                  )}

                  {tl.lastRevertReceipt && (
                    <div className="warning-banner" style={{ marginTop: 8, padding: "7px 10px" }}>
                      <div style={{ fontSize: 11.5 }}>
                        <AlertTriangle size={12} style={{ verticalAlign: "text-bottom", marginRight: 5 }} />
                        <strong>Real EVM Revert (409):</strong>{" "}
                        <span className="mono">{tl.lastRevertReceipt.decodedError ?? "TimelockNotElapsed"}</span>{" "}
                        · blk #{tl.lastRevertReceipt.blockNumber} · {tl.lastRevertReceipt.gasUsed} gas
                      </div>
                    </div>
                  )}

                  {tl.status === "PENDING_TIMELOCK" && (
                    <div className="row-wrap" style={{ marginTop: 8 }}>
                      <button
                        className="btn btn-crimson btn-sm"
                        disabled={busy}
                        onClick={() => void onAcceptTimelock(tl.id, false)}
                      >
                        <AlertTriangle size={12} />
                        Test Early Accept
                      </button>
                      <button
                        className="btn btn-primary btn-sm"
                        disabled={busy}
                        onClick={() => void onAcceptTimelock(tl.id, true)}
                      >
                        <Clock size={12} />
                        Advance Clock &amp; Accept
                      </button>
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Real ABI-Encoded Calldata Inspector */}
      <div className="panel">
        <div className="panel-header">
          <h3 className="panel-title">
            <Code2 size={13} />
            ABI-Encoded Safe Batch Calldata Inspector
          </h3>
          <span className="pill pill-neutral mono">GuardedERC4626Vault.sol</span>
        </div>
        <div className="panel-body stack-md">
          {callsWithHex.length === 0 ? (
            <div style={{ fontSize: 12.5, color: "var(--muted)" }}>
              Execute a Sentinel Fast-Path proposal or queue a Curator Timelock to inspect
              live ABI-encoded calldata and 4-byte function selectors.
            </div>
          ) : (
            callsWithHex.map((p) => (
              <div key={p.id} className="stack-sm">
                <div className="row-between">
                  <strong style={{ fontSize: 12.5 }}>
                    {p.id} — {p.title}
                  </strong>
                  <span className="pill pill-neutral mono">
                    {p.encodedCalls.length} calls
                  </span>
                </div>
                {p.encodedCalls.map((call, idx) => (
                  <div className="calldata-line" key={`${p.id}-${idx}`}>
                    <div className="row-between">
                      <span className="mono" style={{ fontSize: 12, fontWeight: 600 }}>
                        {call.label}
                      </span>
                      <div className="row-wrap" style={{ gap: 6 }}>
                        <span className="pill pill-cobalt mono">{call.selector}</span>
                        <CopyButton
                          value={call.calldata}
                          label="Copy Calldata"
                          compact
                          ariaLabel={`Copy calldata for ${call.label}`}
                        />
                      </div>
                    </div>
                    <div style={{ fontSize: 11.5, color: "var(--muted)" }}>
                      {call.argsSummary}
                    </div>
                    <div className="calldata-hex">{call.calldata}</div>
                  </div>
                ))}
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
