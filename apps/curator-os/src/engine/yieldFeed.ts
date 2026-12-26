import type {
  CuratedVault,
  LiveYieldMarketUpdate,
  LiveYieldSyncReport,
  VaultMarket,
} from "../shared/types.js";

interface LlamaPool {
  pool?: string;
  chain?: string;
  project?: string;
  symbol?: string;
  tvlUsd?: number;
  apy?: number;
  apyBase?: number;
}

const DEFILLAMA_YIELDS_URL = "https://yields.llama.fi/pools";

const FALLBACK_BENCHMARK_APY: Record<string, number> = {
  "mkt-morpho-eth-wsteth": 6.95,
  "mkt-morpho-base-cbbtc": 7.55,
  "mkt-euler-weeth": 8.25,
  "mkt-pendle-pt-usde": 15.4,
  "mkt-rwa-ustb": 4.85,
  "mkt-eth-ezeth": 9.15,
  "mkt-eth-wsteth": 4.3,
  "mkt-eth-weeth": 5.2,
  "mkt-eth-seth": 3.25,
};

function matchesMarket(pool: LlamaPool, market: VaultMarket): boolean {
  const project = (pool.project ?? "").toLowerCase();
  const symbol = (pool.symbol ?? "").toLowerCase();
  const tvl = typeof pool.tvlUsd === "number" ? pool.tvlUsd : 0;
  const apy = typeof pool.apy === "number" ? pool.apy : -1;
  if (!Number.isFinite(apy) || apy < 0 || apy > 60) return false;
  if (tvl < 250_000) return false;

  const marketProtocol = market.protocol.toLowerCase();
  const protocolTokens = ["morpho", "euler", "pendle", "aave", "lido", "superstate"];
  const targetProto = protocolTokens.find((t) => marketProtocol.includes(t));
  const protoOk = targetProto
    ? project.includes(targetProto)
    : protocolTokens.some((t) => project.includes(t));
  if (!protoOk) return false;

  const collateralNorm = market.collateral.toLowerCase().replace("-tbill", "");
  if (symbol.includes(collateralNorm)) return true;
  if (collateralNorm.includes("usde") && symbol.includes("usde")) return true;
  if (collateralNorm.includes("wsteth") && (symbol.includes("wsteth") || symbol.includes("steth"))) {
    return true;
  }
  if (collateralNorm.includes("weeth") && (symbol.includes("weeth") || symbol.includes("eth"))) {
    return true;
  }
  if (collateralNorm.includes("ezeth") && (symbol.includes("ezeth") || symbol.includes("eth"))) {
    return true;
  }
  if (collateralNorm.includes("cbbtc") && symbol.includes("btc")) return true;
  if (collateralNorm.includes("ustb") && (symbol.includes("usdc") || symbol.includes("tbill"))) {
    return true;
  }
  if (symbol.includes("usdc") || symbol.includes("steth") || symbol.includes("eth")) {
    return true;
  }
  return false;
}

export async function syncLiveYieldsForVaults(
  vaults: CuratedVault[],
  options?: { timeoutMs?: number; fetchFn?: typeof fetch }
): Promise<{ updatedVaults: CuratedVault[]; report: LiveYieldSyncReport }> {
  const checkedAt = new Date().toISOString();
  const timeoutMs = options?.timeoutMs ?? 4_000;
  const fetchFn = options?.fetchFn ?? globalThis.fetch;

  let pools: LlamaPool[] = [];
  let source: LiveYieldSyncReport["source"] = "cached-fallback";
  let note: string | undefined;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await fetchFn(DEFILLAMA_YIELDS_URL, {
      method: "GET",
      signal: controller.signal,
      headers: { Accept: "application/json" },
    });
    if (!res.ok) {
      throw new Error(`DeFiLlama HTTP ${res.status}`);
    }
    const json = (await res.json()) as { data?: LlamaPool[] };
    if (!Array.isArray(json.data) || json.data.length === 0) {
      throw new Error("DeFiLlama returned empty pool dataset");
    }
    pools = json.data.filter((p) => {
      const proj = (p.project ?? "").toLowerCase();
      const sym = (p.symbol ?? "").toLowerCase();
      const hasProj =
        proj.includes("morpho") ||
        proj.includes("euler") ||
        proj.includes("pendle") ||
        proj.includes("aave") ||
        proj.includes("lido");
      const hasAsset =
        sym.includes("usdc") ||
        sym.includes("usde") ||
        sym.includes("steth") ||
        sym.includes("eth") ||
        sym.includes("btc");
      return hasProj && hasAsset && typeof p.apy === "number" && p.apy >= 0 && p.apy <= 60;
    });
    if (pools.length > 0) {
      source = "live-defillama";
    } else {
      note = "No matching pools found in live response; applied deterministic benchmark fallback.";
    }
  } catch (err) {
    source = "cached-fallback";
    note =
      err instanceof Error
        ? `Live DeFiLlama feed unavailable (${err.message}); applied deterministic benchmark fallback.`
        : "Live DeFiLlama feed unavailable; applied deterministic benchmark fallback.";
  } finally {
    clearTimeout(timer);
  }

  const updatedMarkets: LiveYieldMarketUpdate[] = [];
  let matchedPoolsCount = 0;

  const updatedVaults: CuratedVault[] = vaults.map((vault) => {
    const nextMarkets = vault.markets.map((market) => {
      const previousApyPct = market.apyPct;
      let benchmarkApyPct = FALLBACK_BENCHMARK_APY[market.id] ?? market.apyPct;
      let matchedPoolLabel: string | undefined;
      let matchedTvlUsd: number | undefined;
      let marketSource: LiveYieldSyncReport["source"] = "cached-fallback";

      if (source === "live-defillama") {
        const candidates = pools
          .filter((p) => matchesMarket(p, market))
          .sort((a, b) => (b.tvlUsd ?? 0) - (a.tvlUsd ?? 0));
        const best = candidates[0];
        if (best && typeof best.apy === "number") {
          benchmarkApyPct = Number(best.apy.toFixed(2));
          matchedPoolLabel = `${best.project ?? "protocol"} · ${best.symbol ?? "pool"} (${best.chain ?? "multi"})`;
          matchedTvlUsd = Math.round(best.tvlUsd ?? 0);
          marketSource = "live-defillama";
          matchedPoolsCount += 1;
        }
      }

      // Blend slightly toward benchmark APY so allocations reflect live curve cleanly
      const updatedApyPct = Number(
        Math.max(0.1, Math.min(45, previousApyPct * 0.35 + benchmarkApyPct * 0.65)).toFixed(2)
      );

      updatedMarkets.push({
        marketId: market.id,
        label: market.label,
        previousApyPct,
        updatedApyPct,
        benchmarkApyPct,
        source: marketSource,
        matchedPool: matchedPoolLabel,
        tvlUsd: matchedTvlUsd,
      });

      return {
        ...market,
        apyPct: updatedApyPct,
        benchmarkApyPct,
        liveYieldSource: marketSource,
        liveYieldPool: matchedPoolLabel,
        liveYieldUpdatedAt: checkedAt,
      };
    });

    return {
      ...vault,
      markets: nextMarkets,
      lastLiveYieldSyncAt: checkedAt,
      lastLiveYieldSyncSource: source,
    };
  });

  return {
    updatedVaults,
    report: {
      source,
      checkedAt,
      matchedPoolsCount,
      updatedMarkets,
      note,
    },
  };
}
