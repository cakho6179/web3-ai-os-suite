import type { AuditEntry, Severity } from "@hackathon/core";

export type CountryCode = "VN" | "CN" | "TW" | "DE" | "KR" | "US" | "JP";
export type DestinationMarket = "EU" | "US";
export type CbamQuarter = "Q1" | "Q2" | "Q3";
export type EcoSignoffRole = "Engineering" | "Procurement" | "Trade Compliance";

export const CBAM_ETS_PRICE_EUR_PER_TCO2E: Record<CbamQuarter, number> = {
  Q1: 75.36,
  Q2: 75.28,
  Q3: 82.32,
};

export interface ProductHeader {
  id: string;
  sku: string;
  name: string;
  family: string;
  plantLocation: string;
  exportPorts: string[];
  annualVolumeUnits: number;
  defaultDestination: DestinationMarket;
  cbamQuarter: CbamQuarter;
  eurToUsdRate: number;
}

export interface AlternatePart {
  partNumber: string;
  name: string;
  supplierId: string;
  country: CountryCode;
  hsCode: string;
  unitCostUsd: number;
  freightUsd: number;
  leadTimeDays: number;
  weightKg: number;
  tariffRatePct: number;
  carbonKgPerUnit: number;
  cbamCovered: boolean;
  cbamDefaultFactorTco2ePerTonne: number;
  cbamActualFactorTco2ePerTonne: number;
  qualificationStatus: "Qualified" | "Conditional" | "PPAP Pending";
  qualificationNotes: string;
}

export interface BomItem {
  id: string;
  partNumber: string;
  name: string;
  category:
    | "Enclosure & Structural"
    | "Power Electronics"
    | "Control & Logic"
    | "Interconnect"
    | "Thermal & Mechanical"
    | "Sub-Assembly";
  parentId: string | null;
  level: number;
  quantity: number;
  uom: "ea" | "kg" | "set" | "m";
  unitCostUsd: number;
  freightUsd: number;
  weightKg: number;
  leadTimeDays: number;
  tariffRatePct: number;
  carbonKgPerUnit: number;
  hsCode: string;
  countryOfOrigin: CountryCode;
  supplierId: string;
  supplierLotPattern: string;
  sourceCount: number;
  cbamCovered: boolean;
  cbamCategory?: "aluminium" | "iron_steel";
  cbamDefaultFactorTco2ePerTonne: number;
  cbamActualFactorTco2ePerTonne: number;
  inventoryOnHandUnits: number;
  notes?: string;
  alternates: AlternatePart[];
}

export interface BomRollup {
  revisionId: string;
  revisionCode: string;
  itemCount: number;
  leafCount: number;
  unitCostUsd: number;
  totalFreightUsd: number;
  totalDutyUsd: number;
  totalCbamEur: number;
  totalCbamUsd: number;
  landedCostUsd: number;
  totalWeightKg: number;
  criticalLeadTimeDays: number;
  criticalPath: string[];
  embeddedCarbonKgCo2e: number;
  weightedTariffPct: number;
}

export interface BomRevision {
  id: string;
  code: string;
  label: string;
  status: "active" | "released" | "superseded" | "draft";
  createdAt: string;
  createdBy: string;
  changeSummary: string;
  sourceEcoId?: string;
  items: BomItem[];
}

export interface SupplierQuote {
  id: string;
  supplierId: string;
  partNumber: string;
  fobUnitUsd: number;
  freightUsd: number;
  dutyRatePct: number;
  cbamCovered: boolean;
  weightKg: number;
  cbamEmissionsTco2ePerTonne: number;
  leadTimeDays: number;
  moq: number;
  validUntil: string;
  incoterms: "FOB" | "CIF" | "DDP" | "EXW";
}

export interface Supplier {
  id: string;
  code: string;
  name: string;
  country: CountryCode;
  city: string;
  specialty: string;
  tier: "Tier 1" | "Tier 2";
  onTimeRatePct: number;
  defectRatePpm: number;
  cbamVerifiedData: boolean;
  certifications: string[];
  corridorRiskBase: number;
}

export interface RfqRecord {
  id: string;
  rfqNumber: string;
  partNumber: string;
  partName: string;
  targetQuantity: number;
  destination: DestinationMarket;
  supplierIds: string[];
  status: "open" | "quoted" | "awarded" | "closed";
  dueDate: string;
  createdAt: string;
  notes: string;
}

export interface PurchaseOrder {
  id: string;
  poNumber: string;
  rfqId?: string;
  supplierId: string;
  partNumber: string;
  partName: string;
  quantity: number;
  fobUnitUsd: number;
  freightUsd: number;
  dutyUsd: number;
  cbamEur: number;
  totalLandedUsd: number;
  incoterms: "FOB" | "CIF" | "DDP" | "EXW";
  etaDays: number;
  status: "issued" | "in_transit" | "customs_hold" | "received";
  createdAt: string;
  supplierLot: string;
}

export interface SupplyRiskAssessment {
  itemId: string;
  partNumber: string;
  name: string;
  supplierId: string;
  supplierName: string;
  country: CountryCode;
  hsCode: string;
  riskScore: number;
  band: "low" | "moderate" | "high" | "critical";
  singleSourceFlag: boolean;
  leadTimeBottleneckFlag: boolean;
  tariffExposureFlag: boolean;
  corridorFactor: number;
  flags: string[];
  breakdown: {
    singleSourcePoints: number;
    leadTimePoints: number;
    corridorPoints: number;
    tariffPoints: number;
    qualityPoints: number;
    cbamDataGapPoints: number;
  };
  alternates: Array<{
    alternate: AlternatePart;
    supplierName: string;
    costDeltaUsd: number;
    leadTimeDeltaDays: number;
    tariffDeltaPct: number;
    cbamDeltaEur: number;
    estimatedRiskReduction: number;
  }>;
}

export interface EcoDeltaMetric {
  label: string;
  before: number;
  after: number;
  delta: number;
  deltaPct: number;
  unit: string;
}

export interface EcoSimulationResult {
  baseRevisionCode: string;
  targetPartNumber: string;
  unitCost: EcoDeltaMetric;
  landedCost: EcoDeltaMetric;
  leadTime: EcoDeltaMetric;
  inventoryExposure: EcoDeltaMetric;
  tariffRate: EcoDeltaMetric;
  cbamExposure: EcoDeltaMetric;
  annualSavingsUsd: number;
  annualCbamDeltaEur: number;
  recommendation: string;
  aiMode: "live" | "deterministic-fallback";
}

export interface EcoProposedChange {
  targetItemId: string;
  partNumber: string;
  newPartNumber?: string;
  newName?: string;
  newSupplierId?: string;
  newCountryOfOrigin?: CountryCode;
  newHsCode?: string;
  newUnitCostUsd: number;
  newFreightUsd?: number;
  newLeadTimeDays: number;
  newTariffRatePct: number;
  newWeightKg?: number;
  newCarbonKgPerUnit?: number;
  newCbamCovered?: boolean;
  newCbamActualFactorTco2ePerTonne?: number;
  newCbamDefaultFactorTco2ePerTonne?: number;
  newSourceCount?: number;
  obsoleteUnitsWrittenOff: number;
  effectiveQuantity?: number;
}

export interface EcoApproval {
  role: EcoSignoffRole;
  approver: string;
  approvedAt: string;
  note: string;
}

export interface EcoRecord {
  id: string;
  ecoNumber: string;
  title: string;
  reason: string;
  priority: "standard" | "urgent" | "critical";
  status: "draft" | "in_review" | "approved" | "committed";
  baseRevisionId: string;
  baseRevisionCode: string;
  committedRevisionId?: string;
  committedRevisionCode?: string;
  sourceCapaId?: string;
  createdBy: string;
  createdAt: string;
  proposedChange: EcoProposedChange;
  simulation: EcoSimulationResult;
  approvals: EcoApproval[];
}

export interface ProductionLot {
  id: string;
  lotCode: string;
  revisionId: string;
  revisionCode: string;
  plantLine: string;
  batchQuantity: number;
  producedAt: string;
  destination: DestinationMarket;
  supplierLotMap: Record<string, string>;
}

export interface QualityDefect {
  id: string;
  defectCode: string;
  lotId: string;
  lotCode: string;
  revisionId: string;
  revisionCode: string;
  partNumber: string;
  partName: string;
  supplierId: string;
  supplierName: string;
  supplierLot: string;
  defectType:
    | "Thermal Derating"
    | "Dimensional Out-of-Spec"
    | "Solder Void"
    | "Insulation Breakdown"
    | "Corrosion / Coating"
    | "Firmware Fault";
  severity: Severity;
  unitsAffected: number;
  batchQuantity: number;
  yieldLossPct: number;
  scrapCostUsd: number;
  description: string;
  reportedBy: string;
  reportedAt: string;
  capaId: string;
}

export interface CapaRecord {
  id: string;
  capaNumber: string;
  defectId: string;
  defectCode: string;
  lotCode: string;
  revisionCode: string;
  partNumber: string;
  partName: string;
  supplierId: string;
  supplierLot: string;
  rootCauseHypothesis: string;
  containmentAction: string;
  correctiveAction: string;
  status: "open" | "containment" | "eco_spawned" | "closed";
  priority: Severity;
  spawnedEcoId?: string;
  createdAt: string;
}

export type TradeDocType =
  | "commercial_invoice"
  | "packing_list"
  | "bill_of_lading"
  | "certificate_of_origin"
  | "mill_test_certificate";

export interface TradeDocumentLine {
  lineNumber: number;
  partNumber: string;
  description: string;
  hsCode: string;
  quantity: number;
  unitPriceUsd: number;
  lineValueUsd: number;
  netWeightKg: number;
  grossWeightKg: number;
  countryOfOrigin: CountryCode;
  chapterNoteTag?: string;
  cbamPrecursorEmissionsTco2ePerTonne?: number | null;
}

export interface TradeDocument {
  id: string;
  docType: TradeDocType;
  docNumber: string;
  issuer: string;
  issuedDate: string;
  incoterms: string;
  currency: "USD" | "EUR";
  declaredTotalValueUsd: number;
  declaredTotalQuantity: number;
  declaredNetWeightKg: number;
  declaredGrossWeightKg: number;
  portOfLoading: string;
  portOfDischarge: string;
  containerNumber: string;
  vesselOrFlight: string;
  originClaim: CountryCode;
  primaryHsCode: string;
  cbamPlantDataVerified: boolean;
  lines: TradeDocumentLine[];
}

export interface TradeDossier {
  id: string;
  shipmentNumber: string;
  productSku: string;
  revisionCode: string;
  destination: DestinationMarket;
  portOfLoading: string;
  portOfDischarge: string;
  containerValueUsd: number;
  estimatedDutyRatePct: number;
  estimatedDemurragePerDayUsd: number;
  estimatedHoldDays: number;
  documents: TradeDocument[];
  lastReconciliation?: ReconciliationReport;
}

export interface DiscrepancyFinding {
  id: string;
  code: string;
  category:
    | "WEIGHT_MISMATCH"
    | "QUANTITY_MISMATCH"
    | "VALUE_MISMATCH"
    | "INCOTERMS_CONFLICT"
    | "HS_CHAPTER_CONFLICT"
    | "ORIGIN_CONFLICT"
    | "CBAM_PRECURSOR_MISSING";
  severity: Severity;
  title: string;
  documentsCompared: TradeDocType[];
  field: string;
  expectedValue: string;
  actualValue: string;
  varianceSummary: string;
  regulatoryCitation: string;
  remediationAction: string;
  estimatedDutyImpactUsd: number;
}

export interface ReconciliationReport {
  runId: string;
  dossierId: string;
  shipmentNumber: string;
  runAt: string;
  status: "pass" | "hold_required" | "critical_stop";
  documentCount: number;
  discrepancies: DiscrepancyFinding[];
  estimatedDutyLossUsd: number;
  penaltyExposureLowUsd: number;
  penaltyExposureHighUsd: number;
  penaltyTwoXDutyUsd: number;
  demurrageRiskUsd: number;
  totalExposureHighUsd: number;
  licensedBrokerRequired: true;
  brokerAdvisoryCitation: string;
  summary: string;
  aiMode: "live" | "deterministic-fallback";
}

export interface CbamLineCalculation {
  partNumber: string;
  name: string;
  hsCode: string;
  cbamCategory: "aluminium" | "iron_steel";
  massTonnesPerUnit: number;
  shipmentMassTonnes: number;
  actualFactorTco2ePerTonne: number;
  defaultFactorTco2ePerTonne: number;
  actualEmissionsTco2e: number;
  defaultEmissionsTco2e: number;
  actualCostEur: number;
  defaultCostEur: number;
  savingsEur: number;
  usedActualData: boolean;
}

export interface CbamCalculationResult {
  quarter: CbamQuarter;
  etsPriceEurPerTco2e: number;
  shipmentUnits: number;
  annualVolumeUnits: number;
  shipmentActualEmissionsTco2e: number;
  shipmentDefaultEmissionsTco2e: number;
  shipmentActualCostEur: number;
  shipmentDefaultCostEur: number;
  shipmentSavingsEur: number;
  perUnitActualEur: number;
  perUnitDefaultEur: number;
  perUnitSavingsEur: number;
  annualSavingsEur: number;
  actualDataCoveragePct: number;
  lines: CbamLineCalculation[];
}

export interface DigitalThreadSnapshot {
  revisionId: string;
  revisionCode: string;
  unitCostUsd: number;
  landedCostUsd: number;
  criticalLeadTimeDays: number;
  weightedTariffPct: number;
  cbamEurPerUnit: number;
  deltas: {
    unitCostUsd: number;
    landedCostUsd: number;
    criticalLeadTimeDays: number;
    weightedTariffPct: number;
    cbamEurPerUnit: number;
  };
  baselineRevisionCode: string;
  lastUpdatedAt: string;
  lastEventLabel: string;
}

export interface ForgeStoreState {
  product: ProductHeader;
  activeRevisionId: string;
  baselineRevisionId: string;
  revisions: BomRevision[];
  suppliers: Supplier[];
  quotes: SupplierQuote[];
  rfqs: RfqRecord[];
  purchaseOrders: PurchaseOrder[];
  ecos: EcoRecord[];
  productionLots: ProductionLot[];
  defects: QualityDefect[];
  capas: CapaRecord[];
  tradeDossier: TradeDossier;
  lastCbamCalculation: CbamCalculationResult;
  lastEventLabel: string;
  lastUpdatedAt: string;
  auditEntries: AuditEntry[];
}
