import { randomUUID } from "node:crypto";
import type {
  BomRevision,
  CbamQuarter,
  DestinationMarket,
  EcoDeltaMetric,
  EcoProposedChange,
  EcoRecord,
  EcoSignoffRole,
  EcoSimulationResult,
} from "../types/domain.js";
import { computeBomRollup, nextRevisionCode } from "./bomEngine.js";
import { round2 } from "./landedCost.js";

export const REQUIRED_ECO_ROLES: EcoSignoffRole[] = [
  "Engineering",
  "Procurement",
  "Trade Compliance",
];

function makeMetric(label: string, before: number, after: number, unit: string): EcoDeltaMetric {
  const delta = round2(after - before);
  const deltaPct = before !== 0 ? round2((delta / before) * 100) : after !== 0 ? 100 : 0;
  return {
    label,
    before: round2(before),
    after: round2(after),
    delta,
    deltaPct,
    unit,
  };
}

export function applyProposedChangeToItems(
  baseRevision: BomRevision,
  change: EcoProposedChange
): BomRevision {
  const cloned = structuredClone(baseRevision);
  const idx = cloned.items.findIndex((i) => i.id === change.targetItemId);
  if (idx === -1) {
    throw new Error(`ECO target BOM item not found: ${change.targetItemId}`);
  }
  const current = cloned.items[idx]!;
  cloned.items[idx] = {
    ...current,
    partNumber: change.newPartNumber ?? current.partNumber,
    name: change.newName ?? current.name,
    supplierId: change.newSupplierId ?? current.supplierId,
    countryOfOrigin: change.newCountryOfOrigin ?? current.countryOfOrigin,
    hsCode: change.newHsCode ?? current.hsCode,
    unitCostUsd: change.newUnitCostUsd,
    freightUsd: change.newFreightUsd ?? current.freightUsd,
    leadTimeDays: change.newLeadTimeDays,
    tariffRatePct: change.newTariffRatePct,
    weightKg: change.newWeightKg ?? current.weightKg,
    carbonKgPerUnit: change.newCarbonKgPerUnit ?? current.carbonKgPerUnit,
    cbamCovered: change.newCbamCovered ?? current.cbamCovered,
    cbamActualFactorTco2ePerTonne:
      change.newCbamActualFactorTco2ePerTonne ?? current.cbamActualFactorTco2ePerTonne,
    cbamDefaultFactorTco2ePerTonne:
      change.newCbamDefaultFactorTco2ePerTonne ?? current.cbamDefaultFactorTco2ePerTonne,
    sourceCount: change.newSourceCount ?? current.sourceCount,
    quantity: change.effectiveQuantity ?? current.quantity,
  };
  return cloned;
}

export function simulateEcoImpact(
  baseRevision: BomRevision,
  change: EcoProposedChange,
  options: {
    quarter: CbamQuarter;
    eurToUsdRate: number;
    destination: DestinationMarket;
    annualVolumeUnits: number;
  }
): EcoSimulationResult {
  const targetItem = baseRevision.items.find((i) => i.id === change.targetItemId);
  if (!targetItem) {
    throw new Error(`Target BOM item not found: ${change.targetItemId}`);
  }

  const afterRevision = applyProposedChangeToItems(baseRevision, change);
  const beforeRollup = computeBomRollup(baseRevision, options);
  const afterRollup = computeBomRollup(afterRevision, options);

  const inventoryBefore = round2(targetItem.inventoryOnHandUnits * targetItem.unitCostUsd);
  const writeOffUnits = Math.min(targetItem.inventoryOnHandUnits, Math.max(0, change.obsoleteUnitsWrittenOff));
  const inventoryExposureAfter = round2(writeOffUnits * targetItem.unitCostUsd);

  const unitCost = makeMetric("Unit Cost", beforeRollup.unitCostUsd, afterRollup.unitCostUsd, "USD");
  const landedCost = makeMetric("Landed Cost", beforeRollup.landedCostUsd, afterRollup.landedCostUsd, "USD");
  const leadTime = makeMetric(
    "Critical Lead Time",
    beforeRollup.criticalLeadTimeDays,
    afterRollup.criticalLeadTimeDays,
    "days"
  );
  const inventoryExposure = makeMetric(
    "Inventory Exposure",
    inventoryBefore,
    inventoryExposureAfter,
    "USD"
  );
  const tariffRate = makeMetric(
    "Weighted Tariff",
    beforeRollup.weightedTariffPct,
    afterRollup.weightedTariffPct,
    "%"
  );
  const cbamExposure = makeMetric(
    "EU CBAM Liability",
    beforeRollup.totalCbamEur,
    afterRollup.totalCbamEur,
    "EUR/unit"
  );

  const annualSavingsUsd = round2((beforeRollup.landedCostUsd - afterRollup.landedCostUsd) * options.annualVolumeUnits);
  const annualCbamDeltaEur = round2((afterRollup.totalCbamEur - beforeRollup.totalCbamEur) * options.annualVolumeUnits);

  const signals: string[] = [];
  if (landedCost.delta < 0) signals.push(`saves $${Math.abs(landedCost.delta).toFixed(2)}/unit landed`);
  if (landedCost.delta > 0) signals.push(`adds +$${landedCost.delta.toFixed(2)}/unit landed`);
  if (leadTime.delta < 0) signals.push(`cuts critical path by ${Math.abs(leadTime.delta)}d`);
  if (cbamExposure.delta < 0) signals.push(`cuts CBAM by €${Math.abs(cbamExposure.delta).toFixed(2)}/unit`);
  if (inventoryExposureAfter > 0) {
    signals.push(`exposes $${inventoryExposureAfter.toLocaleString("en-US")} in obsolete WIP`);
  }

  const recommendation =
    landedCost.delta <= 0 && leadTime.delta <= 0
      ? `APPROVE RECOMMENDED: ${signals.join(", ")}. Annualized landed delta: $${annualSavingsUsd.toLocaleString("en-US")}.`
      : landedCost.delta <= 15 && (leadTime.delta < 0 || cbamExposure.delta < 0)
        ? `CONDITIONAL APPROVAL: resilience/compliance trade-off (${signals.join(", ")}). Confirm WIP burn-down before cutover.`
        : `REVIEW REQUIRED: ${signals.join(", ")}. Validate with Procurement and Trade Compliance prior to release.`;

  return {
    baseRevisionCode: baseRevision.code,
    targetPartNumber: targetItem.partNumber,
    unitCost,
    landedCost,
    leadTime,
    inventoryExposure,
    tariffRate,
    cbamExposure,
    annualSavingsUsd,
    annualCbamDeltaEur,
    recommendation,
    aiMode: "deterministic-fallback",
  };
}

export function missingEcoRoles(eco: EcoRecord): EcoSignoffRole[] {
  const signed = new Set(eco.approvals.map((a) => a.role));
  return REQUIRED_ECO_ROLES.filter((role) => !signed.has(role));
}

export interface EcoApprovalOutcome {
  eco: EcoRecord;
  committedRevision?: BomRevision;
  missingRoles: EcoSignoffRole[];
}

/**
 * Adds a role approval. When Engineering + Procurement + Trade Compliance have all signed off,
 * atomically creates and returns a new immutable BOM revision (e.g., Rev C).
 */
export function recordEcoApproval(
  eco: EcoRecord,
  revisions: BomRevision[],
  approval: { role: EcoSignoffRole; approver: string; note: string }
): EcoApprovalOutcome {
  if (eco.status === "committed") {
    throw new Error(`ECO ${eco.ecoNumber} is already committed to ${eco.committedRevisionCode}.`);
  }

  const existingIdx = eco.approvals.findIndex((a) => a.role === approval.role);
  const nextApproval = {
    role: approval.role,
    approver: approval.approver,
    approvedAt: new Date().toISOString(),
    note: approval.note,
  };

  if (existingIdx >= 0) {
    eco.approvals[existingIdx] = nextApproval;
  } else {
    eco.approvals.push(nextApproval);
  }

  const remaining = missingEcoRoles(eco);
  if (remaining.length > 0) {
    eco.status = "in_review";
    return { eco, missingRoles: remaining };
  }

  const baseRev = revisions.find((r) => r.id === eco.baseRevisionId);
  if (!baseRev) {
    throw new Error(`Base revision ${eco.baseRevisionId} not found for ${eco.ecoNumber}.`);
  }
  const activeRev = revisions.find((r) => r.status === "active");
  if (activeRev && activeRev.id !== baseRev.id) {
    throw new Error(
      `CONFLICT: ${eco.ecoNumber} targets stale revision ${baseRev.code}, but active revision is ${activeRev.code}. Re-simulate on ${activeRev.code} before final signoff.`
    );
  }

  const newCode = nextRevisionCode(revisions);
  const newRevId = `rev-${newCode.toLowerCase().replace(/\s+/g, "-")}-${randomUUID().slice(0, 6)}`;
  const patched = applyProposedChangeToItems(baseRev, eco.proposedChange);
  const newRevision: BomRevision = {
    id: newRevId,
    code: newCode,
    label: `${newCode} — ${eco.title}`,
    status: "active",
    createdAt: new Date().toISOString(),
    createdBy: `ECO Engine (${eco.ecoNumber})`,
    changeSummary: `Atomic commit from ${eco.ecoNumber}: ${eco.reason}`,
    sourceEcoId: eco.id,
    items: patched.items,
  };

  // Mark prior active revisions as superseded (keeping their items immutable)
  for (const rev of revisions) {
    if (rev.status === "active") {
      rev.status = "superseded";
    }
  }
  revisions.push(newRevision);

  eco.status = "committed";
  eco.committedRevisionId = newRevision.id;
  eco.committedRevisionCode = newRevision.code;

  return {
    eco,
    committedRevision: newRevision,
    missingRoles: [],
  };
}
