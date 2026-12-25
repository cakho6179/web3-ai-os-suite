import { randomUUID } from "node:crypto";
import { z } from "zod";
import type {
  BomItem,
  BomRevision,
  BomRollup,
  CbamQuarter,
  CountryCode,
  DestinationMarket,
  DigitalThreadSnapshot,
} from "../types/domain.js";
import { calculateLandedCost, round2, round4 } from "./landedCost.js";

export const COUNTRY_CODES = ["VN", "CN", "TW", "DE", "KR", "US", "JP"] as const;

export const bomItemInputSchema = z.object({
  partNumber: z.string().trim().min(2).max(40),
  name: z.string().trim().min(2).max(120),
  category: z.enum([
    "Enclosure & Structural",
    "Power Electronics",
    "Control & Logic",
    "Interconnect",
    "Thermal & Mechanical",
    "Sub-Assembly",
  ]),
  parentId: z.string().trim().min(1).nullable().optional().default(null),
  quantity: z.number().positive().max(10000),
  uom: z.enum(["ea", "kg", "set", "m"]).default("ea"),
  unitCostUsd: z.number().nonnegative().max(1_000_000),
  freightUsd: z.number().nonnegative().max(100_000).default(0),
  weightKg: z.number().nonnegative().max(10_000),
  leadTimeDays: z.number().int().nonnegative().max(730),
  tariffRatePct: z.number().min(0).max(150).default(0),
  carbonKgPerUnit: z.number().nonnegative().max(100_000).default(0),
  hsCode: z.string().trim().regex(/^\d{4,10}(\.\d{2})*$/, "HS/CN code must be 4-10 digits"),
  countryOfOrigin: z.enum(COUNTRY_CODES),
  supplierId: z.string().trim().min(1),
  supplierLotPattern: z.string().trim().min(2).max(40).optional(),
  sourceCount: z.number().int().min(1).max(20).default(1),
  cbamCovered: z.boolean().default(false),
  cbamCategory: z.enum(["aluminium", "iron_steel"]).optional(),
  cbamDefaultFactorTco2ePerTonne: z.number().nonnegative().max(50).default(0),
  cbamActualFactorTco2ePerTonne: z.number().nonnegative().max(50).default(0),
  inventoryOnHandUnits: z.number().int().nonnegative().max(1_000_000).default(0),
  notes: z.string().max(400).optional(),
});

export type BomItemInput = z.infer<typeof bomItemInputSchema>;

function buildChildrenMap(items: readonly BomItem[]): Map<string | null, BomItem[]> {
  const map = new Map<string | null, BomItem[]>();
  const validIds = new Set(items.map((item) => item.id));
  for (const item of items) {
    const parentKey = item.parentId && validIds.has(item.parentId) ? item.parentId : null;
    const bucket = map.get(parentKey) ?? [];
    bucket.push(item);
    map.set(parentKey, bucket);
  }
  return map;
}

/**
 * Computes effective quantity multiplier down the BOM hierarchy.
 * If an item is a parent sub-assembly, only leaf items carry physical purchase cost/weight/carbon;
 * sub-assembly nodes aggregate their children so costs are never double-counted.
 */
export function computeBomRollup(
  revision: BomRevision,
  options: {
    quarter: CbamQuarter;
    eurToUsdRate: number;
    destination: DestinationMarket;
  }
): BomRollup {
  const childrenMap = buildChildrenMap(revision.items);

  let unitCostUsd = 0;
  let totalFreightUsd = 0;
  let totalDutyUsd = 0;
  let totalCbamEur = 0;
  let totalCbamUsd = 0;
  let totalWeightKg = 0;
  let embeddedCarbonKgCo2e = 0;
  let tariffNumerator = 0;
  let leafCount = 0;

  interface PathResult {
    days: number;
    path: string[];
  }

  const visit = (item: BomItem, ancestorQty: number, visited: Set<string>): PathResult => {
    if (visited.has(item.id)) {
      return { days: 0, path: [] };
    }
    const nextVisited = new Set(visited);
    nextVisited.add(item.id);

    const effectiveQty = ancestorQty * item.quantity;
    const children = childrenMap.get(item.id) ?? [];

    if (children.length === 0) {
      leafCount += 1;
      const lineFob = item.unitCostUsd * effectiveQty;
      const lineFreight = item.freightUsd * effectiveQty;
      const lineWeight = item.weightKg * effectiveQty;
      const landed = calculateLandedCost({
        fobUnitUsd: lineFob,
        freightUsd: lineFreight,
        dutyRatePct: item.tariffRatePct,
        cbamCovered: item.cbamCovered,
        weightKg: lineWeight,
        cbamEmissionsTco2ePerTonne:
          item.cbamActualFactorTco2ePerTonne > 0
            ? item.cbamActualFactorTco2ePerTonne
            : item.cbamDefaultFactorTco2ePerTonne,
        quarter: options.quarter,
        eurToUsdRate: options.eurToUsdRate,
        destination: options.destination,
      });

      unitCostUsd += landed.fobUnitUsd;
      totalFreightUsd += landed.freightUsd;
      totalDutyUsd += landed.dutyUsd;
      totalCbamEur += landed.cbamEur;
      totalCbamUsd += landed.cbamUsd;
      totalWeightKg += lineWeight;
      embeddedCarbonKgCo2e += item.carbonKgPerUnit * effectiveQty;
      tariffNumerator += lineFob * item.tariffRatePct;

      return {
        days: item.leadTimeDays,
        path: [`${item.partNumber} (${item.leadTimeDays}d)`],
      };
    }

    let maxChild: PathResult = { days: 0, path: [] };
    for (const child of children) {
      const childResult = visit(child, effectiveQty, nextVisited);
      if (childResult.days > maxChild.days) {
        maxChild = childResult;
      }
    }

    return {
      days: maxChild.days + item.leadTimeDays,
      path: [`${item.partNumber} (${item.leadTimeDays}d)`, ...maxChild.path],
    };
  };

  const roots = childrenMap.get(null) ?? [];
  let critical: PathResult = { days: 0, path: [] };
  for (const root of roots) {
    const res = visit(root, 1, new Set());
    if (res.days > critical.days) {
      critical = res;
    }
  }

  const landedCostUsd = round2(unitCostUsd + totalFreightUsd + totalDutyUsd + totalCbamUsd);
  const weightedTariffPct = unitCostUsd > 0 ? round2(tariffNumerator / unitCostUsd) : 0;

  return {
    revisionId: revision.id,
    revisionCode: revision.code,
    itemCount: revision.items.length,
    leafCount,
    unitCostUsd: round2(unitCostUsd),
    totalFreightUsd: round2(totalFreightUsd),
    totalDutyUsd: round2(totalDutyUsd),
    totalCbamEur: round2(totalCbamEur),
    totalCbamUsd: round2(totalCbamUsd),
    landedCostUsd,
    totalWeightKg: round4(totalWeightKg),
    criticalLeadTimeDays: critical.days,
    criticalPath: critical.path,
    embeddedCarbonKgCo2e: round2(embeddedCarbonKgCo2e),
    weightedTariffPct,
  };
}

export function buildDigitalThreadSnapshot(
  activeRevision: BomRevision,
  baselineRevision: BomRevision,
  options: {
    quarter: CbamQuarter;
    eurToUsdRate: number;
    destination: DestinationMarket;
    lastUpdatedAt: string;
    lastEventLabel: string;
  }
): DigitalThreadSnapshot {
  const active = computeBomRollup(activeRevision, options);
  const base = computeBomRollup(baselineRevision, options);

  return {
    revisionId: active.revisionId,
    revisionCode: active.revisionCode,
    unitCostUsd: active.unitCostUsd,
    landedCostUsd: active.landedCostUsd,
    criticalLeadTimeDays: active.criticalLeadTimeDays,
    weightedTariffPct: active.weightedTariffPct,
    cbamEurPerUnit: active.totalCbamEur,
    deltas: {
      unitCostUsd: round2(active.unitCostUsd - base.unitCostUsd),
      landedCostUsd: round2(active.landedCostUsd - base.landedCostUsd),
      criticalLeadTimeDays: active.criticalLeadTimeDays - base.criticalLeadTimeDays,
      weightedTariffPct: round2(active.weightedTariffPct - base.weightedTariffPct),
      cbamEurPerUnit: round2(active.totalCbamEur - base.totalCbamEur),
    },
    baselineRevisionCode: base.revisionCode,
    lastUpdatedAt: options.lastUpdatedAt,
    lastEventLabel: options.lastEventLabel,
  };
}

export function computeNodeDepth(items: readonly BomItem[], parentId: string | null): number {
  if (!parentId) return 0;
  let depth = 0;
  let cursor: string | null = parentId;
  const byId = new Map(items.map((item) => [item.id, item]));
  const seen = new Set<string>();
  while (cursor && !seen.has(cursor)) {
    seen.add(cursor);
    const node = byId.get(cursor);
    if (!node) break;
    depth += 1;
    cursor = node.parentId;
  }
  return depth;
}

export function nextRevisionCode(revisions: readonly BomRevision[]): string {
  const letters = revisions
    .map((rev) => rev.code.replace(/^Rev\s+/i, "").trim().toUpperCase())
    .filter((code) => /^[A-Z]+$/.test(code));

  let maxIdx = 0;
  for (const code of letters) {
    let val = 0;
    for (let i = 0; i < code.length; i++) {
      val = val * 26 + (code.charCodeAt(i) - 64);
    }
    if (val > maxIdx) maxIdx = val;
  }

  let next = maxIdx + 1;
  let suffix = "";
  while (next > 0) {
    const rem = (next - 1) % 26;
    suffix = String.fromCharCode(65 + rem) + suffix;
    next = Math.floor((next - 1) / 26);
  }
  return `Rev ${suffix || "A"}`;
}

export function createBomItemFromInput(
  input: BomItemInput,
  existingItems: readonly BomItem[]
): BomItem {
  const level = computeNodeDepth(existingItems, input.parentId ?? null);
  return {
    id: `bom-${randomUUID().slice(0, 8)}`,
    partNumber: input.partNumber,
    name: input.name,
    category: input.category,
    parentId: input.parentId ?? null,
    level,
    quantity: input.quantity,
    uom: input.uom,
    unitCostUsd: input.unitCostUsd,
    freightUsd: input.freightUsd,
    weightKg: input.weightKg,
    leadTimeDays: input.leadTimeDays,
    tariffRatePct: input.tariffRatePct,
    carbonKgPerUnit: input.carbonKgPerUnit,
    hsCode: input.hsCode,
    countryOfOrigin: input.countryOfOrigin,
    supplierId: input.supplierId,
    supplierLotPattern: input.supplierLotPattern ?? `${input.partNumber.slice(0, 6)}-L`,
    sourceCount: input.sourceCount,
    cbamCovered: input.cbamCovered,
    cbamCategory: input.cbamCategory,
    cbamDefaultFactorTco2ePerTonne: input.cbamDefaultFactorTco2ePerTonne,
    cbamActualFactorTco2ePerTonne: input.cbamActualFactorTco2ePerTonne,
    inventoryOnHandUnits: input.inventoryOnHandUnits,
    notes: input.notes,
    alternates: [],
  };
}

function splitCsvLine(line: string): string[] {
  const result: string[] = [];
  let current = "";
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i]!;
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === "," && !inQuotes) {
      result.push(current.trim());
      current = "";
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

export interface BomImportResult {
  items: BomItemInput[];
  errors: string[];
  format: "csv" | "json";
}

export function parseBomImportPayload(format: "csv" | "json", payload: string): BomImportResult {
  const errors: string[] = [];
  const items: BomItemInput[] = [];

  if (format === "json") {
    let parsed: unknown;
    try {
      parsed = JSON.parse(payload);
    } catch {
      return { format, items: [], errors: ["Invalid JSON syntax in BOM import payload."] };
    }
    const rows = Array.isArray(parsed) ? parsed : [parsed];
    rows.forEach((row, index) => {
      const check = bomItemInputSchema.safeParse(row);
      if (check.success) {
        items.push(check.data);
      } else {
        const msg = check.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ");
        errors.push(`Row ${index + 1}: ${msg}`);
      }
    });
    return { format, items, errors };
  }

  const lines = payload
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);

  if (lines.length < 2) {
    return {
      format,
      items: [],
      errors: ["CSV payload must contain a header row and at least one data row."],
    };
  }

  const headers = splitCsvLine(lines[0]!).map((h) => h.trim());
  for (let i = 1; i < lines.length; i++) {
    const cells = splitCsvLine(lines[i]!);
    const raw: Record<string, unknown> = {};
    headers.forEach((header, idx) => {
      const value = cells[idx] ?? "";
      if (value === "") return;
      if (
        header === "quantity" ||
        header === "unitCostUsd" ||
        header === "freightUsd" ||
        header === "weightKg" ||
        header === "leadTimeDays" ||
        header === "tariffRatePct" ||
        header === "carbonKgPerUnit" ||
        header === "sourceCount" ||
        header === "cbamDefaultFactorTco2ePerTonne" ||
        header === "cbamActualFactorTco2ePerTonne" ||
        header === "inventoryOnHandUnits"
      ) {
        raw[header] = Number(value);
      } else if (header === "cbamCovered") {
        raw[header] = value.toLowerCase() === "true" || value === "1";
      } else if (header === "parentId" && value.toLowerCase() === "null") {
        raw[header] = null;
      } else {
        raw[header] = value;
      }
    });

    const check = bomItemInputSchema.safeParse(raw);
    if (check.success) {
      items.push(check.data);
    } else {
      const msg = check.error.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`).join("; ");
      errors.push(`CSV line ${i + 1}: ${msg}`);
    }
  }

  return { format, items, errors };
}

export function getSupplierOriginSet(items: readonly BomItem[]): CountryCode[] {
  return Array.from(new Set(items.map((item) => item.countryOfOrigin)));
}
