import type {
  ApiResponse,
  AuditBundle,
  AuditEntry,
  AuditVerificationResult,
} from "@hackathon/core";
import type {
  BomRevision,
  BomRollup,
  CapaRecord,
  CbamCalculationResult,
  CbamQuarter,
  DigitalThreadSnapshot,
  EcoProposedChange,
  EcoRecord,
  EcoSignoffRole,
  EcoSimulationResult,
  ProductHeader,
  ProductionLot,
  PurchaseOrder,
  QualityDefect,
  ReconciliationReport,
  RfqRecord,
  Supplier,
  SupplierQuote,
  SupplyRiskAssessment,
  TradeDossier,
} from "../types/domain";
import type { LandedCostBreakdown } from "../engine/landedCost";

export interface EnrichedQuote extends SupplierQuote {
  supplierName: string;
  supplierCountry: string;
  cbamVerifiedData: boolean;
  landed: LandedCostBreakdown;
}

export interface ForgeApiState {
  product: ProductHeader;
  activeRevisionId: string;
  baselineRevisionId: string;
  revisions: BomRevision[];
  rollups: BomRollup[];
  digitalThread: DigitalThreadSnapshot;
  riskRadar: SupplyRiskAssessment[];
  suppliers: Supplier[];
  quotes: EnrichedQuote[];
  rfqs: RfqRecord[];
  purchaseOrders: PurchaseOrder[];
  ecos: EcoRecord[];
  productionLots: ProductionLot[];
  defects: QualityDefect[];
  capas: CapaRecord[];
  tradeDossier: TradeDossier;
  lastCbamCalculation: CbamCalculationResult;
  auditVerification: AuditVerificationResult;
  auditCount: number;
  aiMode: "live" | "deterministic-fallback";
}

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(init?.headers ?? {}),
    },
  });
  const raw = await res.text();
  let body: ApiResponse<T>;
  try {
    body = JSON.parse(raw) as ApiResponse<T>;
  } catch {
    throw new Error(`Invalid JSON response (${res.status})`);
  }
  if (!res.ok || !body.ok || body.data === undefined) {
    throw new Error(body.error ?? `Request failed (${res.status})`);
  }
  return body.data;
}

export const forgeApi = {
  getState: () => requestJson<ForgeApiState>("/api/state"),

  addBomItem: (payload: Record<string, unknown>) =>
    requestJson<{ state: ForgeApiState }>("/api/bom/items", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  updateBomItem: (id: string, payload: Record<string, unknown>) =>
    requestJson<{ state: ForgeApiState }>(`/api/bom/items/${encodeURIComponent(id)}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),

  importBom: (format: "csv" | "json", payload: string, revisionId?: string) =>
    requestJson<{ importedCount: number; errors: string[]; state: ForgeApiState }>("/api/bom/import", {
      method: "POST",
      body: JSON.stringify({ format, payload, revisionId }),
    }),

  swapAlternate: (itemId: string, alternatePartNumber: string, revisionId?: string) =>
    requestJson<{ swap: { previousPartNumber: string; swappedToPartNumber: string }; state: ForgeApiState }>(
      `/api/bom/items/${encodeURIComponent(itemId)}/swap-alternate`,
      {
        method: "POST",
        body: JSON.stringify({ alternatePartNumber, revisionId }),
      }
    ),

  createRfq: (payload: Record<string, unknown>) =>
    requestJson<{ rfq: RfqRecord; state: ForgeApiState }>("/api/rfqs", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  createPo: (payload: Record<string, unknown>) =>
    requestJson<{ po: PurchaseOrder; state: ForgeApiState }>("/api/pos", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  simulateEco: (proposedChange: EcoProposedChange, baseRevisionId?: string) =>
    requestJson<EcoSimulationResult>("/api/ecos/simulate", {
      method: "POST",
      body: JSON.stringify({ proposedChange, baseRevisionId }),
    }),

  createEco: (payload: {
    title: string;
    reason: string;
    priority: "standard" | "urgent" | "critical";
    baseRevisionId?: string;
    createdBy?: string;
    proposedChange: EcoProposedChange;
  }) =>
    requestJson<{ eco: EcoRecord; state: ForgeApiState }>("/api/ecos", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  approveEco: (ecoId: string, role: EcoSignoffRole, approver: string, note: string) =>
    requestJson<{
      eco: EcoRecord;
      committedRevision?: BomRevision;
      missingRoles: EcoSignoffRole[];
      state: ForgeApiState;
    }>(`/api/ecos/${encodeURIComponent(ecoId)}/approve`, {
      method: "POST",
      body: JSON.stringify({ role, approver, note }),
    }),

  logDefect: (payload: Record<string, unknown>) =>
    requestJson<{ defect: QualityDefect; capa: CapaRecord; state: ForgeApiState }>("/api/quality/defects", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  spawnEcoFromCapa: (capaId: string) =>
    requestJson<{ eco: EcoRecord; capa: CapaRecord; state: ForgeApiState }>(
      `/api/quality/capas/${encodeURIComponent(capaId)}/spawn-eco`,
      { method: "POST" }
    ),

  reconcileTrade: (payload?: { patchGrossWeightKg?: number; verifyMillCbamData?: boolean }) =>
    requestJson<{ report: ReconciliationReport; state: ForgeApiState }>("/api/trade/reconcile", {
      method: "POST",
      body: JSON.stringify(payload ?? {}),
    }),

  calculateCbam: (quarter: CbamQuarter, shipmentUnits: number, useActualData: boolean) =>
    requestJson<{ calculation: CbamCalculationResult; state: ForgeApiState }>("/api/trade/cbam-calculate", {
      method: "POST",
      body: JSON.stringify({ quarter, shipmentUnits, useActualData }),
    }),

  getAudit: (limit = 100) =>
    requestJson<{ entries: AuditEntry[]; verification: AuditVerificationResult }>(`/api/audit?limit=${limit}`),

  verifyAudit: () => requestJson<AuditVerificationResult>("/api/audit/verify"),

  exportAudit: () => requestJson<AuditBundle & { brokerReadyPack: Record<string, unknown> }>("/api/audit/export"),
};
