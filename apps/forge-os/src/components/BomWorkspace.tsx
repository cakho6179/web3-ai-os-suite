import { useMemo, useState, type FormEvent } from "react";
import { Edit3, Layers, Plus, Upload } from "lucide-react";
import type { ForgeApiState } from "../lib/api";
import { forgeApi } from "../lib/api";
import type { BomItem } from "../types/domain";
import { formatEur, formatUsd } from "../lib/format";

interface Props {
  data: ForgeApiState;
  onStateUpdate: (next: ForgeApiState, message: string) => void;
  onError: (msg: string) => void;
}

const SAMPLE_CSV = `partNumber,name,category,parentId,quantity,uom,unitCostUsd,freightUsd,weightKg,leadTimeDays,tariffRatePct,carbonKgPerUnit,hsCode,countryOfOrigin,supplierId,sourceCount,cbamCovered
8504-CAP-HV,DC-Link Film Capacitor Bank,Power Electronics,asm-powertrain,2,ea,19.5,1.2,0.54,28,2.0,3.2,8532.25,KR,sup-kr-ic,2,false
7604-HSK-AL,CNC Heatsink Fin Plate,Thermal & Mechanical,asm-enclosure,1,ea,14.8,1.1,0.92,18,4.0,7.1,7604.29,VN,sup-vn-hp,2,true`;

export function BomWorkspace({ data, onStateUpdate, onError }: Props) {
  const [selectedRevId, setSelectedRevId] = useState(data.activeRevisionId);
  const [mode, setMode] = useState<"none" | "add" | "import" | "edit">("none");
  const [editingItem, setEditingItem] = useState<BomItem | null>(null);
  const [busy, setBusy] = useState(false);

  // Add/Edit form state
  const [partNumber, setPartNumber] = useState("8536-RLY-480");
  const [name, setName] = useState("HV Pre-Charge Safety Relay");
  const [category, setCategory] = useState<BomItem["category"]>("Power Electronics");
  const [parentId, setParentId] = useState("asm-powertrain");
  const [quantity, setQuantity] = useState("1");
  const [unitCostUsd, setUnitCostUsd] = useState("22.40");
  const [freightUsd, setFreightUsd] = useState("1.50");
  const [weightKg, setWeightKg] = useState("0.28");
  const [leadTimeDays, setLeadTimeDays] = useState("24");
  const [tariffRatePct, setTariffRatePct] = useState("2.5");
  const [carbonKgPerUnit, setCarbonKgPerUnit] = useState("2.6");
  const [hsCode, setHsCode] = useState("8536.49");
  const [countryOfOrigin, setCountryOfOrigin] = useState<BomItem["countryOfOrigin"]>("VN");
  const [supplierId, setSupplierId] = useState(data.suppliers[0]?.id ?? "sup-vn-hp");
  const [cbamCovered, setCbamCovered] = useState(false);

  // Import state
  const [importFormat, setImportFormat] = useState<"csv" | "json">("csv");
  const [importPayload, setImportPayload] = useState(SAMPLE_CSV);

  const selectedRev =
    data.revisions.find((r) => r.id === selectedRevId) ??
    data.revisions.find((r) => r.id === data.activeRevisionId) ??
    data.revisions[0]!;
  const rollup =
    data.rollups.find((r) => r.revisionId === selectedRev.id) ?? data.rollups[0]!;

  const orderedItems = useMemo(() => {
    const map = new Map<string | null, BomItem[]>();
    for (const item of selectedRev.items) {
      const key = item.parentId && selectedRev.items.some((p) => p.id === item.parentId) ? item.parentId : null;
      const list = map.get(key) ?? [];
      list.push(item);
      map.set(key, list);
    }
    const out: Array<{ item: BomItem; isParent: boolean; depth: number }> = [];
    const walk = (parentKey: string | null, depth: number) => {
      const nodes = map.get(parentKey) ?? [];
      for (const node of nodes) {
        const children = map.get(node.id) ?? [];
        out.push({ item: node, isParent: children.length > 0, depth });
        walk(node.id, depth + 1);
      }
    };
    walk(null, 0);
    return out;
  }, [selectedRev]);

  const supplierName = (id: string) => data.suppliers.find((s) => s.id === id)?.name ?? id;

  const openEdit = (item: BomItem) => {
    setEditingItem(item);
    setPartNumber(item.partNumber);
    setName(item.name);
    setCategory(item.category);
    setParentId(item.parentId ?? "");
    setQuantity(String(item.quantity));
    setUnitCostUsd(String(item.unitCostUsd));
    setFreightUsd(String(item.freightUsd));
    setWeightKg(String(item.weightKg));
    setLeadTimeDays(String(item.leadTimeDays));
    setTariffRatePct(String(item.tariffRatePct));
    setCarbonKgPerUnit(String(item.carbonKgPerUnit));
    setHsCode(item.hsCode);
    setCountryOfOrigin(item.countryOfOrigin);
    setSupplierId(item.supplierId);
    setCbamCovered(item.cbamCovered);
    setMode("edit");
  };

  const handleSavePart = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const payload = {
        revisionId: selectedRev.id,
        partNumber: partNumber.trim(),
        name: name.trim(),
        category,
        parentId: parentId || null,
        quantity: Number(quantity),
        uom: "ea",
        unitCostUsd: Number(unitCostUsd),
        freightUsd: Number(freightUsd),
        weightKg: Number(weightKg),
        leadTimeDays: Number(leadTimeDays),
        tariffRatePct: Number(tariffRatePct),
        carbonKgPerUnit: Number(carbonKgPerUnit),
        hsCode: hsCode.trim(),
        countryOfOrigin,
        supplierId,
        cbamCovered,
      };
      if (mode === "edit" && editingItem) {
        const res = await forgeApi.updateBomItem(editingItem.id, payload);
        onStateUpdate(res.state, `Updated ${payload.partNumber} in ${selectedRev.code}`);
      } else {
        const res = await forgeApi.addBomItem(payload);
        onStateUpdate(res.state, `Added ${payload.partNumber} to ${selectedRev.code}`);
      }
      setMode("none");
      setEditingItem(null);
    } catch (err) {
      onError(err instanceof Error ? err.message : "Failed to save BOM item.");
    } finally {
      setBusy(false);
    }
  };

  const handleImport = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await forgeApi.importBom(importFormat, importPayload, selectedRev.id);
      const warn = res.errors.length > 0 ? ` (${res.errors.length} skipped)` : "";
      onStateUpdate(res.state, `Imported ${res.importedCount} part(s) into ${selectedRev.code}${warn}`);
      setMode("none");
    } catch (err) {
      onError(err instanceof Error ? err.message : "BOM import failed.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <div className="section-header">
        <div>
          <h2 className="section-title">01 / Live Multi-Level BOM &amp; Revision Workspace</h2>
          <p className="section-desc">
            Authoritative indented bill of materials with real-time cost, mass, critical-path lead time, and embedded carbon rollups.
          </p>
        </div>
        <div className="btn-row">
          <div className="field" style={{ minWidth: 230 }}>
            <select
              aria-label="Select BOM Revision"
              value={selectedRev.id}
              onChange={(e) => setSelectedRevId(e.target.value)}
            >
              {data.revisions.map((rev) => (
                <option key={rev.id} value={rev.id}>
                  {rev.code} ({rev.status.toUpperCase()}) — {rev.items.length} nodes
                </option>
              ))}
            </select>
          </div>
          <button type="button" className="btn btn-primary" onClick={() => setMode(mode === "add" ? "none" : "add")}>
            <Plus size={14} /> Add Part
          </button>
          <button type="button" className="btn" onClick={() => setMode(mode === "import" ? "none" : "import")}>
            <Upload size={14} /> Import CSV / JSON
          </button>
        </div>
      </div>

      <div className="kpi-grid">
        <div className="kpi-card amber">
          <div className="kpi-label">FOB Unit Cost</div>
          <div className="kpi-value">{formatUsd(rollup.unitCostUsd)}</div>
          <div className="kpi-sub">{rollup.leafCount} purchased leaf parts</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">True Landed Cost</div>
          <div className="kpi-value">{formatUsd(rollup.landedCostUsd)}</div>
          <div className="kpi-sub">Incl. freight {formatUsd(rollup.totalFreightUsd)} + duty {formatUsd(rollup.totalDutyUsd)}</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">Critical Lead Time</div>
          <div className="kpi-value">{rollup.criticalLeadTimeDays}d</div>
          <div className="kpi-sub mono">{rollup.criticalPath.slice(-1)[0] ?? "—"}</div>
        </div>
        <div className="kpi-card emerald">
          <div className="kpi-label">Embedded Carbon</div>
          <div className="kpi-value">{rollup.embeddedCarbonKgCo2e.toFixed(1)} kg</div>
          <div className="kpi-sub">CO₂e/unit • CBAM {formatEur(rollup.totalCbamEur)}/unit</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">Assembly Mass</div>
          <div className="kpi-value">{rollup.totalWeightKg.toFixed(2)} kg</div>
          <div className="kpi-sub">Net physical BOM mass</div>
        </div>
      </div>

      {(mode === "add" || mode === "edit") && (
        <div className="panel mb-16">
          <div className="panel-header">
            <h3 className="panel-title">
              {mode === "edit" ? `Edit Part ${editingItem?.partNumber}` : `Add Component to ${selectedRev.code}`}
            </h3>
            <button type="button" className="btn btn-sm" onClick={() => setMode("none")}>
              Close
            </button>
          </div>
          <form className="panel-body" onSubmit={handleSavePart}>
            <div className="form-grid">
              <div className="field">
                <label>Part Number</label>
                <input value={partNumber} onChange={(e) => setPartNumber(e.target.value)} required />
              </div>
              <div className="field" style={{ gridColumn: "span 2" }}>
                <label>Description</label>
                <input value={name} onChange={(e) => setName(e.target.value)} required />
              </div>
              <div className="field">
                <label>Category</label>
                <select value={category} onChange={(e) => setCategory(e.target.value as BomItem["category"])}>
                  <option>Enclosure &amp; Structural</option>
                  <option>Power Electronics</option>
                  <option>Control &amp; Logic</option>
                  <option>Interconnect</option>
                  <option>Thermal &amp; Mechanical</option>
                  <option>Sub-Assembly</option>
                </select>
              </div>
              <div className="field">
                <label>Parent Assembly</label>
                <select value={parentId} onChange={(e) => setParentId(e.target.value)}>
                  <option value="">Top-Level Root</option>
                  {selectedRev.items
                    .filter((i) => i.category === "Sub-Assembly")
                    .map((i) => (
                      <option key={i.id} value={i.id}>
                        {i.partNumber}
                      </option>
                    ))}
                </select>
              </div>
              <div className="field">
                <label>Qty</label>
                <input type="number" step="0.01" min="0.01" value={quantity} onChange={(e) => setQuantity(e.target.value)} required />
              </div>
              <div className="field">
                <label>Unit Cost (USD)</label>
                <input type="number" step="0.01" min="0" value={unitCostUsd} onChange={(e) => setUnitCostUsd(e.target.value)} required />
              </div>
              <div className="field">
                <label>Freight (USD)</label>
                <input type="number" step="0.01" min="0" value={freightUsd} onChange={(e) => setFreightUsd(e.target.value)} />
              </div>
              <div className="field">
                <label>Weight (kg)</label>
                <input type="number" step="0.01" min="0" value={weightKg} onChange={(e) => setWeightKg(e.target.value)} required />
              </div>
              <div className="field">
                <label>Lead Time (d)</label>
                <input type="number" min="0" value={leadTimeDays} onChange={(e) => setLeadTimeDays(e.target.value)} required />
              </div>
              <div className="field">
                <label>Tariff (%)</label>
                <input type="number" step="0.1" min="0" value={tariffRatePct} onChange={(e) => setTariffRatePct(e.target.value)} />
              </div>
              <div className="field">
                <label>Carbon (kgCO₂e)</label>
                <input type="number" step="0.1" min="0" value={carbonKgPerUnit} onChange={(e) => setCarbonKgPerUnit(e.target.value)} />
              </div>
              <div className="field">
                <label>HS / CN Code</label>
                <input value={hsCode} onChange={(e) => setHsCode(e.target.value)} required />
              </div>
              <div className="field">
                <label>Origin</label>
                <select value={countryOfOrigin} onChange={(e) => setCountryOfOrigin(e.target.value as BomItem["countryOfOrigin"])}>
                  <option value="VN">VN</option>
                  <option value="TW">TW</option>
                  <option value="DE">DE</option>
                  <option value="KR">KR</option>
                  <option value="CN">CN</option>
                  <option value="JP">JP</option>
                  <option value="US">US</option>
                </select>
              </div>
              <div className="field">
                <label>Supplier</label>
                <select value={supplierId} onChange={(e) => setSupplierId(e.target.value)}>
                  {data.suppliers.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.code} — {s.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="btn-row mt-12">
              <label style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12.5 }}>
                <input type="checkbox" checked={cbamCovered} onChange={(e) => setCbamCovered(e.target.checked)} />
                EU CBAM Annex I Covered (Aluminium / Iron &amp; Steel)
              </label>
              <button type="submit" className="btn btn-amber" disabled={busy}>
                {busy ? "Saving..." : mode === "edit" ? "Save Changes" : "Commit Part to BOM"}
              </button>
            </div>
          </form>
        </div>
      )}

      {mode === "import" && (
        <div className="panel mb-16">
          <div className="panel-header">
            <h3 className="panel-title">Bulk BOM Import (Zod Validated)</h3>
            <button type="button" className="btn btn-sm" onClick={() => setMode("none")}>
              Close
            </button>
          </div>
          <form className="panel-body" onSubmit={handleImport}>
            <div className="btn-row mb-12">
              <button
                type="button"
                className={`btn btn-sm ${importFormat === "csv" ? "btn-primary" : ""}`}
                onClick={() => {
                  setImportFormat("csv");
                  setImportPayload(SAMPLE_CSV);
                }}
              >
                CSV
              </button>
              <button
                type="button"
                className={`btn btn-sm ${importFormat === "json" ? "btn-primary" : ""}`}
                onClick={() => {
                  setImportFormat("json");
                  setImportPayload(
                    JSON.stringify(
                      [
                        {
                          partNumber: "8532-CAP-BUS",
                          name: "480V DC-Link Bus Capacitor",
                          category: "Power Electronics",
                          parentId: "asm-powertrain",
                          quantity: 2,
                          uom: "ea",
                          unitCostUsd: 18.2,
                          freightUsd: 1.0,
                          weightKg: 0.45,
                          leadTimeDays: 26,
                          tariffRatePct: 2.0,
                          carbonKgPerUnit: 3.1,
                          hsCode: "8532.25",
                          countryOfOrigin: "KR",
                          supplierId: "sup-kr-ic",
                          sourceCount: 2,
                          cbamCovered: false,
                        },
                      ],
                      null,
                      2
                    )
                  );
                }}
              >
                JSON
              </button>
            </div>
            <div className="field">
              <label>{importFormat.toUpperCase()} Payload</label>
              <textarea rows={6} value={importPayload} onChange={(e) => setImportPayload(e.target.value)} required />
            </div>
            <div className="btn-row mt-12">
              <button type="submit" className="btn btn-amber" disabled={busy}>
                {busy ? "Validating..." : `Validate & Import to ${selectedRev.code}`}
              </button>
            </div>
          </form>
        </div>
      )}

      <div className="panel">
        <div className="panel-header">
          <h3 className="panel-title" style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
            <Layers size={15} /> {selectedRev.label}
          </h3>
          <span className="mono" style={{ fontSize: 11.5, color: "var(--text-muted)" }}>
            Critical Path: {rollup.criticalPath.join(" → ")}
          </span>
        </div>
        <div className="table-wrap">
          <table className="tech-table">
            <thead>
              <tr>
                <th>Part Number &amp; Structure</th>
                <th>HS / CN</th>
                <th>Origin / Supplier</th>
                <th>Qty</th>
                <th>FOB ($)</th>
                <th>Mass (kg)</th>
                <th>Lead Time</th>
                <th>Tariff</th>
                <th>Carbon / CBAM</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {orderedItems.map(({ item, isParent, depth }) => (
                <tr key={item.id} className={isParent ? "parent-row" : ""}>
                  <td>
                    <div className="tree-indent" style={{ paddingLeft: depth * 18 }}>
                      {depth > 0 && <span className="tree-branch">└─</span>}
                      <div>
                        <span className="code-pill">{item.partNumber}</span>{" "}
                        {isParent && <span className="badge navy">ASM</span>}{" "}
                        {item.cbamCovered && <span className="badge emerald">CBAM</span>}
                        <div style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 2 }}>{item.name}</div>
                      </div>
                    </div>
                  </td>
                  <td className="mono">{item.hsCode}</td>
                  <td>
                    <span className="badge slate">{item.countryOfOrigin}</span>
                    <div style={{ fontSize: 11, color: "var(--text-subtle)", marginTop: 2 }}>{supplierName(item.supplierId)}</div>
                  </td>
                  <td className="mono">
                    {item.quantity} {item.uom}
                  </td>
                  <td className="mono">{isParent ? "— (rollup)" : formatUsd(item.unitCostUsd)}</td>
                  <td className="mono">{isParent ? "—" : item.weightKg.toFixed(2)}</td>
                  <td className="mono">
                    {item.leadTimeDays}d
                    {!isParent && item.leadTimeDays >= 45 && (
                      <div>
                        <span className="badge crimson">Bottleneck</span>
                      </div>
                    )}
                  </td>
                  <td className="mono">{item.tariffRatePct.toFixed(1)}%</td>
                  <td className="mono">
                    {isParent ? "—" : `${item.carbonKgPerUnit.toFixed(1)} kg`}
                    {item.cbamCovered && (
                      <div style={{ fontSize: 10.5, color: item.cbamActualFactorTco2ePerTonne > 0 ? "var(--status-emerald)" : "var(--status-crimson)" }}>
                        {item.cbamActualFactorTco2ePerTonne > 0
                          ? `Act: ${item.cbamActualFactorTco2ePerTonne} tCO₂e/t`
                          : `Default: ${item.cbamDefaultFactorTco2ePerTonne} tCO₂e/t`}
                      </div>
                    )}
                  </td>
                  <td>
                    <button type="button" className="btn btn-sm" onClick={() => openEdit(item)}>
                      <Edit3 size={12} /> Edit
                    </button>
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
