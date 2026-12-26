import { randomUUID } from "node:crypto";
import {
  AiAdapter,
  AuditChain,
  JsonStore,
  errResponse,
  okResponse,
  type SystemHealth,
} from "@hackathon/core";
import { Hono } from "hono";
import { cors } from "hono/cors";
import { z } from "zod";
import {
  COUNTRY_CODES,
  bomItemInputSchema,
  buildDigitalThreadSnapshot,
  computeBomRollup,
  computeNodeDepth,
  createBomItemFromInput,
  parseBomImportPayload,
} from "../engine/bomEngine.js";
import { calculateLandedCost, round2 } from "../engine/landedCost.js";
import { recordEcoApproval, simulateEcoImpact } from "../engine/ecoSimulator.js";
import {
  buildEcoProposalFromCapa,
  logQualityDefect,
  nextEcoNumber,
} from "../engine/qualityLoop.js";
import { applyAlternateSwap, buildRiskRadar } from "../engine/supplyRisk.js";
import {
  calculateCbamExposure,
  runTradeReconciliation,
} from "../engine/tradeCompliance.js";
import type {
  BomRevision,
  EcoRecord,
  ForgeStoreState,
  PurchaseOrder,
  RfqRecord,
} from "../types/domain.js";
import { createSeedState } from "./seed.js";

const SERVICE_NAME = "forge-os";
const SERVICE_VERSION = "1.0.0";
const DEFAULT_STORE_PATH = ".data/forge-os.json";

const bomPatchSchema = bomItemInputSchema.partial().extend({
  revisionId: z.string().trim().min(1).optional(),
});

const bomImportSchema = z.object({
  format: z.enum(["csv", "json"]),
  payload: z.string().min(1).max(200_000),
  revisionId: z.string().trim().min(1).optional(),
});

const swapAlternateSchema = z.object({
  alternatePartNumber: z.string().trim().min(2).max(40),
  revisionId: z.string().trim().min(1).optional(),
  actor: z.string().trim().min(1).max(80).default("Procurement Engineer"),
});

const createRfqSchema = z.object({
  partNumber: z.string().trim().min(2).max(40),
  partName: z.string().trim().min(2).max(120),
  targetQuantity: z.number().int().positive().max(1_000_000),
  destination: z.enum(["EU", "US"]).default("EU"),
  supplierIds: z.array(z.string().trim().min(1)).min(1),
  dueDate: z.string().trim().min(4).max(40),
  notes: z.string().max(400).default(""),
});

const createPoSchema = z.object({
  rfqId: z.string().trim().min(1).optional(),
  supplierId: z.string().trim().min(1),
  partNumber: z.string().trim().min(2).max(40),
  partName: z.string().trim().min(2).max(120),
  quantity: z.number().int().positive().max(1_000_000),
  fobUnitUsd: z.number().nonnegative(),
  freightUsd: z.number().nonnegative().default(0),
  dutyRatePct: z.number().min(0).max(150).default(0),
  cbamCovered: z.boolean().default(false),
  weightKg: z.number().nonnegative().default(0),
  cbamEmissionsTco2ePerTonne: z.number().nonnegative().default(0),
  incoterms: z.enum(["FOB", "CIF", "DDP", "EXW"]).default("FOB"),
  etaDays: z.number().int().positive().max(365).default(28),
  destination: z.enum(["EU", "US"]).default("EU"),
});

const ecoChangeSchema = z.object({
  targetItemId: z.string().trim().min(1),
  partNumber: z.string().trim().min(1),
  newPartNumber: z.string().trim().min(1).optional(),
  newName: z.string().trim().min(1).optional(),
  newSupplierId: z.string().trim().min(1).optional(),
  newCountryOfOrigin: z.enum(COUNTRY_CODES).optional(),
  newHsCode: z.string().trim().min(4).max(16).optional(),
  newUnitCostUsd: z.number().nonnegative(),
  newFreightUsd: z.number().nonnegative().optional(),
  newLeadTimeDays: z.number().int().nonnegative().max(730),
  newTariffRatePct: z.number().min(0).max(150),
  newCarbonKgPerUnit: z.number().nonnegative().optional(),
  newCbamActualFactorTco2ePerTonne: z.number().nonnegative().optional(),
  newSourceCount: z.number().int().min(1).max(20).optional(),
  obsoleteUnitsWrittenOff: z.number().int().nonnegative().default(0),
  effectiveQuantity: z.number().positive().optional(),
});

const simulateEcoSchema = z.object({
  baseRevisionId: z.string().trim().min(1).optional(),
  proposedChange: ecoChangeSchema,
});

const createEcoSchema = z.object({
  title: z.string().trim().min(3).max(140),
  reason: z.string().trim().min(5).max(500),
  priority: z.enum(["standard", "urgent", "critical"]).default("standard"),
  baseRevisionId: z.string().trim().min(1).optional(),
  createdBy: z.string().trim().min(1).max(80).default("Lead Engineer"),
  proposedChange: ecoChangeSchema,
});

const approveEcoSchema = z.object({
  role: z.enum(["Engineering", "Procurement", "Trade Compliance"]),
  approver: z.string().trim().min(2).max(80),
  note: z.string().max(300).default("Reviewed simulation deltas and cleared release."),
});

const defectSchema = z.object({
  lotId: z.string().trim().min(1),
  partNumber: z.string().trim().min(2).max(40),
  defectType: z.enum([
    "Thermal Derating",
    "Dimensional Out-of-Spec",
    "Solder Void",
    "Insulation Breakdown",
    "Corrosion / Coating",
    "Firmware Fault",
  ]),
  severity: z.enum(["info", "low", "medium", "high", "critical"]).default("high"),
  unitsAffected: z.number().int().positive().max(100_000),
  description: z.string().trim().min(4).max(500),
  reportedBy: z.string().trim().min(2).max(80).default("Quality Engineer"),
});

const cbamCalcSchema = z.object({
  quarter: z.enum(["Q1", "Q2", "Q3"]).default("Q3"),
  shipmentUnits: z.number().int().positive().max(1_000_000).default(300),
  useActualData: z.boolean().default(true),
  revisionId: z.string().trim().min(1).optional(),
});

const reconcileSchema = z.object({
  patchGrossWeightKg: z.number().positive().optional(),
  verifyMillCbamData: z.boolean().optional(),
});

function getRevisionOrActive(state: ForgeStoreState, revisionId?: string): BomRevision | undefined {
  const id = revisionId ?? state.activeRevisionId;
  return state.revisions.find((r) => r.id === id);
}

function formatZodError(error: z.ZodError): string {
  return error.issues.map((i) => `${i.path.join(".") || "body"}: ${i.message}`).join("; ");
}

function buildApiStatePayload(state: ForgeStoreState, aiMode: "live" | "deterministic-fallback") {
  const activeRev =
    state.revisions.find((r) => r.id === state.activeRevisionId) ??
    state.revisions[state.revisions.length - 1]!;
  const baselineRev =
    state.revisions.find((r) => r.id === state.baselineRevisionId) ?? state.revisions[0]!;

  const rollupOpts = {
    quarter: state.product.cbamQuarter,
    eurToUsdRate: state.product.eurToUsdRate,
    destination: state.product.defaultDestination,
  };

  const rollups = state.revisions.map((rev) => computeBomRollup(rev, rollupOpts));
  const digitalThread = buildDigitalThreadSnapshot(activeRev, baselineRev, {
    ...rollupOpts,
    lastUpdatedAt: state.lastUpdatedAt,
    lastEventLabel: state.lastEventLabel,
  });

  const riskRadar = buildRiskRadar(activeRev, state.suppliers, rollupOpts);

  const enrichedQuotes = state.quotes.map((quote) => {
    const supplier = state.suppliers.find((s) => s.id === quote.supplierId);
    const landed = calculateLandedCost({
      fobUnitUsd: quote.fobUnitUsd,
      freightUsd: quote.freightUsd,
      dutyRatePct: quote.dutyRatePct,
      cbamCovered: quote.cbamCovered,
      weightKg: quote.weightKg,
      cbamEmissionsTco2ePerTonne: quote.cbamEmissionsTco2ePerTonne,
      quarter: state.product.cbamQuarter,
      eurToUsdRate: state.product.eurToUsdRate,
      destination: state.product.defaultDestination,
    });
    return {
      ...quote,
      supplierName: supplier?.name ?? quote.supplierId,
      supplierCountry: supplier?.country ?? "VN",
      cbamVerifiedData: supplier?.cbamVerifiedData ?? false,
      landed,
    };
  });

  return {
    product: state.product,
    activeRevisionId: activeRev.id,
    baselineRevisionId: baselineRev.id,
    revisions: state.revisions,
    rollups,
    digitalThread,
    riskRadar,
    suppliers: state.suppliers,
    quotes: enrichedQuotes,
    rfqs: state.rfqs,
    purchaseOrders: state.purchaseOrders,
    ecos: state.ecos,
    productionLots: state.productionLots,
    defects: state.defects,
    capas: state.capas,
    tradeDossier: state.tradeDossier,
    lastCbamCalculation: state.lastCbamCalculation,
    auditVerification: AuditChain.verify(state.auditEntries),
    auditCount: state.auditEntries.length,
    aiMode,
  };
}

export function createForgeApp(storePath: string = DEFAULT_STORE_PATH) {
  const startedAt = Date.now();
  const ai = new AiAdapter();
  const store = new JsonStore<ForgeStoreState>(storePath, createSeedState());

  const appendAudit = (
    draft: ForgeStoreState,
    entry: {
      actor: string;
      action: string;
      target: string;
      severity?: "info" | "low" | "medium" | "high" | "critical";
      outcome: "allowed" | "blocked" | "approved" | "rejected" | "rolled_back" | "recorded";
      summary: string;
      metadata?: Record<string, unknown>;
    }
  ) => {
    const chain = new AuditChain(SERVICE_NAME, draft.auditEntries);
    const created = chain.append(entry);
    draft.auditEntries = chain.getRawEntries();
    return created;
  };

  const app = new Hono();
  app.use("*", cors({ origin: "*" }));

  app.get("/api/health", (c) => {
    const state = store.getState();
    const verification = AuditChain.verify(state.auditEntries);
    const payload: SystemHealth = {
      service: SERVICE_NAME,
      version: SERVICE_VERSION,
      status: verification.valid ? "healthy" : "degraded",
      uptimeSeconds: Math.floor((Date.now() - startedAt) / 1000),
      aiMode: ai.getMode(),
      auditEntries: state.auditEntries.length,
      auditIntegrity: verification.valid,
      timestamp: new Date().toISOString(),
    };
    return c.json(okResponse(payload));
  });

  app.get("/api/state", (c) => {
    const state = store.getState();
    return c.json(okResponse(buildApiStatePayload(state, ai.getMode())));
  });

  app.post("/api/bom/items", async (c) => {
    let raw: unknown;
    try {
      raw = await c.req.json();
    } catch {
      return c.json(errResponse("Invalid JSON request body."), 400);
    }
    const obj = (raw ?? {}) as Record<string, unknown>;
    const revisionId = typeof obj.revisionId === "string" ? obj.revisionId : undefined;
    const parsed = bomItemInputSchema.safeParse(raw);
    if (!parsed.success) {
      return c.json(errResponse(formatZodError(parsed.error)), 400);
    }

    const result = store.update((draft) => {
      const rev = getRevisionOrActive(draft, revisionId);
      if (!rev) return { status: 404 as const, error: `Revision not found: ${revisionId}` };
      if (rev.status === "superseded" || rev.status === "released") {
        return {
          status: 409 as const,
          error: `Revision ${rev.code} is ${rev.status} and immutable. Add parts on the active revision or via ECO.`,
        };
      }
      if (parsed.data.parentId && !rev.items.some((i) => i.id === parsed.data.parentId)) {
        return { status: 400 as const, error: `Parent BOM item not found: ${parsed.data.parentId}` };
      }
      const supplier = draft.suppliers.find((s) => s.id === parsed.data.supplierId);
      if (!supplier) return { status: 404 as const, error: `Supplier not found: ${parsed.data.supplierId}` };
      const newItem = createBomItemFromInput(parsed.data, rev.items);
      rev.items.push(newItem);
      draft.lastEventLabel = `Added BOM part ${newItem.partNumber} to ${rev.code}`;
      draft.lastUpdatedAt = new Date().toISOString();
      appendAudit(draft, {
        actor: "BOM Engineer",
        action: "BOM_ITEM_ADDED",
        target: `${rev.code} / ${newItem.partNumber}`,
        severity: "info",
        outcome: "recorded",
        summary: `Added ${newItem.name} (${newItem.quantity} ${newItem.uom} @ $${newItem.unitCostUsd.toFixed(2)}) to ${rev.code}.`,
      });
      return { status: 201 as const, item: newItem, state: buildApiStatePayload(draft, ai.getMode()) };
    });

    if (result.status !== 201) return c.json(errResponse(result.error), result.status);
    return c.json(okResponse({ item: result.item, state: result.state }), 201);
  });

  app.patch("/api/bom/items/:id", async (c) => {
    const itemId = c.req.param("id");
    let raw: unknown;
    try {
      raw = await c.req.json();
    } catch {
      return c.json(errResponse("Invalid JSON request body."), 400);
    }
    const parsed = bomPatchSchema.safeParse(raw);
    if (!parsed.success) {
      return c.json(errResponse(formatZodError(parsed.error)), 400);
    }

    const result = store.update((draft) => {
      const rev = getRevisionOrActive(draft, parsed.data.revisionId);
      if (!rev) return { status: 404 as const, error: "Revision not found." };
      if (rev.status === "superseded" || rev.status === "released") {
        return {
          status: 409 as const,
          error: `Revision ${rev.code} is ${rev.status} and immutable.`,
        };
      }
      const idx = rev.items.findIndex((i) => i.id === itemId);
      if (idx === -1) return { status: 404 as const, error: `BOM item not found: ${itemId}` };
      if (parsed.data.supplierId && !draft.suppliers.some((s) => s.id === parsed.data.supplierId)) {
        return { status: 404 as const, error: `Supplier not found: ${parsed.data.supplierId}` };
      }
      if (parsed.data.parentId !== undefined && parsed.data.parentId !== null) {
        if (parsed.data.parentId === itemId) {
          return { status: 400 as const, error: "BOM item cannot be its own parent." };
        }
        if (!rev.items.some((i) => i.id === parsed.data.parentId)) {
          return { status: 400 as const, error: `Parent BOM item not found: ${parsed.data.parentId}` };
        }
        let cursor: string | null = parsed.data.parentId;
        const seen = new Set<string>([itemId]);
        while (cursor) {
          if (seen.has(cursor)) {
            return { status: 400 as const, error: "Cyclic BOM parentId relationship rejected." };
          }
          seen.add(cursor);
          cursor = rev.items.find((i) => i.id === cursor)?.parentId ?? null;
        }
      }
      const current = rev.items[idx]!;
      const { revisionId: _revId, ...fields } = parsed.data;
      const updated = {
        ...current,
        ...fields,
      };
      if (fields.parentId !== undefined) {
        updated.level = computeNodeDepth(rev.items, updated.parentId);
      }
      rev.items[idx] = updated;
      draft.lastEventLabel = `Updated ${updated.partNumber} in ${rev.code}`;
      draft.lastUpdatedAt = new Date().toISOString();
      appendAudit(draft, {
        actor: "BOM Engineer",
        action: "BOM_ITEM_UPDATED",
        target: `${rev.code} / ${updated.partNumber}`,
        severity: "info",
        outcome: "recorded",
        summary: `Patched ${updated.partNumber} (cost $${updated.unitCostUsd.toFixed(2)}, LT ${updated.leadTimeDays}d, tariff ${updated.tariffRatePct}%).`,
      });
      return { status: 200 as const, item: updated, state: buildApiStatePayload(draft, ai.getMode()) };
    });

    if (result.status !== 200) return c.json(errResponse(result.error), result.status);
    return c.json(okResponse({ item: result.item, state: result.state }));
  });

  app.post("/api/bom/import", async (c) => {
    let raw: unknown;
    try {
      raw = await c.req.json();
    } catch {
      return c.json(errResponse("Invalid JSON request body."), 400);
    }
    const parsed = bomImportSchema.safeParse(raw);
    if (!parsed.success) {
      return c.json(errResponse(formatZodError(parsed.error)), 400);
    }

    const importResult = parseBomImportPayload(parsed.data.format, parsed.data.payload);
    if (importResult.items.length === 0) {
      return c.json(
        errResponse(`Import failed: ${importResult.errors.join(" | ") || "No valid rows found."}`),
        400
      );
    }

    const result = store.update((draft) => {
      const rev = getRevisionOrActive(draft, parsed.data.revisionId);
      if (!rev) return { status: 404 as const, error: "Revision not found." };
      if (rev.status === "superseded" || rev.status === "released") {
        return {
          status: 409 as const,
          error: `Revision ${rev.code} is ${rev.status} and immutable.`,
        };
      }
      const added = importResult.items.map((itemInput) => {
        const node = createBomItemFromInput(itemInput, rev.items);
        rev.items.push(node);
        return node;
      });
      draft.lastEventLabel = `Imported ${added.length} BOM part(s) via ${importResult.format.toUpperCase()}`;
      draft.lastUpdatedAt = new Date().toISOString();
      appendAudit(draft, {
        actor: "BOM Importer",
        action: "BOM_BULK_IMPORTED",
        target: `${rev.code} (${importResult.format.toUpperCase()})`,
        severity: "info",
        outcome: "recorded",
        summary: `Imported ${added.length} validated items (${importResult.errors.length} skipped).`,
      });
      return {
        status: 200 as const,
        importedCount: added.length,
        errors: importResult.errors,
        importedItems: added,
        state: buildApiStatePayload(draft, ai.getMode()),
      };
    });

    if (result.status !== 200) return c.json(errResponse(result.error), result.status);
    return c.json(okResponse(result), 201);
  });

  app.post("/api/bom/items/:id/swap-alternate", async (c) => {
    const itemId = c.req.param("id");
    let raw: unknown;
    try {
      raw = await c.req.json();
    } catch {
      return c.json(errResponse("Invalid JSON request body."), 400);
    }
    const parsed = swapAlternateSchema.safeParse(raw);
    if (!parsed.success) {
      return c.json(errResponse(formatZodError(parsed.error)), 400);
    }

    const result = store.update((draft) => {
      const rev = getRevisionOrActive(draft, parsed.data.revisionId);
      if (!rev) return { status: 404 as const, error: "Revision not found." };
      if (rev.status === "superseded" || rev.status === "released") {
        return {
          status: 409 as const,
          error: `Revision ${rev.code} is ${rev.status} and immutable.`,
        };
      }
      try {
        const swap = applyAlternateSwap(rev, itemId, parsed.data.alternatePartNumber);
        draft.lastEventLabel = `Swapped ${swap.previousPartNumber} → ${swap.swappedToPartNumber} on ${rev.code}`;
        draft.lastUpdatedAt = new Date().toISOString();
        appendAudit(draft, {
          actor: parsed.data.actor,
          action: "ALTERNATE_PART_SWAPPED",
          target: `${rev.code} / ${swap.swappedToPartNumber}`,
          severity: "medium",
          outcome: "approved",
          summary: `1-click swap executed: ${swap.previousPartNumber} replaced with qualified alternate ${swap.swappedToPartNumber} (dual-source retained).`,
        });
        return {
          status: 200 as const,
          swap,
          state: buildApiStatePayload(draft, ai.getMode()),
        };
      } catch (err) {
        return {
          status: 404 as const,
          error: err instanceof Error ? err.message : "Swap target not found.",
        };
      }
    });

    if (result.status !== 200) return c.json(errResponse(result.error), result.status);
    return c.json(okResponse({ swap: result.swap, state: result.state }));
  });

  app.get("/api/risk-radar", (c) => {
    const state = store.getState();
    const activeRev = getRevisionOrActive(state, c.req.query("revisionId"));
    if (!activeRev) return c.json(errResponse("Revision not found."), 404);
    const radar = buildRiskRadar(activeRev, state.suppliers, {
      destination: state.product.defaultDestination,
      quarter: state.product.cbamQuarter,
      eurToUsdRate: state.product.eurToUsdRate,
    });
    return c.json(okResponse({ revisionCode: activeRev.code, items: radar }));
  });

  app.post("/api/rfqs", async (c) => {
    let raw: unknown;
    try {
      raw = await c.req.json();
    } catch {
      return c.json(errResponse("Invalid JSON request body."), 400);
    }
    const parsed = createRfqSchema.safeParse(raw);
    if (!parsed.success) {
      return c.json(errResponse(formatZodError(parsed.error)), 400);
    }

    const result = store.update((draft) => {
      const rfq: RfqRecord = {
        id: `rfq-${randomUUID().slice(0, 8)}`,
        rfqNumber: `RFQ-2026-${String(draft.rfqs.length + 101)}`,
        partNumber: parsed.data.partNumber,
        partName: parsed.data.partName,
        targetQuantity: parsed.data.targetQuantity,
        destination: parsed.data.destination,
        supplierIds: parsed.data.supplierIds,
        status: "open",
        dueDate: parsed.data.dueDate,
        createdAt: new Date().toISOString(),
        notes: parsed.data.notes,
      };
      draft.rfqs.unshift(rfq);
      draft.lastEventLabel = `Created ${rfq.rfqNumber} for ${rfq.partNumber}`;
      draft.lastUpdatedAt = new Date().toISOString();
      appendAudit(draft, {
        actor: "Procurement Lead",
        action: "RFQ_CREATED",
        target: rfq.rfqNumber,
        severity: "info",
        outcome: "recorded",
        summary: `Issued RFQ for ${rfq.targetQuantity}x ${rfq.partNumber} to ${rfq.supplierIds.length} supplier(s).`,
      });
      return { rfq, state: buildApiStatePayload(draft, ai.getMode()) };
    });

    return c.json(okResponse(result), 201);
  });

  app.post("/api/pos", async (c) => {
    let raw: unknown;
    try {
      raw = await c.req.json();
    } catch {
      return c.json(errResponse("Invalid JSON request body."), 400);
    }
    const parsed = createPoSchema.safeParse(raw);
    if (!parsed.success) {
      return c.json(errResponse(formatZodError(parsed.error)), 400);
    }

    const result = store.update((draft) => {
      const supplier = draft.suppliers.find((s) => s.id === parsed.data.supplierId);
      if (!supplier) return { status: 404 as const, error: `Supplier not found: ${parsed.data.supplierId}` };

      const unitLanded = calculateLandedCost({
        fobUnitUsd: parsed.data.fobUnitUsd,
        freightUsd: parsed.data.freightUsd,
        dutyRatePct: parsed.data.dutyRatePct,
        cbamCovered: parsed.data.cbamCovered,
        weightKg: parsed.data.weightKg,
        cbamEmissionsTco2ePerTonne: parsed.data.cbamEmissionsTco2ePerTonne,
        quarter: draft.product.cbamQuarter,
        eurToUsdRate: draft.product.eurToUsdRate,
        destination: parsed.data.destination,
      });

      const po: PurchaseOrder = {
        id: `po-${randomUUID().slice(0, 8)}`,
        poNumber: `PO-2026-${String(draft.purchaseOrders.length + 4801)}`,
        rfqId: parsed.data.rfqId,
        supplierId: parsed.data.supplierId,
        partNumber: parsed.data.partNumber,
        partName: parsed.data.partName,
        quantity: parsed.data.quantity,
        fobUnitUsd: unitLanded.fobUnitUsd,
        freightUsd: round2(unitLanded.freightUsd * parsed.data.quantity),
        dutyUsd: round2(unitLanded.dutyUsd * parsed.data.quantity),
        cbamEur: round2(unitLanded.cbamEur * parsed.data.quantity),
        totalLandedUsd: round2(unitLanded.totalLandedUsd * parsed.data.quantity),
        incoterms: parsed.data.incoterms,
        etaDays: parsed.data.etaDays,
        status: "issued",
        createdAt: new Date().toISOString(),
        supplierLot: `${parsed.data.partNumber.slice(0, 4)}-26-${Math.floor(100 + Math.random() * 899)}`,
      };

      draft.purchaseOrders.unshift(po);
      if (parsed.data.rfqId) {
        const rfq = draft.rfqs.find((r) => r.id === parsed.data.rfqId);
        if (rfq) rfq.status = "awarded";
      }
      draft.lastEventLabel = `Issued ${po.poNumber} ($${po.totalLandedUsd.toLocaleString("en-US")} landed)`;
      draft.lastUpdatedAt = new Date().toISOString();
      appendAudit(draft, {
        actor: "Procurement Lead",
        action: "PO_ISSUED",
        target: po.poNumber,
        severity: "info",
        outcome: "approved",
        summary: `Issued ${po.poNumber} to ${supplier.name} for ${po.quantity}x ${po.partNumber} (Landed: $${po.totalLandedUsd.toLocaleString("en-US")}, CBAM: €${po.cbamEur.toFixed(2)}).`,
      });
      return { status: 201 as const, po, state: buildApiStatePayload(draft, ai.getMode()) };
    });

    if (result.status === 404) return c.json(errResponse(result.error), 404);
    return c.json(okResponse({ po: result.po, state: result.state }), 201);
  });

  app.post("/api/ecos/simulate", async (c) => {
    let raw: unknown;
    try {
      raw = await c.req.json();
    } catch {
      return c.json(errResponse("Invalid JSON request body."), 400);
    }
    const parsed = simulateEcoSchema.safeParse(raw);
    if (!parsed.success) {
      return c.json(errResponse(formatZodError(parsed.error)), 400);
    }

    const state = store.getState();
    const baseRev = getRevisionOrActive(state, parsed.data.baseRevisionId);
    if (!baseRev) return c.json(errResponse("Base revision not found."), 404);

    try {
      const simulation = simulateEcoImpact(baseRev, parsed.data.proposedChange, {
        quarter: state.product.cbamQuarter,
        eurToUsdRate: state.product.eurToUsdRate,
        destination: state.product.defaultDestination,
        annualVolumeUnits: state.product.annualVolumeUnits,
      });

      const aiRes = await ai.analyzeStructured<{ recommendation: string }>({
        systemPrompt: "You are a principal hardware manufacturing engineer. Return JSON { recommendation: string } in <= 2 concise sentences.",
        userPrompt: JSON.stringify({
          baseRevision: baseRev.code,
          part: simulation.targetPartNumber,
          unitCostDelta: simulation.unitCost.delta,
          landedCostDelta: simulation.landedCost.delta,
          leadTimeDeltaDays: simulation.leadTime.delta,
          cbamDeltaEur: simulation.cbamExposure.delta,
        }),
        validate: (rawOutput) => {
          if (
            typeof rawOutput === "object" &&
            rawOutput !== null &&
            "recommendation" in rawOutput &&
            typeof (rawOutput as { recommendation: unknown }).recommendation === "string"
          ) {
            return { recommendation: (rawOutput as { recommendation: string }).recommendation };
          }
          throw new Error("Invalid AI recommendation payload");
        },
        fallback: () => ({ recommendation: simulation.recommendation }),
      });

      simulation.recommendation =
        typeof aiRes.output?.recommendation === "string" && aiRes.output.recommendation.trim()
          ? aiRes.output.recommendation
          : simulation.recommendation;
      simulation.aiMode = aiRes.mode;
      return c.json(okResponse(simulation));
    } catch (err) {
      return c.json(errResponse(err instanceof Error ? err.message : "ECO simulation failed."), 404);
    }
  });

  app.post("/api/ecos", async (c) => {
    let raw: unknown;
    try {
      raw = await c.req.json();
    } catch {
      return c.json(errResponse("Invalid JSON request body."), 400);
    }
    const parsed = createEcoSchema.safeParse(raw);
    if (!parsed.success) {
      return c.json(errResponse(formatZodError(parsed.error)), 400);
    }

    const result = store.update((draft) => {
      const baseRev = getRevisionOrActive(draft, parsed.data.baseRevisionId);
      if (!baseRev) return { status: 404 as const, error: "Base revision not found." };
      try {
        const simulation = simulateEcoImpact(baseRev, parsed.data.proposedChange, {
          quarter: draft.product.cbamQuarter,
          eurToUsdRate: draft.product.eurToUsdRate,
          destination: draft.product.defaultDestination,
          annualVolumeUnits: draft.product.annualVolumeUnits,
        });
        const eco: EcoRecord = {
          id: `eco-${randomUUID().slice(0, 8)}`,
          ecoNumber: nextEcoNumber(draft.ecos),
          title: parsed.data.title,
          reason: parsed.data.reason,
          priority: parsed.data.priority,
          status: "draft",
          baseRevisionId: baseRev.id,
          baseRevisionCode: baseRev.code,
          createdBy: parsed.data.createdBy,
          createdAt: new Date().toISOString(),
          proposedChange: parsed.data.proposedChange,
          simulation,
          approvals: [],
        };
        draft.ecos.unshift(eco);
        draft.lastEventLabel = `Created ${eco.ecoNumber} against ${baseRev.code}`;
        draft.lastUpdatedAt = new Date().toISOString();
        appendAudit(draft, {
          actor: eco.createdBy,
          action: "ECO_CREATED",
          target: eco.ecoNumber,
          severity: eco.priority === "critical" ? "high" : "info",
          outcome: "recorded",
          summary: `${eco.title} (landed Δ $${simulation.landedCost.delta.toFixed(2)}, LT Δ ${simulation.leadTime.delta}d).`,
        });
        return { status: 201 as const, eco, state: buildApiStatePayload(draft, ai.getMode()) };
      } catch (err) {
        return {
          status: 404 as const,
          error: err instanceof Error ? err.message : "Target BOM item not found.",
        };
      }
    });

    if (result.status === 404) return c.json(errResponse(result.error), 404);
    return c.json(okResponse({ eco: result.eco, state: result.state }), 201);
  });

  app.post("/api/ecos/:id/approve", async (c) => {
    const ecoId = c.req.param("id");
    let raw: unknown;
    try {
      raw = await c.req.json();
    } catch {
      return c.json(errResponse("Invalid JSON request body."), 400);
    }
    const parsed = approveEcoSchema.safeParse(raw);
    if (!parsed.success) {
      return c.json(errResponse(formatZodError(parsed.error)), 400);
    }

    const result = store.update((draft) => {
      const eco = draft.ecos.find((e) => e.id === ecoId);
      if (!eco) return { status: 404 as const, error: `ECO not found: ${ecoId}` };
      try {
        const outcome = recordEcoApproval(eco, draft.revisions, parsed.data);
        if (outcome.committedRevision) {
          draft.activeRevisionId = outcome.committedRevision.id;
          draft.lastEventLabel = `${eco.ecoNumber} committed → ${outcome.committedRevision.code}`;
          draft.lastUpdatedAt = new Date().toISOString();
          appendAudit(draft, {
            actor: `${parsed.data.approver} (${parsed.data.role})`,
            action: "ECO_COMMITTED_REVISION",
            target: `${eco.ecoNumber} → ${outcome.committedRevision.code}`,
            severity: "medium",
            outcome: "approved",
            summary: `All 3 required roles signed off. Atomically committed immutable BOM revision ${outcome.committedRevision.code}.`,
          });
        } else {
          draft.lastEventLabel = `${parsed.data.role} approved ${eco.ecoNumber} (${outcome.missingRoles.length} signoff left)`;
          draft.lastUpdatedAt = new Date().toISOString();
          appendAudit(draft, {
            actor: `${parsed.data.approver} (${parsed.data.role})`,
            action: "ECO_ROLE_APPROVED",
            target: eco.ecoNumber,
            severity: "info",
            outcome: "approved",
            summary: `${parsed.data.role} signed off ${eco.ecoNumber}. Pending: ${outcome.missingRoles.join(", ")}.`,
          });
        }
        return {
          status: 200 as const,
          eco: outcome.eco,
          committedRevision: outcome.committedRevision,
          missingRoles: outcome.missingRoles,
          state: buildApiStatePayload(draft, ai.getMode()),
        };
      } catch (err) {
        const msg = err instanceof Error ? err.message : "ECO approval failed.";
        return {
          status: msg.startsWith("CONFLICT:") || msg.includes("already committed") ? (409 as const) : (400 as const),
          error: msg,
        };
      }
    });

    if (result.status !== 200) return c.json(errResponse(result.error), result.status);
    return c.json(
      okResponse({
        eco: result.eco,
        committedRevision: result.committedRevision,
        missingRoles: result.missingRoles,
        state: result.state,
      })
    );
  });

  app.post("/api/quality/defects", async (c) => {
    let raw: unknown;
    try {
      raw = await c.req.json();
    } catch {
      return c.json(errResponse("Invalid JSON request body."), 400);
    }
    const parsed = defectSchema.safeParse(raw);
    if (!parsed.success) {
      return c.json(errResponse(formatZodError(parsed.error)), 400);
    }

    const result = store.update((draft) => {
      try {
        const logged = logQualityDefect(parsed.data, {
          lots: draft.productionLots,
          revisions: draft.revisions,
          suppliers: draft.suppliers,
          existingDefectCount: draft.defects.length,
          existingCapaCount: draft.capas.length,
        });
        draft.defects.unshift(logged.defect);
        draft.capas.unshift(logged.capa);
        draft.lastEventLabel = `Logged ${logged.defect.defectCode} → auto ${logged.capa.capaNumber}`;
        draft.lastUpdatedAt = new Date().toISOString();
        appendAudit(draft, {
          actor: parsed.data.reportedBy,
          action: "QUALITY_DEFECT_LOGGED",
          target: `${logged.defect.defectCode} / ${logged.defect.partNumber}`,
          severity: logged.defect.severity,
          outcome: "recorded",
          summary: `Traced ${logged.defect.unitsAffected} defective unit(s) on ${logged.defect.lotCode} to ${logged.defect.revisionCode} / supplier lot ${logged.defect.supplierLot}. Scrap $${logged.defect.scrapCostUsd.toFixed(2)}. Auto-generated ${logged.capa.capaNumber}.`,
        });
        return {
          status: 201 as const,
          defect: logged.defect,
          capa: logged.capa,
          state: buildApiStatePayload(draft, ai.getMode()),
        };
      } catch (err) {
        return {
          status: 404 as const,
          error: err instanceof Error ? err.message : "Lot or part not found.",
        };
      }
    });

    if (result.status === 404) return c.json(errResponse(result.error), 404);
    return c.json(okResponse({ defect: result.defect, capa: result.capa, state: result.state }), 201);
  });

  app.post("/api/quality/capas/:id/spawn-eco", (c) => {
    const capaId = c.req.param("id");
    const result = store.update((draft) => {
      const capa = draft.capas.find((cp) => cp.id === capaId);
      if (!capa) return { status: 404 as const, error: `CAPA not found: ${capaId}` };
      const activeRev = getRevisionOrActive(draft);
      if (!activeRev) return { status: 404 as const, error: "Active revision not found." };
      try {
        const proposal = buildEcoProposalFromCapa(capa, activeRev);
        const simulation = simulateEcoImpact(activeRev, proposal.proposedChange, {
          quarter: draft.product.cbamQuarter,
          eurToUsdRate: draft.product.eurToUsdRate,
          destination: draft.product.defaultDestination,
          annualVolumeUnits: draft.product.annualVolumeUnits,
        });
        const eco: EcoRecord = {
          id: `eco-${randomUUID().slice(0, 8)}`,
          ecoNumber: nextEcoNumber(draft.ecos),
          title: proposal.title,
          reason: proposal.reason,
          priority: capa.priority === "critical" ? "critical" : "urgent",
          status: "draft",
          baseRevisionId: activeRev.id,
          baseRevisionCode: activeRev.code,
          sourceCapaId: capa.id,
          createdBy: "Closed-Loop QMS",
          createdAt: new Date().toISOString(),
          proposedChange: proposal.proposedChange,
          simulation,
          approvals: [],
        };
        draft.ecos.unshift(eco);
        capa.status = "eco_spawned";
        capa.spawnedEcoId = eco.id;
        draft.lastEventLabel = `Spawned ${eco.ecoNumber} from ${capa.capaNumber}`;
        draft.lastUpdatedAt = new Date().toISOString();
        appendAudit(draft, {
          actor: "Closed-Loop QMS",
          action: "CAPA_SPAWNED_ECO",
          target: `${capa.capaNumber} → ${eco.ecoNumber}`,
          severity: "medium",
          outcome: "recorded",
          summary: `1-click spawned ${eco.ecoNumber} from ${capa.capaNumber} targeting ${capa.partNumber}.`,
        });
        return {
          status: 201 as const,
          eco,
          capa,
          state: buildApiStatePayload(draft, ai.getMode()),
        };
      } catch (err) {
        return {
          status: 400 as const,
          error: err instanceof Error ? err.message : "Could not spawn ECO from CAPA.",
        };
      }
    });

    if (result.status !== 201) return c.json(errResponse(result.error), result.status);
    return c.json(okResponse({ eco: result.eco, capa: result.capa, state: result.state }), 201);
  });

  app.post("/api/trade/reconcile", async (c) => {
    let raw: unknown = {};
    try {
      const text = await c.req.text();
      if (text.trim().length > 0) raw = JSON.parse(text);
    } catch {
      return c.json(errResponse("Invalid JSON request body."), 400);
    }
    const parsed = reconcileSchema.safeParse(raw);
    if (!parsed.success) {
      return c.json(errResponse(formatZodError(parsed.error)), 400);
    }

    const result = store.update((draft) => {
      if (parsed.data.patchGrossWeightKg !== undefined) {
        const pl = draft.tradeDossier.documents.find((d) => d.docType === "packing_list");
        if (pl) pl.declaredGrossWeightKg = parsed.data.patchGrossWeightKg;
      }
      if (parsed.data.verifyMillCbamData) {
        const mtc = draft.tradeDossier.documents.find((d) => d.docType === "mill_test_certificate");
        if (mtc) {
          mtc.cbamPlantDataVerified = true;
          for (const line of mtc.lines) {
            if (line.cbamPrecursorEmissionsTco2ePerTonne === null) {
              line.cbamPrecursorEmissionsTco2ePerTonne = 1.42;
            }
          }
        }
      }

      const report = runTradeReconciliation(draft.tradeDossier);
      draft.tradeDossier.lastReconciliation = report;
      draft.lastEventLabel = `Trade reconciliation: ${report.discrepancies.length} discrepancy finding(s)`;
      draft.lastUpdatedAt = new Date().toISOString();
      appendAudit(draft, {
        actor: "Trade Compliance Vault",
        action: "TRADE_RECONCILIATION_RUN",
        target: draft.tradeDossier.shipmentNumber,
        severity: report.status === "critical_stop" ? "critical" : report.status === "hold_required" ? "high" : "info",
        outcome: report.discrepancies.length > 0 ? "blocked" : "allowed",
        summary: `3-way dossier check finished (${report.status}): ${report.discrepancies.length} discrepancy(ies), §1592 high exposure $${report.penaltyExposureHighUsd.toLocaleString("en-US")}. Broker HITL enforced.`,
      });
      return { report, state: buildApiStatePayload(draft, ai.getMode()) };
    });

    return c.json(okResponse(result));
  });

  app.post("/api/trade/cbam-calculate", async (c) => {
    let raw: unknown;
    try {
      raw = await c.req.json();
    } catch {
      return c.json(errResponse("Invalid JSON request body."), 400);
    }
    const parsed = cbamCalcSchema.safeParse(raw);
    if (!parsed.success) {
      return c.json(errResponse(formatZodError(parsed.error)), 400);
    }

    const result = store.update((draft) => {
      const rev = getRevisionOrActive(draft, parsed.data.revisionId);
      if (!rev) return { status: 404 as const, error: "Revision not found." };
      draft.product.cbamQuarter = parsed.data.quarter;
      const calculation = calculateCbamExposure(rev, {
        quarter: parsed.data.quarter,
        shipmentUnits: parsed.data.shipmentUnits,
        annualVolumeUnits: draft.product.annualVolumeUnits,
        useActualData: parsed.data.useActualData,
      });
      draft.lastCbamCalculation = calculation;
      draft.lastEventLabel = `CBAM ${calculation.quarter} recalc: €${calculation.perUnitActualEur.toFixed(2)}/unit`;
      draft.lastUpdatedAt = new Date().toISOString();
      appendAudit(draft, {
        actor: "CBAM Calculator",
        action: "CBAM_EXPOSURE_CALCULATED",
        target: `${rev.code} / 2026 ${calculation.quarter}`,
        severity: "info",
        outcome: "recorded",
        summary: `ETS €${calculation.etsPriceEurPerTco2e}/tCO2e: actual €${calculation.shipmentActualCostEur.toFixed(2)} vs default €${calculation.shipmentDefaultCostEur.toFixed(2)} (savings €${calculation.shipmentSavingsEur.toFixed(2)}).`,
      });
      return { status: 200 as const, calculation, state: buildApiStatePayload(draft, ai.getMode()) };
    });

    if (result.status === 404) return c.json(errResponse(result.error), 404);
    return c.json(okResponse({ calculation: result.calculation, state: result.state }));
  });

  app.get("/api/audit", (c) => {
    const state = store.getState();
    const limitParam = c.req.query("limit");
    const limit = limitParam ? Number(limitParam) : undefined;
    const chain = new AuditChain(SERVICE_NAME, state.auditEntries);
    const entries = chain.list(limit && Number.isFinite(limit) ? limit : undefined);
    return c.json(okResponse({ entries, verification: chain.verifyIntegrity() }));
  });

  app.get("/api/audit/verify", (c) => {
    const state = store.getState();
    const verification = AuditChain.verify(state.auditEntries);
    return c.json(okResponse(verification));
  });

  app.get("/api/audit/export", (c) => {
    const state = store.getState();
    const chain = new AuditChain(SERVICE_NAME, state.auditEntries);
    const bundle = chain.exportBundle();
    return c.json(
      okResponse({
        ...bundle,
        brokerReadyPack: {
          productSku: state.product.sku,
          shipmentNumber: state.tradeDossier.shipmentNumber,
          activeRevision:
            state.revisions.find((r) => r.id === state.activeRevisionId)?.code ?? "Rev B",
          reconciliationStatus: state.tradeDossier.lastReconciliation?.status ?? "pending",
          licensedBrokerRequired: true,
          cbpCitation: "CBP Ruling HQ H350722",
          cbamQuarter: state.lastCbamCalculation.quarter,
          cbamAnnualSavingsEur: state.lastCbamCalculation.annualSavingsEur,
        },
      })
    );
  });

  return app;
}
