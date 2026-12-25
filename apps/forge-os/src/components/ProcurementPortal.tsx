import { useState, type FormEvent } from "react";
import { PackageCheck, Plus, ShoppingCart } from "lucide-react";
import { forgeApi, type EnrichedQuote, type ForgeApiState } from "../lib/api";
import { formatEur, formatUsd } from "../lib/format";

interface Props {
  data: ForgeApiState;
  onStateUpdate: (next: ForgeApiState, message: string) => void;
  onError: (msg: string) => void;
}

export function ProcurementPortal({ data, onStateUpdate, onError }: Props) {
  const [partFilter, setPartFilter] = useState<string>("all");
  const [busy, setBusy] = useState(false);

  // RFQ form
  const [rfqPart, setRfqPart] = useState("7326-STL-BRK");
  const [rfqQty, setRfqQty] = useState("1200");
  const [rfqDue, setRfqDue] = useState("2026-09-15");
  const [rfqNotes, setRfqNotes] = useState("Require mill CBAM precursor certificate and EVFTA Form EUR.1.");

  const uniqueParts = Array.from(new Set(data.quotes.map((q) => q.partNumber)));
  const visibleQuotes =
    partFilter === "all" ? data.quotes : data.quotes.filter((q) => q.partNumber === partFilter);

  const handleCreateRfq = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const partItem = data.revisions
        .find((r) => r.id === data.activeRevisionId)
        ?.items.find((i) => i.partNumber === rfqPart);
      const res = await forgeApi.createRfq({
        partNumber: rfqPart,
        partName: partItem?.name ?? rfqPart,
        targetQuantity: Number(rfqQty),
        destination: data.product.defaultDestination,
        supplierIds: data.suppliers.slice(0, 3).map((s) => s.id),
        dueDate: rfqDue,
        notes: rfqNotes,
      });
      onStateUpdate(res.state, `Issued ${res.rfq.rfqNumber} to 3 qualified suppliers.`);
    } catch (err) {
      onError(err instanceof Error ? err.message : "Failed to create RFQ.");
    } finally {
      setBusy(false);
    }
  };

  const handleIssuePo = async (quote: EnrichedQuote) => {
    setBusy(true);
    try {
      const qty = Math.max(quote.moq, 200);
      const partItem = data.revisions
        .find((r) => r.id === data.activeRevisionId)
        ?.items.find((i) => i.partNumber === quote.partNumber);
      const res = await forgeApi.createPo({
        supplierId: quote.supplierId,
        partNumber: quote.partNumber,
        partName: partItem?.name ?? quote.partNumber,
        quantity: qty,
        fobUnitUsd: quote.fobUnitUsd,
        freightUsd: quote.freightUsd,
        dutyRatePct: quote.dutyRatePct,
        cbamCovered: quote.cbamCovered,
        weightKg: quote.weightKg,
        cbamEmissionsTco2ePerTonne: quote.cbamEmissionsTco2ePerTonne,
        incoterms: quote.incoterms,
        etaDays: quote.leadTimeDays,
        destination: data.product.defaultDestination,
      });
      onStateUpdate(
        res.state,
        `Issued ${res.po.poNumber} for ${qty}× ${quote.partNumber} (${formatUsd(res.po.totalLandedUsd)} total landed).`
      );
    } catch (err) {
      onError(err instanceof Error ? err.message : "Failed to issue PO.");
    } finally {
      setBusy(false);
    }
  };

  const supplierName = (id: string) => data.suppliers.find((s) => s.id === id)?.name ?? id;

  return (
    <div>
      <div className="section-header">
        <div>
          <h2 className="section-title">03 / Multiplayer Supplier &amp; RFQ / PO Portal</h2>
          <p className="section-desc">
            True Landed Cost comparison: <span className="mono">FOB + Freight + Duty% + EU CBAM (€ @ {data.product.cbamQuarter} ETS)</span>.
          </p>
        </div>
        <div className="btn-row">
          <select aria-label="Filter quotes by part" value={partFilter} onChange={(e) => setPartFilter(e.target.value)} style={{ padding: "7px 10px", border: "1px solid var(--border-strong)" }}>
            <option value="all">All Quoted Parts ({data.quotes.length})</option>
            {uniqueParts.map((part) => (
              <option key={part} value={part}>
                {part}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="panel mb-16">
        <div className="panel-header">
          <h3 className="panel-title">Multi-Vendor Quote Matrix — True Landed Cost Ranking</h3>
          <span className="badge emerald">Destination: {data.product.defaultDestination}</span>
        </div>
        <div className="table-wrap">
          <table className="tech-table">
            <thead>
              <tr>
                <th>Part</th>
                <th>Supplier / Origin</th>
                <th>FOB</th>
                <th>Freight</th>
                <th>Duty % / $</th>
                <th>EU CBAM</th>
                <th>Landed / Unit</th>
                <th>Lead / MOQ</th>
                <th>CBAM Data</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {visibleQuotes
                .slice()
                .sort((a, b) => a.landed.totalLandedUsd - b.landed.totalLandedUsd)
                .map((q) => (
                  <tr key={q.id}>
                    <td>
                      <span className="code-pill">{q.partNumber}</span>
                      <div className="mono" style={{ fontSize: 10.5, color: "var(--text-subtle)" }}>{q.incoterms}</div>
                    </td>
                    <td>
                      <strong>{q.supplierName}</strong>{" "}
                      <span className="badge slate">{q.supplierCountry}</span>
                    </td>
                    <td className="mono">{formatUsd(q.landed.fobUnitUsd)}</td>
                    <td className="mono">{formatUsd(q.landed.freightUsd)}</td>
                    <td className="mono">
                      {q.dutyRatePct.toFixed(1)}% ({formatUsd(q.landed.dutyUsd)})
                    </td>
                    <td className="mono">{formatEur(q.landed.cbamEur)}</td>
                    <td className="mono" style={{ fontWeight: 700, color: "var(--bg-navy)" }}>
                      {formatUsd(q.landed.totalLandedUsd)}
                    </td>
                    <td className="mono">
                      {q.leadTimeDays}d / {q.moq}
                    </td>
                    <td>
                      <span className={`badge ${q.cbamVerifiedData ? "emerald" : "amber"}`}>
                        {q.cbamVerifiedData ? "Verified" : "Unverified"}
                      </span>
                    </td>
                    <td>
                      <button type="button" className="btn btn-primary btn-sm" disabled={busy} onClick={() => handleIssuePo(q)}>
                        <ShoppingCart size={12} /> Issue PO
                      </button>
                    </td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="split-grid">
        <div className="panel">
          <div className="panel-header">
            <h3 className="panel-title" style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
              <PackageCheck size={15} /> Active Purchase Orders ({data.purchaseOrders.length})
            </h3>
          </div>
          <div className="table-wrap">
            <table className="tech-table">
              <thead>
                <tr>
                  <th>PO #</th>
                  <th>Supplier</th>
                  <th>Part / Qty</th>
                  <th>Total Landed</th>
                  <th>CBAM (€)</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {data.purchaseOrders.map((po) => (
                  <tr key={po.id}>
                    <td className="mono" style={{ fontWeight: 600 }}>{po.poNumber}</td>
                    <td>{supplierName(po.supplierId)}</td>
                    <td>
                      <span className="code-pill">{po.partNumber}</span>
                      <div className="mono" style={{ fontSize: 11 }}>{po.quantity} units • ETA {po.etaDays}d</div>
                    </td>
                    <td className="mono" style={{ fontWeight: 600 }}>{formatUsd(po.totalLandedUsd)}</td>
                    <td className="mono">{formatEur(po.cbamEur)}</td>
                    <td>
                      <span className={`badge ${po.status === "in_transit" ? "emerald" : po.status === "customs_hold" ? "crimson" : "slate"}`}>
                        {po.status.replace("_", " ")}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="panel">
          <div className="panel-header">
            <h3 className="panel-title">Create New RFQ</h3>
          </div>
          <form className="panel-body" onSubmit={handleCreateRfq}>
            <div className="form-grid">
              <div className="field" style={{ gridColumn: "1 / -1" }}>
                <label>Target Part</label>
                <select value={rfqPart} onChange={(e) => setRfqPart(e.target.value)}>
                  {uniqueParts.map((part) => (
                    <option key={part} value={part}>
                      {part}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label>Target Qty</label>
                <input type="number" min="1" value={rfqQty} onChange={(e) => setRfqQty(e.target.value)} required />
              </div>
              <div className="field">
                <label>Due Date</label>
                <input type="date" value={rfqDue} onChange={(e) => setRfqDue(e.target.value)} required />
              </div>
              <div className="field" style={{ gridColumn: "1 / -1" }}>
                <label>Sourcing Requirements</label>
                <textarea rows={2} value={rfqNotes} onChange={(e) => setRfqNotes(e.target.value)} />
              </div>
            </div>
            <button type="submit" className="btn btn-amber mt-12" disabled={busy}>
              <Plus size={14} /> Broadcast RFQ
            </button>

            <div className="mt-16" style={{ borderTop: "1px solid var(--border-grid)", paddingTop: 10 }}>
              <div style={{ fontSize: 11, fontWeight: 700, textTransform: "uppercase", color: "var(--text-muted)", marginBottom: 6 }}>
                Open RFQs ({data.rfqs.length})
              </div>
              <div className="card-stack" style={{ gap: 6 }}>
                {data.rfqs.slice(0, 4).map((rfq) => (
                  <div key={rfq.id} style={{ fontSize: 12, padding: 8, background: "var(--bg-panel-alt)", border: "1px solid var(--border-grid)" }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                      <strong className="mono">{rfq.rfqNumber}</strong>
                      <span className={`badge ${rfq.status === "awarded" ? "emerald" : "amber"}`}>{rfq.status}</span>
                    </div>
                    <div style={{ color: "var(--text-muted)" }}>
                      {rfq.partNumber} × {rfq.targetQuantity} • Due {rfq.dueDate}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
