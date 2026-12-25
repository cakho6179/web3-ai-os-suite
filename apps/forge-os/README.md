# ForgeOS (`@hackathon/forge-os`)

AI-Native **Hardware Manufacturing, Supply Chain & Trade Compliance Operating System** for ASEAN/Vietnam exporters shipping industrial hardware to EU and US markets.

Seeded end-to-end with the **Smart Industrial EV Inverter (`INV-4800`)** built in Hai Phong & Binh Duong, Vietnam and exported to Rotterdam (EU) and Long Beach (US).

## Modules

1. **Live Multi-Level BOM & Revision Workspace** — Indented sub-assembly hierarchy (`Rev A`, `Rev B`, auto-committed `Rev C`+), deterministic rollups for FOB cost, landed cost, mass, critical-path lead time, embedded carbon (`kgCO₂e/unit`), plus Zod-validated CSV/JSON bulk import.
2. **Supply Chain Risk & Alternate Parts Radar** — Deterministic `0–100` risk scorer evaluating single-source dependencies, lead-time bottlenecks, geopolitical/tariff corridors (`VN/CN/TW/DE/KR → EU/US`), quality PPM, and CBAM primary-data gaps, with **1-click Swap to Alternate** rippling live into the pinned **Digital-Thread Ripple Bar**.
3. **Multiplayer Supplier & RFQ / PO Portal** — Multi-vendor quote ranking by true **Landed Cost** (`FOB + Freight + Duty% + EU CBAM €`), RFQ creation, and PO issuance with automatic supplier-lot assignment.
4. **Automated ECO Impact Simulator** — Exact `before vs after` delta modeling on Unit Cost (`$`), Landed Cost (`$`), Critical Lead Time (`days`), Inventory Exposure (`$`), Weighted Tariff (`%`), and EU CBAM (`€/unit`). Enforces 3-role signoff (**Engineering**, **Procurement**, **Trade Compliance**) before atomically committing a new immutable BOM revision.
5. **Closed-Loop Factory Quality & Yield (QMS / MES Lite)** — Log production batch defects → auto-trace exact BOM revision & supplier lot → compute scrap/rework cost → auto-generate linked CAPA → **1-click Spawn ECO**.
6. **Trade, Customs & EU CBAM Compliance Vault** — Deterministic 3-way+ cross-document reconciliation (`Commercial Invoice ↔ Packing List ↔ Bill of Lading ↔ Certificate of Origin ↔ Mill Test Certificate`), `19 U.S.C. § 1592` negligence exposure (`20–40%` & `2× duty loss`) + demurrage risk, mandatory HITL **Licensed Customs Broker Signoff** banner (`CBP Ruling HQ H350722`), **EU CBAM 2026 ETS Calculator** (`Q1: €75.36`, `Q2: €75.28`, `Q3: €82.32/tCO₂e`), and SHA-256 tamper-evident `AuditChain` with integrity verification & Broker-Ready Audit Pack export.

## API Endpoints (Port `4102`)

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/api/health` | Service health & `AuditChain` integrity |
| `GET` | `/api/state` | Full workspace state, rollups, risk radar, digital-thread snapshot |
| `POST` | `/api/bom/items` | Add BOM part (Zod validated) |
| `PATCH` | `/api/bom/items/:id` | Update BOM part |
| `POST` | `/api/bom/import` | Bulk CSV/JSON BOM import |
| `POST` | `/api/bom/items/:id/swap-alternate` | 1-click alternate swap & ripple |
| `GET` | `/api/risk-radar` | Supply-risk matrix for active or selected revision |
| `POST` | `/api/rfqs` | Create supplier RFQ |
| `POST` | `/api/pos` | Issue PO with landed-cost breakdown |
| `POST` | `/api/ecos/simulate` | Simulate ECO before/after delta |
| `POST` | `/api/ecos` | Create formal ECO |
| `POST` | `/api/ecos/:id/approve` | Record role signoff; auto-commits new BOM revision at 3/3 |
| `POST` | `/api/quality/defects` | Log defect, traceback & auto-generate CAPA |
| `POST` | `/api/quality/capas/:id/spawn-eco` | 1-click spawn ECO from CAPA |
| `POST` | `/api/trade/reconcile` | Run 3-way+ document reconciliation |
| `POST` | `/api/trade/cbam-calculate` | Recalculate EU CBAM 2026 ETS actual vs. default |
| `GET` | `/api/audit` | Query hash-linked `AuditChain` |
| `GET` | `/api/audit/verify` | Verify SHA-256 integrity from genesis |
| `GET` | `/api/audit/export` | Export Broker-Ready Audit Pack JSON |

## Commands

```bash
# Start backend API (http://127.0.0.1:4102)
pnpm --filter @hackathon/forge-os start:api

# Start Vite UI (http://localhost:5102, proxies /api -> 4102)
pnpm --filter @hackathon/forge-os dev:web

# Verification
pnpm --filter @hackathon/forge-os typecheck
pnpm --filter @hackathon/forge-os test
pnpm --filter @hackathon/forge-os build
```
