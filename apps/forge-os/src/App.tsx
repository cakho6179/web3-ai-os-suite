import { useCallback, useEffect, useState } from "react";
import type { AuditEntry } from "@hackathon/core";
import {
  ClipboardCheck,
  FileDiff,
  Layers,
  Radar,
  ShieldCheck,
  ShoppingCart,
  X,
} from "lucide-react";
import { forgeApi, type ForgeApiState } from "./lib/api";
import { DigitalThreadBar } from "./components/DigitalThreadBar";
import { BomWorkspace } from "./components/BomWorkspace";
import { RiskRadar } from "./components/RiskRadar";
import { ProcurementPortal } from "./components/ProcurementPortal";
import { EcoSimulator } from "./components/EcoSimulator";
import { QualityLoop } from "./components/QualityLoop";
import { TradeVault } from "./components/TradeVault";

type ModuleKey = "bom" | "risk" | "procurement" | "eco" | "quality" | "trade";

export function App() {
  const [data, setData] = useState<ForgeApiState | null>(null);
  const [auditEntries, setAuditEntries] = useState<AuditEntry[]>([]);
  const [activeTab, setActiveTab] = useState<ModuleKey>("bom");
  const [highlightedEcoId, setHighlightedEcoId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [fatalError, setFatalError] = useState<string | null>(null);
  const [toast, setToast] = useState<{ kind: "ok" | "error"; text: string } | null>(null);

  const showToast = useCallback((kind: "ok" | "error", text: string) => {
    setToast({ kind, text });
    window.setTimeout(() => {
      setToast((prev) => (prev?.text === text ? null : prev));
    }, 4500);
  }, []);

  const refreshAudit = useCallback(async () => {
    const res = await forgeApi.getAudit(100);
    setAuditEntries(res.entries);
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const [stateRes, auditRes] = await Promise.all([
          forgeApi.getState(),
          forgeApi.getAudit(100),
        ]);
        if (!active) return;
        setData(stateRes);
        setAuditEntries(auditRes.entries);
      } catch (err) {
        if (!active) return;
        setFatalError(
          err instanceof Error
            ? err.message
            : "Could not reach ForgeOS API server on port 4102."
        );
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const handleStateUpdate = useCallback(
    (next: ForgeApiState, message: string) => {
      setData(next);
      showToast("ok", message);
      void refreshAudit();
    },
    [refreshAudit, showToast]
  );

  const handleError = useCallback(
    (msg: string) => {
      showToast("error", msg);
    },
    [showToast]
  );

  if (loading) {
    return (
      <div className="app-shell">
        <header className="blueprint-header">
          <div className="brand-cluster">
            <div className="brand-mark">F</div>
            <div>
              <h1 className="brand-title">ForgeOS</h1>
              <p className="brand-subtitle">Initializing Hardware Digital Thread...</p>
            </div>
          </div>
        </header>
        <main className="workspace">
          <div className="empty-state">Loading INV-4800 BOM revisions, supplier corridors, and compliance dossier...</div>
        </main>
      </div>
    );
  }

  if (fatalError || !data) {
    return (
      <div className="app-shell">
        <header className="blueprint-header">
          <div className="brand-cluster">
            <div className="brand-mark">F</div>
            <div>
              <h1 className="brand-title">ForgeOS</h1>
              <p className="brand-subtitle">Hardware Manufacturing, Supply Chain &amp; Trade Compliance OS</p>
            </div>
          </div>
        </header>
        <main className="workspace">
          <div className="callout crimson">
            <h3 className="callout-title">API Connection Error</h3>
            <p style={{ margin: 0 }}>{fatalError ?? "No state returned from server."}</p>
            <p className="mono" style={{ fontSize: 12, marginTop: 8 }}>
              Ensure backend is running: pnpm --filter @hackathon/forge-os start:api
            </p>
          </div>
        </main>
      </div>
    );
  }

  const criticalRisks = data.riskRadar.filter((r) => r.band === "critical").length;
  const tradeIssues = data.tradeDossier.lastReconciliation?.discrepancies.length ?? 0;

  return (
    <div className="app-shell">
      <header className="blueprint-header">
        <div className="brand-cluster">
          <div className="brand-mark">F</div>
          <div>
            <h1 className="brand-title">ForgeOS</h1>
            <p className="brand-subtitle">
              {data.product.sku} • {data.product.name} — {data.product.plantLocation}
            </p>
          </div>
        </div>
        <div className="header-meta">
          <span className="spec-chip">
            VOL: {data.product.annualVolumeUnits.toLocaleString()}/YR
          </span>
          <span className="spec-chip">
            CORRIDOR: VN → {data.product.defaultDestination}
          </span>
          <span className={`spec-chip ${data.auditVerification.valid ? "ok" : "warn"}`}>
            AUDIT: {data.auditVerification.valid ? "INTACT" : "CHECK"} ({data.auditCount})
          </span>
          <span className="spec-chip">
            AI: {data.aiMode === "live" ? "LIVE" : "DETERMINISTIC"}
          </span>
        </div>
      </header>

      <DigitalThreadBar snapshot={data.digitalThread} />

      <nav className="module-nav" aria-label="ForgeOS Modules">
        <button
          type="button"
          className={`nav-tab ${activeTab === "bom" ? "active" : ""}`}
          onClick={() => setActiveTab("bom")}
        >
          <Layers size={15} /> BOM &amp; Revisions
          <span className="nav-count">{data.revisions.length}</span>
        </button>
        <button
          type="button"
          className={`nav-tab ${activeTab === "risk" ? "active" : ""}`}
          onClick={() => setActiveTab("risk")}
        >
          <Radar size={15} /> Risk Radar
          {criticalRisks > 0 && <span className="nav-count alert">{criticalRisks}</span>}
        </button>
        <button
          type="button"
          className={`nav-tab ${activeTab === "procurement" ? "active" : ""}`}
          onClick={() => setActiveTab("procurement")}
        >
          <ShoppingCart size={15} /> Supplier / RFQ / PO
          <span className="nav-count">{data.purchaseOrders.length}</span>
        </button>
        <button
          type="button"
          className={`nav-tab ${activeTab === "eco" ? "active" : ""}`}
          onClick={() => setActiveTab("eco")}
        >
          <FileDiff size={15} /> ECO Simulator
          <span className="nav-count">{data.ecos.length}</span>
        </button>
        <button
          type="button"
          className={`nav-tab ${activeTab === "quality" ? "active" : ""}`}
          onClick={() => setActiveTab("quality")}
        >
          <ClipboardCheck size={15} /> Quality &amp; Yield
          <span className="nav-count">{data.defects.length}</span>
        </button>
        <button
          type="button"
          className={`nav-tab ${activeTab === "trade" ? "active" : ""}`}
          onClick={() => setActiveTab("trade")}
        >
          <ShieldCheck size={15} /> Trade &amp; CBAM Vault
          {tradeIssues > 0 && <span className="nav-count alert">{tradeIssues}</span>}
        </button>
      </nav>

      <main className="workspace">
        {activeTab === "bom" && (
          <BomWorkspace data={data} onStateUpdate={handleStateUpdate} onError={handleError} />
        )}
        {activeTab === "risk" && (
          <RiskRadar data={data} onStateUpdate={handleStateUpdate} onError={handleError} />
        )}
        {activeTab === "procurement" && (
          <ProcurementPortal data={data} onStateUpdate={handleStateUpdate} onError={handleError} />
        )}
        {activeTab === "eco" && (
          <EcoSimulator
            data={data}
            highlightedEcoId={highlightedEcoId}
            onStateUpdate={handleStateUpdate}
            onError={handleError}
          />
        )}
        {activeTab === "quality" && (
          <QualityLoop
            data={data}
            onStateUpdate={handleStateUpdate}
            onSpawnEcoNavigate={(ecoId) => {
              setHighlightedEcoId(ecoId);
              setActiveTab("eco");
            }}
            onError={handleError}
          />
        )}
        {activeTab === "trade" && (
          <TradeVault
            data={data}
            auditEntries={auditEntries}
            onRefreshAudit={refreshAudit}
            onStateUpdate={handleStateUpdate}
            onError={handleError}
          />
        )}
      </main>

      {toast && (
        <div className={`toast ${toast.kind}`} role="status">
          <span>{toast.text}</span>
          <button
            type="button"
            onClick={() => setToast(null)}
            aria-label="Dismiss notification"
            style={{ background: "transparent", border: "none", color: "#ffffff", cursor: "pointer", padding: 2 }}
          >
            <X size={14} />
          </button>
        </div>
      )}
    </div>
  );
}
