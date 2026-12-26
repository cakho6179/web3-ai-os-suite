import { randomUUID } from "node:crypto";
import type { Severity } from "@hackathon/core";
import type {
  BomRevision,
  CapaRecord,
  EcoProposedChange,
  EcoRecord,
  ProductionLot,
  QualityDefect,
  Supplier,
} from "../types/domain.js";
import { round2 } from "./landedCost.js";

export interface LogDefectInput {
  lotId: string;
  partNumber: string;
  defectType: QualityDefect["defectType"];
  severity: Severity;
  unitsAffected: number;
  description: string;
  reportedBy: string;
}

export interface LogDefectResult {
  defect: QualityDefect;
  capa: CapaRecord;
}

function buildRootCause(defectType: QualityDefect["defectType"], partName: string): string {
  switch (defectType) {
    case "Thermal Derating":
      return `Insufficient thermal dissipation or die-attach variance suspected in ${partName}; audit reflow profile & TIM thickness.`;
    case "Dimensional Out-of-Spec":
      return `Extrusion/machining die wear or fixture drift on ${partName}; verify SPC CpK records against GD&T drawing.`;
    case "Solder Void":
      return `Stencil aperture wear or reflow peak soak excursion impacting ${partName} joint reliability.`;
    case "Insulation Breakdown":
      return `Dielectric contamination or varnish pin-holing detected on ${partName}; enforce hi-pot 100% gate.`;
    case "Corrosion / Coating":
      return `Anodizing bath drift or chromate conversion rinse defect affecting salt-spray resistance on ${partName}.`;
    case "Firmware Fault":
      return `Regression in bootloader calibration tables or CRC check during flashing of ${partName}.`;
  }
}

export function logQualityDefect(
  input: LogDefectInput,
  context: {
    lots: readonly ProductionLot[];
    revisions: readonly BomRevision[];
    suppliers: readonly Supplier[];
    existingDefectCount: number;
    existingCapaCount: number;
  }
): LogDefectResult {
  const lot = context.lots.find((l) => l.id === input.lotId);
  if (!lot) {
    throw new Error(`Production lot not found: ${input.lotId}`);
  }

  const revision = context.revisions.find((r) => r.id === lot.revisionId);
  if (!revision) {
    throw new Error(`BOM revision ${lot.revisionId} linked to lot ${lot.lotCode} not found.`);
  }

  const part = revision.items.find((i) => i.partNumber === input.partNumber);
  if (!part) {
    throw new Error(`Part ${input.partNumber} not found in BOM ${revision.code}.`);
  }

  const supplier = context.suppliers.find((s) => s.id === part.supplierId);
  const supplierLot =
    lot.supplierLotMap[part.partNumber] ??
    `${part.supplierLotPattern}-${lot.lotCode.slice(-4)}`;

  const unitsAffected = Math.min(lot.batchQuantity, Math.max(1, input.unitsAffected));
  const yieldLossPct = round2((unitsAffected / lot.batchQuantity) * 100);
  // Scrap cost includes direct component cost plus estimated assembly/rework burden factor (1.35x)
  const scrapCostUsd = round2(unitsAffected * part.unitCostUsd * part.quantity * 1.35);

  const defectId = `def-${randomUUID().slice(0, 8)}`;
  const capaId = `capa-${randomUUID().slice(0, 8)}`;
  const defectCode = `NCR-${String(context.existingDefectCount + 101)}`;
  const capaNumber = `CAPA-${String(context.existingCapaCount + 201)}`;
  const now = new Date().toISOString();

  const defect: QualityDefect = {
    id: defectId,
    defectCode,
    lotId: lot.id,
    lotCode: lot.lotCode,
    revisionId: revision.id,
    revisionCode: revision.code,
    partNumber: part.partNumber,
    partName: part.name,
    supplierId: part.supplierId,
    supplierName: supplier?.name ?? part.supplierId,
    supplierLot,
    defectType: input.defectType,
    severity: input.severity,
    unitsAffected,
    batchQuantity: lot.batchQuantity,
    yieldLossPct,
    scrapCostUsd,
    description: input.description,
    reportedBy: input.reportedBy,
    reportedAt: now,
    capaId,
  };

  const capa: CapaRecord = {
    id: capaId,
    capaNumber,
    defectId,
    defectCode,
    lotCode: lot.lotCode,
    revisionCode: revision.code,
    partNumber: part.partNumber,
    partName: part.name,
    supplierId: part.supplierId,
    supplierLot,
    rootCauseHypothesis: buildRootCause(input.defectType, part.name),
    containmentAction: `Quarantine remaining stock from supplier lot ${supplierLot} and place 100% incoming inspection hold.`,
    correctiveAction: `Evaluate qualified alternate or process ECO for ${part.partNumber} on ${revision.code} to restore yield ≥ 99.2%.`,
    status: "open",
    priority: input.severity,
    createdAt: now,
  };

  return { defect, capa };
}

export function buildEcoProposalFromCapa(
  capa: CapaRecord,
  activeRevision: BomRevision
): { title: string; reason: string; proposedChange: EcoProposedChange } {
  const item = activeRevision.items.find((i) => i.partNumber === capa.partNumber);
  if (!item) {
    throw new Error(`Part ${capa.partNumber} from ${capa.capaNumber} not present in ${activeRevision.code}.`);
  }
  const bestAlt = item.alternates[0];

  const proposedChange: EcoProposedChange = bestAlt
    ? {
        targetItemId: item.id,
        partNumber: item.partNumber,
        newPartNumber: bestAlt.partNumber,
        newName: bestAlt.name,
        newSupplierId: bestAlt.supplierId,
        newCountryOfOrigin: bestAlt.country,
        newHsCode: bestAlt.hsCode,
        newUnitCostUsd: bestAlt.unitCostUsd,
        newFreightUsd: bestAlt.freightUsd,
        newLeadTimeDays: bestAlt.leadTimeDays,
        newTariffRatePct: bestAlt.tariffRatePct,
        newWeightKg: bestAlt.weightKg,
        newCarbonKgPerUnit: bestAlt.carbonKgPerUnit,
        newCbamCovered: bestAlt.cbamCovered,
        newCbamActualFactorTco2ePerTonne: bestAlt.cbamActualFactorTco2ePerTonne,
        newCbamDefaultFactorTco2ePerTonne: bestAlt.cbamDefaultFactorTco2ePerTonne,
        newSourceCount: Math.max(2, item.sourceCount),
        obsoleteUnitsWrittenOff: Math.min(item.inventoryOnHandUnits, 120),
      }
    : {
        targetItemId: item.id,
        partNumber: item.partNumber,
        newUnitCostUsd: round2(item.unitCostUsd * 1.03),
        newFreightUsd: item.freightUsd,
        newLeadTimeDays: Math.max(5, item.leadTimeDays - 2),
        newTariffRatePct: item.tariffRatePct,
        newCarbonKgPerUnit: item.carbonKgPerUnit,
        newCbamActualFactorTco2ePerTonne: item.cbamActualFactorTco2ePerTonne,
        newSourceCount: Math.max(2, item.sourceCount),
        obsoleteUnitsWrittenOff: Math.min(item.inventoryOnHandUnits, 60),
      };

  return {
    title: bestAlt
      ? `CAPA Remediation: Qualify ${bestAlt.partNumber} for ${item.partNumber}`
      : `CAPA Process Upgrade: Harden Spec on ${item.partNumber}`,
    reason: `Spawned from ${capa.capaNumber} (${capa.defectCode}, lot ${capa.lotCode}, supplier lot ${capa.supplierLot}): ${capa.rootCauseHypothesis}`,
    proposedChange,
  };
}

export function nextEcoNumber(ecos: readonly EcoRecord[]): string {
  return `ECO-${2026}-${String(ecos.length + 11).padStart(3, "0")}`;
}
