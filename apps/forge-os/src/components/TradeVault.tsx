import { useState } from "react";
import type { AuditEntry, AuditVerificationResult } from "@hackathon/core";
import {
  CheckCircle2,
  Download,
  FileSearch,
  Lock,
  Scale,
  ShieldAlert,
  ShieldCheck,
} from "lucide-react";
import { forgeApi, type ForgeApiState } from "../lib/api";
import type { CbamQuarter } from "../types/domain";
import { formatDateTime, formatEur, formatUsd, severityBadgeClass } from "../lib/format";

interface Props {
  data: ForgeApiState;
  auditEntries: AuditEntry[];
  onRefreshAudit: () => Promise<void>;
  onStateUpdate: (next: ForgeApiState, message: string) => void;
  onError: (msg: string) => void;
}

const DOC_LABELS: Record<string, string> = {
  commercial_invoice: "Commercial Invoice",
  packing_list: "Packing List",
  bill_of_lading: "Bill of Lading",
  certificate_of_origin: "Certificate of Origin",
  mill_test_certificate: "Mill Test Certificate",
};

export function TradeVault({ data, auditEntries, onRefreshAudit, onStateUpdate, onError }: Props) {
  const [quarter, setQuarter] = useState<CbamQuarter>(data.lastCbamCalculation.quarter);
  const [shipmentUnits, setShipmentUnits] = useState<string>(String(data.lastCbamCalculation.shipmentUnits));
  const [useActualData, setUseActualData] = useState<boolean>(true);
  const [auditSearch, setAuditSearch] = useState("");
  const [verifyBanner, setVerifyBanner] = useState<AuditVerificationResult | null>(data.auditVerification);
  const [busy, setBusy] = useState(false);

  const report = data.tradeDossier.lastReconciliation;
  const cbam = data.lastCbamCalculation;

  const filteredAudit = auditEntries
    .slice()
    .reverse()
    .filter((entry) => {
      if (!auditSearch.trim()) return true;
      const q = auditSearch.toLowerCase();
      return (
        entry.action.toLowerCase().includes(q) ||
        entry.target.toLowerCase().includes(q) ||
        entry.summary.toLowerCase().includes(q) ||
        entry.actor.toLowerCase().includes(q)
      );
    });

  const handleReconcile = async (patch?: { patchGrossWeightKg?: number; verifyMillCbamData?: boolean }) => {
    setBusy(true);
    try {
      const res = await forgeApi.reconcileTrade(patch);
      await onRefreshAudit();
      onStateUpdate(
        res.state,
        `Reconciliation finished: ${res.report.discrepancies.length} discrepancy finding(s) (${res.report.status}).`
      );
    } catch (err) {
      onError(err instanceof Error ? err.message : "Reconciliation failed.");
    } finally {
      setBusy(false);
    }
  };

  const handleCbamCalc = async (nextQuarter: CbamQuarter = quarter, nextActual: boolean = useActualData) => {
    setBusy(true);
    try {
      const res = await forgeApi.calculateCbam(nextQuarter, Number(shipmentUnits) || 300, nextActual);
      await onRefreshAudit();
      onStateUpdate(
        res.state,
        `EU CBAM 2026 ${res.calculation.quarter} updated: ${formatEur(res.calculation.shipmentSavingsEur)} savings on shipment.`
      );
    } catch (err) {
      onError(err instanceof Error ? err.message : "CBAM calculation failed.");
    } finally {
      setBusy(false);
    }
  };

  const handleVerifyAudit = async () => {
    setBusy(true);
    try {
      const verification = await forgeApi.verifyAudit();
      setVerifyBanner(verification);
      if (verification.valid) {
        onStateUpdate(data, `AuditChain verified: ${verification.count} hash-linked entries intact.`);
      } else {
        onError(`AuditChain integrity FAILED at index ${verification.brokenAtIndex}: ${verification.reason}`);
      }
    } catch (err) {
      onError(err instanceof Error ? err.message : "Audit verification failed.");
    } finally {
      setBusy(false);
    }
  };

  const handleExportPack = async () => {
    try {
      const bundle = await forgeApi.exportAudit();
      const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `forgeos-broker-audit-pack-${data.tradeDossier.shipmentNumber}.json`;
      a.click();
      URL.revokeObjectURL(url);
      onStateUpdate(data, "Exported Broker-Ready Audit Pack JSON.");
    } catch (err) {
      onError(err instanceof Error ? err.message : "Export failed.");
    }
  };

  return (
    <div>
      <div className="section-header">
        <div>
          <h2 className="section-title">06 / Trade, Customs &amp; EU CBAM Compliance Vault</h2>
          <p className="section-desc">
            3-Way cross-document discrepancy audit, 19 U.S.C. § 1592 exposure calculator, EU CBAM 2026 ETS liability engine, and tamper-evident SHA-256 AuditChain.
          </p>
        </div>
        <div className="btn-row">
          <button type="button" className="btn btn-amber" disabled={busy} onClick={() => handleReconcile()}>
            <FileSearch size={14} /> Run Reconciliation
          </button>
          <button type="button" className="btn btn-primary" onClick={handleExportPack}>
            <Download size={14} /> Export Broker Audit Pack
          </button>
        </div>
      </div>

      {/* Mandatory HITL Customs Broker Boundary */}
      <div className="callout amber mb-16">
        <h3 className="callout-title">
          <Lock size={15} /> HITL Boundary: Licensed Customs Broker Signoff Required
        </h3>
        <p style={{ margin: 0, fontSize: 12.5 }}>
          {report?.brokerAdvisoryCitation ??
            "CBP Ruling HQ H350722 (2025) & 19 C.F.R. Part 111 — Automated tariff classification and trade reconciliation are strictly decision-support tools. Final HS/CN classification and entry filings MUST be signed off by a licensed customs broker."}
        </p>
      </div>

      {/* 3-Way Document Dossier & Discrepancies */}
      <div className="split-grid mb-16">
        <div className="panel">
          <div className="panel-header">
            <h3 className="panel-title">
              5-Document Export Dossier — {data.tradeDossier.shipmentNumber}
            </h3>
            <span className={`badge ${report?.status === "critical_stop" ? "crimson" : report?.status === "hold_required" ? "amber" : "emerald"}`}>
              {report?.status.replace("_", " ").toUpperCase() ?? "PENDING"}
            </span>
          </div>
          <div className="table-wrap">
            <table className="tech-table">
              <thead>
                <tr>
                  <th>Document</th>
                  <th>Doc #</th>
                  <th>Incoterms</th>
                  <th>Qty</th>
                  <th>Gross kg</th>
                  <th>Primary HS</th>
                  <th>CBAM Data</th>
                </tr>
              </thead>
              <tbody>
                {data.tradeDossier.documents.map((doc) => (
                  <tr key={doc.id}>
                    <td>
                      <strong>{DOC_LABELS[doc.docType] ?? doc.docType}</strong>
                      <div style={{ fontSize: 11, color: "var(--text-subtle)" }}>{doc.issuer}</div>
                    </td>
                    <td className="mono">{doc.docNumber}</td>
                    <td className="mono">{doc.incoterms}</td>
                    <td className="mono">{doc.declaredTotalQuantity}</td>
                    <td className="mono">{doc.declaredGrossWeightKg.toFixed(0)}</td>
                    <td className="mono">{doc.primaryHsCode}</td>
                    <td>
                      <span className={`badge ${doc.cbamPlantDataVerified ? "emerald" : "crimson"}`}>
                        {doc.cbamPlantDataVerified ? "Verified" : "Missing"}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="panel-body btn-row" style={{ borderTop: "1px solid var(--border-grid)", background: "var(--bg-panel-alt)" }}>
            <button
              type="button"
              className="btn btn-sm"
              disabled={busy}
              onClick={() => handleReconcile({ patchGrossWeightKg: 6890 })}
            >
              Simulate Re-Weigh Fix (6,890 kg)
            </button>
            <button
              type="button"
              className="btn btn-sm"
              disabled={busy}
              onClick={() => handleReconcile({ verifyMillCbamData: true })}
            >
              Attach Verified Mill CBAM Data
            </button>
          </div>
        </div>

        <div className="panel">
          <div className="panel-header">
            <h3 className="panel-title" style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
              <Scale size={15} /> 19 U.S.C. § 1592 &amp; Demurrage Exposure
            </h3>
          </div>
          <div className="panel-body">
            {report ? (
              <>
                <div className="kpi-grid" style={{ gridTemplateColumns: "1fr 1fr", marginBottom: 12 }}>
                  <div className="kpi-card crimson">
                    <div className="kpi-label">§ 1592 Negligence (20–40%)</div>
                    <div className="kpi-value" style={{ fontSize: 17 }}>
                      {formatUsd(report.penaltyExposureLowUsd, 0)}–{formatUsd(report.penaltyExposureHighUsd, 0)}
                    </div>
                    <div className="kpi-sub">2× duty loss: {formatUsd(report.penaltyTwoXDutyUsd, 0)}</div>
                  </div>
                  <div className="kpi-card amber">
                    <div className="kpi-label">Container Demurrage Risk</div>
                    <div className="kpi-value" style={{ fontSize: 17 }}>
                      {formatUsd(report.demurrageRiskUsd, 0)}
                    </div>
                    <div className="kpi-sub">{data.tradeDossier.estimatedHoldDays}d hold @ ${data.tradeDossier.estimatedDemurragePerDayUsd}/d</div>
                  </div>
                </div>
                <div style={{ fontSize: 12, color: "var(--text-muted)", marginBottom: 10 }}>{report.summary}</div>
                <div className="card-stack" style={{ maxHeight: 310, overflowY: "auto" }}>
                  {report.discrepancies.map((d) => (
                    <div key={d.id} className={`sub-card ${d.severity === "critical" ? "critical" : d.severity === "high" ? "high" : "medium"}`}>
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6 }}>
                        <strong style={{ fontSize: 12.5 }}>{d.title}</strong>
                        <span className={`badge ${severityBadgeClass(d.severity)}`}>{d.severity}</span>
                      </div>
                      <div className="mono" style={{ fontSize: 11, marginTop: 3, color: "var(--text-primary)" }}>
                        {d.expectedValue} vs {d.actualValue}
                      </div>
                      <div style={{ fontSize: 11.5, color: "var(--text-muted)", marginTop: 3 }}>{d.regulatoryCitation}</div>
                      <div style={{ fontSize: 11.5, marginTop: 4 }}>
                        <ShieldAlert size={11} style={{ verticalAlign: "middle", marginRight: 4, color: "var(--accent-amber)" }} />
                        {d.remediationAction}
                      </div>
                    </div>
                  ))}
                </div>
              </>
            ) : (
              <div className="empty-state">Click Run Reconciliation to inspect the export dossier.</div>
            )}
          </div>
        </div>
      </div>

      {/* EU CBAM 2026 ETS Calculator */}
      <div className="panel mb-16">
        <div className="panel-header">
          <h3 className="panel-title">EU CBAM 2026 ETS Certificate Calculator (Actual vs. EU Default)</h3>
          <div className="btn-row">
            {(["Q1", "Q2", "Q3"] as CbamQuarter[]).map((q) => (
              <button
                key={q}
                type="button"
                className={`btn btn-sm ${quarter === q ? "btn-primary" : ""}`}
                onClick={() => {
                  setQuarter(q);
                  void handleCbamCalc(q, useActualData);
                }}
              >
                2026 {q} ({q === "Q1" ? "€75.36" : q === "Q2" ? "€75.28" : "€82.32"})
              </button>
            ))}
          </div>
        </div>
        <div className="panel-body">
          <div className="btn-row mb-12">
            <div className="field" style={{ width: 150 }}>
              <label>Shipment Units</label>
              <input type="number" min="1" value={shipmentUnits} onChange={(e) => setShipmentUnits(e.target.value)} />
            </div>
            <label style={{ display: "inline-flex", alignItems: "center", gap: 6, marginTop: 18, fontSize: 12.5 }}>
              <input
                type="checkbox"
                checked={useActualData}
                onChange={(e) => {
                  setUseActualData(e.target.checked);
                  void handleCbamCalc(quarter, e.target.checked);
                }}
              />
              Use verified plant emissions where available
            </label>
            <button type="button" className="btn btn-amber btn-sm" style={{ marginTop: 18 }} onClick={() => void handleCbamCalc()}>
              Recalculate CBAM
            </button>
          </div>

          <div className="kpi-grid">
            <div className="kpi-card">
              <div className="kpi-label">ETS Reference Price ({cbam.quarter})</div>
              <div className="kpi-value">{formatEur(cbam.etsPriceEurPerTco2e)}</div>
              <div className="kpi-sub">per tCO₂e certificate</div>
            </div>
            <div className="kpi-card crimson">
              <div className="kpi-label">EU Default Liability</div>
              <div className="kpi-value">{formatEur(cbam.shipmentDefaultCostEur)}</div>
              <div className="kpi-sub">{cbam.shipmentDefaultEmissionsTco2e.toFixed(2)} tCO₂e shipment</div>
            </div>
            <div className="kpi-card amber">
              <div className="kpi-label">Plant-Verified Liability</div>
              <div className="kpi-value">{formatEur(cbam.shipmentActualCostEur)}</div>
              <div className="kpi-sub">{cbam.actualDataCoveragePct}% BOM coverage</div>
            </div>
            <div className="kpi-card emerald">
              <div className="kpi-label">Shipment Savings</div>
              <div className="kpi-value">{formatEur(cbam.shipmentSavingsEur)}</div>
              <div className="kpi-sub">Annual ({cbam.annualVolumeUnits.toLocaleString()}u): {formatEur(cbam.annualSavingsEur, 0)}</div>
            </div>
          </div>

          <div className="table-wrap">
            <table className="tech-table">
              <thead>
                <tr>
                  <th>Covered Part</th>
                  <th>HS / CN</th>
                  <th>Mass (t)</th>
                  <th>Actual Factor</th>
                  <th>Default Factor</th>
                  <th>Actual €</th>
                  <th>Default €</th>
                  <th>Savings €</th>
                </tr>
              </thead>
              <tbody>
                {cbam.lines.map((line) => (
                  <tr key={line.partNumber}>
                    <td>
                      <span className="code-pill">{line.partNumber}</span>{" "}
                      {line.usedActualData ? (
                        <span className="badge emerald">Plant Actual</span>
                      ) : (
                        <span className="badge crimson">EU Default</span>
                      )}
                    </td>
                    <td className="mono">{line.hsCode}</td>
                    <td className="mono">{line.shipmentMassTonnes.toFixed(3)}</td>
                    <td className="mono">{line.actualFactorTco2ePerTonne.toFixed(2)} tCO₂e/t</td>
                    <td className="mono">{line.defaultFactorTco2ePerTonne.toFixed(2)} tCO₂e/t</td>
                    <td className="mono">{formatEur(line.actualCostEur)}</td>
                    <td className="mono">{formatEur(line.defaultCostEur)}</td>
                    <td className="mono" style={{ fontWeight: 700, color: line.savingsEur > 0 ? "var(--status-emerald)" : "var(--text-muted)" }}>
                      {formatEur(line.savingsEur)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Tamper-Evident AuditChain Log */}
      <div className="panel">
        <div className="panel-header">
          <h3 className="panel-title" style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
            <ShieldCheck size={15} /> Tamper-Evident SHA-256 AuditChain ({auditEntries.length} Entries)
          </h3>
          <div className="btn-row">
            <input
              placeholder="Search actor, action, part..."
              value={auditSearch}
              onChange={(e) => setAuditSearch(e.target.value)}
              style={{ padding: "5px 9px", border: "1px solid var(--border-strong)", fontSize: 12 }}
            />
            <button type="button" className="btn btn-sm btn-emerald" disabled={busy} onClick={handleVerifyAudit}>
              <CheckCircle2 size={12} /> Verify Integrity
            </button>
          </div>
        </div>
        {verifyBanner && (
          <div
            className={`callout ${verifyBanner.valid ? "emerald" : "crimson"}`}
            style={{ borderLeftWidth: 0, borderRightWidth: 0, borderTopWidth: 0 }}
          >
            <strong className="mono" style={{ fontSize: 12 }}>
              {verifyBanner.valid
                ? `INTEGRITY VALID — ${verifyBanner.count} SHA-256 chained records verified from genesis.`
                : `INTEGRITY BROKEN at index ${verifyBanner.brokenAtIndex}: ${verifyBanner.reason}`}
            </strong>
          </div>
        )}
        <div className="table-wrap" style={{ maxHeight: 300, overflowY: "auto" }}>
          <table className="tech-table">
            <thead>
              <tr>
                <th>#</th>
                <th>Timestamp</th>
                <th>Actor</th>
                <th>Action</th>
                <th>Target</th>
                <th>Outcome</th>
                <th>Hash (Prefix)</th>
              </tr>
            </thead>
            <tbody>
              {filteredAudit.map((entry) => (
                <tr key={entry.id}>
                  <td className="mono">{entry.index}</td>
                  <td className="mono" style={{ whiteSpace: "nowrap" }}>{formatDateTime(entry.timestamp)}</td>
                  <td>{entry.actor}</td>
                  <td className="mono" style={{ fontSize: 11 }}>{entry.action}</td>
                  <td>
                    <span className="code-pill">{entry.target}</span>
                    <div style={{ fontSize: 11, color: "var(--text-muted)" }}>{entry.summary}</div>
                  </td>
                  <td>
                    <span className={`badge ${entry.outcome === "blocked" ? "crimson" : entry.outcome === "approved" ? "emerald" : "slate"}`}>
                      {entry.outcome}
                    </span>
                  </td>
                  <td className="mono" style={{ fontSize: 11, color: "var(--text-subtle)" }}>
                    {entry.hash.slice(0, 12)}…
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
