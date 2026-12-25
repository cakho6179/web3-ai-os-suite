import { useEffect, useState, type FormEvent } from "react";
import { CheckCircle2, FileDiff, GitBranchPlus, Play } from "lucide-react";
import { forgeApi, type ForgeApiState } from "../lib/api";
import type { EcoRecord, EcoSignoffRole, EcoSimulationResult } from "../types/domain";
import { formatEur, formatSigned, formatUsd } from "../lib/format";

interface Props {
  data: ForgeApiState;
  highlightedEcoId?: string | null;
  onStateUpdate: (next: ForgeApiState, message: string) => void;
  onError: (msg: string) => void;
}

const REQUIRED_ROLES: EcoSignoffRole[] = ["Engineering", "Procurement", "Trade Compliance"];

function deltaColor(value: number): string {
  if (Math.abs(value) < 0.005) return "var(--text-muted)";
  return value < 0 ? "var(--status-emerald)" : "var(--status-crimson)";
}

export function EcoSimulator({ data, highlightedEcoId, onStateUpdate, onError }: Props) {
  const activeRev =
    data.revisions.find((r) => r.id === data.activeRevisionId) ?? data.revisions[0]!;
  const leafItems = activeRev.items.filter(
    (item) => !activeRev.items.some((child) => child.parentId === item.id)
  );

  const [selectedEcoId, setSelectedEcoId] = useState<string>(
    highlightedEcoId ?? data.ecos[0]?.id ?? ""
  );
  const [targetItemId, setTargetItemId] = useState<string>(leafItems[2]?.id ?? leafItems[0]?.id ?? "");
  const [title, setTitle] = useState("Dual-Source 1200V SiC Module (TW → DE Qualified)");
  const [reason, setReason] = useState("Cut critical path lead time from 68d to 38d and eliminate 4.5% tariff exposure.");
  const [newUnitCostUsd, setNewUnitCostUsd] = useState("149");
  const [newLeadTimeDays, setNewLeadTimeDays] = useState("38");
  const [newTariffRatePct, setNewTariffRatePct] = useState("0");
  const [obsoleteUnits, setObsoleteUnits] = useState("45");
  const [liveSim, setLiveSim] = useState<EcoSimulationResult | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (highlightedEcoId) setSelectedEcoId(highlightedEcoId);
  }, [highlightedEcoId]);

  const selectedEco: EcoRecord | undefined =
    data.ecos.find((e) => e.id === selectedEcoId) ?? data.ecos[0];
  const targetItem = leafItems.find((i) => i.id === targetItemId) ?? leafItems[0];

  const handleSimulate = async () => {
    if (!targetItem) return;
    setBusy(true);
    try {
      const result = await forgeApi.simulateEco(
        {
          targetItemId: targetItem.id,
          partNumber: targetItem.partNumber,
          newUnitCostUsd: Number(newUnitCostUsd),
          newLeadTimeDays: Number(newLeadTimeDays),
          newTariffRatePct: Number(newTariffRatePct),
          obsoleteUnitsWrittenOff: Number(obsoleteUnits),
        },
        activeRev.id
      );
      setLiveSim(result);
    } catch (err) {
      onError(err instanceof Error ? err.message : "ECO simulation failed.");
    } finally {
      setBusy(false);
    }
  };

  const handleCreateEco = async (e: FormEvent) => {
    e.preventDefault();
    if (!targetItem) return;
    setBusy(true);
    try {
      const res = await forgeApi.createEco({
        title: title.trim(),
        reason: reason.trim(),
        priority: "urgent",
        baseRevisionId: activeRev.id,
        proposedChange: {
          targetItemId: targetItem.id,
          partNumber: targetItem.partNumber,
          newUnitCostUsd: Number(newUnitCostUsd),
          newLeadTimeDays: Number(newLeadTimeDays),
          newTariffRatePct: Number(newTariffRatePct),
          obsoleteUnitsWrittenOff: Number(obsoleteUnits),
          newSourceCount: Math.max(2, targetItem.sourceCount),
        },
      });
      setSelectedEcoId(res.eco.id);
      setLiveSim(res.eco.simulation);
      onStateUpdate(res.state, `Created ${res.eco.ecoNumber} with before/after impact model.`);
    } catch (err) {
      onError(err instanceof Error ? err.message : "Could not create ECO.");
    } finally {
      setBusy(false);
    }
  };

  const handleApprove = async (eco: EcoRecord, role: EcoSignoffRole) => {
    setBusy(true);
    try {
      const approverByRole: Record<EcoSignoffRole, string> = {
        Engineering: "Minh Tran (Staff MechE)",
        Procurement: "Hoa Le (Strategic Sourcing)",
        "Trade Compliance": "David Park (LCB / Trade Lead)",
      };
      const res = await forgeApi.approveEco(
        eco.id,
        role,
        approverByRole[role],
        `Signed off ${eco.ecoNumber} after reviewing cost, lead time, and CBAM deltas.`
      );
      const message = res.committedRevision
        ? `${eco.ecoNumber} fully approved! Atomically committed ${res.committedRevision.code}.`
        : `${role} signoff recorded on ${eco.ecoNumber} (${res.missingRoles.length} pending).`;
      onStateUpdate(res.state, message);
    } catch (err) {
      onError(err instanceof Error ? err.message : "Approval failed.");
    } finally {
      setBusy(false);
    }
  };

  const displaySim = liveSim ?? selectedEco?.simulation;

  return (
    <div>
      <div className="section-header">
        <div>
          <h2 className="section-title">04 / Automated ECO Impact Simulator &amp; Atomic Revisioning</h2>
          <p className="section-desc">
            Simulate exact before/after deltas across cost, landed cost, lead time, WIP write-off, tariff, and EU CBAM before committing a new immutable BOM revision.
          </p>
        </div>
        <span className="spec-chip ok">
          <GitBranchPlus size={13} /> Active Base: {activeRev.code}
        </span>
      </div>

      <div className="split-grid">
        <div className="panel">
          <div className="panel-header">
            <h3 className="panel-title">Create &amp; Simulate Engineering Change Order</h3>
          </div>
          <form className="panel-body" onSubmit={handleCreateEco}>
            <div className="form-grid">
              <div className="field" style={{ gridColumn: "1 / -1" }}>
                <label>ECO Title</label>
                <input value={title} onChange={(e) => setTitle(e.target.value)} required />
              </div>
              <div className="field" style={{ gridColumn: "1 / -1" }}>
                <label>Engineering / Commercial Justification</label>
                <input value={reason} onChange={(e) => setReason(e.target.value)} required />
              </div>
              <div className="field" style={{ gridColumn: "1 / -1" }}>
                <label>Target BOM Component ({activeRev.code})</label>
                <select
                  value={targetItemId}
                  onChange={(e) => {
                    setTargetItemId(e.target.value);
                    const found = leafItems.find((i) => i.id === e.target.value);
                    if (found) {
                      setNewUnitCostUsd(String(found.unitCostUsd));
                      setNewLeadTimeDays(String(Math.max(7, found.leadTimeDays - 10)));
                      setNewTariffRatePct(String(Math.max(0, found.tariffRatePct - 2)));
                    }
                  }}
                >
                  {leafItems.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.partNumber} — {item.name} (${item.unitCostUsd}, {item.leadTimeDays}d, {item.tariffRatePct}%)
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label>Proposed FOB ($)</label>
                <input type="number" step="0.01" min="0" value={newUnitCostUsd} onChange={(e) => setNewUnitCostUsd(e.target.value)} required />
              </div>
              <div className="field">
                <label>Proposed Lead Time (d)</label>
                <input type="number" min="0" value={newLeadTimeDays} onChange={(e) => setNewLeadTimeDays(e.target.value)} required />
              </div>
              <div className="field">
                <label>Proposed Tariff (%)</label>
                <input type="number" step="0.1" min="0" value={newTariffRatePct} onChange={(e) => setNewTariffRatePct(e.target.value)} required />
              </div>
              <div className="field">
                <label>Obsolete WIP Units</label>
                <input type="number" min="0" value={obsoleteUnits} onChange={(e) => setObsoleteUnits(e.target.value)} required />
              </div>
            </div>
            <div className="btn-row mt-12">
              <button type="button" className="btn" disabled={busy} onClick={handleSimulate}>
                <Play size={13} /> Run Impact Simulation
              </button>
              <button type="submit" className="btn btn-amber" disabled={busy}>
                <FileDiff size={13} /> Open Formal ECO
              </button>
            </div>
          </form>

          {displaySim && (
            <div className="panel-body" style={{ borderTop: "1px solid var(--border-grid)", background: "var(--bg-panel-alt)" }}>
              <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 10, flexWrap: "wrap", gap: 6 }}>
                <strong className="display" style={{ fontSize: 16, textTransform: "uppercase" }}>
                  Before vs After Delta — {displaySim.targetPartNumber} ({displaySim.baseRevisionCode})
                </strong>
                <span className="badge slate">AI Mode: {displaySim.aiMode}</span>
              </div>
              <div className="delta-grid">
                {[
                  { m: displaySim.unitCost, fmt: (v: number) => formatUsd(v), sfmt: (v: number) => formatSigned(v, "$") },
                  { m: displaySim.landedCost, fmt: (v: number) => formatUsd(v), sfmt: (v: number) => formatSigned(v, "$") },
                  { m: displaySim.leadTime, fmt: (v: number) => `${v}d`, sfmt: (v: number) => formatSigned(v, "", "d", 0) },
                  { m: displaySim.inventoryExposure, fmt: (v: number) => formatUsd(v, 0), sfmt: (v: number) => formatSigned(v, "$", "", 0) },
                  { m: displaySim.tariffRate, fmt: (v: number) => `${v.toFixed(2)}%`, sfmt: (v: number) => formatSigned(v, "", "%") },
                  { m: displaySim.cbamExposure, fmt: (v: number) => `${formatEur(v)}/u`, sfmt: (v: number) => formatSigned(v, "€") },
                ].map(({ m, fmt, sfmt }) => (
                  <div key={m.label} className="delta-box" style={{ background: "#ffffff" }}>
                    <div className="k">{m.label}</div>
                    <div className="v">
                      {fmt(m.before)} → {fmt(m.after)}
                    </div>
                    <div className="d" style={{ color: deltaColor(m.delta) }}>
                      {sfmt(m.delta)} ({formatSigned(m.deltaPct, "", "%", 1)})
                    </div>
                  </div>
                ))}
              </div>
              <div className="callout mt-12">
                <div style={{ fontSize: 12.5 }}>
                  <strong>Engine Verdict:</strong> {displaySim.recommendation}
                </div>
              </div>
            </div>
          )}
        </div>

        <div className="panel">
          <div className="panel-header">
            <h3 className="panel-title">ECO Queue &amp; 3-Role Signoff Gate ({data.ecos.length})</h3>
          </div>
          <div className="panel-body card-stack">
            {data.ecos.length === 0 && (
              <div className="empty-state">No ECOs created yet. Run a simulation on the left to begin.</div>
            )}
            {data.ecos.map((eco) => {
              const isSelected = selectedEco?.id === eco.id;
              return (
                <div
                  key={eco.id}
                  className="sub-card"
                  style={{
                    borderColor: isSelected ? "var(--accent-amber)" : "var(--border-grid)",
                    background: isSelected ? "#fffcf7" : "#ffffff",
                  }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 8 }}>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedEcoId(eco.id);
                        setLiveSim(null);
                      }}
                      style={{
                        border: "none",
                        background: "transparent",
                        padding: 0,
                        textAlign: "left",
                        cursor: "pointer",
                      }}
                    >
                      <span className="code-pill">{eco.ecoNumber}</span>{" "}
                      <strong style={{ color: "var(--text-primary)" }}>{eco.title}</strong>
                    </button>
                    <span className={`badge ${eco.status === "committed" ? "emerald" : eco.status === "in_review" ? "amber" : "slate"}`}>
                      {eco.status === "committed" ? `Committed → ${eco.committedRevisionCode}` : eco.status.replace("_", " ")}
                    </span>
                  </div>
                  <div style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 4 }}>{eco.reason}</div>
                  <div className="mono" style={{ fontSize: 11, marginTop: 6, color: "var(--text-subtle)" }}>
                    Base {eco.baseRevisionCode} • Landed Δ {formatSigned(eco.simulation.landedCost.delta, "$")} • Lead Δ {formatSigned(eco.simulation.leadTime.delta, "", "d", 0)} • CBAM Δ {formatSigned(eco.simulation.cbamExposure.delta, "€")}
                  </div>

                  <div className="btn-row mt-12">
                    {REQUIRED_ROLES.map((role) => {
                      const signed = eco.approvals.find((a) => a.role === role);
                      if (signed) {
                        return (
                          <span key={role} className="badge emerald">
                            <CheckCircle2 size={11} /> {role}
                          </span>
                        );
                      }
                      return (
                        <button
                          key={role}
                          type="button"
                          className="btn btn-sm btn-primary"
                          disabled={busy || eco.status === "committed"}
                          onClick={() => handleApprove(eco, role)}
                        >
                          Signoff: {role}
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
