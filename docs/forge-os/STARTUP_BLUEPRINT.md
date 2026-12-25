# ForgeOS — Startup Blueprint

> **Tagline:** The single AI-native digital thread connecting hardware BOM engineering, ASEAN/global sourcing, factory yield, and customs/EU CBAM compliance — from CAD revision to cleared container.

---

## 1. Startup Canvas (11 Sections)

1. **Problem:** Mid-market hardware OEMs ($10M–$500M revenue) shipping out of Vietnam, ASEAN, Taiwan, and China into the EU and US run engineering BOMs in spreadsheets/legacy PLM, sourcing in email, factory quality in MES silos, and customs/CBAM dossiers in PDF folders. A single supplier swap, CN tariff shift, or missing mill carbon certificate silently destroys margin or triggers container holds and `19 U.S.C. § 1592` penalties.
2. **Customer Segments:**
   - Primary ICP: Export-oriented electronics, EV/ESS powertrain, industrial robotics, and precision metal-fabricating OEMs & Tier-1 contract manufacturers in Vietnam, Thailand, Malaysia, Taiwan, and Germany.
   - Buyer personas: VP Hardware / Manufacturing Engineering, Director of Strategic Sourcing, Head of Trade Compliance / CFO.
3. **Value Proposition:** Eliminate margin surprise and customs holds by turning the Bill of Materials into a live financial & regulatory control plane — where every part edit, alternate swap, ECO, or factory defect ripples instantly into Landed Cost (`FOB + Freight + Duty% + EU CBAM €`), critical lead time, and broker-ready audit evidence.
4. **Solution:** Six tightly coupled modules on one hash-linked `AuditChain`: Live Multi-Level BOM, Supply Risk Radar (1-click alternate swap), Supplier RFQ/PO Portal, Automated ECO Impact Simulator with 3-role signoff gates, Closed-Loop Quality/CAPA (`Spawn ECO`), and Trade/Customs/EU CBAM 2026 Compliance Vault (with strict HITL licensed-broker boundary).
5. **Unfair Advantage:** Cross-domain deterministic data graph linking **engineering revisions ↔ supplier lot traceability ↔ CBAM Annex I smelter factors ↔ HS/CN Chapter-Note classification conflicts**. Legacy PLM tools stop at CAD; trade tools stop at invoices.
6. **Channels:** Design-partner deployments via industrial parks in Hai Phong, Binh Duong, and Penang; partnerships with mid-market licensed customs brokers & ISO 14064 CBAM verifiers; engineering-led bottom-up trials via CSV/JSON BOM import.
7. **Customer Relationships:** High-touch onboarding for first product family (2-week migration from Excel/Arena/Agile), followed by self-serve multiplayer supplier invitations and broker read-only audit packs.
8. **Key Metrics:**
   - Active BOMs with ≥1 alternate qualified per high-risk leaf
   - Mean time from factory defect (NCR) to signed ECO revision
   - Pre-entry trade discrepancy catch rate before AMS/ENS cutoff
   - Realized EU CBAM certificate savings (€/yr per OEM) vs. EU default factors
   - Net Dollar Retention (target ≥ 125%)
9. **Key Resources & Activities:** Deterministic compliance/cost engines, HS/CN Chapter-Note rule corpus, EU ETS quarterly pricing feeds (`Q1–Q3 2026`), SOC 2 / immutable audit ledger infrastructure, domain advisory board (licensed US/EU customs brokers + Tier-1 SMT leaders).
10. **Cost Structure:** Engineering & domain data team (60%), cloud/audit infra & optional LLM enrichment (15%), broker/CBAM regulatory validation & GTM partnerships (25%).
11. **Revenue Streams:**
    - SaaS Platform Tier: **$1,800/mo** (Growth, up to 3 active SKUs), **$4,800/mo** (Scale, unlimited SKUs + QMS loop), **$9,500+/mo** (Enterprise, multi-plant + ERP connectors).
    - Trade & CBAM Vault add-on: **$150 per cleared export dossier** or annual compliance bundle.
    - Expected blended ACV: **~$58,000**.

---

## 2. Market Sizing (TAM / SAM / SOM)

*Explicit bottom-up assumptions — no ungrounded top-down claims:*

| Tier | Calculation & Assumptions | Annual Market |
| --- | --- | --- |
| **TAM** | ~180,000 global discrete manufacturing & hardware OEMs ($10M–$1B rev) exporting cross-border industrial/electronic goods × $55k avg annual spend across PLM + SRM + trade compliance software. | **$9.9B / yr** |
| **SAM** | ~28,000 export-intensive hardware OEMs & Tier-1 EMS plants in ASEAN (VN/TH/MY/ID), Taiwan, Korea, and EU/US China+1 corridors directly exposed to EU CBAM Annex I goods (aluminium/steel) or US Section 301/§1592 audits × $58k blended ACV. | **$1.62B / yr** |
| **SOM (36-mo)** | Capture **1.2% of SAM** (~335 customers across Vietnam Hai Phong/HCMC corridor, Taiwan, and EU industrial importers) × $58k ACV. | **$19.4M ARR** |

---

## 3. Competitive Landscape Matrix

| Capability | **ForgeOS** | Siemens Teamcenter | Duro | Instrumental | Altana | Campfire / Rillet |
| --- | :---: | :---: | :---: | :---: | :---: | :---: |
| Modern cloud BOM & fast ECOs | ✅ Built-in | Heavy / slow | ✅ Strong | Partial | ❌ No | ❌ ERP/GL only |
| Live Landed Cost (`FOB+Frt+Duty+CBAM`) | ✅ Real-time | ❌ Custom | ❌ No | ❌ No | Partial | Partial (GL) |
| 1-Click Alternate Swap Digital Thread | ✅ Ripple bar | Manual ECO | Partial | ❌ No | Risk map only | ❌ No |
| Factory Defect → Supplier Lot → Spawn ECO | ✅ Closed loop | Add-on | Partial | ✅ Vision QA | ❌ No | ❌ No |
| 3-Way Trade Doc Reconcile + § 1592 Risk | ✅ Deterministic | ❌ No | ❌ No | ❌ No | Graph risk | ❌ No |
| EU CBAM 2026 ETS Actual vs. Default Calc | ✅ Native | ❌ No | ❌ No | ❌ No | Partial | ❌ No |
| Tamper-Evident SHA-256 Broker Audit Pack | ✅ Core | ❌ No | ❌ No | ❌ No | Partial | Audit log only |
| Time-to-Value | **< 2 weeks** | 12–24 months | 4–8 weeks | 6–12 weeks | 6+ months | 4–8 weeks |

---

## 4. Pre-Mortem Risk Analysis (Tigers & Elephants)

### Tigers (Real, launch-blocking operational threats)
- **T1 — Unauthorized Customs Advice Liability:** Claiming to auto-classify HS codes violates `19 C.F.R. Part 111` / `CBP Ruling HQ H350722`.
  - *Mitigation:* Hard-coded HITL banner, immutable `licensedBrokerRequired: true` flag on every reconciliation output, and read-only Broker Audit Pack exports.
- **T2 — Dirty Supplier CBAM Primary Data:** Tier-2 smelters/mills refuse or send inconsistent ISO 14064 carbon intensity sheets.
  - *Mitigation:* Automatic fallback to punitive EU default factors inside every rollup and clear visual `Missing` badges creating commercial urgency for procurement.
- **T3 — Stale Tariff & ETS Price Tables:** Quarterly ETS price shifts or sudden tariff proclamation updates invalidate landed-cost quotes.
  - *Mitigation:* Versioned rate tables with timestamped audit entries on every calculation (`Q1 €75.36`, `Q2 €75.28`, `Q3 €82.32`).

### Elephants (Unspoken buyer / market worries)
- **E1 — "We already have Excel and a broker — why switch?"**
  - *Counter:* Show immediate cash impact on their own active shipment: catching one 7604 vs. 8504.90 chapter-note conflict or claiming verified aluminium emissions pays for 2–4× the annual license on the first container.
- **E2 — "Our Vietnamese/Chinese suppliers won't log into a Western SaaS portal."**
  - *Counter:* Low-friction CSV/JSON import and magic-link RFQ forms so OEMs get value on Day 1 without waiting for 100% supplier adoption.
- **E3 — "Engineering hates compliance bureaucracy."**
  - *Counter:* Engineers get fast alternate-part swaps and automated ECO delta math; Trade Compliance and Finance only gate the final atomic release signoff.

---

## 5. 10-Slide Investor Pitch Outline

1. **Title & Hook:** ForgeOS — Turning the Bill of Materials into an AI-Native Profit & Compliance Control Plane for Cross-Border Hardware.
2. **The Hair-on-Fire Problem:** Why China+1 hardware manufacturers lose 6–14% margin between CAD release and Rotterdam/Long Beach customs clearance.
3. **2026 Regulatory Catalyst:** Definitive EU CBAM (`€75–82/tCO₂e`), heightened CBP `§ 1592` enforcement, and `HQ H350722` broker accountability mandate.
4. **Product Demo (Live `INV-4800` Flow):** Import BOM → Spot CN bracket risk → 1-click swap ripple → Catch HS/weight discrepancy → Compute CBAM savings → Commit `Rev C`.
5. **Architecture & Defensible Moat:** Deterministic engines + SHA-256 `AuditChain` + strict HITL broker boundary + optional LLM narrative enrichment.
6. **Market Sizing (Bottom-Up):** $9.9B TAM / $1.62B SAM (28,000 ASEAN/APAC/EU/US export OEMs) / $19.4M 36-mo SOM.
7. **Business Model & Unit Economics:** $58k blended ACV, land with BOM/CBAM Audit → expand to QMS + Multiplayer SRM, >80% gross margin, <7 mo payback.
8. **Go-To-Market Motion:** Hai Phong / Binh Duong EV & electronics OEM wedge + customs-broker channel referrals.
9. **Competitive Positioning:** Why ForgeOS wins the whitespace between Teamcenter (too heavy), Duro (no trade/CBAM), and Altana (no BOM/ECO).
10. **The Ask & 18-Month Milestones:** $3.5M Seed to ship ERP connectors (NetSuite/SAP B1), onboard 25 paying export OEMs ($1.5M ARR), and certify EU CBAM/US broker partner network.
