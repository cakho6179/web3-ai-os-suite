import { randomUUID } from "node:crypto";
import {
  CBAM_ETS_PRICE_EUR_PER_TCO2E,
  type BomRevision,
  type CbamCalculationResult,
  type CbamLineCalculation,
  type CbamQuarter,
  type DiscrepancyFinding,
  type ReconciliationReport,
  type TradeDossier,
} from "../types/domain.js";
import { round2, round4 } from "./landedCost.js";

const BROKER_CITATIONS =
  "CBP Ruling HQ H350722 (2025) & 19 C.F.R. Part 111 — Final HS/CN tariff classification and customs entry filing MUST be reviewed and signed off by a licensed customs broker.";

function normalizeHsHeading(hs: string): string {
  return hs.replace(/[^\d]/g, "").slice(0, 4);
}

/**
 * Deterministic 3-Way+ Cross-Document Reconciliation across:
 *   Commercial Invoice ↔ Packing List ↔ Bill of Lading ↔ Certificate of Origin ↔ Mill Test Certificate
 * Estimates 19 U.S.C. § 1592 negligence exposure (20–40% of dutiable value / 2× loss of duty)
 * plus container demurrage risk while strictly enforcing the HITL licensed-broker boundary.
 */
export function runTradeReconciliation(dossier: TradeDossier): ReconciliationReport {
  const discrepancies: DiscrepancyFinding[] = [];
  const byType = new Map(dossier.documents.map((doc) => [doc.docType, doc]));

  const invoice = byType.get("commercial_invoice");
  const packing = byType.get("packing_list");
  const bol = byType.get("bill_of_lading");
  const coo = byType.get("certificate_of_origin");
  const mtc = byType.get("mill_test_certificate");

  // 1. Gross & net weight mismatch checks across CI, PL, BL
  if (invoice && packing && Math.abs(invoice.declaredGrossWeightKg - packing.declaredGrossWeightKg) > 5) {
    const diff = round2(Math.abs(invoice.declaredGrossWeightKg - packing.declaredGrossWeightKg));
    discrepancies.push({
      id: `disc-${randomUUID().slice(0, 8)}`,
      code: "TRD-WT-001",
      category: "WEIGHT_MISMATCH",
      severity: diff > 100 ? "high" : "medium",
      title: "Gross Weight Mismatch: Invoice vs. Packing List",
      documentsCompared: ["commercial_invoice", "packing_list"],
      field: "declaredGrossWeightKg",
      expectedValue: `${packing.declaredGrossWeightKg.toFixed(1)} kg (PL)`,
      actualValue: `${invoice.declaredGrossWeightKg.toFixed(1)} kg (CI)`,
      varianceSummary: `Δ ${diff} kg gross weight discrepancy exceeds ±5 kg tolerance.`,
      regulatoryCitation: "19 C.F.R. § 141.86(a) / EU UCC Art. 163",
      remediationAction: "Re-weigh palletized cargo at HAI PHONG gate and reissue aligned CI/PL before AMS/ENS cutoff.",
      estimatedDutyImpactUsd: round2(diff * 1.45),
    });
  }

  if (packing && bol && Math.abs(packing.declaredGrossWeightKg - bol.declaredGrossWeightKg) > 5) {
    const diff = round2(Math.abs(packing.declaredGrossWeightKg - bol.declaredGrossWeightKg));
    discrepancies.push({
      id: `disc-${randomUUID().slice(0, 8)}`,
      code: "TRD-WT-002",
      category: "WEIGHT_MISMATCH",
      severity: diff > 100 ? "high" : "medium",
      title: "Manifest Weight Variance: Packing List vs. Bill of Lading",
      documentsCompared: ["packing_list", "bill_of_lading"],
      field: "declaredGrossWeightKg",
      expectedValue: `${bol.declaredGrossWeightKg.toFixed(1)} kg (B/L)`,
      actualValue: `${packing.declaredGrossWeightKg.toFixed(1)} kg (PL)`,
      varianceSummary: `Δ ${diff} kg variance between carrier VGM manifest and factory packing list.`,
      regulatoryCitation: "SOLAS VGM Regulation & CBP 24-Hour Rule",
      remediationAction: "Submit carrier B/L amendment matching verified VGM ticket prior to vessel departure.",
      estimatedDutyImpactUsd: round2(diff * 0.9),
    });
  }

  // 2. Quantity discrepancies across CI, PL, BL
  if (invoice && packing && invoice.declaredTotalQuantity !== packing.declaredTotalQuantity) {
    const diff = Math.abs(invoice.declaredTotalQuantity - packing.declaredTotalQuantity);
    discrepancies.push({
      id: `disc-${randomUUID().slice(0, 8)}`,
      code: "TRD-QTY-001",
      category: "QUANTITY_MISMATCH",
      severity: "high",
      title: "Unit Quantity Discrepancy: Invoice vs. Packing List",
      documentsCompared: ["commercial_invoice", "packing_list"],
      field: "declaredTotalQuantity",
      expectedValue: `${invoice.declaredTotalQuantity} units (CI)`,
      actualValue: `${packing.declaredTotalQuantity} units (PL)`,
      varianceSummary: `Δ ${diff} units mismatch creates customs short-shipment/undeclared goods exposure.`,
      regulatoryCitation: "19 U.S.C. § 1592(a) — Material Omission/Misstatement",
      remediationAction: "Audit container tally sheet and issue corrected Commercial Invoice or split entry.",
      estimatedDutyImpactUsd: round2(diff * 185),
    });
  }

  if (invoice && bol && invoice.declaredTotalQuantity !== bol.declaredTotalQuantity) {
    const diff = Math.abs(invoice.declaredTotalQuantity - bol.declaredTotalQuantity);
    discrepancies.push({
      id: `disc-${randomUUID().slice(0, 8)}`,
      code: "TRD-QTY-002",
      category: "QUANTITY_MISMATCH",
      severity: "medium",
      title: "Quantity Variance: Invoice vs. Bill of Lading",
      documentsCompared: ["commercial_invoice", "bill_of_lading"],
      field: "declaredTotalQuantity",
      expectedValue: `${invoice.declaredTotalQuantity} units (CI)`,
      actualValue: `${bol.declaredTotalQuantity} units (B/L)`,
      varianceSummary: `Δ ${diff} units between billed units and B/L count.`,
      regulatoryCitation: "19 C.F.R. § 141.86",
      remediationAction: "Confirm master carton count with freight forwarder and amend B/L line items.",
      estimatedDutyImpactUsd: round2(diff * 120),
    });
  }

  // 3. Value discrepancy CI vs line sum
  if (invoice) {
    const lineSum = round2(invoice.lines.reduce((acc, line) => acc + line.lineValueUsd, 0));
    if (Math.abs(lineSum - invoice.declaredTotalValueUsd) > 1) {
      const diff = round2(Math.abs(lineSum - invoice.declaredTotalValueUsd));
      discrepancies.push({
        id: `disc-${randomUUID().slice(0, 8)}`,
        code: "TRD-VAL-001",
        category: "VALUE_MISMATCH",
        severity: "high",
        title: "Invoice Header vs. Line-Item Valuation Mismatch",
        documentsCompared: ["commercial_invoice"],
        field: "declaredTotalValueUsd",
        expectedValue: `$${lineSum.toLocaleString("en-US")}`,
        actualValue: `$${invoice.declaredTotalValueUsd.toLocaleString("en-US")}`,
        varianceSummary: `Declared total differs from line sum by $${diff.toLocaleString("en-US")}.`,
        regulatoryCitation: "19 U.S.C. § 1401a Transaction Value",
        remediationAction: "Reconcile unit prices and tooling amortization across invoice lines before filing.",
        estimatedDutyImpactUsd: round2(diff * (dossier.estimatedDutyRatePct / 100)),
      });
    }
  }

  // 4. Incoterms conflict across docs
  const incotermDocs = [invoice, packing, bol, coo].filter(Boolean);
  const incotermsSet = new Set(incotermDocs.map((d) => d!.incoterms.toUpperCase()));
  if (incotermsSet.size > 1) {
    discrepancies.push({
      id: `disc-${randomUUID().slice(0, 8)}`,
      code: "TRD-INC-001",
      category: "INCOTERMS_CONFLICT",
      severity: "medium",
      title: "Incoterms Conflict Across Export Dossier",
      documentsCompared: incotermDocs.map((d) => d!.docType),
      field: "incoterms",
      expectedValue: `${invoice?.incoterms ?? "CIF"} (Commercial Invoice)`,
      actualValue: Array.from(incotermsSet).join(" / "),
      varianceSummary: "Conflicting Incoterms distort freight/insurance add-backs in customs value.",
      regulatoryCitation: "ICC Incoterms 2020 / EU UCC Art. 71",
      remediationAction: "Align sales contract, invoice, and B/L to a single Incoterm rule prior to entry.",
      estimatedDutyImpactUsd: round2(dossier.containerValueUsd * 0.012),
    });
  }

  // 5. HS / CN Chapter-Note classification conflicts (CI vs CoO / MTC)
  if (invoice && coo) {
    const cooByPart = new Map(coo.lines.map((line) => [line.partNumber, line]));
    for (const ciLine of invoice.lines) {
      const cooLine = cooByPart.get(ciLine.partNumber);
      if (!cooLine) continue;
      if (normalizeHsHeading(ciLine.hsCode) !== normalizeHsHeading(cooLine.hsCode)) {
        discrepancies.push({
          id: `disc-${randomUUID().slice(0, 8)}`,
          code: "TRD-HS-001",
          category: "HS_CHAPTER_CONFLICT",
          severity: "critical",
          title: `HS/CN Chapter-Note Conflict on ${ciLine.partNumber}`,
          documentsCompared: ["commercial_invoice", "certificate_of_origin"],
          field: `lines[${ciLine.partNumber}].hsCode`,
          expectedValue: `${cooLine.hsCode} (CoO — ${cooLine.chapterNoteTag ?? "origin ruling"})`,
          actualValue: `${ciLine.hsCode} (CI — ${ciLine.chapterNoteTag ?? "invoice claim"})`,
          varianceSummary: `Different 4-digit HS headings (${normalizeHsHeading(ciLine.hsCode)} vs ${normalizeHsHeading(cooLine.hsCode)}) trigger duty differential & Section 301/CBAM misclassification risk.`,
          regulatoryCitation: "GRI 1 & Chapter 76/85 Note Conflict • CBP Ruling HQ H350722",
          remediationAction:
            "Escalate to Licensed Customs Broker for binding tariff classification opinion (e.g., 7604 vs 8504.90 parts-of-inverter). DO NOT auto-file.",
          estimatedDutyImpactUsd: round2(ciLine.lineValueUsd * 0.145),
        });
      }
      if (ciLine.countryOfOrigin !== cooLine.countryOfOrigin) {
        discrepancies.push({
          id: `disc-${randomUUID().slice(0, 8)}`,
          code: "TRD-ORG-001",
          category: "ORIGIN_CONFLICT",
          severity: "high",
          title: `Country of Origin Conflict on ${ciLine.partNumber}`,
          documentsCompared: ["commercial_invoice", "certificate_of_origin"],
          field: `lines[${ciLine.partNumber}].countryOfOrigin`,
          expectedValue: `${cooLine.countryOfOrigin} (CoO)`,
          actualValue: `${ciLine.countryOfOrigin} (CI)`,
          varianceSummary: "Preferential EVFTA/USMCA tariff treatment may be denied on origin mismatch.",
          regulatoryCitation: "EVFTA Protocol 1 / 19 C.F.R. Part 102",
          remediationAction: "Verify substantial transformation BOM percentage and update origin statement.",
          estimatedDutyImpactUsd: round2(ciLine.lineValueUsd * 0.08),
        });
      }
    }
  }

  // 6. Missing CBAM plant-verified precursor data on Mill Test Certificate
  if (mtc) {
    const missingLines = mtc.lines.filter(
      (line) =>
        line.cbamPrecursorEmissionsTco2ePerTonne === null ||
        line.cbamPrecursorEmissionsTco2ePerTonne === undefined
    );
    if (!mtc.cbamPlantDataVerified || missingLines.length > 0) {
      const impactedParts = missingLines.map((l) => l.partNumber).join(", ") || "primary alloy lots";
      discrepancies.push({
        id: `disc-${randomUUID().slice(0, 8)}`,
        code: "TRD-CBAM-001",
        category: "CBAM_PRECURSOR_MISSING",
        severity: "high",
        title: "Missing EU CBAM Plant-Verified Precursor Emissions Data",
        documentsCompared: ["mill_test_certificate", "commercial_invoice"],
        field: "cbamPrecursorEmissionsTco2ePerTonne",
        expectedValue: "Verified smelter/mill embedded emissions (tCO₂e/t)",
        actualValue: `Unverified / null on ${impactedParts}`,
        varianceSummary:
          "EU CBAM definitive regime (2026) defaults unverified aluminium/steel imports to punitive EU fallback emission factors.",
        regulatoryCitation: "Regulation (EU) 2023/956 (CBAM Art. 7 & Annex IV)",
        remediationAction:
          "Request accredited ISO 14064 precursor emissions addendum from Tier-2 mill/extruder before Q-end CBAM declaration.",
        estimatedDutyImpactUsd: round2(missingLines.length * 4250 || 4250),
      });
    }
  }

  const estimatedDutyLossUsd = round2(
    discrepancies.reduce((acc, d) => acc + d.estimatedDutyImpactUsd, 0)
  );
  // 19 U.S.C. § 1592 negligence exposure: zero when dossier passes cleanly with no discrepancies.
  const hasDiscrepancies = discrepancies.length > 0;
  const penaltyExposureLowUsd = hasDiscrepancies ? round2(dossier.containerValueUsd * 0.2) : 0;
  const penaltyExposureHighUsd = hasDiscrepancies ? round2(dossier.containerValueUsd * 0.4) : 0;
  const penaltyTwoXDutyUsd = hasDiscrepancies ? round2(estimatedDutyLossUsd * 2) : 0;
  const demurrageRiskUsd = round2(
    hasDiscrepancies
      ? dossier.estimatedDemurragePerDayUsd * dossier.estimatedHoldDays
      : 0
  );

  const hasCritical = discrepancies.some((d) => d.severity === "critical");
  const status: ReconciliationReport["status"] =
    discrepancies.length === 0 ? "pass" : hasCritical ? "critical_stop" : "hold_required";

  const summary =
    discrepancies.length === 0
      ? `All ${dossier.documents.length} trade documents reconciled cleanly. Still route through licensed customs broker for final release signoff.`
      : `Detected ${discrepancies.length} cross-document discrepancy finding(s) (${discrepancies.filter((d) => d.severity === "critical").length} critical). Estimated § 1592 negligence exposure: $${penaltyExposureLowUsd.toLocaleString("en-US")}–$${penaltyExposureHighUsd.toLocaleString("en-US")} (2× duty loss: $${penaltyTwoXDutyUsd.toLocaleString("en-US")}), plus $${demurrageRiskUsd.toLocaleString("en-US")} demurrage risk. Hold entry pending licensed broker signoff.`;

  return {
    runId: `rec-${randomUUID().slice(0, 8)}`,
    dossierId: dossier.id,
    shipmentNumber: dossier.shipmentNumber,
    runAt: new Date().toISOString(),
    status,
    documentCount: dossier.documents.length,
    discrepancies,
    estimatedDutyLossUsd,
    penaltyExposureLowUsd,
    penaltyExposureHighUsd,
    penaltyTwoXDutyUsd,
    demurrageRiskUsd,
    totalExposureHighUsd: round2(penaltyExposureHighUsd + demurrageRiskUsd),
    licensedBrokerRequired: true,
    brokerAdvisoryCitation: BROKER_CITATIONS,
    summary,
    aiMode: "deterministic-fallback",
  };
}

/**
 * Deterministic EU CBAM 2026 ETS Certificate Calculator.
 * Compares plant-verified actual embedded emissions (tCO2e/t) vs punitive EU default values
 * at official 2026 quarterly ETS reference prices (Q1: €75.36, Q2: €75.28, Q3: €82.32/tCO2e).
 */
export function calculateCbamExposure(
  revision: BomRevision,
  options: {
    quarter: CbamQuarter;
    shipmentUnits: number;
    annualVolumeUnits: number;
    useActualData: boolean;
  }
): CbamCalculationResult {
  const etsPrice = CBAM_ETS_PRICE_EUR_PER_TCO2E[options.quarter];
  const childrenByParent = new Map<string | null, typeof revision.items>();
  for (const item of revision.items) {
    const bucket = childrenByParent.get(item.parentId) ?? [];
    bucket.push(item);
    childrenByParent.set(item.parentId, bucket);
  }

  // Recursively multiply ancestor sub-assembly quantities down the BOM tree.
  const leafEntries: Array<{ item: (typeof revision.items)[number]; effectiveQty: number }> = [];
  const visit = (node: (typeof revision.items)[number], parentQty: number, visited: Set<string>) => {
    if (visited.has(node.id)) return;
    visited.add(node.id);
    const effectiveQty = parentQty * node.quantity;
    const children = childrenByParent.get(node.id) ?? [];
    if (children.length === 0) {
      if (node.cbamCovered) {
        leafEntries.push({ item: node, effectiveQty });
      }
      return;
    }
    for (const child of children) {
      visit(child, effectiveQty, visited);
    }
  };
  const roots = childrenByParent.get(null) ?? [];
  for (const root of roots) {
    visit(root, 1, new Set<string>());
  }

  let shipmentActualEmissionsTco2e = 0;
  let shipmentDefaultEmissionsTco2e = 0;
  let shipmentActualCostEur = 0;
  let shipmentDefaultCostEur = 0;
  let verifiedCount = 0;

  const lines: CbamLineCalculation[] = leafEntries.map(({ item, effectiveQty }) => {
    const massTonnesPerUnit = round4((item.weightKg * effectiveQty) / 1000);
    const shipmentMassTonnes = round4(massTonnesPerUnit * options.shipmentUnits);
    const hasVerifiedActual = options.useActualData && item.cbamActualFactorTco2ePerTonne > 0;
    if (hasVerifiedActual) verifiedCount += 1;

    const actualFactor = hasVerifiedActual
      ? item.cbamActualFactorTco2ePerTonne
      : item.cbamDefaultFactorTco2ePerTonne;
    const defaultFactor = item.cbamDefaultFactorTco2ePerTonne;

    const actualEmissions = round4(shipmentMassTonnes * actualFactor);
    const defaultEmissions = round4(shipmentMassTonnes * defaultFactor);
    const actualCostEur = round2(actualEmissions * etsPrice);
    const defaultCostEur = round2(defaultEmissions * etsPrice);
    const savingsEur = round2(defaultCostEur - actualCostEur);

    shipmentActualEmissionsTco2e += actualEmissions;
    shipmentDefaultEmissionsTco2e += defaultEmissions;
    shipmentActualCostEur += actualCostEur;
    shipmentDefaultCostEur += defaultCostEur;

    return {
      partNumber: item.partNumber,
      name: item.name,
      hsCode: item.hsCode,
      cbamCategory: item.cbamCategory ?? (item.hsCode.startsWith("76") ? "aluminium" : "iron_steel"),
      massTonnesPerUnit,
      shipmentMassTonnes,
      actualFactorTco2ePerTonne: actualFactor,
      defaultFactorTco2ePerTonne: defaultFactor,
      actualEmissionsTco2e: actualEmissions,
      defaultEmissionsTco2e: defaultEmissions,
      actualCostEur,
      defaultCostEur,
      savingsEur,
      usedActualData: hasVerifiedActual,
    };
  });

  const units = Math.max(1, options.shipmentUnits);
  const shipmentSavingsEur = round2(shipmentDefaultCostEur - shipmentActualCostEur);
  const perUnitActualEur = round2(shipmentActualCostEur / units);
  const perUnitDefaultEur = round2(shipmentDefaultCostEur / units);
  const perUnitSavingsEur = round2(perUnitDefaultEur - perUnitActualEur);
  const annualSavingsEur = round2(perUnitSavingsEur * options.annualVolumeUnits);
  const actualDataCoveragePct =
    leafEntries.length > 0 ? round2((verifiedCount / leafEntries.length) * 100) : 0;

  return {
    quarter: options.quarter,
    etsPriceEurPerTco2e: etsPrice,
    shipmentUnits: units,
    annualVolumeUnits: options.annualVolumeUnits,
    shipmentActualEmissionsTco2e: round4(shipmentActualEmissionsTco2e),
    shipmentDefaultEmissionsTco2e: round4(shipmentDefaultEmissionsTco2e),
    shipmentActualCostEur: round2(shipmentActualCostEur),
    shipmentDefaultCostEur: round2(shipmentDefaultCostEur),
    shipmentSavingsEur,
    perUnitActualEur,
    perUnitDefaultEur,
    perUnitSavingsEur,
    annualSavingsEur,
    actualDataCoveragePct,
    lines,
  };
}
