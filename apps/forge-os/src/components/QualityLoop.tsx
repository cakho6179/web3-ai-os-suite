import { useState, type FormEvent } from "react";
import { AlertTriangle, GitBranchPlus, Microscope } from "lucide-react";
import { forgeApi, type ForgeApiState } from "../lib/api";
import type { QualityDefect } from "../types/domain";
import { formatUsd, severityBadgeClass } from "../lib/format";

interface Props {
  data: ForgeApiState;
  onStateUpdate: (next: ForgeApiState, message: string) => void;
  onSpawnEcoNavigate: (ecoId: string) => void;
  onError: (msg: string) => void;
}

export function QualityLoop({ data, onStateUpdate, onSpawnEcoNavigate, onError }: Props) {
  const [lotId, setLotId] = useState(data.productionLots[0]?.id ?? "");
  const [partNumber, setPartNumber] = useState("8541-SIC-1200");
  const [defectType, setDefectType] = useState<QualityDefect["defectType"]>("Thermal Derating");
  const [severity, setSeverity] = useState<QualityDefect["severity"]>("critical");
  const [unitsAffected, setUnitsAffected] = useState("12");
  const [description, setDescription] = useState("Junction temperature drift > +14°C during 480V burn-in soak.");
  const [reportedBy, setReportedBy] = useState("Lan Pham (Senior QE)");
  const [busy, setBusy] = useState(false);

  const selectedLot = data.productionLots.find((l) => l.id === lotId) ?? data.productionLots[0];
  const lotParts = selectedLot
    ? (data.revisions.find((r) => r.id === selectedLot.revisionId)?.items ?? []).filter(
        (i) => i.category !== "Sub-Assembly"
      )
    : [];
  const effectivePartNumber = lotParts.some((p) => p.partNumber === partNumber)
    ? partNumber
    : (lotParts[0]?.partNumber ?? partNumber);

  const totalScrapUsd = data.defects.reduce((sum, d) => sum + d.scrapCostUsd, 0);
  const openCapas = data.capas.filter((c) => c.status === "open").length;

  const handleLogDefect = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await forgeApi.logDefect({
        lotId,
        partNumber: effectivePartNumber,
        defectType,
        severity,
        unitsAffected: Number(unitsAffected),
        description,
        reportedBy,
      });
      onStateUpdate(
        res.state,
        `Logged ${res.defect.defectCode} → traced to ${res.defect.revisionCode} / lot ${res.defect.supplierLot}. Auto-generated ${res.capa.capaNumber}.`
      );
    } catch (err) {
      onError(err instanceof Error ? err.message : "Failed to log defect.");
    } finally {
      setBusy(false);
    }
  };

  const handleSpawnEco = async (capaId: string) => {
    setBusy(true);
    try {
      const res = await forgeApi.spawnEcoFromCapa(capaId);
      onStateUpdate(
        res.state,
        `Spawned ${res.eco.ecoNumber} from ${res.capa.capaNumber}. Opening ECO Simulator.`
      );
      onSpawnEcoNavigate(res.eco.id);
    } catch (err) {
      onError(err instanceof Error ? err.message : "Could not spawn ECO from CAPA.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <div className="section-header">
        <div>
          <h2 className="section-title">05 / Closed-Loop Factory Quality &amp; Yield (QMS / MES Lite)</h2>
          <p className="section-desc">
            Log batch defects → auto-trace exact BOM revision &amp; supplier lot → calculate scrap cost → auto-generate CAPA → 1-click Spawn ECO.
          </p>
        </div>
      </div>

      <div className="kpi-grid">
        <div className="kpi-card crimson">
          <div className="kpi-label">Logged Defects (NCR)</div>
          <div className="kpi-value">{data.defects.length}</div>
          <div className="kpi-sub">Across {data.productionLots.length} tracked lots</div>
        </div>
        <div className="kpi-card amber">
          <div className="kpi-label">Total Scrap Burden</div>
          <div className="kpi-value">{formatUsd(totalScrapUsd, 0)}</div>
          <div className="kpi-sub">Direct part + 1.35× rework factor</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">Open CAPAs</div>
          <div className="kpi-value">{openCapas}</div>
          <div className="kpi-sub">Ready for ECO escalation</div>
        </div>
        <div className="kpi-card emerald">
          <div className="kpi-label">Closed-Loop ECOs</div>
          <div className="kpi-value">{data.capas.filter((c) => c.status === "eco_spawned").length}</div>
          <div className="kpi-sub">Linked directly to engineering</div>
        </div>
      </div>

      <div className="split-grid">
        <div className="panel">
          <div className="panel-header">
            <h3 className="panel-title" style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
              <Microscope size={15} /> Defect Traceback &amp; Linked CAPA Feed
            </h3>
          </div>
          <div className="panel-body card-stack">
            {data.defects.map((def) => {
              const linkedCapa = data.capas.find((c) => c.id === def.capaId);
              return (
                <div key={def.id} className={`sub-card ${def.severity === "critical" ? "critical" : "high"}`}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                    <div>
                      <span className="code-pill">{def.defectCode}</span>{" "}
                      <strong>{def.defectType}</strong> — <span className="mono">{def.partNumber}</span>
                    </div>
                    <span className={`badge ${severityBadgeClass(def.severity)}`}>{def.severity}</span>
                  </div>
                  <div style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 4 }}>{def.description}</div>
                  <div className="mono" style={{ fontSize: 11, marginTop: 6, background: "var(--bg-panel-alt)", padding: "5px 8px", border: "1px solid var(--border-grid)" }}>
                    TRACE: Batch {def.lotCode} → BOM {def.revisionCode} → Supplier {def.supplierName} (Lot {def.supplierLot})
                  </div>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 8, flexWrap: "wrap", gap: 8 }}>
                    <span className="mono" style={{ fontSize: 11.5 }}>
                      Affected: <strong>{def.unitsAffected}/{def.batchQuantity}</strong> ({def.yieldLossPct}% yield loss) • Scrap:{" "}
                      <strong style={{ color: "var(--status-crimson)" }}>{formatUsd(def.scrapCostUsd)}</strong>
                    </span>
                    {linkedCapa && (
                      <div className="btn-row">
                        <span className="badge slate">{linkedCapa.capaNumber} ({linkedCapa.status})</span>
                        {linkedCapa.spawnedEcoId ? (
                          <button
                            type="button"
                            className="btn btn-sm btn-emerald"
                            onClick={() => onSpawnEcoNavigate(linkedCapa.spawnedEcoId!)}
                          >
                            View Linked ECO
                          </button>
                        ) : (
                          <button
                            type="button"
                            className="btn btn-sm btn-amber"
                            disabled={busy}
                            onClick={() => handleSpawnEco(linkedCapa.id)}
                          >
                            <GitBranchPlus size={12} /> Spawn ECO
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="panel">
          <div className="panel-header">
            <h3 className="panel-title" style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
              <AlertTriangle size={15} /> Log Production Defect
            </h3>
          </div>
          <form className="panel-body" onSubmit={handleLogDefect}>
            <div className="form-grid">
              <div className="field" style={{ gridColumn: "1 / -1" }}>
                <label>Production Lot / Batch</label>
                <select value={lotId} onChange={(e) => setLotId(e.target.value)}>
                  {data.productionLots.map((lot) => (
                    <option key={lot.id} value={lot.id}>
                      {lot.lotCode} ({lot.revisionCode} • {lot.batchQuantity}u • {lot.plantLine})
                    </option>
                  ))}
                </select>
              </div>
              <div className="field" style={{ gridColumn: "1 / -1" }}>
                <label>Failing Component</label>
                <select value={partNumber} onChange={(e) => setPartNumber(e.target.value)}>
                  {lotParts.map((part) => (
                    <option key={part.id} value={part.partNumber}>
                      {part.partNumber} — {part.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label>Defect Mode</label>
                <select value={defectType} onChange={(e) => setDefectType(e.target.value as QualityDefect["defectType"])}>
                  <option>Thermal Derating</option>
                  <option>Dimensional Out-of-Spec</option>
                  <option>Solder Void</option>
                  <option>Insulation Breakdown</option>
                  <option>Corrosion / Coating</option>
                  <option>Firmware Fault</option>
                </select>
              </div>
              <div className="field">
                <label>Severity</label>
                <select value={severity} onChange={(e) => setSeverity(e.target.value as QualityDefect["severity"])}>
                  <option value="low">low</option>
                  <option value="medium">medium</option>
                  <option value="high">high</option>
                  <option value="critical">critical</option>
                </select>
              </div>
              <div className="field">
                <label>Units Affected</label>
                <input type="number" min="1" value={unitsAffected} onChange={(e) => setUnitsAffected(e.target.value)} required />
              </div>
              <div className="field">
                <label>Reported By</label>
                <input value={reportedBy} onChange={(e) => setReportedBy(e.target.value)} required />
              </div>
              <div className="field" style={{ gridColumn: "1 / -1" }}>
                <label>Failure Observation</label>
                <textarea rows={3} value={description} onChange={(e) => setDescription(e.target.value)} required />
              </div>
            </div>
            <button type="submit" className="btn btn-amber mt-12" disabled={busy}>
              Log Defect &amp; Auto-Generate CAPA
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
