import { describe, expect, it } from "vitest";
import { createForgeApp } from "../src/server/app.js";

describe("ForgeOS Hono HTTP API", () => {
  it("serves healthy status and seeded state", async () => {
    const app = createForgeApp(":memory:");

    const healthRes = await app.request("/api/health");
    expect(healthRes.status).toBe(200);
    const healthBody = (await healthRes.json()) as {
      ok: boolean;
      data: { service: string; auditIntegrity: boolean; status: string };
    };
    expect(healthBody.ok).toBe(true);
    expect(healthBody.data.service).toBe("forge-os");
    expect(healthBody.data.auditIntegrity).toBe(true);
    expect(healthBody.data.status).toBe("healthy");

    const stateRes = await app.request("/api/state");
    expect(stateRes.status).toBe(200);
    const stateBody = (await stateRes.json()) as {
      ok: boolean;
      data: { product: { sku: string }; revisions: unknown[]; digitalThread: { revisionCode: string } };
    };
    expect(stateBody.ok).toBe(true);
    expect(stateBody.data.product.sku).toBe("INV-4800");
    expect(stateBody.data.revisions.length).toBe(2);
    expect(stateBody.data.digitalThread.revisionCode).toBe("Rev B");
  });

  it("rejects invalid payloads with 400 and missing IDs with 404", async () => {
    const app = createForgeApp(":memory:");

    const badBom = await app.request("/api/bom/items", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ partNumber: "X", unitCostUsd: -5 }),
    });
    expect(badBom.status).toBe(400);

    const missingBom = await app.request("/api/bom/items/does-not-exist", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ unitCostUsd: 99 }),
    });
    expect(missingBom.status).toBe(404);

    const missingEco = await app.request("/api/ecos/eco-missing/approve", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ role: "Procurement", approver: "Alice" }),
    });
    expect(missingEco.status).toBe(404);

    const missingCapa = await app.request("/api/quality/capas/capa-missing/spawn-eco", {
      method: "POST",
    });
    expect(missingCapa.status).toBe(404);
  });

  it("supports BOM add, alternate swap, and RFQ/PO lifecycle with audit trail", async () => {
    const app = createForgeApp(":memory:");

    const addRes = await app.request("/api/bom/items", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        partNumber: "8536-FUSE-HV",
        name: "500V Pyro-Fuse Safety Disconnect",
        category: "Power Electronics",
        parentId: "asm-powertrain",
        quantity: 1,
        uom: "ea",
        unitCostUsd: 31.5,
        freightUsd: 1.5,
        weightKg: 0.22,
        leadTimeDays: 18,
        tariffRatePct: 2.0,
        carbonKgPerUnit: 2.2,
        hsCode: "8536.10",
        countryOfOrigin: "VN",
        supplierId: "sup-vn-hp",
        sourceCount: 2,
        cbamCovered: false,
      }),
    });
    expect(addRes.status).toBe(201);

    const swapRes = await app.request("/api/bom/items/part-sic/swap-alternate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ alternatePartNumber: "8541-SIC-DE2" }),
    });
    expect(swapRes.status).toBe(200);
    const swapJson = (await swapRes.json()) as {
      data: { swap: { swappedToPartNumber: string }; state: { digitalThread: { criticalLeadTimeDays: number } } };
    };
    expect(swapJson.data.swap.swappedToPartNumber).toBe("8541-SIC-DE2");
    expect(swapJson.data.state.digitalThread.criticalLeadTimeDays).toBeLessThan(73);

    const rfqRes = await app.request("/api/rfqs", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        partNumber: "7604-ALU-CHS",
        partName: "Extruded Aluminum Chassis",
        targetQuantity: 500,
        destination: "EU",
        supplierIds: ["sup-vn-hp", "sup-de-muc"],
        dueDate: "2026-09-20",
      }),
    });
    expect(rfqRes.status).toBe(201);

    const poRes = await app.request("/api/pos", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        supplierId: "sup-vn-hp",
        partNumber: "7604-ALU-CHS",
        partName: "Extruded Aluminum Chassis",
        quantity: 200,
        fobUnitUsd: 156,
        freightUsd: 14.5,
        dutyRatePct: 6.0,
        cbamCovered: true,
        weightKg: 11.8,
        cbamEmissionsTco2ePerTonne: 7.45,
        incoterms: "FOB",
        etaDays: 30,
        destination: "EU",
      }),
    });
    expect(poRes.status).toBe(201);
  });

  it("executes full ECO simulation, 3-role approval, defect->CAPA->ECO spawn, trade reconcile, CBAM, and audit export", async () => {
    const app = createForgeApp(":memory:");

    const simRes = await app.request("/api/ecos/simulate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        proposedChange: {
          targetItemId: "part-bracket",
          partNumber: "7326-STL-BRK",
          newUnitCostUsd: 29,
          newFreightUsd: 2.4,
          newLeadTimeDays: 21,
          newTariffRatePct: 2.5,
          obsoleteUnitsWrittenOff: 80,
        },
      }),
    });
    expect(simRes.status).toBe(200);

    // Complete remaining 2 approvals on seeded ECO-2026-009 -> Rev C commit
    const a1 = await app.request("/api/ecos/eco-2026-009/approve", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ role: "Procurement", approver: "Hoa Le" }),
    });
    expect(a1.status).toBe(200);

    const a2 = await app.request("/api/ecos/eco-2026-009/approve", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ role: "Trade Compliance", approver: "David Park" }),
    });
    expect(a2.status).toBe(200);
    const a2Json = (await a2.json()) as {
      data: { committedRevision: { code: string } };
    };
    expect(a2Json.data.committedRevision.code).toBe("Rev C");

    // Log defect -> auto CAPA -> spawn ECO
    const defectRes = await app.request("/api/quality/defects", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        lotId: "lot-hp-2607a",
        partNumber: "8541-SIC-1200",
        defectType: "Solder Void",
        severity: "high",
        unitsAffected: 8,
        description: "X-ray detected >18% voiding on substrate.",
        reportedBy: "Lan Pham",
      }),
    });
    expect(defectRes.status).toBe(201);
    const defectJson = (await defectRes.json()) as { data: { capa: { id: string } } };

    const spawnRes = await app.request(
      `/api/quality/capas/${defectJson.data.capa.id}/spawn-eco`,
      { method: "POST" }
    );
    expect(spawnRes.status).toBe(201);

    // Trade reconcile + CBAM Q2
    const recRes = await app.request("/api/trade/reconcile", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ patchGrossWeightKg: 6890 }),
    });
    expect(recRes.status).toBe(200);
    const recJson = (await recRes.json()) as {
      data: { report: { licensedBrokerRequired: boolean; discrepancies: Array<{ code: string }> } };
    };
    expect(recJson.data.report.licensedBrokerRequired).toBe(true);
    expect(recJson.data.report.discrepancies.some((d) => d.code === "TRD-WT-001")).toBe(false);

    const cbamRes = await app.request("/api/trade/cbam-calculate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ quarter: "Q2", shipmentUnits: 400, useActualData: true }),
    });
    expect(cbamRes.status).toBe(200);

    // Audit verify & export
    const verifyRes = await app.request("/api/audit/verify");
    expect(verifyRes.status).toBe(200);
    const verifyJson = (await verifyRes.json()) as { data: { valid: boolean; count: number } };
    expect(verifyJson.data.valid).toBe(true);
    expect(verifyJson.data.count).toBeGreaterThanOrEqual(8);

    const exportRes = await app.request("/api/audit/export");
    expect(exportRes.status).toBe(200);
    const exportJson = (await exportRes.json()) as {
      data: { brokerReadyPack: { licensedBrokerRequired: boolean; cbpCitation: string } };
    };
    expect(exportJson.data.brokerReadyPack.licensedBrokerRequired).toBe(true);
    expect(exportJson.data.brokerReadyPack.cbpCitation).toContain("HQ H350722");
  });

  it("enforces immutability (409) on superseded BOM revisions and rejects parent cycles (400)", async () => {
    const app = createForgeApp(":memory:");
    const stateRes = await app.request("/api/state");
    const stateJson = (await stateRes.json()) as {
      data: {
        activeRevisionId: string;
        revisions: Array<{ id: string; status: string; items: Array<{ id: string; parentId: string | null }> }>;
      };
    };
    const superseded = stateJson.data.revisions.find((r) => r.status === "superseded");
    if (superseded && superseded.items[0]) {
      const mutRes = await app.request(`/api/bom/items/${superseded.items[0].id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ revisionId: superseded.id, unitCostUsd: 999 }),
      });
      expect(mutRes.status).toBe(409);
    }

    const active = stateJson.data.revisions.find((r) => r.id === stateJson.data.activeRevisionId)!;
    const item = active.items[0]!;
    const cycleRes = await app.request(`/api/bom/items/${item.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ revisionId: active.id, parentId: item.id }),
    });
    expect(cycleRes.status).toBe(400);
  });
});
