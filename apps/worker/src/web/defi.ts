import type { DefiMarketRiskRow, DefiPoolRow, DefiProtocolRow, DefiYields } from "../app/data";
import { esc, formatUsd, since } from "./format";
import { tr } from "./i18n";

/** The DeFi block's few rules; theme variables only (themes.ts), shared with the liquidation page. */
export const DEFI_CSS = `.defi-yields{margin-top:22px}
.defi-h3{font-size:13px;margin:16px 0 8px}
.defi-yields .sheet{font-size:12px}`;

/**
 * DeFi yields for the Insights member tabs of /liquidations (collector migration 071,
 * internal/defi): Morpho, Aave, Lido, Binance Staked ETH, JustLend, Ethena, Sky, Spark, EigenCloud
 * and ether.fi. The rows are read from `defi_rates` / `defi_protocols` / `defi_protocol_stats` by
 * `data.defiYields()` only for a paid Insights member's own member-tab request; everyone else gets
 * the locked copy in liquidations.ts.
 *
 * WHICH POOLS BELONG TO A TICKER. A liquidation page is about an asset ticker (BTC, ETH, USDC),
 * while a DeFi pool is named by its receipt or wrapped symbol (WBTC, WSTETH, WEETH, SUSDS). The map
 * below groups those symbols under the ticker a reader knows them by, so an ETH page shows Lido's
 * stETH, Binance's WBETH, ether.fi's weETH and the WETH lending markets together. A symbol not in
 * the map is its own ticker: EIGEN, SKY, etc. A pool with no mapped symbol still appears in the
 * protocol summary, so nothing collected is hidden.
 */
const POOL_ASSET: Readonly<Record<string, string>> = {
  ETH: "ETH",
  WETH: "ETH",
  STETH: "ETH",
  WSTETH: "ETH",
  WEETH: "ETH",
  EETH: "ETH",
  RETH: "ETH",
  CBETH: "ETH",
  METH: "ETH",
  SFRXETH: "ETH",
  EZETH: "ETH",
  RSETH: "ETH",
  WBTC: "BTC",
  CBBTC: "BTC",
  TBTC: "BTC",
  LBTC: "BTC",
  FBTC: "BTC",
  WSOL: "SOL",
  JITOSOL: "SOL",
  MSOL: "SOL",
  BNSOL: "SOL",
  SDAI: "DAI",
  SUSDS: "USDS",
  SUSDE: "USDE",
  USDTB: "USDTB",
  STRX: "TRX",
};

const USD_SYMBOLS = [
  "USDC",
  "USDT",
  "DAI",
  "USDS",
  "USDE",
  "SUSDE",
  "SUSDS",
  "SDAI",
  "USDTB",
  "USDD",
];

/** The asset ticker a pool symbol belongs to (ETH for WSTETH, USDS for sUSDS). */
export function defiAssetForSymbol(symbol: string): string {
  const s = symbol.trim().toUpperCase();
  return POOL_ASSET[s] ?? s;
}

/** Every pool symbol that belongs to an asset ticker, including the ticker itself. */
export function defiSymbolsForAsset(asset: string): string[] {
  const a = asset.trim().toUpperCase();
  const out = new Set<string>([a]);
  if (a === "USD") for (const s of USD_SYMBOLS) out.add(s);
  for (const [symbol, base] of Object.entries(POOL_ASSET)) {
    if (base === a) out.add(symbol);
  }
  return [...out];
}

function poolApy(pool: DefiPoolRow): number | null {
  return pool.apy_total ?? pool.apy_base ?? null;
}

function pct(value: number | null): string {
  if (value === null || !Number.isFinite(value)) return "–";
  return `${(value * 100).toFixed(2)}%`;
}

function tvlOfProtocol(protocol: DefiProtocolRow, pools: readonly DefiPoolRow[]): number | null {
  if (protocol.tvl_usd !== null && protocol.tvl_usd > 0) return protocol.tvl_usd;
  const mine = pools.filter((p) => p.protocol_id === protocol.id);
  const sum = mine.reduce((total, p) => total + (p.tvl_usd ?? 0), 0);
  return sum > 0 ? sum : null;
}

/** The largest-TVL pool of a protocol (the one DefiLlama or the protocol lists first). */
export function topDefiPool(pools: readonly DefiPoolRow[], protocolId: string): DefiPoolRow | null {
  let best: DefiPoolRow | null = null;
  for (const p of pools) {
    if (p.protocol_id !== protocolId) continue;
    if (best === null || (p.tvl_usd ?? 0) > (best.tvl_usd ?? 0)) best = p;
  }
  return best;
}

/** The best published APY among pools whose symbol belongs to an asset ticker. */
export function bestDefiForAsset(pools: readonly DefiPoolRow[], asset: string): DefiPoolRow | null {
  const symbols = new Set(defiSymbolsForAsset(asset));
  let best: DefiPoolRow | null = null;
  let bestApy = Number.NEGATIVE_INFINITY;
  for (const p of pools) {
    if (!symbols.has(p.symbol.trim().toUpperCase())) continue;
    const apy = poolApy(p);
    if (apy === null) continue;
    if (
      best === null ||
      apy > bestApy ||
      (apy === bestApy && (p.tvl_usd ?? 0) > (best.tvl_usd ?? 0))
    ) {
      best = p;
      bestApy = apy;
    }
  }
  return best;
}

/** A table cell for the asset's best DeFi APY, naming the protocol; a dash when none is collected. */
export function defiApyCell(
  pools: readonly DefiPoolRow[] | null | undefined,
  asset: string,
): string {
  if (!pools || pools.length === 0) return `<span class="dim">–</span>`;
  const best = bestDefiForAsset(pools, asset);
  if (!best) return `<span class="dim">–</span>`;
  const apy = poolApy(best);
  return `${apy === null ? "–" : `<b>${pct(apy)}</b>`} <span class="dim">${esc(best.protocol_name)}</span>`;
}

function riskMatchesAsset(r: DefiMarketRiskRow, asset: string): boolean {
  const a = asset.trim().toUpperCase();
  const symbols = new Set(defiSymbolsForAsset(a));
  const coll = r.collateral_symbol.trim().toUpperCase();
  const loan = (r.loan_symbol ?? "").trim().toUpperCase();
  return (
    symbols.has(coll) ||
    (loan !== "" && symbols.has(loan)) ||
    defiAssetForSymbol(coll) === a ||
    (loan !== "" && defiAssetForSymbol(loan) === a)
  );
}

/**
 * The nearest projected liquidation distance for an asset's lending markets: the highest
 * liquidation_distance_pct among its collateral-matched markets (closest to zero/positive is the
 * first to liquidate). A dash when no matching market publishes a projection.
 */
export function defiRiskCell(
  risk: readonly DefiMarketRiskRow[] | null | undefined,
  asset: string,
): string {
  if (!risk || risk.length === 0) return `<span class="dim">–</span>`;
  let best: DefiMarketRiskRow | null = null;
  for (const r of risk) {
    if (r.liquidation_distance_pct === null) continue;
    if (!riskMatchesAsset(r, asset)) continue;
    if (
      best === null ||
      r.liquidation_distance_pct > (best.liquidation_distance_pct ?? -Infinity)
    ) {
      best = r;
    }
  }
  if (!best || best.liquidation_distance_pct === null) return `<span class="dim">–</span>`;
  const d = best.liquidation_distance_pct;
  const text = d >= 0 ? "now" : `−${(Math.abs(d) * 100).toFixed(1)}%`;
  return `<b>${esc(text)}</b> <span class="dim">${esc(best.protocol_name)}</span>`;
}

/**
 * The DeFi yields section appended to every locked /liquidations member tab. It shows:
 *   - the asset's own DeFi pools (the page's ticker matched through the wrapped/staked symbols), and
 *   - every protocol's TVL and top published APY (incl. EigenCloud, whose TVL is collected without a
 *     per-pool yield series).
 * All figures are the collector's stored fractions converted to percent once, here; a null APY is
 * rendered as a dash, never zero.
 */
export function defiPanel(data: {
  yields: DefiYields | null | undefined;
  asset: string | null;
  now: number;
}): string {
  const { yields, asset, now } = data;
  if (yields === undefined) return "";
  if (yields === null) {
    return `<section class="defi-yields" data-defi-yields><h2 class="cvd-h2">${tr("DeFi yields")}</h2><p class="empty">${tr("The DeFi yields could not be read right now.")}</p></section>`;
  }
  const { protocols, pools } = yields;
  const assetPools = asset
    ? pools
        .filter((p) => defiSymbolsForAsset(asset).includes(p.symbol.trim().toUpperCase()))
        .sort((a, b) => (b.tvl_usd ?? 0) - (a.tvl_usd ?? 0))
    : [];
  const totalTvl = protocols.reduce((sum, p) => sum + (tvlOfProtocol(p, pools) ?? 0), 0);
  const fetchedAt =
    pools.reduce<Date | null>(
      (last, p) => (!last || p.fetched_at > last ? p.fetched_at : last),
      null,
    ) ??
    protocols.reduce<Date | null>(
      (last, p) => (!last || (p.fetched_at && p.fetched_at > last) ? p.fetched_at : last),
      null,
    );
  const updated = fetchedAt ? ` · ${tr("updated {ago}", { ago: since(fetchedAt, now) })}` : "";

  const { risk } = yields;
  const riskMatched = asset ? risk.filter((r) => riskMatchesAsset(r, asset)) : risk;
  const riskRows = [...riskMatched].sort((a, b) => {
    const da = a.liquidation_distance_pct;
    const db = b.liquidation_distance_pct;
    if (da !== null && db !== null && da !== db) return db - da;
    if (da !== null && db === null) return -1;
    if (da === null && db !== null) return 1;
    return (b.borrow_usd ?? 0) - (a.borrow_usd ?? 0);
  });
  const distText = (v: number | null) =>
    v === null ? "–" : v >= 0 ? tr("now") : `−${(Math.abs(v) * 100).toFixed(1)}%`;
  const riskTable =
    riskRows.length === 0
      ? `<p class="empty">${tr("No lending liquidation-risk market is collected for {asset} yet.", { asset: esc(asset ?? "this asset") })}</p>`
      : `<div class="sheet-wrap"><table class="sheet defi-risk">
<thead><tr><th>${tr("Protocol")}</th><th>${tr("Market")}</th><th>${tr("Chain")}</th><th class="num">${tr("Threshold / LLTV")}</th><th class="num">${tr("Liq. price")}</th><th class="num">${tr("Distance to liq.")}</th><th class="num">${tr("Borrow APY")}</th><th class="num">${tr("Utilization")}</th><th class="num">${tr("Borrow")}</th></tr></thead>
<tbody>${riskRows
          .slice(0, 12)
          .map((r) => {
            const threshold = r.liquidation_threshold ?? r.lltv;
            return `<tr><td>${esc(r.protocol_name)}</td><td>${esc(r.name)}</td><td class="dim">${esc(r.chain)}</td><td class="num">${pct(threshold)}</td><td class="num">${formatUsd(r.projected_liquidation_price_usd)}</td><td class="num"><b>${esc(distText(r.liquidation_distance_pct))}</b></td><td class="num">${pct(r.borrow_apy)}</td><td class="num">${pct(r.utilization)}</td><td class="num">${formatUsd(r.borrow_usd)}</td></tr>`;
          })
          .join("")}</tbody></table></div>`;

  const assetTable =
    asset === null
      ? ""
      : assetPools.length === 0
        ? `<h3 class="defi-h3">${tr("DeFi yields on {asset}", { asset: esc(asset) })}</h3>
<p class="empty">${tr("No DeFi yield pool is collected for {asset} yet.", { asset: esc(asset) })}</p>`
        : `<h3 class="defi-h3">${tr("DeFi yields on {asset}", { asset: esc(asset) })}</h3>
<div class="sheet-wrap"><table class="sheet defi-asset">
<thead><tr><th>${tr("Protocol")}</th><th>${tr("Chain")}</th><th>${tr("Pool")}</th><th class="num">${tr("TVL")}</th><th class="num">${tr("Base APY")}</th><th class="num">${tr("Reward APY")}</th><th class="num">${tr("Total APY")}</th><th class="num">${tr("Borrow APY")}</th></tr></thead>
<tbody>${assetPools
            .slice(0, 16)
            .map(
              (p) =>
                `<tr><td>${esc(p.protocol_name)}</td><td class="dim">${esc(p.chain)}</td><td>${esc(p.symbol)}${p.pool_meta ? ` <span class="dim">${esc(p.pool_meta)}</span>` : ""}</td><td class="num">${formatUsd(p.tvl_usd)}</td><td class="num">${pct(p.apy_base)}</td><td class="num">${pct(p.apy_reward)}</td><td class="num"><b>${pct(p.apy_total)}</b></td><td class="num">${pct(p.borrow_apy)}</td></tr>`,
            )
            .join("")}</tbody></table></div>`;

  const protocolRows = [...protocols]
    .sort((a, b) => (tvlOfProtocol(b, pools) ?? 0) - (tvlOfProtocol(a, pools) ?? 0))
    .map((p) => {
      const top = topDefiPool(pools, p.id);
      const mine = pools.filter((pool) => pool.protocol_id === p.id);
      const apy = top !== null ? poolApy(top) : p.apy;
      const label =
        top === null
          ? "–"
          : `${esc(top.symbol)}${top.pool_meta ? ` <span class="dim">${esc(top.pool_meta)}</span>` : ""}${mine.length > 1 ? ` <span class="dim">${tr("+{n} more", { n: mine.length - 1 })}</span>` : ""}`;
      return `<tr><td><a href="${esc(p.homepage || "#")}" rel="noopener" target="_blank">${esc(p.name)}</a></td><td class="dim">${esc(p.category)}</td><td class="num"><b>${formatUsd(tvlOfProtocol(p, pools))}</b></td><td class="num"><b>${apy === null ? "–" : pct(apy)}</b></td><td>${label}</td><td class="num dim">${mine.length}</td></tr>`;
    })
    .join("");

  return `<section class="defi-yields" data-defi-yields>
<h2 class="cvd-h2">${tr("DeFi yields")}</h2>
<div class="cvd-tiles">
<div class="cvd-tile"><p class="eyebrow">${tr("Protocols")}</p><p class="cvd-big">${protocols.length}</p><p class="dim">${tr("{n} pools", { n: pools.length })}</p></div>
<div class="cvd-tile"><p class="eyebrow">${tr("TVL")}</p><p class="cvd-big">${formatUsd(totalTvl)}</p><p class="dim">${tr("across the tracked protocols")}</p></div>
<div class="cvd-tile"><p class="eyebrow">${tr("Source")}</p><p class="cvd-big">DefiLlama</p><p class="dim">${tr("with Lido's own APR")}</p></div>
</div>
${assetTable}
<h3 class="defi-h3">${
    asset === null
      ? tr("Lending liquidation risk")
      : tr("Lending liquidation risk on {asset}", { asset: esc(asset) })
  }</h3>
${riskTable}
<h3 class="defi-h3">${tr("Protocol yields")}</h3>
${
  protocolRows === ""
    ? `<p class="empty">${tr("No DeFi protocol has been collected yet.")}</p>`
    : `<div class="sheet-wrap"><table class="sheet defi-protocols">
<thead><tr><th>${tr("Protocol")}</th><th>${tr("Category")}</th><th class="num">${tr("TVL")}</th><th class="num">${tr("APY")}</th><th>${tr("Top pool")}</th><th class="num">${tr("Pools")}</th></tr></thead>
<tbody>${protocolRows}</tbody></table></div>`
}
<p class="notes">${tr(
    "DeFi protocol lending, staking, savings and restaking rates from Morpho, Aave, Lido, Binance Staked ETH, JustLend, Ethena, Sky, Spark, EigenCloud and ether.fi. Projected liquidation prices are the aggregate market level where collateral × LLTV equals borrow (Morpho); Aave V3 reserves show their liquidation threshold and bonus. A dash is a figure the source does not publish. Insights members see this alongside the liquidation tabs.",
  )}${updated}</p>
</section>`;
}
