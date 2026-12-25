import { describe, expect, it } from "vitest";
import { AuditChain } from "@hackathon/core";
import { computeBomRollup, parseBomImportPayload } from "../src/engine/bomEngine.js";
import { recordEcoApproval, simulateEcoImpact } from "../src/engine/ecoSimulator.js";
import { calculateLandedCost } from "../src/engine/landedCost.js";
import { buildEcoProposalFromCapa, logQualityDefect } from "../src/engine/qualityLoop.js";
import { applyAlternateSwap, buildRiskRadar } from "../src/engine/supplyRisk.js";
import { calculateCbamExposure, runTradeReconciliation } from "../src/engine/tradeCompliance.js";
import { createSeedState } from "../src/server/seed.js";

describe("ForgeOS deterministic engines", () => {
  it("computes multi-level BOM cost, weight, lead-time critical path, and embedded carbon rollup", () => {
    const state = createSeedState();
    const revB = state.revisions.find((r) => r.id === "rev-b")!;
    const rollup = computeBomRollup(revB, {
      quarter: "Q3",
      eurToUsdRate: 1.09,
      destination: "EU",
    });

    // Leaf FOB sum: chassis(156) + bracket(2*26.5=53) + sic(3*138=414) + mcu(42.5) + pcb(51.5) + harness(48)
    expect(rollup.unitCostUsd).toBe(765);
    expect(rollup.leafCount).toBe(6);
    // Critical path: ASM-4800-PWR (5d) -> 8541-SIC-1200 (68d) = 73d
    expect(rollup.criticalLeadTimeDays).toBe(73);
    expect(rollup.criticalPath[0]).toContain("ASM-4800-PWR");
    // Leaf mass sum: 11.8 + (2*3.4) + (3*0.42) + 0.05 + 0.62 + 1.85 = 22.38 kg
    expect(rollup.totalWeightKg).toBeCloseTo(22.38, 2);
    expect(rollup.embeddedCarbonKgCo2e).toBeGreaterThan(150);
    expect(rollup.totalCbamEur).toBeGreaterThan(0);
    expect(rollup.landedCostUsd).toBeGreaterThan(rollup.unitCostUsd);
  });

  it("validates CSV and JSON BOM import payloads with Zod", () => {
    const csv = `partNumber,name,category,parentId,quantity,uom,unitCostUsd,freightUsd,weightKg,leadTimeDays,tariffRatePct,carbonKgPerUnit,hsCode,countryOfOrigin,supplierId,sourceCount,cbamCovered
8532-CAP-01,DC-Link Capacitor,Power Electronics,asm-powertrain,2,ea,19.5,1.2,0.54,28,2.0,3.2,8532.25,KR,sup-kr-ic,2,false
BAD,X,Power Electronics,asm-powertrain,-1,ea,10,0,0.2,10,0,0,NOT_HS,ZZ,sup-kr-ic,1,false`;
    const csvRes = parseBomImportPayload("csv", csv);
    expect(csvRes.items).toHaveLength(1);
    expect(csvRes.errors).toHaveLength(1);
    expect(csvRes.items[0]!.partNumber).toBe("8532-CAP-01");

    const jsonRes = parseBomImportPayload(
      "json",
      JSON.stringify([
        {
          partNumber: "8536-RLY-01",
          name: "Pre-Charge Relay",
          category: "Power Electronics",
          parentId: "asm-powertrain",
          quantity: 1,
          uom: "ea",
          unitCostUsd: 24,
          freightUsd: 1,
          weightKg: 0.3,
          leadTimeDays: 18,
          tariffRatePct: 2.5,
          carbonKgPerUnit: 2.1,
          hsCode: "8536.49",
          countryOfOrigin: "VN",
          supplierId: "sup-vn-hp",
          sourceCount: 2,
          cbamCovered: false,
        },
      ])
    );
    expect(jsonRes.items).toHaveLength(1);
    expect(jsonRes.errors).toHaveLength(0);

    const badJson = parseBomImportPayload("json", "{invalid");
    expect(badJson.items).toHaveLength(0);
    expect(badJson.errors.length).toBeGreaterThan(0);
  });

  it("scores supply risk deterministically and performs 1-click alternate swap with ripple", () => {
    const state = createSeedState();
    const revB = state.revisions.find((r) => r.id === "rev-b")!;
    const beforeRollup = computeBomRollup(revB, {
      quarter: "Q3",
      eurToUsdRate: 1.09,
      destination: "EU",
    });

    const radar = buildRiskRadar(revB, state.suppliers, {
      destination: "EU",
      quarter: "Q3",
      eurToUsdRate: 1.09,
    });
    const bracketRisk = radar.find((r) => r.partNumber === "7326-STL-BRK")!;
    expect(bracketRisk.riskScore).toBeGreaterThanOrEqual(70);
    expect(bracketRisk.singleSourceFlag).toBe(true);
    expect(bracketRisk.tariffExposureFlag).toBe(true);

    const swap = applyAlternateSwap(revB, bracketRisk.itemId, "7326-STL-VN");
    expect(swap.previousPartNumber).toBe("7326-STL-BRK");
    expect(swap.swappedToPartNumber).toBe("7326-STL-VN");

    const afterRollup = computeBomRollup(revB, {
      quarter: "Q3",
      eurToUsdRate: 1.09,
      destination: "EU",
    });
    expect(afterRollup.weightedTariffPct).toBeLessThan(beforeRollup.weightedTariffPct);
    expect(afterRollup.totalCbamEur).toBeLessThan(beforeRollup.totalCbamEur);

    // Demoted primary is retained as alternate for dual-source fallback
    expect(swap.updatedItem.sourceCount).toBeGreaterThanOrEqual(2);
    expect(swap.updatedItem.alternates.some((a) => a.partNumber === "7326-STL-BRK")).toBe(true);
  });

  it("calculates true landed cost = FOB + Freight + Duty% + EU CBAM EUR", () => {
    const euResult = calculateLandedCost({
      fobUnitUsd: 100,
      freightUsd: 10,
      dutyRatePct: 5,
      cbamCovered: true,
      weightKg: 10, // 0.01 t
      cbamEmissionsTco2ePerTonne: 10, // 0.1 tCO2e
      quarter: "Q3", // 82.32 EUR/tCO2e -> 8.23 EUR
      eurToUsdRate: 1.1,
      destination: "EU",
    });
    expect(euResult.dutyUsd).toBe(5);
    expect(euResult.cbamEur).toBe(8.23);
    expect(euResult.cbamUsd).toBe(9.05);
    expect(euResult.totalLandedUsd).toBe(124.05);

    const usResult = calculateLandedCost({
      fobUnitUsd: 100,
      freightUsd: 10,
      dutyRatePct: 5,
      cbamCovered: true,
      weightKg: 10,
      cbamEmissionsTco2ePerTonne: 10,
      quarter: "Q3",
      eurToUsdRate: 1.1,
      destination: "US",
    });
    expect(usResult.cbamEur).toBe(0);
    expect(usResult.totalLandedUsd).toBe(115);
  });

  it("simulates exact ECO before/after deltas", () => {
    const state = createSeedState();
    const revB = state.revisions.find((r) => r.id === "rev-b")!;
    const sim = simulateEcoImpact(
      revB,
      {
        targetItemId: "part-sic",
        partNumber: "8541-SIC-1200",
        newUnitCostUsd: 149,
        newFreightUsd: 3.1,
        newLeadTimeDays: 38,
        newTariffRatePct: 0,
        obsoleteUnitsWrittenOff: 40,
      },
      {
        quarter: "Q3",
        eurToUsdRate: 1.09,
        destination: "EU",
        annualVolumeUnits: 6000,
      }
    );

    // Qty=3 * (149 - 138) = +33 USD unit cost delta
    expect(sim.unitCost.delta).toBe(33);
    // Lead time drops from 5+68=73 to 5+46=51 (now MCU bottleneck!)
    expect(sim.leadTime.before).toBe(73);
    expect(sim.leadTime.after).toBe(51);
    expect(sim.leadTime.delta).toBe(-22);
    // Inventory exposure = 40 * 138 = $5,520
    expect(sim.inventoryExposure.after).toBe(5520);
  });

  it("enforces 3-role ECO signoff before atomically committing new immutable BOM revision", () => {
    const state = createSeedState();
    const eco = state.ecos[0]!; // Already has Engineering signed off
    const originalRevBItems = structuredClone(state.revisions.find((r) => r.id === "rev-b")!.items);

    const step1 = recordEcoApproval(eco, state.revisions, {
      role: "Procurement",
      approver: "Hoa Le",
      note: "Pricing locked.",
    });
    expect(step1.committedRevision).toBeUndefined();
    expect(step1.missingRoles).toEqual(["Trade Compliance"]);
    expect(state.revisions).toHaveLength(2);

    const step2 = recordEcoApproval(eco, state.revisions, {
      role: "Trade Compliance",
      approver: "David Park",
      note: "EVFTA origin cleared.",
    });
    expect(step2.committedRevision).toBeDefined();
    expect(step2.committedRevision!.code).toBe("Rev C");
    expect(step2.eco.status).toBe("committed");
    expect(state.revisions).toHaveLength(3);

    // Verify Rev B stayed immutable
    const revBAfter = state.revisions.find((r) => r.id === "rev-b")!;
    expect(revBAfter.items).toEqual(originalRevBItems);
    expect(revBAfter.status).toBe("superseded");
  });

  it("traces quality defect to BOM revision + supplier lot, auto-generates CAPA, and spawns ECO proposal", () => {
    const state = createSeedState();
    const logged = logQualityDefect(
      {
        lotId: "lot-hp-2607a",
        partNumber: "8541-SIC-1200",
        defectType: "Thermal Derating",
        severity: "critical",
        unitsAffected: 15,
        description: "Thermal runaway warning during soak test.",
        reportedBy: "Lan Pham",
      },
      {
        lots: state.productionLots,
        revisions: state.revisions,
        suppliers: state.suppliers,
        existingDefectCount: state.defects.length,
        existingCapaCount: state.capas.length,
      }
    );

    expect(logged.defect.revisionCode).toBe("Rev B");
    expect(logged.defect.supplierLot).toBe("SIC-TW-2607A");
    expect(logged.defect.yieldLossPct).toBe(5);
    // 15 units * $138 * qty 3 * 1.35 burden = $8,383.50
    expect(logged.defect.scrapCostUsd).toBe(8383.5);
    expect(logged.capa.defectId).toBe(logged.defect.id);

    const activeRev = state.revisions.find((r) => r.id === state.activeRevisionId)!;
    const proposal = buildEcoProposalFromCapa(logged.capa, activeRev);
    expect(proposal.proposedChange.newPartNumber).toBe("8541-SIC-DE2");
    expect(proposal.reason).toContain(logged.capa.capaNumber);
  });

  it("detects cross-document trade discrepancies, calculates §1592 exposure, and enforces broker HITL", () => {
    const state = createSeedState();
    // Add an extra quantity mismatch to test quantity detector too
    const pl = state.tradeDossier.documents.find((d) => d.docType === "packing_list")!;
    pl.declaredTotalQuantity = 294;

    const report = runTradeReconciliation(state.tradeDossier);
    const categories = report.discrepancies.map((d) => d.category);
    expect(categories).toContain("WEIGHT_MISMATCH");
    expect(categories).toContain("QUANTITY_MISMATCH");
    expect(categories).toContain("INCOTERMS_CONFLICT");
    expect(categories).toContain("HS_CHAPTER_CONFLICT");
    expect(categories).toContain("CBAM_PRECURSOR_MISSING");
    expect(report.status).toBe("critical_stop");
    expect(report.penaltyExposureLowUsd).toBe(Math.round(state.tradeDossier.containerValueUsd * 0.2));
    expect(report.penaltyExposureHighUsd).toBe(Math.round(state.tradeDossier.containerValueUsd * 0.4));
    expect(report.demurrageRiskUsd).toBeGreaterThan(0);
    expect(report.licensedBrokerRequired).toBe(true);
    expect(report.brokerAdvisoryCitation).toContain("HQ H350722");
  });

  it("computes EU CBAM 2026 ETS actual vs default savings across Q1, Q2, and Q3", () => {
    const state = createSeedState();
    const revB = state.revisions.find((r) => r.id === "rev-b")!;

    const q1 = calculateCbamExposure(revB, {
      quarter: "Q1",
      shipmentUnits: 300,
      annualVolumeUnits: 6000,
      useActualData: true,
    });
    const q2 = calculateCbamExposure(revB, {
      quarter: "Q2",
      shipmentUnits: 300,
      annualVolumeUnits: 6000,
      useActualData: true,
    });
    const q3 = calculateCbamExposure(revB, {
      quarter: "Q3",
      shipmentUnits: 300,
      annualVolumeUnits: 6000,
      useActualData: true,
    });

    expect(q1.etsPriceEurPerTco2e).toBe(75.36);
    expect(q2.etsPriceEurPerTco2e).toBe(75.28);
    expect(q3.etsPriceEurPerTco2e).toBe(82.32);
    expect(q3.shipmentSavingsEur).toBeGreaterThan(q1.shipmentSavingsEur);
    expect(q1.shipmentSavingsEur).toBeGreaterThan(q2.shipmentSavingsEur);
    expect(q3.annualSavingsEur).toBeGreaterThan(0);
  });

  it("maintains tamper-evident AuditChain integrity and detects tampering", () => {
    const state = createSeedState();
    const chain = new AuditChain("forge-os", state.auditEntries);
    expect(chain.verifyIntegrity().valid).toBe(true);

    const bundle = chain.exportBundle();
    expect(bundle.verification.valid).toBe(true);
    expect(bundle.entries.length).toBeGreaterThanOrEqual(3);

    const tampered = chain.getRawEntries();
    tampered[0]!.summary = "Tampered summary";
    const badCheck = AuditChain.verify(tampered);
    expect(badCheck.valid).toBe(false);
    expect(badCheck.brokenAtIndex).toBe(0);
  });
});
