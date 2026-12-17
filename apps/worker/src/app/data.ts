import { type AssetClass, DIVERGENCE_TRIGGER, type IdentityVerdict } from "@ai-rates/core";
import { DEFAULT_VENUE_IDS } from "@ai-rates/venues";
import postgres from "postgres";
import { bitfinexBookQuote } from "./bitfinex";
import { type BahtReference, type BahtSpot, readBahtSpot } from "./bitkub";
import {
  CASCADE_BASELINE_HOURS,
  CASCADE_MINUTE_FLOOR,
  CASCADE_PACE,
  type CascadeRead,
} from "./cascades";
import {
  type HeldStock,
  heldStocks,
  type OnchainHolder,
  onchainHolders,
  type PortfolioCard,
  type PortfolioMove,
  type PortfolioPage,
  portfolioCards,
  portfolioMoves,
  portfolioPage,
  type RichChain,
  type RichList,
  richList,
  type StockPage,
  stockPage,
} from "./holdings-data";
import { RETAIL_TAKER_BPS } from "./retail-fees";
import {
  compareWhaleVenues,
  readWallReplay,
  type WallReplay,
  type WhaleComparison,
} from "./whale-comparison";

/** Markets whose latest snapshot is older than this are treated as not live. */
export const FRESH_INTERVAL = "5 minutes";
/** The same threshold in milliseconds, for code that compares timestamps rather than writing SQL. */
export const STALE_MS = 5 * 60_000;

/**
 * What a venue is actually doing, as one word.
 *
 * Not ok/error: the interesting state is the third one. Six Hyperliquid sub-dexes run clean, report
 * no error, and return zero markets — working and useless at once, which a pass/fail reading calls
 * healthy. `/probe` cannot express this at all, since a venue can answer its endpoint and still
 * serve nothing.
 *
 * Order matters. A venue that errored is `failing` even if it is also stale, because the error is
 * the cause and staleness is the symptom.
 */
export type VenueState = "failing" | "stale" | "silent" | "empty" | "live" | "planned";

export function venueState(status: VenueStatus, now: number): VenueState {
  // `planned` before everything else. Without it, a venue the collector has never run reads as
  // `silent` -- an alarm for something that was never wired up. Phase 5 closed most of that gap:
  // 56 venues are collected and retired ones are filtered by the page, so this catches the backlog.
  if (status.last_run_ever === null) return "planned";
  // Ran at some point inside retention, but not in the last 24 hours: it stopped, and that is real.
  if (status.last_run_at === null) return "silent";
  if (status.last_error !== null) return "failing";
  // Decided before staleness, or it is unreachable: a venue listing nothing has no freshest market,
  // so the stale check below claimed it. The six empty Hyperliquid sub-dexes read `stale` on /status
  // for exactly that reason, which says "stopped updating" about a venue that is running fine.
  if (status.last_run_markets === 0 && status.live_markets === 0) return "empty";
  const freshest = status.freshest?.getTime() ?? null;
  if (freshest === null || now - freshest > STALE_MS) return "stale";
  return status.live_markets === 0 ? "empty" : "live";
}

/**
 * One venue's collecting health. Answers "are we getting data", which is a different question from
 * the geo-probe's "can Cloudflare reach this venue".
 */
export interface VenueStatus {
  venue_id: string;
  name: string;
  type: string;
  /** Null when the venue has not run at all in the window: configured but silent. */
  last_run_at: Date | null;
  /**
   * The newest run ever recorded, bounded by the 30-day retention policy. Null means the collector
   * has never run this venue, which is how a catalogued-but-unbuilt venue is told apart from one
   * that was running and stopped.
   */
  last_run_ever: Date | null;
  last_success_at: Date | null;
  duration_ms: number | null;
  requests: number | null;
  /** Markets the last run reported, which is not the same as markets currently live. */
  last_run_markets: number | null;
  last_error: string | null;
  runs_24h: number;
  /** A single blip and a venue that is down look identical without this. */
  failures_24h: number;
  live_markets: number;
  freshest: Date | null;
}

/**
 * How the screener is ordered. Every key here is backed by a column `screener_pairs` actually
 * returns; anything else falls back rather than travelling further.
 *
 * The original plan wanted "stability" and "OI" alongside these. **Stability now exists** —
 * migration 009 scores each market and 010 projects the pair figure as `pair_stability` — so it is
 * a real key. **OI is still omitted on purpose:** the function returns open interest only per
 * *leg*, and summing the winning pair's two legs ranks assets by pair-selection artefact rather
 * than by depth (龙虾 shows $20.8M across two venues, above FLOCK's $6.8M across six). That
 * remains a number we would be inventing.
 */
export const SCREENER_SORTS = [
  "spread",
  "settled_7d",
  "settled_30d",
  "settled_60d",
  "venues",
  "stability",
] as const;
export type ScreenerSort = (typeof SCREENER_SORTS)[number];

/** Crypto, or everything else (equities, FX, commodities, indexes): the screener's asset-class toggle. */
export const SCREENER_CLASSES = ["crypto", "tradfi"] as const;
export type ScreenerClass = (typeof SCREENER_CLASSES)[number];

/** Funding intervals a pair can be held to, both legs alike. */
export const SCREENER_INTERVALS = [1, 4, 8] as const;
export type ScreenerInterval = (typeof SCREENER_INTERVALS)[number];

/** How the page states a rate: a year, a day, or one 8-hour or 1-hour funding period. Display only. */
export const RATE_UNITS = ["apr", "day", "8h", "1h"] as const;
export type RateUnit = (typeof RATE_UNITS)[number];

/**
 * The exchanges a ranking reads, as the comma-joined list the SQL splits: the ones named, or, when
 * none are, the default set -- every listed exchange but the quarantined, whose numbers are kept and
 * shown but not trusted to rank (packages/venues `quarantined`). Passing the list rather than adding
 * a parameter keeps screener_pairs' signature, so no migration.
 */
export function rankedVenues(venueIds: readonly string[] | null | undefined): string {
  return (venueIds ?? DEFAULT_VENUE_IDS).join(",");
}

export interface ScreenerFilters {
  minOpenInterestUsd: number;
  minVolume24hUsd: number;
  /** The exchanges legs come from; null for the default set, every one but the quarantined. */
  venueIds: string[] | null;
  venueTypes: string[] | null;
  /** Drops legs beyond this absolute APR; null keeps distressed markets in. */
  maxAbsApr: number | null;
  /**
   * Pairs only legs that settle in the same quote currency, chosen before the widest pair is picked
   * (migration 019), so an asset keeps its best same-quote pair rather than vanishing.
   */
  sameQuote: boolean;
  /** Crypto only, everything but crypto, or null for both. Applied to the chosen pair. */
  assetClass: ScreenerClass | null;
  /** The pair's spread now, from this APR (inclusive) to below that one; null leaves a side open. */
  minSpreadApr: number | null;
  maxSpreadApr: number | null;
  /** Both legs settle every this many hours; null for any. Applied to the chosen pair. */
  intervalHours: ScreenerInterval | null;
  /** Assets whose name contains this, case-insensitive; null for every asset. */
  query: string | null;
  /** How the HTML page states rates. The data layer and the JSON never read it: they stay in APR. */
  unit: RateUnit;
  sort: ScreenerSort;
  limit: number;
}

export interface ScreenerPair {
  asset: string;
  /** Half of the asset's identity: BB is BlackBerry under `equity` and BounceBit under `crypto`. */
  asset_class: AssetClass;
  venue_count: number;
  spread_apr: number;
  spread_apr_7d: number | null;
  /** The same two markets over 30 and 60 days of settlements, in the pair's terms; null without the history. */
  spread_apr_30d: number | null;
  spread_apr_60d: number | null;
  long_venue_id: string;
  long_symbol: string;
  long_apr: number;
  long_apr_7d: number | null;
  long_interval_hours: number | null;
  long_open_interest_usd: number | null;
  long_volume_24h_usd: number | null;
  long_stability: number | null;
  long_stability_days: number | null;
  short_venue_id: string;
  short_symbol: string;
  short_apr: number;
  short_apr_7d: number | null;
  short_interval_hours: number | null;
  short_open_interest_usd: number | null;
  short_volume_24h_usd: number | null;
  short_stability: number | null;
  short_stability_days: number | null;
  /**
   * The weaker leg's stability, or null when either leg is unscored. Runs 0.5–0.878, never 0–1:
   * dominant-sign cannot fall below half, and shrinkage caps a 31-day window at (31+5)/(31+10).
   */
  pair_stability: number | null;
  oldest_observed_at: Date;
  /** Settlement currency of each leg; null where the venue does not declare one. */
  long_quote: string | null;
  short_quote: string | null;
  /**
   * The leg's market quotes the pair the other way round (MEXC's JPY_USDT in a USDJPY pair), so its
   * APR here is the venue's with the sign flipped and the reader takes the OPPOSITE side of that
   * contract. Only ever true when the caller asked for crossFx (migration 041).
   */
  long_inverted?: boolean;
  short_inverted?: boolean;
}

/**
 * How a pairing view treats an FX pair quoted both ways. `crossFx` joins a market quoted the other
 * way round (JPYUSD) to its pair (USDJPY), inverted -- only for a page that names the flipped side;
 * the API, MCP and a2a leave it off, so a client reading long_venue_id is never told the wrong side.
 */
export interface PairingOptions {
  crossFx?: boolean;
}

export interface Overview {
  markets: number;
  venues: number;
  assets: number;
  open_interest_usd: number;
  updated_at: Date | null;
  /** The book's latest fear/greed reading (migration 026), null before the job has ever run. */
  sentiment_score: number | null;
  sentiment_label: string | null;
}

/** One market_sentiment row: the combined score plus each component's raw value and percentile. */
export interface SentimentPoint {
  computed_at: Date;
  score: number;
  label: string;
  funding_raw: number | null;
  funding_component: number | null;
  oi_raw: number | null;
  oi_component: number | null;
  liquidation_raw: number | null;
  liquidation_component: number | null;
  taker_flow_raw: number | null;
  taker_flow_component: number | null;
}

/** One UTC day of the sentiment map: the day's means, and how many 30-minute readings made them. */
export interface SentimentDay {
  /** YYYY-MM-DD, UTC. */
  day: string;
  score: number;
  funding_component: number | null;
  oi_component: number | null;
  liquidation_component: number | null;
  taker_flow_component: number | null;
  readings: number;
}

export interface HeatmapOptions {
  /** Assets per page. The grid is rendered as HTML strings under a 10ms CPU budget, so it pages. */
  limit: number;
  offset: number;
  /** An asset on a single venue has no cross-venue story, so the grid needs at least this many. */
  minVenues: number;
  symbol?: string;
  venueIds?: string[];
  timestamps?: boolean;
}

/** One asset-on-one-venue cell. Absent combinations simply have no row; they are never zero. */
export interface HeatmapCell {
  base: string;
  observed_at?: Date;
  asset_class: AssetClass;
  venue_id: string;
  venue_symbol: string;
  apr: number;
  apr_7d: number | null;
  apr_30d: number | null;
  apr_60d: number | null;
  open_interest_usd: number | null;
  /** Summed open interest for the whole asset, carried so row order survives the pivot. */
  asset_oi_usd: number | null;
}

/**
 * How far a market's mark may sit from its asset's ANCHOR — the deepest market in the pool by open
 * interest — before it is treated as a different instrument and dropped from any comparison.
 *
 * This is an identity test, not a tradability one: it asks whether two venues are quoting the same
 * asset at all. Joining by symbol alone produced gaps of 13,660,780 bps on KR200, which quotes
 * 1096.67 on one venue against 0.7973 on another — a 1375× instrument mismatch, not a trade.
 *
 * It is the core's `DIVERGENCE_TRIGGER` rather than a local number so that the gate and migration
 * 015's report cannot drift apart: every market this drops is a market /status explains. Migration
 * 016 carries the measurements behind replacing the old 5% median — which was dropping
 * Hyperliquid's own $11.15M PURR market in favour of three thin venues quoting something else.
 */
export const MARK_DEVIATION = DIVERGENCE_TRIGGER;

/**
 * One market that disagrees on price with the deepest market in its asset pool, and what the
 * evidence says about why.
 *
 * The verdict is the collector's, refreshed hourly; the page only renders it. The definition and
 * the measurements behind every threshold are pre-registered in migration 015. In short:
 * correlation of minute returns decides, and the price ratio only refines, because landing near a
 * clean power of ten is a coincidence — gate's PURR sits at 104.6× on a correlation of 0.005.
 */
export interface IdentityCheckRow {
  base: string;
  asset_class: AssetClass;
  venue_id: string;
  venue_symbol: string;
  anchor_venue_id: string;
  anchor_venue_symbol: string;
  verdict: IdentityVerdict;
  price_ratio: number;
  /** `n` where the ratio is about 10^n; null unless the verdict is `scale`. */
  scale_exponent: number | null;
  /** Null when either side never moved, which is not the same as a correlation of zero. */
  return_corr: number | null;
  ratio_sd: number | null;
  shared_minutes: number;
  member_moves: number;
  anchor_moves: number;
  member_oi_usd: number | null;
  anchor_oi_usd: number | null;
  checked_at: Date;
}

export interface ArbitrageOptions {
  /** Rows below this quoted gap are dropped; 0 keeps the mostly-zero tail. */
  minGapBps: number;
  /** Rows at or above this gap are dropped; null keeps every gap. */
  maxGapBps?: number | null;
  /**
   * Leg filters, applied before each asset's best pair is chosen, so an asset keeps its best pair
   * among the legs allowed rather than vanishing: exchanges, crypto or everything else, each leg's
   * open interest and 24h volume, and a funding interval both legs settle at. Null or 0 is none,
   * except the exchanges: none named is the default set, every one but the quarantined.
   */
  venueIds?: string[] | null;
  assetClass?: ScreenerClass | null;
  minOpenInterestUsd?: number;
  minVolume24hUsd?: number;
  intervalHours?: ScreenerInterval | null;
  /** Rows whose thinner side rests less than this are dropped; 0 keeps every quote. */
  minDepthUsd: number;
  limit: number;
  offset: number;
}

/**
 * One asset's widest quotable price gap: buy where the ask is lowest, sell where the bid is
 * highest, on two different venues.
 *
 * This is a *quotable* gap at the size shown, not a fillable trade. It says nothing about the book
 * below level 1, so every row carries the money resting on each side — `ONE` once quoted 269.6 bps
 * against an ask of two units, and a gap without its depth beside it is a number that invites a
 * loss.
 */
export interface ArbitrageRow {
  asset: string;
  asset_class: AssetClass;
  venue_count: number;
  gap_bps: number;
  buy_venue_id: string;
  buy_symbol: string;
  /** The lowest ask: what buying costs. */
  buy_price: number;
  buy_depth_usd: number | null;
  sell_venue_id: string;
  sell_symbol: string;
  /** The highest bid: what selling fetches. */
  sell_price: number;
  sell_depth_usd: number | null;
  /** The smaller of the two sides, or null when either is unknown. The size the gap is good for. */
  thinner_depth_usd: number | null;
  /** Each leg's quote time and 24h turnover, for the cell badges (web/badges.ts). */
  buy_quoted_at: Date;
  sell_quoted_at: Date;
  buy_volume_24h_usd: number | null;
  sell_volume_24h_usd: number | null;
  /**
   * The leg's market quotes the pair the other way round: its price here is the venue's inverted
   * (bid from its ask), and buying the pair there means SELLING that contract. crossFx only.
   */
  buy_inverted?: boolean;
  sell_inverted?: boolean;
  /** The older leg's funding-row age: when the mark, rate and open interest were last fetched. */
  oldest_observed_at: Date;
  /**
   * The older leg's QUOTE age: when the two prices above were last seen. Distinct from
   * `oldest_observed_at` since migration 022, and the one a reader of these prices wants — a
   * streamed leg is seconds old while its funding row is a minute old, and a leg whose funding poll
   * has died can still be quoting live.
   */
  oldest_quoted_at: Date;
}

/**
 * One venue's top of book for a single asset, including the venues the mark-agreement guard
 * rejects.
 *
 * The list page must drop a mismatched instrument — a 1375× disagreement produces a gap of
 * 13,660,780 bps and would top every ranking. The detail page should do the opposite and *show*
 * it: `mark_agrees` is false and `anchor_mark` is carried alongside, so the page can say how far
 * out the quote is rather than silently omitting a venue the reader can see listed elsewhere.
 */
/** One market by its exchange and symbol. */
export interface MarketKey {
  venue_id: string;
  venue_symbol: string;
}

/** One hour of a market's price, from the collector's rollup (market_price_hourly, migration 021). */
export interface PriceHourRow extends MarketKey {
  hour: Date;
  /** The hour's average mark, or its average index where the venue publishes no mark. */
  price: number | null;
  /** Snapshots folded into the hour; a healthy market reads 60. */
  samples: number;
}

export interface PriceQuote {
  venue_id: string;
  asset_class: AssetClass;
  venue_symbol: string;
  best_bid: number;
  best_ask: number;
  best_bid_size_usd: number | null;
  best_ask_size_usd: number | null;
  mark_price: number | null;
  /** The asset's anchor mark — its deepest market by open interest — which the gate measures against. */
  anchor_mark: number | null;
  mark_agrees: boolean;
  /** When the funding row behind this quote was last fetched. Null `mark_price` means it is stale. */
  observed_at: Date;
  /** When these two prices were last seen. The age the quote should be rendered with. */
  quotes_at: Date;
  /** The market's 24h turnover, for the NO LIQ badge; null where the venue reports none. */
  volume_24h_usd: number | null;
}

export interface MarketRow {
  venue_id: string;
  venue_symbol: string;
  base: string;
  asset_class: AssetClass;
  quote: string | null;
  apr: number;
  apr_24h: number | null;
  apr_7d: number | null;
  interval_hours: number | null;
  next_funding_at: Date | null;
  mark_price: number | null;
  open_interest_usd: number | null;
  volume_24h_usd: number | null;
  observed_at: Date;
  /** Headline max leverage, null where the venue doesn't publish one. Holds only at small size. */
  max_leverage: number | null;
  /**
   * How often this market held its funding direction over 30 days, 0.5 (a coin flip) to 0.878 (the
   * most a full month can score). Null where it has no charging days at all.
   */
  stability_30d: number | null;
  /** Charging days behind that score: 0.69 over 6 days is not 0.69 over 30. */
  stability_days: number | null;
  /**
   * Last 7 days' mean APR minus the days before them, in APR points. Positive means funding is
   * widening in the direction it already had. Null when either side of the split is empty.
   */
  momentum_30d: number | null;
}

export interface ExchangeSummary {
  id: string;
  name: string;
  type: string;
  markets: number;
  open_interest_usd: number;
  volume_24h_usd: number;
  updated_at: Date;
}

/** Identifies one venue's market, as stored. */
export interface MarketKey {
  venue_id: string;
  venue_symbol: string;
}

/** One step of a venue's risk-limit ladder, as stored. Bounds are half-open [lower, upper). */
export interface LeverageTierRow extends MarketKey {
  tier: number;
  lower_notional_usd: number;
  upper_notional_usd: number | null;
  imr: number;
  mmr: number | null;
  max_leverage: number;
}

/** One market's funding for one UTC hour, from the collector's `market_funding_hourly` rollup. */
export interface HourlyFundingRow extends MarketKey {
  /** Start of the hour, epoch milliseconds: a number rather than a Date, so nothing re-zones it. */
  hour_ms: number;
  rate_sum: number;
  basis_hours_sum: number;
  settlements: number;
}

/** One market's funding for one UTC day, from the collector's `market_funding_daily` rollup. */
export interface DailyFundingRow extends MarketKey {
  /** UTC date, YYYY-MM-DD. Cast to text in SQL, so no time zone can move a row across midnight. */
  day: string;
  rate_sum: number;
  basis_hours_sum: number;
  settlements: number;
}

/**
 * One night's replay of a candidate pair over the last 7 days, as the collector stored it.
 *
 * The ranking is deliberately ungated, so every row carries what makes it risky: a $0.28M thinner
 * leg or a 305% worst leg is exactly what a reader needs to see beside a big net figure.
 */
/**
 * The bar a verified pair must clear to head the homepage, drawn from the funnel in
 * plans/product-market-fit.md §1: deep enough to size into, neither leg distressed, a weaker leg that
 * holds its direction, no missed settlements, and paying more than a retail round trip costs.
 */
export const HEADLINE_BAR = {
  minThinnerLegOiUsd: 1_000_000,
  maxWorstLegAbsApr: 200,
  minPairStability: 0.7,
  /** A retail taker fee, charged on every fill. One figure, so the hero and /arbitrage cannot drift. */
  retailTakerBps: RETAIL_TAKER_BPS,
  /** Open and close, on both legs. */
  roundTripFills: 4,
} as const;

export interface VerifiedPair {
  run_day: Date;
  asset: string;
  asset_class: AssetClass;
  long_venue_id: string;
  long_symbol: string;
  short_venue_id: string;
  short_symbol: string;
  size_usd: number;
  days: number;
  net_funding_usd: number;
  net_funding_apr_percent: number;
  win_rate_days: number;
  avg_daily_usd: number;
  long_settlements: number;
  short_settlements: number;
  /** Gaps beyond a 50% cadence tolerance, never counted as zero funding. */
  missed_settlements: number;
  thinner_leg_oi_usd: number | null;
  worst_leg_abs_apr: number | null;
  pair_stability: number | null;
  long_charge_days: number;
  short_charge_days: number;
  // Recorded by the run when the collector writes migration 069; absent on older rows, and the
  // card renders absence as unknown rather than zero.
  long_open_interest_usd?: number | null;
  short_open_interest_usd?: number | null;
  days_with_settlement?: number | null;
  days_won?: number | null;
  max_drawdown_usd?: number | null;
  payback_days?: number | null;
}

/**
 * One market's forced closes over a window, for the settled card's liquidation block. `venue_symbol`
 * is carried so the caller can match the exact pair rather than trusting venue alone.
 */
export interface CardLiquidationRow {
  venue_id: string;
  venue_symbol: string;
  notional_usd: number;
  longs_usd: number;
  shorts_usd: number;
  events: number;
}

/**
 * One cell of the liquidation map: what one venue closed, in one asset, in one time bucket.
 *
 * The grid is (venue x asset x bucket) and only populated cells are returned -- an asset that was
 * quiet for two hours has no row here, and the page renders the gap rather than a zero, for the same
 * reason the rates grid dashes an absent market: nothing happening and $0 happening look identical
 * in a table and are not the same claim.
 *
 * `long_usd` and `short_usd` are the SIDE OF THE POSITION that was closed, which is the reading that
 * matters: a long liquidation is a forced sell into a falling book, a short liquidation a forced buy
 * into a rising one. They sum to `notional_usd`.
 */
export interface LiquidationCell {
  venue_id: string;
  asset: string;
  asset_class: AssetClass;
  /** Start of the bucket, aligned to wall-clock so columns do not drift between refreshes. */
  bucket_start: Date;
  notional_usd: number;
  events: number;
  long_usd: number;
  short_usd: number;
}

/**
 * One venue's totals over the whole window, including the assets that did not make the row limit.
 *
 * Carried separately so the page's total is the REAL total rather than the sum of what is on screen:
 * the rows show the busiest assets, and a total that quietly meant "of these twelve" would be the
 * kind of number that looks checkable and is not.
 */
export interface LiquidationTotals {
  venue_id: string;
  notional_usd: number;
  events: number;
  long_usd: number;
  short_usd: number;
  markets: number;
  /** This venue's newest forced close in the window: the time itself, not its bucket's start. */
  last_at: Date | null;
}

export interface LiquidationMapOptions {
  venues?: readonly string[] | null;
  /** How far back to read, in hours. */
  windowHours: number;
  /** Column width, in hours. */
  bucketHours: number;
  /** How many assets get a row, ranked by liquidated notional across every venue. */
  assets: number;
  /**
   * The window's end; the present when absent. The market narrator's hourly line ends it on the hour
   * it is stamped with, so the line says what was true at that hour for every reader and every
   * refresh, rather than whatever the last minute's read happened to be.
   */
  until?: Date;
}

/** One venue's total for one column, across EVERY asset -- including the ones with no row. */
export interface LiquidationColumnTotal {
  venue_id: string;
  bucket_start: Date;
  notional_usd: number;
  events: number;
  long_usd: number;
  short_usd: number;
}

export interface LiquidationMap {
  cells: LiquidationCell[];
  /** Per venue, per column, over every asset. What makes the "other markets" row arithmetic close. */
  columnTotals: LiquidationColumnTotal[];
  totals: LiquidationTotals[];
  /** The assets that got a row, busiest first. The page renders them in this order. */
  assets: { asset: string; asset_class: AssetClass; notional_usd: number }[];
  /**
   * Every asset force-closed in the window, busiest first, with its sides, its event count and how
   * many venues it was closed on: what the per-asset tabs' picker lists, grouped by sector. Cut from
   * the same scan as the rest, so it costs one more grouping of a few thousand rows.
   */
  every: LiquidationAssetSummary[];
}

/** One asset's liquidations over the whole window, across every venue. */
export interface LiquidationAssetSummary {
  asset: string;
  asset_class: AssetClass;
  notional_usd: number;
  events: number;
  long_usd: number;
  short_usd: number;
  venues: number;
}

/**
 * One row of liquidationMap's single result. `kind` says which of the four answers it belongs to, and
 * the columns a kind does not carry are null: a cell has no `markets`, a venue total has no bucket.
 */
interface LiquidationMapRow {
  kind: "cell" | "asset" | "venue" | "column" | "every";
  venue_id: string | null;
  asset: string | null;
  asset_class: string | null;
  bucket_start: Date | null;
  notional_usd: number;
  events: number | null;
  long_usd: number | null;
  short_usd: number | null;
  markets: number | null;
  last_at: Date | null;
}

/**
 * One cell of a single asset's liquidation grid: what one venue closed, in one price band, in one
 * time bucket.
 *
 * `band` is signed and counted in band-widths from the asset's mark: 0 is the band starting at the
 * mark, -1 the one below it, and the extremes are catch-alls holding everything further out. The
 * tails are not optional -- measured over 24 hours, ETH's widest liquidation filled 12.9% from the
 * mark, and a grid that dropped it would be hiding the most interesting close of the day.
 */
export interface LiquidationAssetCell {
  venue_id: string;
  band: number;
  bucket_start: Date;
  notional_usd: number;
  events: number;
  long_usd: number;
  short_usd: number;
}

interface LiquidationAssetReadRow {
  kind: "cell" | "total" | "side";
  venue_id: string | null;
  band: number | null;
  bucket_start: Date | null;
  notional_usd: number | null;
  events: number;
  long_usd: number;
  short_usd: number;
  markets: number | null;
  last_at: Date | null;
}

export interface LiquidationAssetOptions {
  venues?: readonly string[] | null;
  base: string;
  assetClass: AssetClass | null;
  windowHours: number;
  bucketHours: number;
  /** Band width as a percentage of the mark, or null to fit it to the asset's own spread. */
  bandPct: number | null;
  /** The widths a fitted band may take, narrowest first. */
  bandChoices: readonly number[];
  /** Bands either side of the mark before a row becomes a catch-all. */
  reach: number;
  /** Bar width of the longs-vs-shorts series, in minutes. */
  sideMinutes: number;
  /** Read the pending strip's zoomed-out rows (±50%) instead of the ±10% ones. */
  pendingWide?: boolean;
}

/** One bar of the longs-vs-shorts chart: both sides of one asset in one bucket, every venue summed. */
export interface LiquidationSidePoint {
  bucket_start: Date;
  long_usd: number;
  short_usd: number;
  events: number;
}

/**
 * One exchange's lean on an asset at a moment (long_short_ratios, collector migration 060): each figure
 * a share long from 0 to 1, or null where the exchange does not publish it.
 */
export interface PositioningPoint {
  at: Date;
  /** Of all accounts holding the contract, the share net long, each account counted once. */
  account_long: number | null;
  /** The same among the exchange's own top traders (Binance: the top 20% of accounts by margin). */
  top_account_long: number | null;
  /** Of the top traders' position size, the share held long. */
  top_position_long: number | null;
  /** Of the period's taker volume, the share that bought (in `latest`, averaged over the last hour). */
  taker_buy: number | null;
}

/** One exchange's lean on an asset: its newest figure of each kind, and the window in steps. */
export interface PositioningVenue {
  venue_id: string;
  /** Each kind's newest figure within the last two hours; `at` is the newest of them. */
  latest: PositioningPoint;
  /** The window averaged into steps, oldest first. */
  points: PositioningPoint[];
}

export interface LiquidationAssetMap {
  /** The asset's own class, resolved the way every other asset page resolves it. */
  asset_class: AssetClass | null;
  /** The band width actually used, whether it was asked for or fitted. */
  band_pct: number;
  /** True when the width was fitted to this asset rather than chosen by the reader. */
  band_fitted: boolean;
  /**
   * The price every band is measured from: the asset's deepest market by open interest, which is
   * the same anchor the arbitrage guard and the identity checks use. One anchor for both panels,
   * because rows that meant different prices on the left and the right would not be comparable --
   * and comparing the two venues is the whole point.
   */
  mark: number | null;
  /**
   * The collector's modeled pending liquidations (migration 027): dollars per 1% row below (longs)
   * and above (shorts) the mark, nearest row first. Null when the collector has no fresh row.
   */
  pending: { longs: number[]; shorts: number[] } | null;
  cells: LiquidationAssetCell[];
  totals: LiquidationTotals[];
  /** Longs and shorts over time at `sideMinutes` grain, oldest first. Empty buckets are absent. */
  sides: LiquidationSidePoint[];
}

/**
 * One forced close on its own: the row the liquidations table keeps, named by its asset. What the
 * Largest tab lists and what the page's summary quotes as the window's biggest.
 */
export interface LiquidationEvent {
  venue_id: string;
  /** The venue's own market, so two of one asset on one venue (a USDT perp and a USDC one) differ. */
  venue_symbol: string;
  asset: string;
  asset_class: AssetClass;
  liquidated_at: Date;
  /** The side of the POSITION that was closed, as everywhere on this page. */
  side: "long" | "short";
  notional_usd: number;
  fill_price: number;
}

/**
 * One UTC day of one asset's liquidations, every venue summed, beside the open interest on the
 * venues whose liquidation feeds were read: the member History tab of /liquidations.
 */
export interface LiquidationDay {
  day: Date;
  long_usd: number;
  short_usd: number;
  events: number;
  /** Venues that reported a close of the asset that day: fewer on early days, before feeds were added. */
  venues: number;
  /**
   * The day's average open interest in the asset's markets on the venues whose liquidation feeds
   * this history read, in dollars; null where none was stored.
   */
  oi_usd: number | null;
}

/**
 * One cascade as the member site's minute watch stored it (profitlock-member migration 011): every
 * asset's, as it happened, with the mark when it was seen and an hour and four hours after it ended.
 */
export interface StoredCascade {
  base: string;
  asset_class: AssetClass;
  started_at: Date;
  last_minute: Date;
  long_usd: number;
  short_usd: number;
  events: number;
  /** Comma-joined venue ids. */
  venues: string;
  per_minute: number;
  mark_detected: number | null;
  mark_1h: number | null;
  mark_4h: number | null;
}

/**
 * One big position of a Hyperliquid account, as the whale tracker last read it (whale_positions,
 * $100k and up): the member Top traders list's "holding now" column.
 */
export interface TraderHolding {
  /** Lowercase address. */
  address: string;
  coin: string;
  base: string;
  asset_class: string;
  /** Signed: positive long, negative short. */
  size: number;
  position_usd: number;
  unrealized_pnl_usd: number | null;
  read_at: Date;
}

/** One asset's open interest now, on the venues named: the denominator of the member OI tab. */
export interface AssetOpenInterest {
  asset: string;
  asset_class: AssetClass;
  oi_usd: number;
  markets: number;
}

/**
 * One DeFi protocol's latest yield pools (collector migration 071, internal/defi), read for the
 * member tabs of /liquidations. Every APY is a fraction (0.038 = 3.8%); null means the source did
 * not publish it. The collector refreshes these every 15 minutes.
 */
export interface DefiPoolRow {
  protocol_id: string;
  protocol_name: string;
  category: string;
  chain: string;
  pool_id: string;
  kind: string;
  symbol: string;
  pool_meta: string | null;
  stablecoin: boolean;
  apy_base: number | null;
  apy_reward: number | null;
  apy_total: number | null;
  borrow_apy: number | null;
  utilization: number | null;
  tvl_usd: number | null;
  liquidity_usd: number | null;
  supply_usd: number | null;
  borrow_usd: number | null;
  source: string;
  observed_at: Date;
  fetched_at: Date;
}

/** One protocol's registry row and latest protocol-level TVL/APY (migration 071). */
export interface DefiProtocolRow {
  id: string;
  name: string;
  category: string;
  chain: string;
  homepage: string;
  source: string;
  tvl_usd: number | null;
  apy: number | null;
  fetched_at: Date | null;
}

/**
 * One lending market's or reserve's liquidation-risk reading (collector migration 072, internal/defi
 * risk.go). APYs, LTV/threshold/bonus and utilization are fractions; prices/dollars are USD.
 * `projected_liquidation_price_usd` and `liquidation_distance_pct` exist where the source gives a
 * collateral/loan pair (Morpho); Aave V3 reserves carry the reserve thresholds and no pair price.
 */
export interface DefiMarketRiskRow {
  protocol_id: string;
  protocol_name: string;
  chain: string;
  market_id: string;
  kind: string;
  name: string;
  collateral_symbol: string;
  loan_symbol: string | null;
  collateral_price_usd: number | null;
  loan_price_usd: number | null;
  max_ltv: number | null;
  liquidation_threshold: number | null;
  liquidation_bonus: number | null;
  lltv: number | null;
  supply_usd: number | null;
  borrow_usd: number | null;
  collateral_usd: number | null;
  available_liquidity_usd: number | null;
  utilization: number | null;
  supply_apy: number | null;
  borrow_apy: number | null;
  projected_liquidation_price_usd: number | null;
  liquidation_distance_pct: number | null;
  source: string;
  observed_at: Date;
  fetched_at: Date;
}

/** The DeFi yields block: protocol totals, per-pool rates and lending-market liquidation risk. */
export interface DefiYields {
  protocols: DefiProtocolRow[];
  pools: DefiPoolRow[];
  risk: DefiMarketRiskRow[];
}

/**
 * Monthly cross-asset returns for the Odds tab's heatmap: the top assets by open interest plus the
 * page's asset, each month's price change from that asset's deepest market (market_price_hourly).
 * `months` is oldest first ("YYYY-MM"), and each asset's `returns` lines up with it; null means
 * the asset had no hourly price in that month.
 */
export interface MonthlyReturns {
  months: string[];
  assets: { base: string; asset_class: AssetClass; returns: (number | null)[] }[];
}

export interface LargestLiquidationsOptions {
  windowHours: number;
  /** One asset, or null for every asset in the window. */
  base: string | null;
  assetClass: AssetClass | null;
  /** The venues to read, or null for every feed. Ids only, matched as data, never as SQL. */
  venues: readonly string[] | null;
  /** Biggest first, or newest first. */
  order: "size" | "time";
  /** The smallest close to list, in dollars; 0 for none. */
  minUsd: number;
  limit: number;
  /** The window's end; the present when absent (see LiquidationMapOptions.until). */
  until?: Date;
}

/**
 * The collector's pending rows, sent as comma-joined text (see the query for why). Null unless both
 * sides parse to the same number of finite, non-negative figures: a half-read model is not drawn.
 */
export function parsePending(
  longs: string,
  shorts: string,
): { longs: number[]; shorts: number[] } | null {
  const parse = (text: string) => (text === "" ? [] : text.split(",").map(Number));
  const pending = { longs: parse(longs), shorts: parse(shorts) };
  const valid = (rows: number[]) => rows.every((usd) => Number.isFinite(usd) && usd >= 0);
  if (pending.longs.length === 0 || pending.longs.length !== pending.shorts.length) return null;
  return valid(pending.longs) && valid(pending.shorts) ? pending : null;
}

/**
 * One asset's taker flow over a CVD window, every polled venue summed (migration 023).
 *
 * CVD here is buy_usd − sell_usd: taker buys less taker sells, in dollars, over the window. The
 * price is ONE market's -- the asset's busiest market that publishes a price -- because averaging
 * closes across venues would blend a 1000x contract's quote into a plain one. It is scaled by that
 * market's multiplier so a 1000PEPE close reads as a PEPE price.
 */
export interface CvdAssetRow {
  asset: string;
  asset_class: AssetClass;
  buy_usd: number;
  sell_usd: number;
  /** Distinct venues whose flow is in the sum. */
  venues: number;
  /** The reference market's last close in the window, or null when no polled market has a price. */
  price: number | null;
  /** First close to last close in the window, as a percentage. Null without two closes. */
  change_pct: number | null;
  /**
   * Set on a currency pair no exchange trades (RATE_PAIRS): the row is its interbank rate, with no
   * taker flow (buys, sells and venues are 0), and the change runs from the last quote before the
   * window to the newest.
   */
  rate?: CvdRate;
}

/** Where a rate-only pair's newest quote came from, and when it was quoted. */
export interface CvdRate {
  /** The collector's FX source: "sina", "yahoo", or "defillama" when the live ones failed. */
  source: string;
  /** The quote's time; for a cross, the older of its two dollar rates'. */
  at: Date;
  /** A cross's two dollar rates, as the collector names them (EURUSD, USDHKD); absent otherwise. */
  legs?: [string, string];
}

/**
 * Each currency the collector's FX job reads (collector internal/fx Pairs), as its pair against the
 * dollar: `inUsd` when that pair quotes the currency in dollars (EURUSD 1.10), not dollars in it
 * (USDJPY 159). A rate-only pair is worked out from these.
 */
const USD_LEGS: Readonly<Record<string, { pair: string; inUsd: boolean }>> = {
  EUR: { pair: "EURUSD", inUsd: true },
  GBP: { pair: "GBPUSD", inUsd: true },
  AUD: { pair: "AUDUSD", inUsd: true },
  NZD: { pair: "NZDUSD", inUsd: true },
  ...Object.fromEntries(
    [
      "JPY",
      "CAD",
      "CHF",
      "CNH",
      "CNY",
      "HKD",
      "KRW",
      "TWD",
      "SGD",
      "MYR",
      "INR",
      "THB",
      "IDR",
      "TRY",
      "BRL",
      "MXN",
      "ZAR",
      "SEK",
      "NOK",
      "DKK",
      "PLN",
      "ILS",
      "RUB",
      "AED",
      "VND",
    ].map((code) => [code, { pair: `USD${code}`, inUsd: false }]),
  ),
};

/**
 * Currency pairs that no exchange trades, charted from the collector's FX rates instead. The owner
 * asked on 2026-11-18 for USDHKD, "a USD to RMB pair" and "HKD to all other foreign currency pairs",
 * and on 2026-11-19 for every pair of the baht and the UAE dirham ("add them all"). Lighter lists
 * USDHKD but has kept it inactive since it was listed; no venue lists the yuan, the dirham or any of
 * these crosses, and BingX's USDTHB is the baht's only market. Each is a row in the Chart page's FX
 * list and a price chart with no CVD, from fx_rates and fx_rate_history (collector internal/fx, a
 * quote every five minutes, held to other sources). Once a venue trades one, its flow row takes the
 * place of the rate row.
 *
 * The yuan is the onshore one, CNY: the owner took the offshore CNH on 11-18 and went back to CNY on
 * 11-19 ("change CNH to CNY"). Sina's USDCNY is computed rather than dealt; the FX job holds it to
 * its other sources. USDCNY and USDHKD are the collector's own pairs; every cross is worked out from
 * two dollar rates (EURHKD = EURUSD × USDHKD). Each is named the way it quotes above 1, the larger
 * unit first: EURHKD, CNYHKD and DKKHKD, but HKDJPY and HKDSEK. The names were set from the rates of
 * 2026-11-19 and stay put; the closest to 1 then were TWDTHB (1.03), AEDPLN (1.10), ILSAED and
 * AEDMYR (1.12).
 *
 * The dirham's needs USDAED in the collector's FX job; until fx_rates has it, they are left out
 * (rateRows skips a pair missing a rate), so the site may ship first.
 */
export const RATE_PAIRS: readonly string[] = [
  "USDCNY",
  "USDHKD",
  ...[
    "EUR",
    "GBP",
    "CHF",
    "AUD",
    "NZD",
    "CAD",
    "SGD",
    "CNY",
    "MYR",
    "ILS",
    "PLN",
    "BRL",
    "DKK",
  ].map((code) => `${code}HKD`),
  ...["SEK", "NOK", "ZAR", "MXN", "TRY", "RUB", "JPY", "KRW", "TWD", "INR", "THB", "IDR"].map(
    (code) => `HKD${code}`,
  ),
  // The baht against the rest: USDTHB trades on BingX, HKDTHB is above and AEDTHB below.
  ..."GBP CHF EUR SGD CAD AUD NZD ILS PLN MYR BRL CNY DKK NOK SEK ZAR MXN TWD"
    .split(" ")
    .map((code) => `${code}THB`),
  ..."TRY RUB INR JPY KRW IDR".split(" ").map((code) => `THB${code}`),
  // The yuan against every currency (2026-11-19, "yes add them"): USDCNY, CNYHKD, CNYTHB and AEDCNY
  // are above and below. CNYCNH is the onshore yuan against the offshore one, which sits at 1 and
  // swings either side of it: the gap traders watch between China's two yuan.
  ..."GBP CHF EUR SGD CAD AUD NZD ILS PLN MYR BRL".split(" ").map((code) => `${code}CNY`),
  ..."CNH DKK NOK SEK ZAR MXN TWD TRY RUB INR JPY KRW IDR".split(" ").map((code) => `CNY${code}`),
  // The rupee against every currency (2026-11-19, "we will need INR for more exchange pairs"):
  // HKDINR, THBINR, CNYINR and AEDINR are elsewhere in the list. BingX lists USDINR but has it paused.
  ..."GBP CHF EUR USD SGD CAD AUD NZD ILS PLN MYR BRL DKK NOK SEK ZAR MXN TWD TRY RUB"
    .split(" ")
    .map((code) => `${code}INR`),
  ..."JPY KRW IDR".split(" ").map((code) => `INR${code}`),
  // The Vietnamese dong against every currency (2026-11-19, "add full pair list for VND"). It is the
  // smallest unit the job reads (about 25,700 to the dollar), so it is always the second: even IDRVND
  // quotes 1.4. Needs USDVND in the collector's FX job; hidden until fx_rates has it, as AED was.
  ..."USD EUR GBP CHF AUD NZD CAD SGD CNY HKD MYR ILS PLN BRL DKK NOK SEK ZAR MXN TWD THB TRY RUB INR JPY KRW IDR AED"
    .split(" ")
    .map((code) => `${code}VND`),
  // The UAE dirham, pegged to the dollar at 3.6725, against every currency.
  ..."GBP CHF EUR USD SGD CAD AUD NZD ILS".split(" ").map((code) => `${code}AED`),
  ..."PLN MYR BRL CNY DKK HKD NOK SEK ZAR MXN TWD THB TRY RUB INR JPY KRW IDR"
    .split(" ")
    .map((code) => `AED${code}`),
];

/** Whether every currency of a six-letter pair is one the FX job reads, so it can be priced from rates. */
export const ratePriceable = (pair: string): boolean =>
  /^[A-Z]{6}$/.test(pair) &&
  [pair.slice(0, 3), pair.slice(3)].every((code) => code === "USD" || code in USD_LEGS) &&
  pair.slice(0, 3) !== pair.slice(3);

/**
 * A rate-only pair's dollar rates, and its price from their latest values: dollars per unit of the
 * pair's first currency over dollars per unit of its second. USDHKD is one leg; EURHKD two.
 */
export function rateLegs(pair: string): {
  pairs: string[];
  price: (at: ReadonlyMap<string, number>) => number | null;
} {
  const first = pair.slice(0, 3);
  const second = pair.slice(3);
  const legs = [first, second].filter((code) => code !== "USD").map((code) => USD_LEGS[code]);
  const usdPer = (code: string, at: ReadonlyMap<string, number>): number | null => {
    if (code === "USD") return 1;
    const leg = USD_LEGS[code];
    const price = leg ? at.get(leg.pair) : undefined;
    if (!leg || price === undefined || !(price > 0)) return null;
    return leg.inUsd ? price : 1 / price;
  };
  return {
    pairs: legs.flatMap((leg) => (leg ? [leg.pair] : [])),
    price: (at) => {
      const a = usdPer(first, at);
      const b = usdPer(second, at);
      return a === null || b === null ? null : a / b;
    },
  };
}

/**
 * What a rate-only pair's bars name in place of a venue, so the chart's history requests carry
 * `ref=rates:<pair>` and come back to the rates rather than to a market.
 */
export const RATE_VENUE = "rates";

/** One bar of the CVD chart: flow summed over venues, and the reference market's last close. */
export interface CvdBar {
  bucket_start: Date;
  buy_usd: number;
  sell_usd: number;
  /** The reference market's close: its last 5-minute close inside the bar. */
  price: number | null;
  /**
   * The reference market's open, high and low over the bar (migration 035), where it stores them;
   * where it stores only closes, the bar's first close and the highest and lowest close. Absent
   * from readers that never asked for them.
   */
  open?: number | null;
  high?: number | null;
  low?: number | null;
  /** The reference market the price is read from, the same on every bar; null when none has one. */
  price_venue: string | null;
  price_symbol: string | null;
  /**
   * The spot books' taker flow over the bar, every collected exchange summed (collector migration
   * 051), for a crypto asset with a spot book; null for a bar with none, absent from readers that
   * never asked for it.
   */
  spot_buy_usd?: number | null;
  spot_sell_usd?: number | null;
}

export interface CvdOptions {
  windowHours: number;
  barMinutes: number;
  /** The charted asset. */
  base: string;
  assetClass: AssetClass | null;
}

/**
 * One page of an asset's CVD bars for the chart's history (`/data/cvd`): bars starting in
 * [fromMs, toMs), both on the bar grid. `ref` keeps the price on the market the chart already shows,
 * where that market has closes in the page; otherwise it is the page's busiest, as in cvd().
 */
export interface CvdHistoryOptions {
  base: string;
  assetClass: AssetClass;
  barMinutes: number;
  fromMs: number;
  toMs: number;
  ref: { venue: string; symbol: string } | null;
  /** Read the spot book beside the perpetuals: the chart asks when it draws a spot line. */
  spot?: boolean;
}

export function isCvdSnapshotUnavailable(error: unknown): boolean {
  return (
    error instanceof Error && /^CVD snapshot unavailable(?: for [0-9]+ hours)?$/.test(error.message)
  );
}

export interface CvdData {
  /** Exclusive end of the completed five-minute buckets included in the market rankings. */
  snapshot_at?: Date | null;
  rows: CvdAssetRow[];
  /** The charted asset's class, resolved as every asset page resolves it; null when nothing lists it. */
  asset_class: AssetClass | null;
  bars: CvdBar[];
  /** Whether the bars carry spot flow: a crypto asset with a spot book on a collected exchange. */
  spot: boolean;
  /**
   * The venues whose flow is in the bars, busiest first over the window: the perpetuals' and the spot
   * books'. A HIP-3 dex is its own venue id here ("hl-xyz"); the page names it Hyperliquid.
   */
  futures_venues: string[];
  spot_venues: string[];
  /** The newest bucket stored for any asset: how far behind the venues' own statistics run. */
  newest: Date | null;
  /**
   * Set when the charted asset is a rate-only pair (RATE_PAIRS): the bars are its interbank rate,
   * with no flow, and this is its newest quote.
   */
  rate?: CvdRate | null;
  /** A rate-only pair's own figures for its page (rateDetail); absent otherwise. */
  rate_detail?: RateDetail | null;
}

/** How far back a rate-only pair's page measures its change, in hours: a day, a week, 30 and 90 days. */
export const RATE_SPANS = [24, 168, 720, 2160] as const;

/**
 * A rate-only pair's figures for its Chart page (owner, 2026-11-19: "its not very detail right now",
 * then the pair's tiles, its peg, its cross breakdown and its related pairs). All from the FX job's
 * dollar rates, as the pair's own price is.
 */
export interface RateDetail {
  /** Bid and ask, from each dollar rate's own (Sina quotes them; Yahoo and DefiLlama do not). */
  bid: number | null;
  ask: number | null;
  /** The last 24 hours' highest and lowest price. */
  high: number | null;
  low: number | null;
  /** Change to now from each of RATE_SPANS ago, percent; null where the history does not reach. */
  changes: { hours: number; pct: number | null }[];
  /** The dollar rates it is worked out from, each with its 24-hour change: one for USDHKD, two for a cross. */
  legs: { pair: string; price: number; change_pct: number | null; at: Date; source: string }[];
  /** Every other FX pair sharing one of its currencies other than the dollar, priced from the same rates. */
  related: {
    pair: string;
    price: number;
    change_pct: number | null;
    week_pct: number | null;
    /** Traded on an exchange (it has taker flow); otherwise a rate-only pair. */
    traded: boolean;
  }[];
}

/**
 * One asset's taker flow over the span of one of the Chart page's intervals, as the picker's row for
 * it reads under that interval: the perpetuals of every collected venue summed, with the change on
 * the span's busiest priced market. Spot beside it, which the picker leaves out.
 */
export interface CvdSpan {
  hours: number;
  buy_usd: number;
  sell_usd: number;
  /** Distinct venues whose perpetual flow is in the sum. */
  venues: number;
  /** The reference market's last close in the span; null when no market has a price. */
  price: number | null;
  /** First close to last close on the reference market, as a percentage. Null without two closes. */
  change_pct: number | null;
  price_venue: string | null;
  price_symbol: string | null;
  /** The spot books' flow, every collected exchange summed; null with none in the span. */
  spot_buy_usd: number | null;
  spot_sell_usd: number | null;
}

/** One market's, or one spot venue's, taker flow over the reader's window. */
export interface CvdVenueFlow {
  venue_id: string;
  /** The perpetual's symbol; null for a spot venue, whose books sum by asset whatever the quote. */
  venue_symbol: string | null;
  buy_usd: number;
  sell_usd: number;
}

/** The Chart page's Detail view of one asset (web/cvd.ts). */
export interface CvdDetail {
  /** One per span asked for, shortest first. */
  spans: CvdSpan[];
  /** The window's flow per perpetual market, busiest first. */
  futures: CvdVenueFlow[];
  /** The window's flow per spot venue, busiest first; empty without a spot book. */
  spot: CvdVenueFlow[];
  /** CoinGecko's market cap (collector migration 052), when fetched within two days; crypto only. */
  market_cap_usd: number | null;
}

/** One market's flow over one span, as cvdDetail reads it; cvdSpans folds these into the spans. */
export interface CvdSpanMarketRow {
  hours: number;
  venue_id: string;
  venue_symbol: string;
  buy_usd: number;
  sell_usd: number;
  /** Volume of the buckets with a close: what ranks a market as the reference, as in cvd(). */
  priced_usd: number;
  closes: number;
  first_price: number | null;
  last_price: number | null;
}

/** One spot venue's flow over one span. */
export interface CvdSpanSpotRow {
  hours: number;
  venue_id: string;
  buy_usd: number;
  sell_usd: number;
}

/**
 * One venue's liquidation ingestion over the last day: what actually landed in the table.
 *
 * Separate from VenueStatus, which answers "did the collector run". A feed can run every flush and
 * store nothing, which is either a calm market or a feed the venue has quietly stopped serving --
 * the page pairs this with the feed's own run health so the two are told apart rather than blended.
 */
export interface LiquidationFeedRow {
  venue_id: string;
  events_24h: number;
  events_1h: number;
  /** Distinct markets that liquidated in the window: one busy symbol and a whole book differ. */
  markets_24h: number;
  notional_24h: number;
  longs_24h: number;
  last_at: Date | null;
}

/** One market the collector keeps a book for on a venue (migration 029, whale_markets). */
export interface WhaleMarket {
  venue_symbol: string;
  asset_class: AssetClass;
  base: string;
  /** 1 = most open interest worldwide, summed across every venue collected. */
  rank: number;
  global_open_interest_usd: number;
  /** The least one price level must hold to count as a wall in this market. */
  floor_usd: number;
  /** The width of the venue's rounded levels (Hyperliquid); null where levels are exact prices. */
  price_step: number | null;
  updated_at: Date;
  /** For the market picker. Null when the market has no candle in the last day. */
  last_price: number | null;
  change_24h_pct: number | null;
  /** Resting now, summed by side. */
  bid_walls_usd: number;
  ask_walls_usd: number;
  /** Large taker bursts over the last 24 hours, by side. */
  buy_usd_24h: number;
  sell_usd_24h: number;
}

/** One OHLC bar, aggregated from the collector's 5-minute candles. */
export interface WhaleCandle {
  open_time: Date;
  open: number;
  high: number;
  low: number;
  close: number;
  /** The venue's own quote volume over the bar; null where it publishes none. */
  volume_usd: number | null;
}

export type WallStatus = "open" | "filled" | "pulled" | "expired";

/** One wall's life (whale_orders): a large resting limit order at one price. */
export interface WhaleWall {
  side: "bid" | "ask";
  price: number;
  first_seen: Date;
  last_seen: Date;
  start_usd: number;
  peak_usd: number;
  current_usd: number;
  status: WallStatus;
  ended_at: Date | null;
  /** Orders in the level at the last sighting, where the venue says (Hyperliquid); else null. */
  orders: number | null;
}

/** One large taker burst (whale_trades): every fill on one side in the same millisecond. */
export interface WhaleTrade {
  /** The taker's side: a buy lifted asks, a sell hit bids. */
  side: "buy" | "sell";
  /** Volume-weighted over the burst. */
  price: number;
  traded_at: Date;
  notional_usd: number;
  /** Aggregate trades folded in: roughly the price levels it swept. */
  fills: number;
  /** The taker's account, where the venue names it (an 0x address on Hyperliquid); else null. */
  taker: string | null;
}

/** What happened in the window, counted in full rather than from the capped lists. */
export interface WhaleTally {
  filled: number;
  pulled: number;
  buys: number;
  buy_usd: number;
  sells: number;
  sell_usd: number;
}

/**
 * One position of at least $100k on an exchange that publishes every account's positions, as of its
 * account's last read (collector view whale_positions: Hyperliquid's from migration 032, Lighter's
 * and dYdX's from 033). Reported, not modeled; Hyperliquid and Lighter report the liquidation price
 * too, and dYdX's is computed from the account's own balance and positions.
 */
export interface WhalePosition {
  /**
   * The account on its venue: a Hyperliquid address, Lighter's account index, or a dYdX address
   * with "/n" for a subaccount other than 0.
   */
  address: string;
  /** The venue's own name for the market ("BTC", "xyz:GOLD", "BTC-USD") and the venue that lists it. */
  coin: string;
  venue_id: string;
  /** The asset's class as the read chose it: what a member's live pass names (web/whale-map.ts). */
  asset_class: string;
  /** Signed: positive long, negative short. */
  size: number;
  /** Null until known (dYdX keeps none on chain; the collector asks its indexer). */
  entry_price: number | null;
  position_usd: number;
  /** Null when there is none: the account's margin covers any move. */
  liquidation_price: number | null;
  /** False when the venue reports none and the collector computed it (dYdX). */
  liquidation_reported: boolean;
  leverage: number | null;
  leverage_type: string | null;
  unrealized_pnl_usd: number | null;
  account_value_usd: number | null;
  /** The position's own market's latest mark, which its distance to liquidation is measured from. */
  mark_price: number | null;
  read_at: Date;
}

/** Inclusive 5% band, with tolerance for rounding at either endpoint. */
export const WHALE_NEAR_MARK_DISTANCE = 0.05 + 1e-9;

export interface WhaleSummary {
  positions: number;
  longs: number;
  shorts: number;
}

/** One book's gamma exposure in one scope (collector migrations 034 and 036), signed calls positive and
 * puts negative, per 1% move, in `unit`. */
export interface GammaExposure extends OptionGreeks {
  scope: string;
  /** The read, or for an end-of-day source the close its file is from. */
  computed_at: Date;
  /**
   * Who published the options: "deribit", "cboe", "hkex", "cffex", "taifex", "jpx", "asx", "nse", "bse"
   * or "eurex".
   */
  source: string;
  /** The currency every *_gex_usd figure is in, despite the name: USD, or the contract's own (HKD). */
  unit: string;
  spot: number;
  options: number;
  expiries: number;
  first_expiry: Date;
  last_expiry: Date;
  /** The chain's nearest expiry, whatever the scope. */
  next_expiry: Date;
  /** Open interest in units of the underlying: coins, shares, index units (contracts times multiplier). */
  call_oi: number;
  put_oi: number;
  call_gex_usd: number;
  /** Negative or zero. */
  put_gex_usd: number;
  net_gex_usd: number;
  /** Null when the profile curve keeps one sign across its +/-30%. */
  flip_price: number | null;
  call_wall: number | null;
  put_wall: number | null;
}

/**
 * Open interest's delta, vega and theta (collector migration 047), from the holder's side, in the row's
 * unit: delta as the value of the underlying it moves like (puts negative), vega per IV point, theta per
 * day (negative). Black-76 on the same inputs as gamma; no guess about who holds which side. Null on a
 * book not read since the migration.
 */
export interface OptionGreeks {
  call_delta: number | null;
  put_delta: number | null;
  call_vega: number | null;
  put_vega: number | null;
  call_theta: number | null;
  put_theta: number | null;
}

/** One strike's open interest and exposure in a scope, its expiries summed. */
export interface GammaStrike extends OptionGreeks {
  strike: number;
  call_oi: number;
  put_oi: number;
  call_gex_usd: number;
  put_gex_usd: number;
}

/** The net exposure were the spot at `price`: every forward moved by the same share, IVs held. */
export interface GammaPoint {
  price: number;
  net_gex_usd: number;
}

export interface GammaExpiry extends OptionGreeks {
  expiry: Date;
  options: number;
  call_oi: number;
  put_oi: number;
  call_gex_usd: number;
  put_gex_usd: number;
  /**
   * The implied volatility at the expiry's forward, a fraction, and the forward (collector migration
   * 044): the expected move's input. Null where the book has no strike near the forward.
   */
  atm_iv: number | null;
  forward: number | null;
  /**
   * The expiry read as every option sold by dealers who keep the premium (migration 045): the premium
   * they took (in the book's unit), the max pain strike, and the break-evens either side where they
   * start losing. Null for none.
   */
  premium: number | null;
  max_pain: number | null;
  be_low: number | null;
  be_high: number | null;
}

/**
 * A book's levels for one day (migration 045), fixed by the day's first read; the day's prices update.
 * BTC and ETH (Deribit's day, from 08:00 UTC) and the US books (a session) only.
 */
export interface GammaWallDay {
  /** YYYY-MM-DD: Deribit's day by the UTC date it starts on, a US session by its New York date. */
  day: string;
  source: string;
  set_at: Date;
  ref_price: number;
  /** The options' IV a day ahead, a fraction a year. */
  iv_day: number | null;
  /** The history method's IV for the day (DVOL, VIX1D), a fraction a year; null for none. */
  hist_sigma: number | null;
  /** The multiple of a day's standard deviation the 90% wall sits at. */
  k90: number;
  method: "dvol" | "vix1d" | "theory";
  expiry: Date | null;
  gamma_ceiling: number | null;
  gamma_floor: number | null;
  be_ceiling: number | null;
  be_floor: number | null;
  max_pain: number | null;
  day_open: number | null;
  day_high: number | null;
  day_low: number | null;
  last_price: number | null;
  updated_at: Date;
  /**
   * The week's levels as the day's first read saw them (migration 046): the week's expiry, its IV, the
   * years to it from the day's reference close, the weekly 90% multiple and history IV, the gamma
   * ceiling and floor of everything expiring by then, and that expiry's dealer range. Null for rows
   * written before the migration.
   */
  wk_expiry: Date | null;
  wk_iv: number | null;
  wk_years: number | null;
  wk_hist_sigma: number | null;
  wk_k90: number | null;
  wk_method: "dvol" | "vix9d" | "theory" | null;
  wk_gamma_ceiling: number | null;
  wk_gamma_floor: number | null;
  wk_be_ceiling: number | null;
  wk_be_floor: number | null;
  wk_max_pain: number | null;
}

/** A book's measured history for the 90% wall (migrations 045, 046): counts of days or weeks. */
export interface GammaWallStats {
  /** "day": each day against its deviation; "week": each week (Deribit's Friday to Friday). */
  period: "day" | "week";
  method: "dvol" | "vix1d" | "vix9d";
  first_day: string;
  last_day: string;
  days: number;
  k90: number;
  k90_close: number;
  inside1_close: number;
  /** Null where only closes were read (the S&P 500), as are the touches. */
  inside1_range: number | null;
  inside90: number;
  touch1: number | null;
  rev1: number | null;
  touch90: number | null;
  rev90: number | null;
  /** The method's IV for the day `sigma_for`, a fraction a year. */
  sigma: number;
  sigma_for: string;
}

/** What the IV Walls and Ceiling & Floor tabs read: the book's nearest-expiry view and its days. */
export interface LevelsData {
  gamma: GammaData;
  /** Newest first, at most LEVEL_DAYS. */
  days: GammaWallDay[];
  /** The daily history, and the weekly one. */
  stats: GammaWallStats | null;
  weekStats: GammaWallStats | null;
  /** The strikes of every expiry within seven days, for a week's gamma levels where no row has them. */
  weekStrikes: GammaStrike[];
}

/** How many of a book's days the tabs read: about three months of US sessions. */
export const LEVEL_DAYS = 60;

/**
 * How often the close `horizon_days` later lay inside one and two standard deviations of the move
 * Deribit's 30-day volatility index priced, over `samples` days from `first_day` (migration 044).
 * BTC and ETH only.
 */
export interface GammaBandHit {
  horizon_days: number;
  samples: number;
  inside_1s: number;
  inside_2s: number;
  /** YYYY-MM-DD. */
  first_day: string;
  last_day: string;
}

/** One stored book's headline, every scope's "all", for the tab's picker. */
export interface GammaBook {
  currency: string;
  source: string;
  unit: string;
  computed_at: Date;
  spot: number;
  call_gex_usd: number;
  put_gex_usd: number;
  net_gex_usd: number;
  flip_price: number | null;
}

export interface GammaData {
  currency: string;
  /** Every book the collector has stored, for the picker; the asked one may be absent. */
  books: GammaBook[];
  /** Every scope the collector computed, in the order it stores them; the asked scope's is `exposure`. */
  scopes: GammaExposure[];
  /** Null when the asked scope has no row (the collector has not run, or that scope was empty). */
  exposure: GammaExposure | null;
  strikes: GammaStrike[];
  curve: GammaPoint[];
  expiries: GammaExpiry[];
  /** The band check for the book, by horizon; empty for a book it does not cover. */
  bands: GammaBandHit[];
  /**
   * The book's stored days, newest first (at most LEVEL_DAYS), and its daily history (collector
   * migration 045), for the reaction zones and their record; absent where a caller built the data
   * without them.
   */
  wall?: { days: GammaWallDay[]; stats: GammaWallStats | null };
}

export interface WhaleData {
  comparison?: WhaleComparison[];
  replay?: WallReplay | null;
  /** Every market tracked on the venue, by rank, with the picker's figures. */
  markets: WhaleMarket[];
  /** Every venue that tracks the asked asset, for the venue switch. */
  venues: string[];
  /** The charted one, or null when the asked asset is not tracked. */
  market: WhaleMarket | null;
  candles: WhaleCandle[];
  /** Walls alive at any point in the window: every open one first, then the largest. Pulled walls
   * only when asked for. */
  walls: WhaleWall[];
  /** The largest taker bursts in the window, largest first. */
  trades: WhaleTrade[];
  tally: WhaleTally;
}

export const EMPTY_TALLY: WhaleTally = {
  filled: 0,
  pulled: 0,
  buys: 0,
  buy_usd: 0,
  sells: 0,
  sell_usd: 0,
};

/**
 * The US macro data behind the Rates page's macro tabs (collector migration 038): FRED's series and
 * DefiLlama's stablecoin supply by series id, the release calendar, Kalshi's odds and the CFTC's
 * Commitments of Traders. What a tab reads is the tab's own list (web/macro.ts, MACRO_NEEDS).
 */
export interface MacroNeeds {
  /** Each series id and how many years of it. */
  series: Readonly<Record<string, number>>;
  /** Release keys ("cpi", "fomc"): the last few months' and every scheduled one. */
  releases: readonly string[];
  /** Kalshi series ("KXFEDDECISION"): every open market. */
  odds: readonly string[];
  /** Whether to read the Commitments of Traders. */
  cot: boolean;
}

/** One observation: the date's start, epoch milliseconds UTC, and the value. */
export type MacroPoint = [number, number];

export interface MacroRelease {
  release: string;
  at: Date;
  /** An FOMC meeting that brings a Summary of Economic Projections. */
  projections: boolean;
}

/** One open Kalshi market, its price read as a probability. */
export interface MacroOdds {
  market: string;
  series: string;
  event: string;
  /** "2026-10" for a month's print or meeting, "2026-Q3" for a quarter's GDP. */
  period: string;
  label: string;
  /** A threshold's level ("above 0.3%" is 0.3), or a decision's move in basis points (-25 a cut). */
  strike: number | null;
  strike_type: string;
  closes_at: Date;
  probability: number;
  volume: number;
  fetched_at: Date;
}

/** One market's weekly report: its open interest, and each trader group's net (longs less shorts). */
export interface CotRow {
  key: string;
  /** The Tuesday the positions are as of, epoch milliseconds UTC. */
  ms: number;
  report: string;
  open_interest: number;
  trader_group: string;
  net: number;
}

export interface MacroData {
  /** Each series asked for, oldest first; a series with no rows is absent. */
  series: Record<string, MacroPoint[]>;
  /** When the collector last read each series. */
  readAt: Record<string, Date>;
  releases: MacroRelease[];
  odds: MacroOdds[];
  cot: CotRow[];
}

/**
 * One venue's order book for one basket asset, as the collector's "book quality" job summarises it
 * (migration 040): medians over the last seven days of snapshots taken every ten minutes. Slippage is
 * in basis points beyond the mid, the average of buying and selling, over the snapshots where both
 * filled; `unfilled_100k` is the share where $100k could not.
 */
export interface BookQualityRow {
  venue_id: string;
  base: string;
  samples: number;
  first_at: Date;
  last_at: Date;
  spread_bps: number;
  slip_10k_bps: number | null;
  slip_100k_bps: number | null;
  unfilled_100k: number;
  /** Dollars resting within 1% of the mid, and within 0.1%. */
  depth_usd: number;
  depth_near_usd: number;
  /** The market's open interest over the window, the median. */
  open_interest_usd: number;
  reach_pct: number;
}

export interface BookQualityData {
  rows: BookQualityRow[];
  /** Each basket asset's open interest across every venue, the weight it carries in a venue's figures. */
  weights: Record<string, number>;
}

/**
 * What one exchange holds, one day, as the collector's "exchange reserves" job reads it from DefiLlama
 * (migration 043): a centralized exchange's tracked wallets, or a decentralized exchange's protocol
 * collateral. `clean_usd` leaves out the exchange's own token; for collateral it is the whole.
 */
export interface ExchangeReserveRow {
  venue_id: string;
  day: Date;
  kind: "wallets" | "collateral";
  source: string;
  total_usd: number;
  clean_usd: number;
}

/**
 * One asset as the site-wide search (web/command.ts) lists it: enough to rank a match and to know
 * which of the asset's pages have anything to show.
 */
export interface SearchAsset {
  base: string;
  asset_class: AssetClass;
  /** Venues with a fresh market for it. */
  venues: number;
  open_interest_usd: number | null;
  /** Whether any venue quotes it a fresh top of book, which the price-gap pages need. */
  quoted: boolean;
  /** The whale page's venue for it ("binance" before "hyperliquid"), or null when neither tracks it. */
  whale_venue: string | null;
}

/** One five-minute read of a book's gamma, every expiry, for the market narrator (web/narrator.ts). */
export interface GammaRead {
  /** The read's time, ms. */
  at: number;
  spot: number;
  /** Net gamma at the spot, dollars per 1% move. */
  net: number;
  flip: number | null;
  callWall: number | null;
  putWall: number | null;
}

export interface DataSource {
  bahtSpot(): Promise<BahtSpot>;
  overview(): Promise<Overview>;
  screener(filters: ScreenerFilters, options?: PairingOptions): Promise<ScreenerPair[]>;
  /** The newest nightly ranking of pairs by what they actually settled. Empty until a run lands. */
  verifiedPairs(limit: number): Promise<VerifiedPair[]>;
  /**
   * Rows for the settled card, from one run. With no arguments it is the same newest-run ranking
   * `verifiedPairs` returns; `asset` narrows to one asset (across classes unless `assetClass` pins
   * one), and `runDay` reads that night instead of the newest, which is how a card ID is checked
   * after a later run has landed.
   */
  settledCards(options: {
    asset?: string;
    assetClass?: AssetClass | null;
    runDay?: string;
    /** Inclusive UTC run-day range for the paid history read. */
    from?: string;
    to?: string;
    /**
     * The pair to select, when a caller names one. The run stores several pairs per asset (migration
     * 070), so a card is identified by its two venues as well as its asset; without them the best pair
     * for the asset answers.
     */
    long?: string;
    short?: string;
    /**
     * Rank rows that clear the published bar above the rest, before net funding. Used by the card
     * list only: with hundreds of pairs a night, the ten highest net funding are usually the ones
     * the bar rejects, so a plain net ordering would show a page of failures while a dozen pairs
     * passed. The bar's numbers are parameters from HEADLINE_BAR, not literals here.
     */
    verifiedFirst?: boolean;
    limit: number;
  }): Promise<VerifiedPair[]>;
  /**
   * Forced closes for the two markets a card names, summed per venue and symbol over the window.
   * One indexed read of `liquidations`; only gate and okx have rows, which is why coverage is
   * reported rather than implied.
   */
  cardLiquidations(
    legs: readonly { venueId: string; symbol: string }[],
    windowHours: number,
  ): Promise<CardLiquidationRow[]>;
  /**
   * The newest run's best pair that clears HEADLINE_BAR. Null when none does, which is a real answer
   * about the market rather than a fault.
   */
  bestVerifiedPair(): Promise<VerifiedPair | null>;
  /** Optional combined read used by the homepage to avoid a second database round trip. */
  homeRankings?(limit: number): Promise<{ verified: VerifiedPair[]; best: VerifiedPair | null }>;
  /**
   * One asset's live markets. A null class resolves to crypto when the base has a crypto market and
   * otherwise to its deepest class, so /markets/asset/TSLA still finds the equity without a class in
   * the URL, while /markets/asset/BB stays BounceBit however deep BlackBerry gets.
   */
  asset(base: string, assetClass: AssetClass | null): Promise<MarketRow[]>;
  exchanges(): Promise<ExchangeSummary[]>;
  exchange(venueId: string): Promise<MarketRow[]>;
  /** Every venue's funding for the top assets by open interest, one row per populated cell. */
  heatmap(options: HeatmapOptions): Promise<HeatmapCell[]>;
  /** Widest quotable price gap per asset, behind the same mark-agreement guard the screener uses. */
  arbitrage(options: ArbitrageOptions, pairing?: PairingOptions): Promise<ArbitrageRow[]>;
  /** Every venue's top of book for one asset, mismatched instruments flagged rather than dropped. */
  priceQuotes(base: string, assetClass: AssetClass | null): Promise<PriceQuote[]>;
  /** Hourly prices for up to two markets over the last `days`, oldest first (a convergence pair). */
  priceHistory(markets: readonly MarketKey[], days: number): Promise<PriceHourRow[]>;
  /** Per-venue collecting health: are we getting data, and what went wrong if not. */
  venueStatus(): Promise<VenueStatus[]>;
  /** Markets whose price disagrees with their asset pool's deepest market, and the verdict on why. */
  identityChecks(): Promise<IdentityCheckRow[]>;
  /** Risk-limit ladders for the given markets, ascending by tier; empty where a venue publishes none. */
  leverageTiers(markets: readonly MarketKey[]): Promise<LeverageTierRow[]>;
  /**
   * Each market's daily funding from `fromDay` (a UTC date, YYYY-MM-DD) onward, oldest first, ties
   * broken by market. The collector refreshes the rollup hourly and keeps 70 days of it.
   */
  dailyFunding(markets: readonly MarketKey[], fromDay: string): Promise<DailyFundingRow[]>;
  /**
   * Each market's hourly funding from `fromMs` onward, oldest first, ties broken by market. The
   * collector keeps 8 days of it (migration 014), which bounds the windows the pair chart reads.
   */
  hourlyFunding(markets: readonly MarketKey[], fromMs: number): Promise<HourlyFundingRow[]>;
  /**
   * Forced closes by venue, asset and time bucket, for the liquidation map.
   *
   * Only gate and okx publish a liquidation feed the collector ingests (migration 012), so this is a
   * two-venue view and the page says so rather than implying the market's whole forced flow.
   */
  liquidationMap(options: LiquidationMapOptions): Promise<LiquidationMap>;
  /**
   * One asset's forced closes, by venue, by price band, by time bucket -- the drill-down from the
   * map, and the only view here where the price a position died at is on an axis.
   */
  liquidationAsset(options: LiquidationAssetOptions): Promise<LiquidationAssetMap>;
  /**
   * How each exchange's traders lean on one asset over the window (long_short_ratios, collector
   * migration 060), averaged into `bucketMinutes` steps. Empty before the table exists or is granted.
   * `assetClass` null (an address without one, /liquidations/BTC) reads the class the collector holds
   * figures for, crypto first.
   */
  positioning(options: {
    base: string;
    assetClass: AssetClass | null;
    windowHours: number;
    bucketMinutes: number;
  }): Promise<PositioningVenue[]>;
  /**
   * Single forced closes, the biggest or the newest, in one asset or in all of them: the Largest tab
   * of /liquidations and the window's biggest close in the page's summary.
   */
  largestLiquidations(options: LargestLiquidationsOptions): Promise<LiquidationEvent[]>;
  /** One asset's liquidations by UTC day over `days`, with the open interest they are measured against. */
  liquidationHistory(options: {
    base: string;
    assetClass: AssetClass | null;
    days: number;
  }): Promise<LiquidationDay[]>;
  /** The cascades the member site's watch found in every asset over the last `hours`, newest first. */
  recentCascades(hours: number): Promise<StoredCascade[]>;
  /** The big positions ($100k up) the whale tracker last read for these Hyperliquid addresses. */
  traderHoldings(addresses: readonly string[]): Promise<TraderHolding[]>;
  /** Every asset's open interest now on the venues named (the feeds that reported closes). */
  openInterestByAsset(venues: readonly string[]): Promise<AssetOpenInterest[]>;
  /**
   * The DeFi protocols' latest yields and TVL (collector migration 071): Morpho, Aave, Lido,
   * Binance Staked ETH, JustLend, Ethena, Sky, Spark, EigenCloud and ether.fi. Only read for a paid
   * Insights member's own member-tab request; the caller gates it.
   */
  defiYields(): Promise<DefiYields>;
  /**
   * Monthly cross-asset price returns over the last six calendar months (current month to date),
   * for the top assets by open interest and the page's asset, for the Odds tab's heatmap.
   */
  monthlyReturns(options: { base: string; assetClass: AssetClass | null }): Promise<MonthlyReturns>;
  /**
   * One asset's average liquidation pace over the last week, and the minutes in the window that ran
   * hot against it (app/cascades.ts), for the Cascades tab of /liquidations.
   */
  liquidationCascades(options: {
    base: string;
    assetClass: AssetClass | null;
    windowHours: number;
  }): Promise<CascadeRead>;
  /** Taker flow for every polled asset over a window, and one asset's bars for the chart. */
  cvd(options: CvdOptions): Promise<CvdData>;
  /**
   * One asset's price and taker flow in bars, with none of cvd()'s all-asset ranking. The same bars
   * the CVD chart draws, for the liquidations odds tab, which needs a week of one asset's closes.
   */
  assetBars(options: CvdOptions): Promise<CvdBar[]>;
  /** Bounded realized closes for a single replay, in the same five-minute slots as its candles. */
  liquidationReplay(
    options: Pick<CvdHistoryOptions, "base" | "assetClass" | "fromMs" | "toMs">,
  ): Promise<LiquidationSidePoint[]>;
  /** An older page of one asset's CVD bars, for a chart dragged back past what the page shipped. */
  cvdHistory(options: CvdHistoryOptions): Promise<CvdBar[]>;
  /**
   * One asset's flow for the Chart page's Detail view: over each span in `spans` (hours), and over
   * `windowHours`, which must be one of them, by perpetual market and by spot venue.
   */
  cvdDetail(options: {
    base: string;
    assetClass: AssetClass;
    windowHours: number;
    spans: readonly number[];
  }): Promise<CvdDetail>;
  /** Polymarket's macro markets beside Kalshi's odds, for the Rates page's Prediction tab (migration 055). */
  predictions(): Promise<Predictions>;
  /** Every stock index level the collector reads, for the Rates page's World indexes tab. */
  indexLevels(): Promise<IndexLevelRow[]>;
  /** One index's level, history and perpetuals for its page; null when the collector has no such index. */
  indexDetail(ticker: string, perpBase: string | null): Promise<IndexDetail | null>;
  /** Polymarket's Bitcoin "above" ladders and Deribit's latest BTC chain, for the Crowd vs options tab. */
  btcOdds(): Promise<BtcOdds>;
  /** US spot ETF flows for one asset by trade date, for the Chart page's pins (collector migration 053). */
  etfFlows(asset: string): Promise<EtfFlows>;
  /** One asset's spot and futures fund flow over each window of FUND_WINDOWS, for the Chart page. */
  fundFlow(options: { base: string; assetClass: AssetClass }): Promise<FundFlow>;
  /** What each liquidation feed actually stored in the last day. */
  liquidationFeeds(): Promise<LiquidationFeedRow[]>;
  /** The whale-orders page: the tracked markets, and one market's candles and walls over a window. */
  whales(options: {
    venue: string;
    base: string;
    assetClass: AssetClass | null;
    windowHours: number;
    barMinutes: number;
    /** Include pulled walls. They are most rows (about 110,000 a day across the forty markets). */
    pulled: boolean;
    wallKey?: string;
  }): Promise<WhaleData>;
  /** Fear/greed readings over the trailing window, oldest first, for the /sentiment chart. */
  sentimentHistory(hours: number): Promise<SentimentPoint[]>;
  /** The same readings folded to UTC days, for the map (about 90 rows for 90 days). */
  sentimentDaily(hours: number): Promise<SentimentDay[]>;
  /**
   * Hyperliquid positions of at least $100k in one asset, largest first, for the /liquidations
   * whale map. Only accounts read in the last three hours: an older row may be a closed position.
   */
  whalePositions(options: {
    base: string;
    assetClass: AssetClass | null;
  }): Promise<WhalePosition[]>;
  /** Small aggregate for the asset-page summary; avoids loading the full hidden whale tab. */
  whaleSummary?(options: {
    base: string;
    assetClass: AssetClass | null;
    floorUsd: number;
  }): Promise<WhaleSummary>;
  /**
   * One book's options gamma exposure in one scope, for the Rates page's Gamma Exposure tab: the
   * collector's reads of Deribit, Cboe and the exchanges' daily files (migrations 034 and 036), with
   * every stored book's headline for the picker. Four small tables, a few hundred rows a book; the
   * page bins the strikes itself.
   */
  gamma(options: { currency: string; scope: string }): Promise<GammaData>;
  /** The IV Walls and Ceiling & Floor tabs: the nearest expiry's book, the book's days, its history. */
  levels(options: { currency: string }): Promise<LevelsData>;
  /**
   * One macro tab's data, for the Rates page (collector migration 038): its series, releases, odds
   * and, for the positioning tab, three years of the Commitments of Traders. A few thousand rows.
   */
  macro(needs: MacroNeeds): Promise<MacroData>;
  /**
   * The order-book medians behind the Exchanges page's trading costs and grades (collector migration
   * 040), every measured venue's or one venue's, with each basket asset's open interest as its weight.
   * About two hundred rows.
   */
  bookQuality(options: { basket: readonly string[]; venueId?: string }): Promise<BookQualityData>;
  /**
   * Every exchange's newest reserves within the last week (collector migration 043), for the grade's
   * Reserves pillar. About forty rows.
   */
  exchangeReserves(): Promise<ExchangeReserveRow[]>;
  /** Every asset with a fresh market, deepest first, for the site-wide search. About 2,500 rows. */
  searchIndex(): Promise<SearchAsset[]>;
  /**
   * A book's five-minute gamma reads (gamma_history, every expiry) since `since` (ms), oldest first:
   * what the market narrator compares one with the next (web/narrator.ts). About 600 rows a book.
   */
  gammaReads(options: { currency: string; since: number }): Promise<GammaRead[]>;
  /** The Holdings idea grid: a card per listed portfolio (collector migration 058; holdings-data.ts). */
  holdingsCards(): Promise<PortfolioCard[]>;
  /** One investor's page; null when there is no such portfolio. */
  holdingsInvestor(slug: string): Promise<PortfolioPage | null>;
  /** The Stocks topic: securities by how many tracked investors hold them. */
  holdingsStocks(): Promise<HeldStock[]>;
  /** One stock's holders; null when no tracked portfolio has held it. */
  holdingsStock(ticker: string): Promise<StockPage | null>;
  /** The Moves topic: the newest 13F filings with their biggest buy and sell. */
  holdingsMoves(): Promise<PortfolioMove[]>;
  /** The On chain topic: the holders with traced wallets. */
  holdingsOnchain(): Promise<OnchainHolder[]>;
  /** The Rich list topic: a chain's 500 largest addresses with their names (collector migration 059). */
  holdingsRichList(chain: RichChain): Promise<RichList>;
}

const EMPTY_OVERVIEW: Overview = {
  markets: 0,
  venues: 0,
  assets: 0,
  open_interest_usd: 0,
  updated_at: null,
  sentiment_score: null,
  sentiment_label: null,
};

/**
 * The one class an asset page reads, as a subquery: the class asked for, or with none asked for,
 * crypto when the base has a crypto market and its deepest class otherwise.
 *
 * Crypto first rather than deepest first so that a class-less URL means the same asset tomorrow as
 * today. The site links every non-crypto asset with its class in the path, so the class-less form
 * only has to be stable for crypto, and for bookmarks to a ticker that was only ever one thing.
 */
/** Whether a page asking for this asset may be shown a rate-only pair's rate. */
const ratePair = (base: string, assetClass: AssetClass | null) =>
  (assetClass === null || assetClass === "fx") && RATE_PAIRS.includes(base);

// DefiLlama's daily rates (each at its day's 00:00 UTC) are a rate-only pair's history before its
// live quotes began; once a pair has a live quote they are left out, as a day's rate set beside that
// day's five-minute quotes would draw a wick that never traded. The job's DefiLlama fallback, when
// every live source failed, is a day's rate too. `since` is the pair's first live quote, found by
// walking fx_rate_history's (pair, at) key, so each read stays on its own pair's rows.
const liveQuote = (sql: postgres.Sql, alias: string) =>
  sql`(${sql(alias)}.source <> 'defillama' OR live.since IS NULL OR ${sql(alias)}.at < live.since)`;

/**
 * The rate-only pairs' rows: the newest price, and its change from the price at the window's start
 * (each dollar rate's last quote at or before it, or its window's first, for a rate quoted only
 * since). A cross is worked out from its two dollar rates as each stood. Empty where the site's role
 * cannot read the FX tables yet.
 */
async function rateRows(sql: postgres.Sql, windowHours: number): Promise<CvdAssetRow[]> {
  const windowInterval = `${windowHours} hours`;
  const wanted = [...new Set(RATE_PAIRS.flatMap((pair) => rateLegs(pair).pairs))];
  // Text, not an array parameter: the client runs with fetch_types off.
  const pairs = wanted.join(",");
  const found = await sql<
    { pair: string; price: number; source: string; at: Date; from_price: number | null }[]
  >`
    WITH live AS (
      SELECT p.pair,
             (SELECT min(l.at) FROM fx_rate_history l
              WHERE l.pair = p.pair AND l.source <> 'defillama') AS since
      FROM unnest(string_to_array(${pairs}, ',')) AS p(pair)
    )
    SELECT r.pair, r.price::float8 AS price, r.source, r.at,
           coalesce(
             (SELECT h.price FROM fx_rate_history h
              WHERE h.pair = r.pair AND h.at <= now() - ${windowInterval}::interval
                AND ${liveQuote(sql, "h")}
              ORDER BY h.at DESC LIMIT 1),
             (SELECT h.price FROM fx_rate_history h
              WHERE h.pair = r.pair AND h.at > now() - ${windowInterval}::interval
                AND ${liveQuote(sql, "h")}
              ORDER BY h.at LIMIT 1)
           )::float8 AS from_price
    FROM fx_rates r
    JOIN live ON live.pair = r.pair
    WHERE r.price > 0`.catch((error) => {
    if (missingOrRefused(error)) return [];
    throw error;
  });
  const byPair = new Map(found.map((row) => [row.pair, row]));
  const now = new Map(found.map((row) => [row.pair, row.price]));
  const then = new Map(
    found.flatMap((row) => (row.from_price !== null ? [[row.pair, row.from_price] as const] : [])),
  );
  return RATE_PAIRS.flatMap((asset): CvdAssetRow[] => {
    const legs = rateLegs(asset);
    const price = legs.price(now);
    const quotes = legs.pairs.map((pair) => byPair.get(pair));
    if (price === null || quotes.some((quote) => quote === undefined)) return [];
    // The older of a cross's two quotes is how old its price is.
    const oldest = (quotes as (typeof found)[number][]).reduce((a, b) => (b.at < a.at ? b : a));
    const from = legs.price(then);
    return [
      {
        asset,
        asset_class: "fx",
        buy_usd: 0,
        sell_usd: 0,
        venues: 0,
        price,
        change_pct: from !== null && from > 0 ? (price / from - 1) * 100 : null,
        rate: {
          source: oldest.source,
          at: oldest.at,
          ...(legs.pairs.length === 2 ? { legs: legs.pairs as [string, string] } : {}),
        },
      },
    ];
  });
}

/**
 * A rate-only pair's bars on the chart's grid: each bar's first, highest, lowest and last price, with
 * no flow. Named RATE_VENUE, so the chart's history requests come back here.
 *
 * A cross's price is worked out at every quote of either dollar rate, from that one and the other's
 * last before it; each rate's last quote before the range is read too, so the range's first quote
 * already has its partner. The range is a few thousand quotes at most (a month of five-minute runs
 * for two rates), so the merge is done here rather than as a join in SQL.
 */
async function rateBars(
  sql: postgres.Sql,
  base: string,
  barMinutes: number,
  range: { fromMs: number; toMs: number } | { windowHours: number },
): Promise<CvdBar[]> {
  const legs = rateLegs(base);
  if (legs.pairs.length === 0) return [];
  const barMs = barMinutes * 60_000;
  const start =
    "fromMs" in range
      ? sql`to_timestamp(${range.fromMs / 1000})`
      : sql`(now() - ${`${range.windowHours} hours`}::interval)`;
  const end =
    "fromMs" in range ? sql`to_timestamp(${range.toMs / 1000})` : sql`'infinity'::timestamptz`;
  const quotes = await sql<{ pair: string; at: Date; price: number; before: boolean }[]>`
    WITH live AS (
      SELECT p.pair,
             (SELECT min(l.at) FROM fx_rate_history l
              WHERE l.pair = p.pair AND l.source <> 'defillama') AS since
      FROM unnest(string_to_array(${legs.pairs.join(",")}, ',')) AS p(pair)
    )
    SELECT h.pair, h.at, h.price::float8 AS price, false AS before
    FROM live JOIN fx_rate_history h ON h.pair = live.pair
    WHERE h.at >= ${start} AND h.at < ${end} AND ${liveQuote(sql, "h")}
    UNION ALL
    SELECT live.pair, b.at, b.price, true AS before
    FROM live, LATERAL (
      SELECT h.at, h.price::float8 AS price FROM fx_rate_history h
      WHERE h.pair = live.pair AND h.at < ${start} AND ${liveQuote(sql, "h")}
      ORDER BY h.at DESC LIMIT 1
    ) b
    ORDER BY at`.catch((error) => {
    if (missingOrRefused(error)) return [];
    throw error;
  });
  const last = new Map<string, number>();
  const bars = new Map<number, CvdBar>();
  for (const quote of quotes) {
    last.set(quote.pair, quote.price);
    if (quote.before) continue;
    const price = legs.price(last);
    if (price === null) continue;
    const bucket = Math.floor(quote.at.getTime() / barMs) * barMs;
    const bar = bars.get(bucket);
    if (bar) {
      bar.high = Math.max(bar.high ?? price, price);
      bar.low = Math.min(bar.low ?? price, price);
      bar.price = price;
    } else {
      bars.set(bucket, {
        bucket_start: new Date(bucket),
        buy_usd: 0,
        sell_usd: 0,
        price,
        open: price,
        high: price,
        low: price,
        price_venue: RATE_VENUE,
        price_symbol: base,
      });
    }
  }
  return [...bars.values()].sort((a, b) => a.bucket_start.getTime() - b.bucket_start.getTime());
}

/**
 * Each dollar rate's newest quote (bid and ask where its source gives them) and its last quote at or
 * before each of `hours` ago, under the same live-quote rule as the chart's. Empty where the site's
 * role cannot read the FX tables.
 */
async function legQuotes(sql: postgres.Sql, legs: readonly string[], hours: readonly number[]) {
  const list = legs.join(",");
  const spans = hours.join(",");
  const [latest, past] = await Promise.all([
    sql<
      {
        pair: string;
        price: number;
        bid: number | null;
        ask: number | null;
        source: string;
        at: Date;
      }[]
    >`
      SELECT pair, price::float8 AS price, bid::float8 AS bid, ask::float8 AS ask, source, at
      FROM fx_rates
      WHERE pair IN (SELECT unnest(string_to_array(${list}, ','))) AND price > 0`,
    sql<{ pair: string; hours: number; price: number | null }[]>`
      WITH live AS (
        SELECT p.pair,
               (SELECT min(l.at) FROM fx_rate_history l
                WHERE l.pair = p.pair AND l.source <> 'defillama') AS since
        FROM unnest(string_to_array(${list}, ',')) AS p(pair)
      ),
      o AS (SELECT unnest(string_to_array(${spans}, ','))::int AS hours)
      SELECT live.pair, o.hours,
             (SELECT h.price::float8 FROM fx_rate_history h
              WHERE h.pair = live.pair AND h.at <= now() - make_interval(hours => o.hours)
                AND ${liveQuote(sql, "h")}
              ORDER BY h.at DESC LIMIT 1) AS price
      FROM live CROSS JOIN o`,
  ]).catch((error) => {
    if (missingOrRefused(error)) return [[], []] as const;
    throw error;
  });
  const ago = new Map<number, Map<string, number>>();
  for (const row of past) {
    if (row.price === null) continue;
    const at = ago.get(row.hours) ?? new Map<string, number>();
    at.set(row.pair, row.price);
    ago.set(row.hours, at);
  }
  return { latest: new Map(latest.map((row) => [row.pair, row])), ago };
}

/**
 * A rate-only pair's page figures (RateDetail): its bid and ask, its last day's range, its change over
 * each of RATE_SPANS, the dollar rates it comes from, and the FX pairs it shares a currency with.
 * `rows` is the page's asset list, which says which FX pairs exist and which of them trade.
 */
async function rateDetail(
  sql: postgres.Sql,
  pair: string,
  rows: readonly CvdAssetRow[],
): Promise<RateDetail | null> {
  const own = [pair.slice(0, 3), pair.slice(3)].filter((code) => code !== "USD");
  const related = [
    ...new Map(
      rows
        .filter(
          (row) =>
            row.asset_class === "fx" &&
            row.asset !== pair &&
            ratePriceable(row.asset) &&
            own.some((code) => row.asset.slice(0, 3) === code || row.asset.slice(3) === code),
        )
        .map((row) => [row.asset, row] as const),
    ).values(),
  ];
  const legsOf = (name: string) => rateLegs(name).pairs;
  const wanted = [...new Set([pair, ...related.map((row) => row.asset)].flatMap(legsOf))];
  const [quotes, day] = await Promise.all([
    legQuotes(sql, wanted, RATE_SPANS),
    rateBars(sql, pair, 5, { windowHours: 24 }),
  ]);
  if (quotes.latest.size === 0) return null;
  const now = new Map([...quotes.latest].map(([name, row]) => [name, row.price]));
  const priceNow = rateLegs(pair).price(now);
  if (priceNow === null) return null;
  const change = (name: string, hours: number): number | null => {
    const then = quotes.ago.get(hours);
    const from = then ? rateLegs(name).price(then) : null;
    const to = rateLegs(name).price(now);
    return from !== null && to !== null && from > 0 ? (to / from - 1) * 100 : null;
  };
  // Bid and ask through the same arithmetic: a pair's bid sells its first currency, so it takes
  // the first's bid in dollars and the second's ask in dollars.
  const side = (code: string, want: "bid" | "ask"): number | null => {
    if (code === "USD") return 1;
    const leg = USD_LEGS[code];
    const quote = leg ? quotes.latest.get(leg.pair) : undefined;
    if (!leg || !quote) return null;
    if (leg.inUsd) return quote[want];
    const other = quote[want === "bid" ? "ask" : "bid"];
    return other && other > 0 ? 1 / other : null;
  };
  const first = pair.slice(0, 3);
  const second = pair.slice(3);
  const ratio = (a: number | null, b: number | null) =>
    a !== null && b !== null && b > 0 ? a / b : null;
  const highs = day.flatMap((bar) => (bar.high != null ? [bar.high] : []));
  const lows = day.flatMap((bar) => (bar.low != null ? [bar.low] : []));
  return {
    bid: ratio(side(first, "bid"), side(second, "ask")),
    ask: ratio(side(first, "ask"), side(second, "bid")),
    high: highs.length ? Math.max(...highs) : null,
    low: lows.length ? Math.min(...lows) : null,
    changes: RATE_SPANS.map((hours) => ({ hours, pct: change(pair, hours) })),
    legs: legsOf(pair).flatMap((leg) => {
      const quote = quotes.latest.get(leg);
      return quote
        ? [
            {
              pair: leg,
              price: quote.price,
              change_pct: change(leg, 24),
              at: quote.at,
              source: quote.source,
            },
          ]
        : [];
    }),
    related: related
      .flatMap((row) => {
        const price = rateLegs(row.asset).price(now);
        return price === null
          ? []
          : [
              {
                pair: row.asset,
                price,
                change_pct: change(row.asset, 24),
                week_pct: change(row.asset, 168),
                traded: !row.rate,
              },
            ];
      })
      .sort(
        (a, b) =>
          Math.abs(b.change_pct ?? 0) - Math.abs(a.change_pct ?? 0) || a.pair.localeCompare(b.pair),
      ),
  };
}

function chosenClass(sql: postgres.Sql, base: string, assetClass: AssetClass | null) {
  return sql`
    SELECT asset_class FROM market_latest
    WHERE base = ${base}
      AND observed_at > now() - ${FRESH_INTERVAL}::interval
      AND (${assetClass}::text IS NULL OR asset_class = ${assetClass}::text)
    GROUP BY asset_class
    ORDER BY (asset_class = 'crypto') DESC, sum(open_interest_usd) DESC NULLS LAST, asset_class
    LIMIT 1`;
}

/** Both the map and its summary use the same positions, including the tie-break at the row limit. */
function whaleBook(
  sql: postgres.Sql,
  base: string,
  assetClass: AssetClass | null,
  floorUsd?: number,
) {
  return sql<WhalePosition[]>`
    WITH chosen AS (${chosenClass(sql, base, assetClass)})
    SELECT p.account AS address, p.coin, p.venue_id, p.asset_class, p.size::float8 AS size,
           p.entry_price::float8 AS entry_price, p.position_usd::float8 AS position_usd,
           p.liquidation_price::float8 AS liquidation_price, p.liquidation_reported,
           p.leverage::float8 AS leverage, p.leverage_type,
           p.unrealized_pnl_usd::float8 AS unrealized_pnl_usd,
           p.account_value_usd::float8 AS account_value_usd, m.mark_price::float8 AS mark_price,
           p.read_at
    FROM whale_positions p
    LEFT JOIN market_latest m ON m.venue_id = p.venue_id AND m.venue_symbol = p.coin
    WHERE p.base = ${base} AND p.asset_class = (SELECT asset_class FROM chosen)
      AND p.read_at > now() - interval '3 hours'
      ${floorUsd === undefined ? sql`` : sql`AND p.position_usd >= ${floorUsd}`}
    ORDER BY p.position_usd DESC, p.venue_id, p.coin, p.account
    LIMIT 3000`;
}

// The chart reads one asset, so it starts from that asset's markets (market_latest_class_base)
// and walks taker_flow's primary key for each, instead of building every asset's flow and
// throwing all but one away. Same reference rule as above, within the asset.
//
// `venues` adds, on every bar alike, the venues in the window busiest first, comma-joined: one more
// pass over the flow CTE, which is materialised already, rather than a second walk of taker_flow.
function assetBarsQuery(
  sql: postgres.Sql,
  { base, assetClass, windowHours, barMinutes }: CvdOptions,
  range: Pick<CvdHistoryOptions, "fromMs" | "toMs" | "ref"> | null = null,
  venues = false,
) {
  const windowInterval = `${windowHours} hours`;
  const barSeconds = barMinutes * 60;
  // The window: the last `windowHours` for the page, or a page of history on the bar grid.
  const within = range
    ? sql`t.bucket_start >= to_timestamp(${range.fromMs / 1000}) AND t.bucket_start < to_timestamp(${range.toMs / 1000})`
    : sql`t.bucket_start > now() - ${windowInterval}::interval`;
  return sql<(CvdBar & { venues?: string | null })[]>`
    WITH chosen AS (${chosenClass(sql, base, assetClass)}),
    mk AS (
      SELECT ml.venue_id, ml.venue_symbol, nullif(k.multiplier, 0) AS mult
      FROM market_latest ml
      JOIN markets k ON k.venue_id = ml.venue_id AND k.venue_symbol = ml.venue_symbol
      WHERE ml.base = ${base} AND ml.asset_class = (SELECT asset_class FROM chosen)
    ),
    flow AS (
      SELECT t.venue_id, t.venue_symbol, t.bucket_start, t.buy_usd, t.sell_usd,
             CASE WHEN t.close_price > 0 THEN t.close_price / mk.mult END AS price,
             -- Migration 035's candle, only beside a close (the collector writes all four or none).
             CASE WHEN t.close_price > 0 AND t.open_price > 0 THEN t.open_price / mk.mult END AS open,
             CASE WHEN t.close_price > 0 AND t.high_price > 0 THEN t.high_price / mk.mult END AS high,
             CASE WHEN t.close_price > 0 AND t.low_price > 0 THEN t.low_price / mk.mult END AS low
      FROM mk
      JOIN taker_flow t ON t.venue_id = mk.venue_id AND t.venue_symbol = mk.venue_symbol
      WHERE ${within}
    ),
    -- The market the chart already draws, when a page of history names one and it has closes here;
    -- otherwise the busiest market with closes, as for the page.
    reference AS (
      SELECT venue_id, venue_symbol
      FROM flow WHERE price IS NOT NULL
      GROUP BY venue_id, venue_symbol
      ORDER BY coalesce(venue_id = ${range?.ref?.venue ?? null}::text
                        AND venue_symbol = ${range?.ref?.symbol ?? null}::text, false) DESC,
               sum(buy_usd + sell_usd) DESC, venue_id, venue_symbol
      LIMIT 1
    )
    -- One pass, no join back: the reference market's buckets give the bar its close and its candle
    -- through FILTERed aggregates. A bucket stored before 035 has a close and nothing else, so it
    -- stands in for its own open, high and low. (A per-bar candle CTE joined back on the computed bar
    -- start made Postgres pair every bucket with every bar: over 10 s for 21 days of hourly bars.)
    SELECT to_timestamp(floor(extract(epoch FROM f.bucket_start) / ${barSeconds})
                        * ${barSeconds}) AS bucket_start,
           sum(f.buy_usd)::float8 AS buy_usd,
           sum(f.sell_usd)::float8 AS sell_usd,
           ((array_agg(f.price ORDER BY f.bucket_start DESC) FILTER (
              WHERE f.price IS NOT NULL AND f.venue_id = r.venue_id
                AND f.venue_symbol = r.venue_symbol
            ))[1])::float8 AS price,
           ((array_agg(coalesce(f.open, f.price) ORDER BY f.bucket_start) FILTER (
              WHERE f.price IS NOT NULL AND f.venue_id = r.venue_id
                AND f.venue_symbol = r.venue_symbol
            ))[1])::float8 AS open,
           (max(greatest(coalesce(f.high, f.price), f.price)) FILTER (
              WHERE f.price IS NOT NULL AND f.venue_id = r.venue_id
                AND f.venue_symbol = r.venue_symbol
            ))::float8 AS high,
           (min(least(coalesce(f.low, f.price), f.price)) FILTER (
              WHERE f.price IS NOT NULL AND f.venue_id = r.venue_id
                AND f.venue_symbol = r.venue_symbol
            ))::float8 AS low,
           min(r.venue_id) AS price_venue,
           min(r.venue_symbol) AS price_symbol${
             venues
               ? sql`,
           (SELECT string_agg(venue_id, ',' ORDER BY usd DESC, venue_id)
            FROM (SELECT venue_id, sum(buy_usd + sell_usd) AS usd FROM flow GROUP BY venue_id) v) AS venues`
               : sql``
}
    FROM flow f
    LEFT JOIN reference r ON true
    GROUP BY 1 ORDER BY 1`;
}

/** The comma-joined venue list assetBarsQuery and spotBars carry, as a list; empty for none. */
const venueList = (joined: string | null | undefined): string[] =>
  joined ? joined.split(",") : [];

/** Spot bars and the venues in them, busiest first. */
interface SpotBars {
  rows: { bucket_start: Date; buy_usd: number; sell_usd: number }[];
  venues: string[];
}

/**
 * One asset's spot taker flow in bars (collector migrations 051 and 054), every collected exchange
 * summed, for crypto and for stocks (their tokenized shares):
 * Binance's klines, and the tapes the collector counts from OKX, Bybit, Coinbase, Bitget and Gate,
 * each asset's USDT, USDC and USD books as one (it stores the asset on every row, so they sum by base
 * here). The other half of the Chart page's CVD. Crypto only -- a stock or commodity
 * perpetual has no spot book on a crypto exchange -- so any other class asks nothing.
 *
 * TOLERANT OF A DATABASE WITHOUT IT. Until the collector's migration 051 is applied the table does
 * not exist (42P01), and until the site's role is granted it the read is refused (42501); either way
 * the chart is drawn as before, perpetuals only, rather than the page failing. The site and the
 * collector can ship in either order.
 */
async function spotBars(
  sql: postgres.Sql,
  { base, assetClass, windowHours, barMinutes }: CvdOptions,
  range: Pick<CvdHistoryOptions, "fromMs" | "toMs"> | null = null,
): Promise<SpotBars> {
  const none: SpotBars = { rows: [], venues: [] };
  // The class whose spot rows are read: the address's, or crypto for an address naming none (the
  // site names every other class in its addresses). A stock's spot books are its tokenized shares
  // (collector migration 054); commodities, indices and currencies have none collected.
  const spotClass = assetClass ?? "crypto";
  if (spotClass !== "crypto" && spotClass !== "equity") return none;
  const barSeconds = barMinutes * 60;
  const within = range
    ? sql`bucket_start >= to_timestamp(${range.fromMs / 1000}) AND bucket_start < to_timestamp(${range.toMs / 1000})`
    : sql`bucket_start > now() - ${`${windowHours} hours`}::interval`;
  const read = (ofClass: postgres.PendingQuery<postgres.Row[]>) => sql<
    { bucket_start: Date; buy_usd: number; sell_usd: number; venues: string | null }[]
  >`
      WITH flow AS (
        SELECT venue_id, bucket_start, buy_usd, sell_usd FROM spot_taker_flow
        WHERE base = ${base} AND ${ofClass} AND ${within}
      )
      SELECT to_timestamp(floor(extract(epoch FROM bucket_start) / ${barSeconds}) * ${barSeconds})
               AS bucket_start,
             sum(buy_usd)::float8 AS buy_usd,
             sum(sell_usd)::float8 AS sell_usd,
             (SELECT string_agg(venue_id, ',' ORDER BY usd DESC, venue_id)
              FROM (SELECT venue_id, sum(buy_usd + sell_usd) AS usd FROM flow GROUP BY venue_id) v)
               AS venues
      FROM flow
      GROUP BY 1 ORDER BY 1`;
  const codeOf = (error: unknown) => (error as { code?: unknown } | null)?.code;
  try {
    let rows: Awaited<ReturnType<typeof read>>;
    try {
      rows = await read(sql`asset_class = ${spotClass}`);
    } catch (error) {
      // 42703: no asset_class yet (before migration 054), when every row is crypto's.
      if (codeOf(error) !== "42703" || spotClass !== "crypto") throw error;
      rows = await read(sql`true`);
    }
    return {
      rows: rows.map(({ bucket_start, buy_usd, sell_usd }) => ({
        bucket_start,
        buy_usd,
        sell_usd,
      })),
      venues: venueList(rows[0]?.venues),
    };
  } catch (error) {
    const code = codeOf(error);
    if (code === "42P01" || code === "42501" || code === "42703") return none;
    throw error;
  }
}

/**
 * The exchanges whose taker flow the Chart page sums, as the collector gathers it: Binance, OKX, Gate,
 * Bitget and Aster publish their perpetuals' taker split by REST; every other venue here is counted
 * trade by trade from its live tape (since 2026-10-28), centralized and onchain alike, with every
 * HIP-3 dex beside Hyperliquid's core (the page adds those from the catalog). Spot is Binance's
 * klines and the tapes of the rest, Hyperliquid's onchain books included. Biggest first within a
 * kind, for the lede; what a given asset's bars hold is CvdData's venue lists.
 */
export const FUTURES_TAKER_VENUES = [
  "binance",
  "okx",
  "gate",
  "mexc",
  "bybit",
  "deribit",
  "bitget",
  "bingx",
  "bitunix",
  "blofin",
  "kucoin",
  "htx",
  "kraken",
  "coinbase",
  "qfex",
  "hyperliquid",
  "lighter",
  "aster",
  "pacifica",
  "lighter-rh",
  "extended",
  "grvt",
  "edgex-v2",
  "apex",
  "arcus",
  "ondo",
  "nado",
  "sodex",
  "backpack",
  "risex",
  "txflow",
] as const;
export const SPOT_TAKER_VENUES = [
  "binance",
  "coinbase",
  "okx",
  "bybit",
  "bitget",
  "gate",
  "mexc",
  "kucoin",
  "bingx",
  "hyperliquid",
] as const;

/** One open prediction market, its Yes price now and a day and a week ago (collector migration 055). */
export interface PredictionMarket {
  venue: string;
  market_id: string;
  event_slug: string;
  event_title: string;
  /** fed_decision, fed_cuts, fed_rate_end, fed_hike, inflation_high, unemployment, unemployment_high,
   * gdp, gdp_year, recession, btc_above. */
  kind: string;
  question: string;
  label: string;
  /** The number the label names: a price, a move in basis points, a count, a rate. */
  strike: number | null;
  ends_at: Date;
  yes: number;
  bid: number | null;
  ask: number | null;
  volume: number | null;
  /** The Yes price at or before a day and a week ago; null before the history reaches back. */
  yes_1d: number | null;
  yes_7d: number | null;
}

/** One outcome's top holders summed (outcome 0 is Yes, 1 is No), and the smart wallets among them. */
export interface HolderSum {
  holders: number;
  shares: number;
  smart_holders: number;
  smart_shares: number;
}

/** A market's holder sums in the latest hour read, and a day before; keyed by market id. */
export type Holdings = Record<
  string,
  { now: [HolderSum | null, HolderSum | null]; d1: [HolderSum | null, HolderSum | null] }
>;

/**
 * One stock index's latest level (collector migrations 037, 057) and its daily closes over the last
 * month, oldest first: KRX, Sina, Yahoo, TradingView and NSE's daily file, for the Rates page's World
 * indexes tab.
 */
export interface IndexLevelRow {
  ticker: string;
  name: string;
  /** "krx", "sina", "yahoo", "tv" (live quotes) or "nse" (NSE's daily file: a close, once a day). */
  source: string;
  price: number;
  prev_close: number | null;
  day_high: number | null;
  day_low: number | null;
  /** The quote's own time, epoch ms; a closed market's stays at its close. */
  at_ms: number;
  closes: number[];
}

/**
 * One index's page (/indexes/<ticker>): its latest level, its daily closes over the kept history
 * (index_level_history keeps 400 days) and the last day and a half of quotes, each [epoch ms, level]
 * oldest first, and the perpetuals on the same index where the site lists any.
 */
export interface IndexDetail {
  level: Omit<IndexLevelRow, "closes">;
  daily: [number, number][];
  intraday: [number, number][];
  /** The perpetuals filed under `perpBase` (class index): fresh markets and their open interest. */
  perps: { base: string; markets: number; open_interest_usd: number } | null;
}

export interface Predictions {
  polymarket: PredictionMarket[];
  /** Polymarket's smart money (collector migration 056); empty before it is read. */
  holdings: Holdings;
  /** How many wallets the smart set holds: the leaderboard's top by profit, read with the holders. */
  smartWallets: number;
  /** Kalshi's open markets for the questions both venues ask, and their probability a day and a week ago. */
  kalshi: MacroOdds[];
  kalshiPast: Record<string, { d1: number | null; d7: number | null }>;
}

/** Deribit's latest BTC option chain as stored (collector migration 049), for the options side. */
export interface OptionChainRead {
  taken_at: Date;
  spot: number;
  /** [expiry ms, strike, is call, implied vol (fraction), forward] */
  options: [number, number, boolean, number, number][];
}

export interface BtcOdds {
  markets: PredictionMarket[];
  holdings: Holdings;
  chain: OptionChainRead | null;
}

/** The Kalshi series the Prediction tab sets beside Polymarket's questions. */
export const PREDICTION_KALSHI = ["KXFEDDECISION", "KXU3", "KXGDP", "KXCPI", "KXCPIYOY"];

/** Postgres refuses a table the site's role may not read (42501), or one not created yet (42P01). */
const missingOrRefused = (error: unknown) => {
  const code = (error as { code?: unknown } | null)?.code;
  return code === "42P01" || code === "42501";
};

/**
 * The latest hour's holder sums per market and outcome, and the same a day before (collector migration
 * 056), with the smart set's size; empty, not a failure, before the tables exist or are granted.
 */
async function holdingsQuery(
  sql: postgres.Sql,
): Promise<{ holdings: Holdings; smartWallets: number }> {
  try {
    const [rows, wallets] = await Promise.all([
      sql<({ market_id: string; outcome: number; ago: boolean } & HolderSum)[]>`
        WITH latest AS (SELECT max(hour) AS h FROM prediction_holders)
        SELECT market_id, outcome::int AS outcome, (hour < (SELECT h FROM latest)) AS ago,
               holders::int AS holders, shares::float8 AS shares,
               smart_holders::int AS smart_holders, smart_shares::float8 AS smart_shares
        FROM prediction_holders
        WHERE hour = (SELECT h FROM latest) OR hour = (SELECT h FROM latest) - interval '1 day'`,
      sql<{ n: number }[]>`
        SELECT count(DISTINCT wallet)::int AS n FROM polymarket_leaders
        WHERE day = (SELECT max(day) FROM polymarket_leaders)`,
    ]);
    const holdings: Holdings = {};
    for (const r of rows) {
      let h = holdings[r.market_id];
      if (!h) {
        h = { now: [null, null], d1: [null, null] };
        holdings[r.market_id] = h;
      }
      const sum = {
        holders: r.holders,
        shares: r.shares,
        smart_holders: r.smart_holders,
        smart_shares: r.smart_shares,
      };
      (r.ago ? h.d1 : h.now)[r.outcome === 0 ? 0 : 1] = sum;
    }
    return { holdings, smartWallets: wallets[0]?.n ?? 0 };
  } catch (error) {
    if (missingOrRefused(error)) return { holdings: {}, smartWallets: 0 };
    throw error;
  }
}

/** Open markets of the given kinds with their prices a day and a week back, soonest ending first. */
function predictionMarketsQuery(sql: postgres.Sql, kinds: string, within: string) {
  return sql<PredictionMarket[]>`
    SELECT m.venue, m.market_id, m.event_slug, m.event_title, m.kind, m.question, m.label,
           m.strike::float8 AS strike, m.ends_at, m.yes::float8 AS yes, m.bid::float8 AS bid,
           m.ask::float8 AS ask, m.volume::float8 AS volume,
           (SELECT o.yes FROM prediction_odds o
             WHERE o.venue = m.venue AND o.market_id = m.market_id AND o.hour <= now() - interval '1 day'
             ORDER BY o.hour DESC LIMIT 1)::float8 AS yes_1d,
           (SELECT o.yes FROM prediction_odds o
             WHERE o.venue = m.venue AND o.market_id = m.market_id AND o.hour <= now() - interval '7 days'
             ORDER BY o.hour DESC LIMIT 1)::float8 AS yes_7d
    FROM prediction_markets m
    WHERE m.kind = ANY(string_to_array(${kinds}, ',')) AND m.ends_at > now()
      AND m.ends_at < now() + ${within}::interval
      AND m.fetched_at > now() - interval '1 day'
    ORDER BY m.ends_at, m.event_slug, m.strike NULLS LAST, m.label`;
}

/** One trade date's spot ETF flow for an asset, every fund the collector reads summed. */
export interface EtfFlowDay {
  /** The trade date, YYYY-MM-DD, New York. */
  trade_date: string;
  /** 4 pm New York on the trade date, epoch ms: when the funds strike the NAV their flows are priced at. */
  at: number;
  total_usd: number;
  /** Each fund's flow, largest first by size. */
  funds: { fund: string; usd: number }[];
  /**
   * Funds that have reported flows before but not yet for this date: IBIT's shares trail a day, so
   * its flow for the newest date lands with the next morning's report.
   */
  pending: string[];
}

export interface EtfFlows {
  days: EtfFlowDay[];
  /** The funds the collector reads for the asset, whose flows the days sum. */
  funds: string[];
}

/** How far back the Chart page's ETF pins reach: beyond the oldest bars the page can load. */
const ETF_FLOW_DAYS = 400;

/**
 * The asset's ETF flows by trade date (etf_flows, collector migration 053), with the funds counted.
 * Tolerant of a database without the migration or the grant, as spotBars is: no pins, no failure.
 */
async function etfFlowsQuery(sql: postgres.Sql, asset: string): Promise<EtfFlows> {
  try {
    const [rows, funds] = await Promise.all([
      sql<{ trade_date: string; at: number; fund: string; flow_usd: number }[]>`
        SELECT trade_date::text AS trade_date,
               (extract(epoch FROM ((trade_date + time '16:00') AT TIME ZONE 'America/New_York'))
                 * 1000)::float8 AS at,
               fund, flow_usd::float8 AS flow_usd
        FROM etf_flows
        WHERE asset = ${asset} AND trade_date > current_date - ${ETF_FLOW_DAYS}::int
        ORDER BY trade_date, fund`,
      sql<{ fund: string }[]>`SELECT fund FROM etf_funds WHERE asset = ${asset} ORDER BY fund`,
    ]);
    const byDate = new Map<string, EtfFlowDay>();
    for (const row of rows) {
      let day = byDate.get(row.trade_date);
      if (!day) {
        day = {
          trade_date: row.trade_date,
          at: Number(row.at),
          total_usd: 0,
          funds: [],
          pending: [],
        };
        byDate.set(row.trade_date, day);
      }
      day.total_usd += row.flow_usd;
      day.funds.push({ fund: row.fund, usd: row.flow_usd });
    }
    // Each fund's newest trade date with a flow, for the dates after it that it has yet to report.
    const last = new Map<string, string>();
    for (const row of rows)
      if ((last.get(row.fund) ?? "") < row.trade_date) last.set(row.fund, row.trade_date);
    // A date on which every fund read shows no change has nothing to pin: a market holiday some
    // issuer still published a row for, or a date only the funds without creations have reported.
    const days = [...byDate.values()].filter((day) => day.funds.some((f) => f.usd !== 0));
    for (const day of days) {
      day.funds.sort((a, b) => Math.abs(b.usd) - Math.abs(a.usd));
      const reported = new Set(day.funds.map((f) => f.fund));
      day.pending = [...last]
        .filter(([fund, date]) => !reported.has(fund) && date < day.trade_date)
        .map(([fund]) => fund)
        .sort();
    }
    return { days, funds: funds.map((f) => f.fund) };
  } catch (error) {
    const code = (error as { code?: unknown } | null)?.code;
    if (code === "42P01" || code === "42501") return { days: [], funds: [] };
    throw error;
  }
}

/**
 * The asset's ETF flows for a route that reads outside a page render (app/mentions.ts): one short
 * connection, closed behind the response. The query itself stays tolerant of a database without the
 * migration or the grant.
 */
export async function readEtfFlows(
  connection: string,
  asset: string,
  ctx: { waitUntil(promise: Promise<unknown>): void },
): Promise<EtfFlows> {
  const db = postgres(connection, { max: 1, fetch_types: false, connect_timeout: 3 });
  try {
    return await etfFlowsQuery(db, asset);
  } finally {
    ctx.waitUntil(db.end({ timeout: 3 }));
  }
}

/**
 * The Longs vs shorts tab's positioning strip: each exchange's figures for one asset over the window,
 * averaged into steps of the chart's own bar width, and each ratio's newest figure (a venue's series
 * can trail the others by a period, so the newest row may lack one) with the last hour's taker split. Tolerant of a database
 * without the migration or the grant: no strip, no failure.
 */
async function positioningQuery(
  sql: postgres.Sql,
  options: {
    base: string;
    assetClass: AssetClass | null;
    windowHours: number;
    bucketMinutes: number;
  },
): Promise<PositioningVenue[]> {
  const { base, assetClass, windowHours, bucketMinutes } = options;
  // The class asked for, or for an address without one the class with recent figures, crypto first
  // (as chosenClass picks). The page's own /liquidations/BTC names none.
  const ofClass = sql`(
    SELECT asset_class FROM long_short_ratios
    WHERE base = ${base} AND at > now() - interval '2 hours'
      AND (${assetClass}::text IS NULL OR asset_class = ${assetClass}::text)
    GROUP BY asset_class
    ORDER BY (asset_class = 'crypto') DESC, count(*) DESC, asset_class
    LIMIT 1)`;
  type Row = {
    venue_id: string;
    at: Date;
    account_long: number | null;
    top_account_long: number | null;
    top_position_long: number | null;
    taker_buy: number | null;
  };
  try {
    const [steps, latest] = await Promise.all([
      sql<Row[]>`
        SELECT venue_id,
               date_bin(make_interval(mins => ${bucketMinutes}::int), at, timestamptz '2000-01-01') AS at,
               avg(account_long)::float8 AS account_long,
               avg(top_account_long)::float8 AS top_account_long,
               avg(top_position_long)::float8 AS top_position_long,
               avg(taker_buy)::float8 AS taker_buy
        FROM long_short_ratios
        WHERE asset_class = ${ofClass} AND base = ${base}
          AND at > now() - make_interval(hours => ${windowHours}::int)
        GROUP BY 1, 2
        ORDER BY 1, 2`,
      sql<Row[]>`
        SELECT venue_id, max(at) AS at,
               (array_agg(account_long ORDER BY at DESC) FILTER (WHERE account_long IS NOT NULL))[1]::float8
                 AS account_long,
               (array_agg(top_account_long ORDER BY at DESC) FILTER (WHERE top_account_long IS NOT NULL))[1]::float8
                 AS top_account_long,
               (array_agg(top_position_long ORDER BY at DESC) FILTER (WHERE top_position_long IS NOT NULL))[1]::float8
                 AS top_position_long,
               -- One 5-minute period's taker split swings from 10% to 100%; the hour's average reads.
               (avg(taker_buy) FILTER (WHERE at > now() - interval '1 hour'))::float8 AS taker_buy
        FROM long_short_ratios
        WHERE asset_class = ${ofClass} AND base = ${base} AND at > now() - interval '2 hours'
        GROUP BY venue_id`,
    ]);
    const point = (row: Row): PositioningPoint => ({
      at: row.at,
      account_long: row.account_long,
      top_account_long: row.top_account_long,
      top_position_long: row.top_position_long,
      taker_buy: row.taker_buy,
    });
    return latest.map((row) => ({
      venue_id: row.venue_id,
      latest: point(row),
      points: steps.filter((step) => step.venue_id === row.venue_id).map(point),
    }));
  } catch (error) {
    if (missingOrRefused(error)) return [];
    throw error;
  }
}

/**
 * The Chart page's fund-flow windows, in minutes: 5m to 30 days, as valuescan's spot and futures fund
 * tables have them. Each is summed back from the newest complete bucket, and compared with the window
 * of the same length before it.
 */
export const FUND_WINDOWS = [
  5, 15, 30, 60, 120, 240, 480, 720, 1440, 2880, 4320, 7200, 10080, 14400, 21600, 43200,
] as const;

/** One window of one side's taker flow. */
export interface FundWindow {
  minutes: number;
  /** Taker buys and sells in the window, in dollars; null when the history does not reach back that far. */
  inflow: number | null;
  outflow: number | null;
  /** The net of the window before it, of the same length; null when the history does not reach it. */
  prev_net: number | null;
}

export interface FundFlow {
  /** End of the newest complete bucket the windows run back from; null with no flow at all. */
  end: Date | null;
  futures: FundWindow[];
  /**
   * Every collected spot book in USDT, USDC and USD, a stock's tokenized shares included; null for
   * a class with none collected (commodities, indices, currencies).
   */
  spot: FundWindow[] | null;
  /** CoinGecko's market cap (collector migration 052), when fetched within two days. */
  market_cap_usd: number | null;
}

type FundRow = {
  minutes: number;
  inflow: number | null;
  outflow: number | null;
  prev_net: number | null;
  end_at: Date | null;
};

/**
 * Sums one side's per-bucket flow over every fund window. `flow` is a query yielding bucket_start,
 * buy, sell and venues (how many venues reported the bucket).
 *
 * THE END. The windows run back from the end of the newest CLOSED bucket that every venue reporting
 * in the last two hours has reported, not simply the newest bucket. Binance's klines include the
 * candle still open, which the sweep stores and later overwrites, so the newest bucket can hold a
 * minute of trading (the spot table, with one venue, showed a $17k BTC "5m" on 2026-10-28). And
 * Bitget's sweep runs past five minutes, so a closed bucket often lacks it; a 5m window ending
 * there would undercount. A window that
 * reaches back past the oldest bucket read is null rather than a short sum, and so is a comparison
 * that does.
 */
function fundWindows(sql: postgres.Sql, flow: postgres.PendingQuery<postgres.Row[]>) {
  // Text, not an array parameter: the client runs with fetch_types off.
  const windows = FUND_WINDOWS.join(",");
  return sql<FundRow[]>`
    WITH f AS (${flow}),
    e AS (
      SELECT max(bucket_start) FILTER (
               WHERE bucket_start <= now() - interval '5 minutes'
                 AND venues >= coalesce(
                 (SELECT max(venues) FROM f WHERE bucket_start > now() - interval '2 hours'), 0)
             ) + interval '5 minutes' AS end_at,
             min(bucket_start) AS first_at
      FROM f
    ),
    w AS (SELECT unnest(string_to_array(${windows}, ','))::int AS minutes)
    SELECT w.minutes,
           CASE WHEN e.first_at <= e.end_at - make_interval(mins => w.minutes) THEN
             coalesce(sum(f.buy) FILTER (
               WHERE f.bucket_start >= e.end_at - make_interval(mins => w.minutes)), 0)::float8
           END AS inflow,
           CASE WHEN e.first_at <= e.end_at - make_interval(mins => w.minutes) THEN
             coalesce(sum(f.sell) FILTER (
               WHERE f.bucket_start >= e.end_at - make_interval(mins => w.minutes)), 0)::float8
           END AS outflow,
           CASE WHEN e.first_at <= e.end_at - make_interval(mins => 2 * w.minutes) THEN
             coalesce(sum(f.buy - f.sell) FILTER (
               WHERE f.bucket_start < e.end_at - make_interval(mins => w.minutes)), 0)::float8
           END AS prev_net,
           e.end_at
    FROM w CROSS JOIN e
    LEFT JOIN f ON f.bucket_start >= e.end_at - make_interval(mins => 2 * w.minutes)
               AND f.bucket_start < e.end_at
    GROUP BY w.minutes, e.end_at, e.first_at
    ORDER BY w.minutes`;
}

/** How far back fundWindows reads: the longest window and the one before it, and a day to spare. */
const FUND_LOOKBACK = `${(2 * FUND_WINDOWS[FUND_WINDOWS.length - 1]) / 1440 + 1} days`;

const fundWindowsOf = (rows: readonly FundRow[]): FundWindow[] =>
  rows.map(({ minutes, inflow, outflow, prev_net }) => ({ minutes, inflow, outflow, prev_net }));

/** Spot and futures fund flow for one asset, and its market cap. */
async function fundFlowQuery(
  sql: postgres.Sql,
  { base, assetClass }: { base: string; assetClass: AssetClass },
): Promise<FundFlow> {
  // The perpetuals of every polled venue, walked by taker_flow's key as the chart's bars are.
  const futures = fundWindows(
    sql,
    sql`
      SELECT t.bucket_start, sum(t.buy_usd) AS buy, sum(t.sell_usd) AS sell,
             count(DISTINCT t.venue_id) AS venues
      FROM market_latest ml
      JOIN taker_flow t ON t.venue_id = ml.venue_id AND t.venue_symbol = ml.venue_symbol
      WHERE ml.base = ${base} AND ml.asset_class = ${assetClass}
        AND t.bucket_start > now() - ${FUND_LOOKBACK}::interval
      GROUP BY t.bucket_start`,
  );
  // Tolerant of a database without migration 051 or 052, or without the grant, as spotBars is.
  const tolerant = async <T>(read: () => Promise<T>, otherwise: T): Promise<T> => {
    try {
      return await read();
    } catch (error) {
      const code = (error as { code?: unknown } | null)?.code;
      if (code === "42P01" || code === "42501" || code === "42703") return otherwise;
      throw error;
    }
  };
  const crypto = assetClass === "crypto";
  // Stocks have spot books too, their tokenized shares (collector migration 054).
  const spotBooks = crypto || assetClass === "equity";
  const [fut, spot, cap] = await Promise.all([
    futures,
    spotBooks
      ? tolerant(
          async () => [
            ...(await fundWindows(
              sql,
              sql`
                SELECT bucket_start, sum(buy_usd) AS buy, sum(sell_usd) AS sell, 1 AS venues
                FROM spot_taker_flow
                WHERE base = ${base} AND asset_class = ${assetClass}
                  AND bucket_start > now() - ${FUND_LOOKBACK}::interval
                GROUP BY bucket_start`,
            )),
          ],
          [] as FundRow[],
        )
      : ([] as FundRow[]),
    crypto
      ? tolerant(
          async () =>
            (
              await sql<{ market_cap_usd: number }[]>`
                SELECT market_cap_usd::float8 AS market_cap_usd FROM asset_market_cap
                WHERE base = ${base} AND fetched_at > now() - interval '2 days'`
            )[0]?.market_cap_usd ?? null,
          null as number | null,
        )
      : null,
  ]);
  const hasSpot = spot.some((row) => row.end_at !== null);
  return {
    end: fut[0]?.end_at ?? spot[0]?.end_at ?? null,
    futures: fundWindowsOf(fut),
    spot: hasSpot ? fundWindowsOf(spot) : null,
    market_cap_usd: cap,
  };
}

/**
 * The perpetuals' bars with the spot book's beside them. A bar only the spot book has is added with
 * no perpetual flow and no price, so the spot line does not skip it.
 */
export function withSpot(
  bars: readonly CvdBar[],
  spot: readonly { bucket_start: Date; buy_usd: number; sell_usd: number }[],
): CvdBar[] {
  if (spot.length === 0) return [...bars];
  const byStart = new Map(spot.map((row) => [row.bucket_start.getTime(), row]));
  const out: CvdBar[] = bars.map((bar) => {
    const row = byStart.get(bar.bucket_start.getTime());
    byStart.delete(bar.bucket_start.getTime());
    return { ...bar, spot_buy_usd: row?.buy_usd ?? null, spot_sell_usd: row?.sell_usd ?? null };
  });
  const reference = bars[0];
  for (const row of byStart.values()) {
    out.push({
      bucket_start: row.bucket_start,
      buy_usd: 0,
      sell_usd: 0,
      price: null,
      price_venue: reference?.price_venue ?? null,
      price_symbol: reference?.price_symbol ?? null,
      spot_buy_usd: row.buy_usd,
      spot_sell_usd: row.sell_usd,
    });
  }
  return out.sort((a, b) => a.bucket_start.getTime() - b.bucket_start.getTime());
}

/**
 * The Detail view's spans from its per-market and per-spot-venue rows: each span's flow summed, and
 * its change read on one market, the busiest with closes in that span, as cvd() picks the picker's
 * reference market (ties broken by venue and symbol, as there).
 */
export function cvdSpans(
  hours: readonly number[],
  markets: readonly CvdSpanMarketRow[],
  spot: readonly CvdSpanSpotRow[],
): CvdSpan[] {
  return hours.map((h) => {
    const own = markets.filter((row) => row.hours === h);
    const books = spot.filter((row) => row.hours === h);
    const reference = own
      .filter((row) => row.closes > 0 && row.last_price !== null)
      .sort(
        (a, b) =>
          b.priced_usd - a.priced_usd ||
          (a.venue_id < b.venue_id ? -1 : a.venue_id > b.venue_id ? 1 : 0) ||
          (a.venue_symbol < b.venue_symbol ? -1 : a.venue_symbol > b.venue_symbol ? 1 : 0),
      )[0];
    const first = reference?.first_price ?? null;
    const last = reference?.last_price ?? null;
    const sum = (
      rows: readonly { buy_usd: number; sell_usd: number }[],
      side: "buy_usd" | "sell_usd",
    ) => rows.reduce((total, row) => total + row[side], 0);
    return {
      hours: h,
      buy_usd: sum(own, "buy_usd"),
      sell_usd: sum(own, "sell_usd"),
      venues: new Set(own.map((row) => row.venue_id)).size,
      price: last,
      change_pct:
        reference && reference.closes >= 2 && first !== null && first > 0 && last !== null
          ? (last / first - 1) * 100
          : null,
      price_venue: reference?.venue_id ?? null,
      price_symbol: reference?.venue_symbol ?? null,
      spot_buy_usd: books.length ? sum(books, "buy_usd") : null,
      spot_sell_usd: books.length ? sum(books, "sell_usd") : null,
    };
  });
}

/**
 * A liquidation window as SQL: the last `interval` up to now, or up to `until` when one is given (the
 * narrator's hourly line). `until` goes in as an ISO string cast in SQL: a Date parameter is not to be
 * trusted with fetch_types off.
 */
export function liquidationWindow(
  sql: postgres.Sql,
  interval: string,
  until: Date | undefined,
  column = sql`liquidated_at`,
) {
  if (!until) return sql`${column} > now() - ${interval}::interval`;
  const end = until.toISOString();
  return sql`${column} > ${end}::timestamptz - ${interval}::interval AND ${column} <= ${end}::timestamptz`;
}

/**
 * The quote and contract-type tail of a liquidation feed's symbol, for a market with no
 * market_latest row: ICXUSDT, ICX_USDT, ICX-USDT-SWAP and ICX-USD all name ICX. A POSIX pattern,
 * applied to the upper-cased symbol by Postgres, so the same string is what the tests exercise.
 */
export const QUOTE_SUFFIX = "[-_]?(USDT|USDC|USD)([-_]?(SWAP|PERP))?$";

/**
 * Read queries against the collector's read models (packages/db/migrations/002_screener.sql).
 * `connect` is called lazily so routes that don't touch the database never open a connection.
 */
/**
 * Runs a pairing query with crossFx (PairingOptions), and again without it when the database is
 * still before the collector's migration 041 -- Postgres 42883, undefined function: no
 * market_latest_pairable, no ninth screener_pairs argument -- so the site and the collector can
 * ship in either order. Without crossFx the query is the pre-041 one and runs once.
 */
async function withoutCrossFx<R>(
  crossFx: boolean,
  run: (crossFx: boolean) => PromiseLike<R>,
): Promise<R> {
  if (!crossFx) return run(false);
  try {
    return await run(true);
  } catch (error) {
    if ((error as { code?: unknown } | null)?.code !== "42883") throw error;
    return run(false);
  }
}

/** A book's stored days, newest first (collector migrations 045 and 046). */
const wallDays = (sql: postgres.Sql, currency: string, limit: number) =>
  sql<GammaWallDay[]>`
    SELECT day::text AS day, source, set_at, ref_price, iv_day, hist_sigma, k90, method, expiry,
           gamma_ceiling, gamma_floor, be_ceiling, be_floor, max_pain, day_open, day_high,
           day_low, last_price, updated_at, wk_expiry, wk_iv, wk_years, wk_hist_sigma, wk_k90,
           wk_method, wk_gamma_ceiling, wk_gamma_floor, wk_be_ceiling, wk_be_floor, wk_max_pain
    FROM gamma_wall_days
    WHERE currency = ${currency}
    ORDER BY day DESC
    LIMIT ${limit}`;

/** A book's measured wall history, daily and weekly (gamma_wall_stats). */
const wallStats = (sql: postgres.Sql, currency: string) =>
  sql<GammaWallStats[]>`
    SELECT period, method, first_day::text AS first_day, last_day::text AS last_day, days, k90,
           k90_close, inside1_close, inside1_range, inside90, touch1, rev1, touch90, rev90, sigma,
           sigma_for::text AS sigma_for
    FROM gamma_wall_stats
    WHERE currency = ${currency}`;

export function createDataSource(
  connect: () => postgres.Sql,
  connectMembership: () => postgres.Sql = connect,
): DataSource {
  const source: DataSource = {
    bahtSpot() {
      // A daily fallback can be stamped at midnight. Only timed interbank quotes qualify.
      const reference = connect()<BahtReference[]>`
        SELECT price::float8 AS price, at FROM fx_rates
        WHERE pair = 'USDTHB' AND source IN ('sina', 'yahoo') AND price > 0`;
      return readBahtSpot(reference.then((rows) => rows[0] ?? null));
    },
    async overview() {
      const [row] = await connect()<Overview[]>`
        SELECT market.markets, market.venues, market.assets, market.open_interest_usd, market.updated_at,
               sentiment.sentiment_score, sentiment.sentiment_label
        FROM (
          SELECT count(*)::int AS markets,
                 count(DISTINCT venue_id)::int AS venues,
                 count(DISTINCT base)::int AS assets,
                 coalesce(sum(open_interest_usd), 0)::float8 AS open_interest_usd,
                 max(observed_at) AS updated_at
          FROM market_latest
          WHERE observed_at > now() - ${FRESH_INTERVAL}::interval
        ) market
        LEFT JOIN LATERAL (
          SELECT score::float8 AS sentiment_score, label AS sentiment_label
          FROM market_sentiment
          ORDER BY computed_at DESC
          LIMIT 1
        ) sentiment ON true`;
      return row ?? EMPTY_OVERVIEW;
    },

    async screener(f, options) {
      const sql = connect();
      // The sort key indexes a fixed set of fragments; it is never interpolated. Every fragment
      // ends with `asset, asset_class` because LIMIT over a partial order drops and repeats rows between
      // requests, and carries NULLS LAST because spread_apr_7d is a difference of two per-leg
      // stats and goes null the moment either leg has none.
      const order = {
        spread: sql`spread_apr DESC NULLS LAST, asset, asset_class`,
        settled_7d: sql`spread_apr_7d DESC NULLS LAST, asset, asset_class`,
        settled_30d: sql`spread_apr_30d DESC NULLS LAST, asset, asset_class`,
        settled_60d: sql`spread_apr_60d DESC NULLS LAST, asset, asset_class`,
        venues: sql`venue_count DESC NULLS LAST, spread_apr DESC NULLS LAST, asset, asset_class`,
        // pair_stability is already null when either leg is unscored -- the function uses a CASE
        // rather than least(), which skips nulls instead of propagating them. So NULLS LAST has a
        // real null to act on here, and a half-scored pair cannot sort by its scored leg alone.
        stability: sql`pair_stability DESC NULLS LAST, spread_apr DESC NULLS LAST, asset, asset_class`,
      }[f.sort];

      // The pair-level filters below act on the pair each asset already chose: an asset whose widest
      // pair fails them drops out rather than falling back to its next pair. Every one is a no-op
      // when null, so the default call ranks exactly as before.
      const tradfi = f.assetClass === null ? null : f.assetClass === "tradfi";
      const like = f.query === null ? null : `%${f.query.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;

      // Without crossFx the call is exactly the pre-041 one; with it, a database still before
      // migration 041 answers with the plain pairs (withoutCrossFx). The 30- and 60-day spreads
      // join the same per-market stats the 7-day one comes from, two primary-key lookups a pair
      // (timed on production at 111 ms against 117 without, 2026-10-17); an inverted leg's are
      // negated, as screener_pairs does its 7-day rate.
      const run = (crossFx: boolean) => sql<ScreenerPair[]>`
        SELECT p.*,
          (CASE WHEN p.short_inverted THEN -ss.apr_30d ELSE ss.apr_30d END)
            - (CASE WHEN p.long_inverted THEN -ls.apr_30d ELSE ls.apr_30d END) AS spread_apr_30d,
          (CASE WHEN p.short_inverted THEN -ss.apr_60d ELSE ss.apr_60d END)
            - (CASE WHEN p.long_inverted THEN -ls.apr_60d ELSE ls.apr_60d END) AS spread_apr_60d
        FROM screener_pairs(
          ${f.minOpenInterestUsd}::float8,
          ${f.minVolume24hUsd}::float8,
          string_to_array(${rankedVenues(f.venueIds)}::text, ','),
          string_to_array(${f.venueTypes?.join(",") ?? null}::text, ','),
          ${FRESH_INTERVAL}::interval,
          ${f.maxAbsApr}::float8,
          ${MARK_DEVIATION}::float8,
          ${f.sameQuote}::boolean${crossFx ? sql`, true` : sql``}) p
        LEFT JOIN market_funding_stats ls
          ON ls.venue_id = p.long_venue_id AND ls.venue_symbol = p.long_symbol
        LEFT JOIN market_funding_stats ss
          ON ss.venue_id = p.short_venue_id AND ss.venue_symbol = p.short_symbol
        WHERE (${tradfi}::boolean IS NULL OR (p.asset_class <> 'crypto') = ${tradfi}::boolean)
          AND (${f.minSpreadApr}::float8 IS NULL OR p.spread_apr >= ${f.minSpreadApr}::float8)
          AND (${f.maxSpreadApr}::float8 IS NULL OR p.spread_apr < ${f.maxSpreadApr}::float8)
          AND (${f.intervalHours}::float8 IS NULL
               OR (p.long_interval_hours = ${f.intervalHours}::float8
                   AND p.short_interval_hours = ${f.intervalHours}::float8))
          AND (${like}::text IS NULL OR p.asset ILIKE ${like}::text)
        ORDER BY ${order}
        LIMIT ${f.limit}`;
      return [...(await withoutCrossFx(options?.crossFx ?? false, run))];
    },

    async verifiedPairs(limit) {
      // Only the newest run: mixing nights would rank a pair's Tuesday against another's Friday.
      // A failed run therefore leaves last night's ranking standing rather than emptying the page.
      // The run stores several pairs per asset (migration 070); this ranking is one row per asset, the
      // pair that settled the most, so an asset cannot take three of the ten places.
      const rows = await connect()<VerifiedPair[]>`
        WITH best AS (
          SELECT DISTINCT ON (asset_class, asset) *
          FROM market_pair_backtests
          WHERE run_day = (SELECT max(run_day) FROM market_pair_backtests)
          ORDER BY asset_class, asset, net_funding_usd DESC
        )
        SELECT * FROM best
        -- Total order: LIMIT over a partial one drops and repeats rows between requests.
        ORDER BY net_funding_usd DESC, asset, asset_class
        LIMIT ${limit}`;
      return [...rows];
    },

    async settledCards({ asset, assetClass, runDay, from, to, long, short, verifiedFirst, limit }) {
      const sql = connect();
      // One run by default, never a mix: the same rule verifiedPairs follows. `runDay` checks a card
      // ID against the night it was issued; `from`/`to` is the paid history read and is the only
      // path that spans nights on purpose.
      const when =
        runDay !== undefined
          ? sql`run_day = ${runDay}::date`
          : from !== undefined || to !== undefined
            ? sql`run_day BETWEEN ${from ?? "1970-01-01"}::date
                             AND ${to ?? "9999-12-31"}::date`
            : sql`run_day = (SELECT max(run_day) FROM market_pair_backtests)`;
      // The bar is applied in SQL only to ORDER, never to filter: a rejected pair is still a card,
      // and it must still be able to say why it failed. `net_funding_usd > 0` is the gross
      // approximation of pays-round-trip here; the exact check runs on the built card.
      const order = verifiedFirst
        ? sql`ORDER BY (thinner_leg_oi_usd >= ${HEADLINE_BAR.minThinnerLegOiUsd}
                        AND worst_leg_abs_apr < ${HEADLINE_BAR.maxWorstLegAbsApr}
                        AND pair_stability >= ${HEADLINE_BAR.minPairStability}
                        AND missed_settlements = 0
                        AND net_funding_usd > 0) DESC NULLS LAST,
                      net_funding_usd DESC, asset, asset_class`
        : sql`ORDER BY run_day DESC, net_funding_usd DESC, asset, asset_class`;
      const pair =
        long !== undefined && short !== undefined
          ? sql`AND lower(long_venue_id) = ${long.toLowerCase()}
                 AND lower(short_venue_id) = ${short.toLowerCase()}`
          : sql``;
      const rows = await sql<VerifiedPair[]>`
        SELECT * FROM market_pair_backtests
        WHERE ${when}
          ${asset !== undefined ? sql`AND upper(asset) = ${asset.toUpperCase()}` : sql``}
          ${assetClass ? sql`AND asset_class = ${assetClass}` : sql``}
          ${pair}
        ${order}
        LIMIT ${limit}`;
      return [...rows];
    },

    async cardLiquidations(legs, windowHours) {
      if (legs.length === 0) return [];
      const sql = connect();
      const rows = await sql<CardLiquidationRow[]>`
        SELECT venue_id,
               venue_symbol,
               sum(coalesce(notional_usd, 0))::float8 AS notional_usd,
               sum(coalesce(notional_usd, 0)) FILTER (WHERE side = 'long')::float8 AS longs_usd,
               sum(coalesce(notional_usd, 0)) FILTER (WHERE side = 'short')::float8 AS shorts_usd,
               count(*)::int AS events
        FROM liquidations
        WHERE liquidated_at > now() - (${windowHours} || ' hours')::interval
          AND venue_id IN ${sql(legs.map((leg) => leg.venueId))}
          AND venue_symbol IN ${sql(legs.map((leg) => leg.symbol))}
        GROUP BY venue_id, venue_symbol`;
      return [...rows];
    },

    async bestVerifiedPair() {
      const bar = HEADLINE_BAR;
      // A NULL risk column fails its comparison, so a pair we cannot vouch for never heads the page.
      // Several pairs per asset, so the headline is one row per asset: the best qualifying pair for
      // each, then the single best of those.
      const [row] = await connect()<VerifiedPair[]>`
        WITH qualifying AS (
          SELECT DISTINCT ON (asset_class, asset) *
          FROM market_pair_backtests
          WHERE run_day = (SELECT max(run_day) FROM market_pair_backtests)
            AND thinner_leg_oi_usd >= ${bar.minThinnerLegOiUsd}::float8
            AND worst_leg_abs_apr < ${bar.maxWorstLegAbsApr}::float8
            AND pair_stability >= ${bar.minPairStability}::float8
            AND missed_settlements = 0
            -- Pays more than the round trip costs at the retail taker fee.
            AND net_funding_usd > size_usd * ${(bar.roundTripFills * bar.retailTakerBps) / 10_000}::float8
          ORDER BY asset_class, asset, net_funding_usd DESC
        )
        SELECT * FROM qualifying
        ORDER BY net_funding_usd DESC, asset, asset_class
        LIMIT 1`;
      return row ?? null;
    },

    async homeRankings(limit) {
      const bar = HEADLINE_BAR;
      const rows = await connect()<Array<VerifiedPair & { is_headline: boolean }>>`
        WITH latest_run AS (
          SELECT max(run_day) AS run_day FROM market_pair_backtests
        ),
        -- One row per asset: the run stores several pairs per asset, and a ranking that let one asset
        -- take three places would not be a ranking of assets.
        best AS (
          SELECT DISTINCT ON (pair.asset_class, pair.asset) pair.*
          FROM market_pair_backtests pair, latest_run
          WHERE pair.run_day = latest_run.run_day
          ORDER BY pair.asset_class, pair.asset, pair.net_funding_usd DESC
        ),
        ranked AS (
          SELECT * FROM best
          ORDER BY net_funding_usd DESC, asset, asset_class
          LIMIT ${limit}
        ),
        headline AS (
          SELECT * FROM best
          WHERE thinner_leg_oi_usd >= ${bar.minThinnerLegOiUsd}::float8
            AND worst_leg_abs_apr < ${bar.maxWorstLegAbsApr}::float8
            AND pair_stability >= ${bar.minPairStability}::float8
            AND missed_settlements = 0
            AND net_funding_usd > size_usd * ${(bar.roundTripFills * bar.retailTakerBps) / 10_000}::float8
          ORDER BY net_funding_usd DESC, asset, asset_class
          LIMIT 1
        )
        SELECT ranked.*, false AS is_headline FROM ranked
        UNION ALL
        SELECT headline.*, true AS is_headline FROM headline`;
      return {
        verified: rows.filter((row) => !row.is_headline),
        best: rows.find((row) => row.is_headline) ?? null,
      };
    },

    async asset(base, assetClass) {
      const rows = await connect()<MarketRow[]>`
        WITH chosen AS (${chosenClass(connect(), base, assetClass)})
        SELECT m.venue_id, m.venue_symbol, m.base, m.asset_class, m.quote, m.apr, s.apr_24h, s.apr_7d, m.interval_hours,
               m.next_funding_at, m.mark_price, m.open_interest_usd, m.volume_24h_usd, m.observed_at,
               k.max_leverage,
               -- Free: market_funding_stats is already joined for the settled windows.
               s.stability_30d, s.stability_days, s.momentum_30d
        FROM market_latest m
        LEFT JOIN market_funding_stats s ON s.venue_id = m.venue_id AND s.venue_symbol = m.venue_symbol
        LEFT JOIN markets k ON k.venue_id = m.venue_id AND k.venue_symbol = m.venue_symbol
        WHERE m.base = ${base}
          AND m.asset_class = (SELECT asset_class FROM chosen)
          AND m.observed_at > now() - ${FRESH_INTERVAL}::interval
        ORDER BY m.apr`;
      return [...rows];
    },

    async exchanges() {
      const rows = await connect()<ExchangeSummary[]>`
        SELECT v.id, v.name, v.type,
               count(*)::int AS markets,
               coalesce(sum(m.open_interest_usd), 0)::float8 AS open_interest_usd,
               coalesce(sum(m.volume_24h_usd), 0)::float8 AS volume_24h_usd,
               max(m.observed_at) AS updated_at
        FROM venues v
        JOIN market_latest m ON m.venue_id = v.id AND m.observed_at > now() - ${FRESH_INTERVAL}::interval
        GROUP BY v.id, v.name, v.type
        ORDER BY open_interest_usd DESC`;
      return [...rows];
    },

    async heatmap({ limit, offset, minVenues, symbol, venueIds, timestamps }) {
      const base = symbol ?? null;
      const venues = venueIds?.join(",") ?? null;
      // Rank assets by depth first, then fetch every cell for just that page of assets. The order
      // is total (depth, then base, then venue) because LIMIT/OFFSET over a partial order silently
      // drops and repeats rows between pages -- the same trap as the settled_at tie below.
      const sql = connect();
      const rows = await sql<HeatmapCell[]>`
        WITH ranked AS (
          SELECT asset_class, base, sum(open_interest_usd) AS asset_oi_usd
          FROM market_latest
          WHERE observed_at > now() - ${FRESH_INTERVAL}::interval
            AND (${base}::text IS NULL OR base = ${base})
            AND (${venues}::text IS NULL OR venue_id = ANY(string_to_array(${venues}, ',')))
          GROUP BY asset_class, base
          HAVING count(DISTINCT venue_id) >= ${minVenues}
          ORDER BY sum(open_interest_usd) DESC NULLS LAST, base, asset_class
          LIMIT ${limit} OFFSET ${offset}
        )
        SELECT m.base, m.asset_class, m.venue_id, m.venue_symbol, m.apr,
               s.apr_7d, s.apr_30d, s.apr_60d,
               m.open_interest_usd, r.asset_oi_usd
               ${timestamps ? sql`, m.observed_at` : sql``}
        FROM ranked r
        JOIN market_latest m ON m.asset_class = r.asset_class AND m.base = r.base
        LEFT JOIN market_funding_stats s
          ON s.venue_id = m.venue_id AND s.venue_symbol = m.venue_symbol
        WHERE m.observed_at > now() - ${FRESH_INTERVAL}::interval
          AND (${venues}::text IS NULL OR m.venue_id = ANY(string_to_array(${venues}, ',')))
        ORDER BY r.asset_oi_usd DESC NULLS LAST, m.base, m.asset_class, m.venue_id`;
      return [...rows];
    },

    async arbitrage(options, pairing) {
      const { minGapBps, minDepthUsd, limit, offset } = options;
      const venues = rankedVenues(options.venueIds);
      const tradfi = options.assetClass == null ? null : options.assetClass === "tradfi";
      const minOi = options.minOpenInterestUsd ?? 0;
      const minVol = options.minVolume24hUsd ?? 0;
      const interval = options.intervalHours ?? null;
      const maxGap = options.maxGapBps ?? null;
      // An FX market quoted the other way round joins its pair inverted when the page asks
      // (migration 041's market_latest_pairable); otherwise this reads market_latest, as before 041.
      // The shape mirrors screener_pairs deliberately -- median mark, deviation guard, best-per-
      // venue, then pair across two different venues -- because a price view that skipped the
      // guard would reprint the mismatched-instrument gaps migration 005 already fixed for funding.
      // It is inlined rather than a SQL function only because it reads different columns.
      const sql = connect();
      const run = (crossFx: boolean) => {
        const markets = crossFx ? sql`market_latest_pairable(true)` : sql`market_latest`;
        return sql<ArbitrageRow[]>`
        WITH candidates AS (
          SELECT venue_id, venue_symbol, asset_class, base, observed_at, quotes_at,
                 best_bid, best_ask, best_bid_size_usd, best_ask_size_usd, volume_24h_usd,
                 -- The row now carries two ages (migration 022) and each column is gated by the one
                 -- that describes it. A quote is admitted on quotes_at; the MARK it is guarded
                 -- against is a funding-path value, so a row whose poll has died contributes no
                 -- mark rather than an hours-old one. Null marks already agree by default -- the
                 -- guard's own escape, since a missing mark is not evidence of a mismatch -- so a
                 -- venue that is streaming while its poll is dead keeps quoting and stops gating,
                 -- which is exactly the pair of behaviours this split exists to separate.
                 CASE WHEN observed_at > now() - ${FRESH_INTERVAL}::interval THEN mark_price END AS mark_price,
                 ${crossFx ? sql`inverted` : sql`false AS inverted`}
          FROM ${markets}
          WHERE quotes_at > now() - ${FRESH_INTERVAL}::interval
            AND best_bid > 0 AND best_ask > 0
            -- The reader's leg filters. Each is a no-op at its default, so the unfiltered page reads
            -- exactly as before; an unknown open interest or volume fails a floor, never passes it.
            AND (${venues}::text IS NULL OR venue_id = ANY(string_to_array(${venues}::text, ',')))
            AND (${tradfi}::boolean IS NULL OR (asset_class <> 'crypto') = ${tradfi}::boolean)
            AND (${minOi}::float8 <= 0 OR open_interest_usd >= ${minOi}::float8)
            AND (${minVol}::float8 <= 0 OR volume_24h_usd >= ${minVol}::float8)
            AND (${interval}::float8 IS NULL OR interval_hours = ${interval}::float8)
        ),
        -- The anchor is the asset's deepest market by open interest, read from every fresh market
        -- rather than from the filtered candidates, so a reader's filters cannot move the
        -- reference. No backticks in this string: it is a JS template literal and one would end it.
        -- The median
        -- this replaced named the biggest CLUSTER as correct, which is not the same thing: on live
        -- data it drops Hyperliquid's $11.15M PURR leg in favour of three thin venues (migration 016).
        anchors AS (
          SELECT DISTINCT ON (asset_class, base) asset_class, base, mark_price AS anchor_mark
          FROM ${markets}
          WHERE observed_at > now() - ${FRESH_INTERVAL}::interval AND mark_price > 0
          ORDER BY asset_class, base, open_interest_usd DESC NULLS LAST, venue_id, venue_symbol
        ),
        legs AS (
          SELECT c.* FROM candidates c
          LEFT JOIN anchors a ON a.asset_class = c.asset_class AND a.base = c.base
          -- A band, so the test is symmetric in the ratio: which market holds the most open interest
          -- is an accident, and it must not decide whether two prices are judged to agree.
          WHERE a.anchor_mark IS NULL
             OR c.mark_price IS NULL
             OR c.mark_price BETWEEN a.anchor_mark / (1 + ${MARK_DEVIATION}::float8)
                                 AND a.anchor_mark * (1 + ${MARK_DEVIATION}::float8)
        ),
        counts AS (
          SELECT asset_class, base, count(DISTINCT venue_id)::integer AS n
          FROM legs GROUP BY asset_class, base HAVING count(DISTINCT venue_id) >= 2
        ),
        cheapest AS (
          SELECT DISTINCT ON (asset_class, base, venue_id) * FROM legs
          ORDER BY asset_class, base, venue_id, best_ask ASC
        ),
        richest AS (
          SELECT DISTINCT ON (asset_class, base, venue_id) * FROM legs
          ORDER BY asset_class, base, venue_id, best_bid DESC
        ),
        paired AS (
          SELECT DISTINCT ON (a.asset_class, a.base)
            a.base AS asset,
            a.asset_class,
            c.n AS venue_count,
            (b.best_bid - a.best_ask) / a.best_ask * 10000 AS gap_bps,
            a.venue_id AS buy_venue_id, a.venue_symbol AS buy_symbol,
            a.best_ask AS buy_price, a.best_ask_size_usd AS buy_depth_usd,
            b.venue_id AS sell_venue_id, b.venue_symbol AS sell_symbol,
            b.best_bid AS sell_price, b.best_bid_size_usd AS sell_depth_usd,
            -- NOT least(): it SKIPS nulls, so a row with one unknown side would report the known
            -- side as the size the gap is good for. The same trap migration 010 documents for
            -- pair_stability, and the same CASE is the fix.
            CASE
              WHEN a.best_ask_size_usd IS NULL OR b.best_bid_size_usd IS NULL THEN NULL
              ELSE least(a.best_ask_size_usd, b.best_bid_size_usd)
            END AS thinner_depth_usd,
            least(a.observed_at, b.observed_at) AS oldest_observed_at,
            -- The age of the PRICES in this row, which is not the age of the row. Both are carried
            -- because after migration 022 they genuinely differ: a streamed leg quotes every few
            -- milliseconds while its funding row is refreshed once a minute, and a leg whose poll
            -- has died can still be quoting. The page reads this one, because these are the numbers
            -- it prints.
            least(a.quotes_at, b.quotes_at) AS oldest_quoted_at,
            a.quotes_at AS buy_quoted_at, b.quotes_at AS sell_quoted_at,
            a.volume_24h_usd AS buy_volume_24h_usd, b.volume_24h_usd AS sell_volume_24h_usd,
            a.inverted AS buy_inverted,
            b.inverted AS sell_inverted
          FROM cheapest a
          JOIN counts c ON c.asset_class = a.asset_class AND c.base = a.base
          JOIN richest b ON b.asset_class = a.asset_class AND b.base = a.base AND b.venue_id <> a.venue_id
          ORDER BY a.asset_class, a.base, (b.best_bid - a.best_ask) / a.best_ask DESC
        )
        SELECT * FROM paired
        WHERE gap_bps >= ${minGapBps}::float8
          -- An unknown depth fails a depth floor rather than passing it: null >= x is null, which
          -- is not true. A reader who asked for $25k of resting size must not be shown a quote
          -- whose size we could not determine.
          AND (${minDepthUsd}::float8 <= 0 OR thinner_depth_usd >= ${minDepthUsd}::float8)
          AND (${maxGap}::float8 IS NULL OR gap_bps < ${maxGap}::float8)
        -- Total order: LIMIT/OFFSET over a partial one drops and repeats rows between pages.
        ORDER BY gap_bps DESC, asset, asset_class
        LIMIT ${limit} OFFSET ${offset}`;
      };
      return [...(await withoutCrossFx(pairing?.crossFx ?? false, run))];
    },

    async priceQuotes(base, assetClass) {
      // The same anchor the list query gates on, but here the deviation is reported instead of
      // applied: a venue that fails the gate still appears, flagged, because "why is this exchange
      // missing" is exactly the question a detail page exists to answer. The gate makes one call
      // and this page shows its working.
      const rows = await connect()<PriceQuote[]>`
        WITH chosen AS (${chosenClass(connect(), base, assetClass)}),
        candidates AS (
          SELECT venue_id, venue_symbol, asset_class, observed_at, quotes_at,
                 best_bid, best_ask, best_bid_size_usd, best_ask_size_usd, volume_24h_usd,
                 -- Same split as arbitrage(): the quote is admitted on quotes_at, and a mark whose
                 -- funding poll has gone stale is withheld from the gate rather than used. Here the
                 -- withheld mark is also VISIBLE as a null in the output, which is the point of a
                 -- detail page -- "why is this exchange flagged" is answerable when the reason is
                 -- on the row.
                 CASE WHEN observed_at > now() - ${FRESH_INTERVAL}::interval THEN mark_price END AS mark_price
          FROM market_latest
          WHERE base = ${base}
            AND asset_class = (SELECT asset_class FROM chosen)
            AND quotes_at > now() - ${FRESH_INTERVAL}::interval
            AND best_bid > 0 AND best_ask > 0
        ),
        -- Read from every fresh market for this asset, not only from the ones publishing a book:
        -- the deepest market is the reference whether or not it happens to quote top of book.
        anchor AS (
          SELECT mark_price AS anchor_mark
          FROM market_latest
          WHERE base = ${base}
            AND asset_class = (SELECT asset_class FROM chosen)
            AND observed_at > now() - ${FRESH_INTERVAL}::interval
            AND mark_price > 0
          ORDER BY open_interest_usd DESC NULLS LAST, venue_id, venue_symbol
          LIMIT 1
        )
        SELECT c.venue_id, c.venue_symbol, c.asset_class, c.best_bid, c.best_ask,
               c.best_bid_size_usd, c.best_ask_size_usd, c.mark_price, c.observed_at, c.quotes_at,
               c.volume_24h_usd,
               a.anchor_mark,
               -- Unknown marks agree by default, matching the gate's own null escapes: a missing
               -- mark is not evidence of a mismatch, and excluding it would punish a venue for a
               -- field it simply does not publish.
               CASE
                 WHEN a.anchor_mark IS NULL OR c.mark_price IS NULL THEN true
                 ELSE c.mark_price BETWEEN a.anchor_mark / (1 + ${MARK_DEVIATION}::float8)
                                       AND a.anchor_mark * (1 + ${MARK_DEVIATION}::float8)
               END AS mark_agrees
        -- LEFT JOIN, never CROSS JOIN: an asset with no anchor row would otherwise return no
        -- quotes at all rather than returning them all unflagged.
        FROM candidates c LEFT JOIN anchor a ON true
        -- Cheapest to buy first, which is the order the page reads in.
        ORDER BY c.best_ask, c.venue_id`;
      if (!rows.some((row) => row.venue_id === "bitfinex")) return [...rows];
      const quotes = await Promise.all(rows.map((row) => bitfinexBookQuote(row)));
      return quotes.sort((a, b) => a.best_ask - b.best_ask || a.venue_id.localeCompare(b.venue_id));
    },

    async priceHistory(markets, days) {
      const [a, b] = markets;
      if (!a) return [];
      const other = b ?? a;
      // Two primary-key range reads (venue_id, venue_symbol, hour): 26 ms for 90 days of two markets
      // on production, 2026-10-17. HTX and BitMart publish no mark in bulk, so their index stands in,
      // as screener_pairs does (migration 020).
      const rows = await connect()<PriceHourRow[]>`
        SELECT venue_id, venue_symbol, hour, samples,
               CASE WHEN mark_samples > 0 THEN mark_avg ELSE index_avg END AS price
        FROM market_price_hourly
        WHERE ((venue_id = ${a.venue_id} AND venue_symbol = ${a.venue_symbol})
            OR (venue_id = ${other.venue_id} AND venue_symbol = ${other.venue_symbol}))
          AND hour >= date_trunc('hour', now()) - ${days}::int * interval '1 day'
        ORDER BY hour, venue_id, venue_symbol`;
      return [...rows];
    },

    async identityChecks() {
      // A plain read of verdicts the collector already reached. The judging needs six hours of
      // minute bars and a correlation per market, which is not something a 10ms request budget can
      // do -- so it is precomputed hourly, exactly as the verified backtests are. Tens of rows.
      const rows = await connect()<IdentityCheckRow[]>`
        SELECT base, asset_class, venue_id, venue_symbol, anchor_venue_id, anchor_venue_symbol,
               verdict, price_ratio, scale_exponent, return_corr, ratio_sd,
               shared_minutes, member_moves, anchor_moves, member_oi_usd, anchor_oi_usd, checked_at
        FROM market_identity_checks
        ORDER BY base, asset_class, venue_id, venue_symbol`;
      return [...rows];
    },

    async venueStatus() {
      // Driven from `venues` rather than from the runs, so a venue that stopped running entirely
      // still appears -- silence is the failure most worth seeing, and an inner join would hide it.
      //
      // The 24h window is bounded by the retention policy anyway (30 days), and
      // collector_runs_venue (venue_id, started_at DESC) serves both the DISTINCT ON and the counts.
      const rows = await connect()<VenueStatus[]>`
        WITH recent AS (
          SELECT venue_id, started_at, duration_ms, markets, requests, error,
                 row_number() OVER (PARTITION BY venue_id ORDER BY started_at DESC) AS rn,
                 count(*) OVER (PARTITION BY venue_id) AS runs_24h,
                 count(*) FILTER (WHERE error IS NOT NULL)
                   OVER (PARTITION BY venue_id) AS failures_24h,
                 max(started_at) FILTER (WHERE error IS NULL)
                   OVER (PARTITION BY venue_id) AS last_success_at
          FROM collector_runs
          WHERE started_at > now() - interval '24 hours'
        ),
        -- Bounded at 30 days to match the retention policy, so "never" is a statement about the
        -- whole history we keep rather than an unbounded scan that means the same thing.
        ever AS (
          SELECT venue_id, max(started_at) AS last_run_ever
          FROM collector_runs
          WHERE started_at > now() - interval '30 days'
          GROUP BY venue_id
        ),
        live AS (
          SELECT venue_id, count(*)::int AS live_markets, max(observed_at) AS freshest
          FROM market_latest
          WHERE observed_at > now() - ${FRESH_INTERVAL}::interval
          GROUP BY venue_id
        )
        SELECT v.id AS venue_id, v.name, v.type,
               r.started_at AS last_run_at,
               e.last_run_ever,
               r.last_success_at,
               r.duration_ms,
               r.requests,
               r.markets AS last_run_markets,
               r.error AS last_error,
               coalesce(r.runs_24h, 0)::int AS runs_24h,
               coalesce(r.failures_24h, 0)::int AS failures_24h,
               coalesce(l.live_markets, 0)::int AS live_markets,
               l.freshest
        FROM venues v
        LEFT JOIN recent r ON r.venue_id = v.id AND r.rn = 1
        LEFT JOIN ever e ON e.venue_id = v.id
        LEFT JOIN live l ON l.venue_id = v.id
        ORDER BY v.name`;
      return [...rows];
    },

    async leverageTiers(markets) {
      if (markets.length === 0) return [];
      const sql = connect();
      // Row-value tuples for the same reason as dailyFunding() below: a text[] parameter is not
      // usable with fetch_types: false, and string_to_array splits symbols containing a comma.
      const keys = markets
        .map((market) => sql`(${market.venue_id}, ${market.venue_symbol})`)
        .reduce((all, one) => sql`${all}, ${one}`);
      const rows = await sql<LeverageTierRow[]>`
        SELECT venue_id, venue_symbol, tier, lower_notional_usd, upper_notional_usd, imr, mmr, max_leverage
        FROM market_leverage_tiers
        WHERE (venue_id, venue_symbol) IN (${keys})
        ORDER BY venue_id, venue_symbol, tier`;
      return [...rows];
    },

    async dailyFunding(markets, fromDay) {
      if (markets.length === 0) return [];
      const sql = connect();
      // One bound (venue_id, venue_symbol) tuple per market. Array parameters are not an option
      // here: Hyperdrive needs fetch_types: false, and with type introspection off postgres.js
      // sends a text[] as the bare string "a,b", which Postgres rejects as a malformed array
      // literal. string_to_array would work but splits any symbol that contains a comma.
      const keys = markets
        .map((market) => sql`(${market.venue_id}, ${market.venue_symbol})`)
        .reduce((all, one) => sql`${all}, ${one}`);
      // The primary key leads with the market, so this is an index range per market: at most 60
      // rows each, where the replay it replaces read every settlement in the window.
      const rows = await sql<DailyFundingRow[]>`
        SELECT d.venue_id, d.venue_symbol, d.day::text AS day, d.rate_sum, d.basis_hours_sum,
               d.settlements
        FROM market_funding_daily d
        WHERE (d.venue_id, d.venue_symbol) IN (${keys})
          AND d.day >= ${fromDay}::date
        -- Two markets share every day, so the market breaks the tie and the order is reproducible.
        ORDER BY d.day, d.venue_id, d.venue_symbol`;
      return [...rows];
    },

    async hourlyFunding(markets, fromMs) {
      if (markets.length === 0) return [];
      const sql = connect();
      // Row-value tuples, for the reason dailyFunding() gives.
      const keys = markets
        .map((market) => sql`(${market.venue_id}, ${market.venue_symbol})`)
        .reduce((all, one) => sql`${all}, ${one}`);
      // One asset's markets through the primary key: at most 8 days of hours each.
      const rows = await sql<HourlyFundingRow[]>`
        SELECT h.venue_id, h.venue_symbol, (extract(epoch FROM h.hour) * 1000)::float8 AS hour_ms,
               h.rate_sum, h.basis_hours_sum, h.settlements
        FROM market_funding_hourly h
        WHERE (h.venue_id, h.venue_symbol) IN (${keys})
          AND h.hour >= ${new Date(fromMs)}
        ORDER BY h.hour, h.venue_id, h.venue_symbol`;
      return [...rows];
    },

    async liquidationMap({ windowHours, bucketHours, assets, until, venues }) {
      const sql = connect();
      const windowInterval = `${windowHours} hours`;
      const inWindow = liquidationWindow(sql, windowInterval, until);
      const bucketSeconds = bucketHours * 3600;

      // ONE SCAN, FOUR ANSWERS. The map needs the cells, the busiest assets, the per-venue totals and
      // the per-column totals. They used to be four queries over the same window, each reading every
      // liquidation in it (550k rows at 7 days) and joining each row to market_latest: four full
      // scans per page view, which is what made the page slow under any traffic. Now the window is
      // read once, collapsed to one row per market and time bucket BEFORE the join to market_latest
      // (a few thousand rows to name, not half a million), and the four answers are cut from that.
      // They come back in one result tagged by `kind` and are split below, so a total is still a sum
      // of the very rows shown above it, now by construction rather than by two queries agreeing.
      // A fifth, `every` (2026-10-27), is every asset in the window for the per-asset tabs' picker.
      //
      // The asset a liquidation belongs to comes from market_latest, not from the venue symbol:
      // ETH_USDT on gate and ETH-USDT-SWAP on okx are one asset and must share a row, which is the
      // whole point of putting the two venues side by side. A market the funding path has never
      // recorded is kept rather than dropped -- a forced close is a fact whether or not we know what
      // to call it -- under its symbol with the quote stripped. Seen 2026-09-23: bybit's delisted
      // ICXUSDT has no market_latest row and showed as an asset called "ICXUSDT" beside ICX.
      const rows = await sql<LiquidationMapRow[]>`
        WITH raw AS (
          SELECT venue_id, venue_symbol,
                 -- Aligned to wall-clock epoch, not to "now", so the columns are the same boundaries
                 -- on every refresh. Buckets keyed off the request time would shift by seconds each
                 -- poll and the live swap would rewrite every cell for nothing.
                 to_timestamp(floor(extract(epoch FROM liquidated_at) / ${bucketSeconds})
                              * ${bucketSeconds}) AS bucket_start,
                 sum(notional_usd) AS notional_usd,
                 count(*) AS events,
                 sum(notional_usd) FILTER (WHERE side = 'long') AS long_usd,
                 sum(notional_usd) FILTER (WHERE side = 'short') AS short_usd,
                 max(liquidated_at) AS last_at
          FROM liquidations
          WHERE ${inWindow}
            ${venues?.length ? sql`AND venue_id IN ${sql(venues)}` : sql``}
            AND notional_usd IS NOT NULL
          GROUP BY 1, 2, 3
        ),
        named AS (
          SELECT r.venue_id, r.bucket_start, r.notional_usd, r.events, r.long_usd, r.short_usd,
                 r.last_at,
                 coalesce(m.base,
                          nullif(regexp_replace(upper(r.venue_symbol), ${QUOTE_SUFFIX}::text, ''), ''),
                          r.venue_symbol) AS asset,
                 coalesce(m.asset_class, 'crypto') AS asset_class
          FROM raw r
          LEFT JOIN market_latest m
            ON m.venue_id = r.venue_id AND m.venue_symbol = r.venue_symbol
        ),
        -- The finest grain the page draws. Two markets of one asset on one venue (a USDT perp and a
        -- USDC one) merge here, which is what the cell, the asset and the totals all want.
        cell AS (
          SELECT venue_id, asset, asset_class, bucket_start,
                 sum(notional_usd) AS notional_usd,
                 sum(events) AS events,
                 sum(long_usd) AS long_usd,
                 sum(short_usd) AS short_usd,
                 max(last_at) AS last_at
          FROM named
          GROUP BY 1, 2, 3, 4
        ),
        ranked AS (
          SELECT asset, asset_class, sum(notional_usd) AS notional_usd
          FROM cell GROUP BY 1, 2
          -- Total order: asset and class break the tie, so two assets with identical notional cannot
          -- swap places between the rows and the cells and leave a row with no cells.
          ORDER BY 3 DESC NULLS LAST, asset, asset_class
          LIMIT ${assets}
        )
        SELECT * FROM (
          SELECT 'cell' AS kind, c.venue_id, c.asset, c.asset_class, c.bucket_start,
                 c.notional_usd::float8 AS notional_usd, c.events::int AS events,
                 coalesce(c.long_usd, 0)::float8 AS long_usd,
                 coalesce(c.short_usd, 0)::float8 AS short_usd,
                 NULL::int AS markets, NULL::timestamptz AS last_at
          FROM cell c
          JOIN ranked r ON r.asset = c.asset AND r.asset_class = c.asset_class
          UNION ALL
          SELECT 'asset', NULL, asset, asset_class, NULL, notional_usd::float8,
                 NULL, NULL, NULL, NULL, NULL
          FROM ranked
          UNION ALL
          SELECT 'venue', venue_id, NULL, NULL, NULL, sum(notional_usd)::float8, sum(events)::int,
                 coalesce(sum(long_usd), 0)::float8, coalesce(sum(short_usd), 0)::float8,
                 count(DISTINCT asset)::int, max(last_at)
          FROM cell GROUP BY venue_id
          UNION ALL
          SELECT 'column', venue_id, NULL, NULL, bucket_start, sum(notional_usd)::float8,
                 sum(events)::int, coalesce(sum(long_usd), 0)::float8,
                 coalesce(sum(short_usd), 0)::float8, NULL, NULL
          FROM cell GROUP BY venue_id, bucket_start
          UNION ALL
          SELECT 'every', NULL, asset, asset_class, NULL, sum(notional_usd)::float8,
                 sum(events)::int, coalesce(sum(long_usd), 0)::float8,
                 coalesce(sum(short_usd), 0)::float8, count(DISTINCT venue_id)::int, NULL
          FROM cell GROUP BY asset, asset_class
        ) u
        ORDER BY kind,
                 CASE WHEN kind IN ('asset', 'venue', 'every') THEN notional_usd END DESC NULLS LAST,
                 venue_id, asset, asset_class, bucket_start`;

      const map: LiquidationMap = {
        cells: [],
        columnTotals: [],
        totals: [],
        assets: [],
        every: [],
      };
      for (const row of rows) {
        // venue_id and bucket_start are null only on the kinds that do not carry them.
        if (row.kind === "cell") {
          map.cells.push({
            venue_id: row.venue_id as string,
            asset: row.asset as string,
            asset_class: row.asset_class as AssetClass,
            bucket_start: row.bucket_start as Date,
            notional_usd: row.notional_usd,
            events: row.events as number,
            long_usd: row.long_usd as number,
            short_usd: row.short_usd as number,
          });
        } else if (row.kind === "column") {
          map.columnTotals.push({
            venue_id: row.venue_id as string,
            bucket_start: row.bucket_start as Date,
            notional_usd: row.notional_usd,
            events: row.events as number,
            long_usd: row.long_usd as number,
            short_usd: row.short_usd as number,
          });
        } else if (row.kind === "venue") {
          map.totals.push({
            venue_id: row.venue_id as string,
            notional_usd: row.notional_usd,
            events: row.events as number,
            long_usd: row.long_usd as number,
            short_usd: row.short_usd as number,
            markets: row.markets as number,
            last_at: row.last_at,
          });
        } else if (row.kind === "every") {
          map.every.push({
            asset: row.asset as string,
            asset_class: row.asset_class as AssetClass,
            notional_usd: row.notional_usd,
            events: row.events as number,
            long_usd: row.long_usd as number,
            short_usd: row.short_usd as number,
            venues: row.markets as number,
          });
        } else {
          map.assets.push({
            asset: row.asset as string,
            asset_class: row.asset_class as AssetClass,
            notional_usd: row.notional_usd,
          });
        }
      }
      return map;
    },

    async liquidationAsset({
      venues,
      base,
      assetClass,
      windowHours,
      bucketHours,
      bandPct,
      bandChoices,
      reach,
      sideMinutes,
      pendingWide = false,
    }) {
      const sql = connect();
      const windowInterval = `${windowHours} hours`;
      const bucketSeconds = bucketHours * 3600;

      // The anchor: the asset's deepest live market by open interest, the same reference the
      // arbitrage guard and the identity checks measure against. Both venue panels are banded off
      // this one price, so a row means the same dollars on the left and on the right.
      const [anchor] = await sql<
        { asset_class: AssetClass; mark: number | null; reach_pct: number | null }[]
      >`
        WITH chosen AS (${chosenClass(sql, base, assetClass)}),
        anchor AS (
          SELECT mark_price::float8 AS mark FROM market_latest
          WHERE base = ${base}
            AND asset_class = (SELECT asset_class FROM chosen)
            AND observed_at > now() - ${FRESH_INTERVAL}::interval
            AND mark_price > 0
          ORDER BY open_interest_usd DESC NULLS LAST, venue_id, venue_symbol
          LIMIT 1
        )
        SELECT (SELECT asset_class FROM chosen) AS asset_class,
               (SELECT mark FROM anchor) AS mark,
               -- How far out the bulk of this asset's closes actually landed, as a percentage of the
               -- mark. The 90th percentile rather than the maximum: one liquidation 13% away would
               -- otherwise set the width for a day that happened inside 2%, which is the failure
               -- this replaces. Used only when the reader has not picked a width.
               (SELECT (percentile_cont(0.9) WITHIN GROUP (
                          ORDER BY abs(l.fill_price / (SELECT mark FROM anchor) - 1)
                        ) * 100)::float8
                FROM liquidations l
                JOIN market_latest m2
                  ON m2.venue_id = l.venue_id AND m2.venue_symbol = l.venue_symbol
                WHERE l.liquidated_at > now() - ${windowInterval}::interval
                  ${venues?.length ? sql`AND l.venue_id IN ${sql(venues)}` : sql``}
                  AND l.fill_price > 0
                  AND m2.base = ${base}
                  AND m2.asset_class = (SELECT asset_class FROM chosen)
                  AND (SELECT mark FROM anchor) > 0) AS reach_pct`;

      const resolvedClass = anchor?.asset_class ?? null;
      const mark = anchor?.mark ?? null;

      // Fit the band so the rows either side of the mark hold the bulk of the closes, and the tails
      // hold the rest. The narrowest width whose full reach covers the 90th percentile wins; if none
      // does, the widest, and the tails absorb what is left.
      const fitted =
        bandPct === null
          ? (bandChoices.find((choice) => choice * reach >= (anchor?.reach_pct ?? 0)) ??
            bandChoices[bandChoices.length - 1])
          : bandPct;
      const band = fitted ?? 1;

      if (resolvedClass === null || mark === null || !(mark > 0)) {
        // No live market, or none publishing a mark: there is no price to band against, and a grid
        // banded off a guess would put every liquidation in a row that means nothing.
        return {
          asset_class: resolvedClass,
          mark,
          band_pct: band,
          band_fitted: bandPct === null,
          pending: null,
          cells: [],
          totals: [],
          sides: [],
        };
      }

      const closes = sql`
        SELECT l.venue_id, l.venue_symbol, l.side, l.notional_usd, l.fill_price, l.liquidated_at
        FROM liquidations l
        JOIN market_latest m ON m.venue_id = l.venue_id AND m.venue_symbol = l.venue_symbol
        WHERE l.liquidated_at > now() - ${windowInterval}::interval
          ${venues?.length ? sql`AND l.venue_id IN ${sql(venues)}` : sql``}
          AND l.notional_usd IS NOT NULL
          AND l.fill_price > 0
          AND m.base = ${base}
          AND m.asset_class = ${resolvedClass}`;

      const sideSeconds = sideMinutes * 60;
      const [rows, [pendingRow]] = await Promise.all([
        // Materialize the asset's closes once, then cut the grid, venue totals and time series from
        // that shared set. These used to be three statements, each scanning the same close window
        // on the one Hyperdrive connection and making the page wait for three database round trips.
        sql<LiquidationAssetReadRow[]>`
          WITH closes AS MATERIALIZED (${closes}),
          cells AS (
            SELECT venue_id,
                   greatest(${-reach}, least(${reach},
                     floor((fill_price / ${mark}::float8 - 1) * 100 / ${band}::float8)
                   ))::int AS band,
                   to_timestamp(floor(extract(epoch FROM liquidated_at) / ${bucketSeconds})
                                * ${bucketSeconds}) AS bucket_start,
                   sum(notional_usd)::float8 AS notional_usd,
                   count(*)::int AS events,
                   coalesce(sum(notional_usd) FILTER (WHERE side = 'long'), 0)::float8 AS long_usd,
                   coalesce(sum(notional_usd) FILTER (WHERE side = 'short'), 0)::float8 AS short_usd
            FROM closes
            GROUP BY 1, 2, 3
          ),
          totals AS (
            SELECT venue_id,
                   sum(notional_usd)::float8 AS notional_usd,
                   count(*)::int AS events,
                   coalesce(sum(notional_usd) FILTER (WHERE side = 'long'), 0)::float8 AS long_usd,
                   coalesce(sum(notional_usd) FILTER (WHERE side = 'short'), 0)::float8 AS short_usd,
                   count(DISTINCT venue_symbol)::int AS markets,
                   max(liquidated_at) AS last_at
            FROM closes GROUP BY 1
          ),
          sides AS (
            SELECT to_timestamp(floor(extract(epoch FROM liquidated_at) / ${sideSeconds})
                                * ${sideSeconds}) AS bucket_start,
                   coalesce(sum(notional_usd) FILTER (WHERE side = 'long'), 0)::float8 AS long_usd,
                   coalesce(sum(notional_usd) FILTER (WHERE side = 'short'), 0)::float8 AS short_usd,
                   count(*)::int AS events
            FROM closes GROUP BY 1
          )
          SELECT * FROM (
            SELECT 'cell'::text AS kind, venue_id, band, bucket_start, notional_usd, events,
                   long_usd, short_usd, NULL::int AS markets, NULL::timestamptz AS last_at FROM cells
            UNION ALL
            SELECT 'total', venue_id, NULL::int, NULL::timestamptz, notional_usd, events,
                   long_usd, short_usd, markets, last_at FROM totals
            UNION ALL
            SELECT 'side', NULL::text, NULL::int, bucket_start, NULL::float8, events,
                   long_usd, short_usd, NULL::int, NULL::timestamptz FROM sides
          ) result
          ORDER BY kind,
                   CASE WHEN kind = 'total' THEN notional_usd END DESC NULLS LAST,
                   venue_id NULLS LAST, band DESC NULLS LAST, bucket_start NULLS LAST`,

        // Prepared by the collector every five minutes, one row per asset. A row older than three
        // cycles is the collector having stopped, and a stale model drawn as current is worse than
        // none, so it is refused here rather than by the page.
        // As text, not float8[]: with fetch_types off (Hyperdrive) postgres.js does not parse arrays,
        // and the raw "{...}" string failed the page's row-count check without a word on 2026-10-07.
        sql<{ long_usd: string; short_usd: string }[]>`
          SELECT ${
            pendingWide
              ? sql`array_to_string(long_wide_usd, ',') AS long_usd,
                    array_to_string(short_wide_usd, ',') AS short_usd`
              : sql`array_to_string(long_usd, ',') AS long_usd,
                    array_to_string(short_usd, ',') AS short_usd`
          }
          FROM liquidation_pending
          WHERE asset_class = ${resolvedClass} AND base = ${base}
            AND computed_at > now() - interval '15 minutes'`
          // The strip is an extra, so a failed read must not take the whole page down with it. But
          // it is logged, not swallowed: on 2026-10-07 the web role had no grant on this table
          // (deploy/hklab/web-role.sql) and a silent catch made that look like an empty model.
          .catch((error: unknown) => {
            console.error("liquidation_pending read failed", error);
            return [];
          }),
      ]);

      const cells: LiquidationAssetCell[] = [];
      const totals: LiquidationTotals[] = [];
      const sides: LiquidationSidePoint[] = [];
      for (const row of rows) {
        if (row.kind === "cell") {
          cells.push({
            venue_id: row.venue_id as string,
            band: row.band as number,
            bucket_start: row.bucket_start as Date,
            notional_usd: row.notional_usd as number,
            events: row.events,
            long_usd: row.long_usd,
            short_usd: row.short_usd,
          });
        } else if (row.kind === "total") {
          totals.push({
            venue_id: row.venue_id as string,
            notional_usd: row.notional_usd as number,
            events: row.events,
            long_usd: row.long_usd,
            short_usd: row.short_usd,
            markets: row.markets as number,
            last_at: row.last_at,
          });
        } else {
          sides.push({
            bucket_start: row.bucket_start as Date,
            long_usd: row.long_usd,
            short_usd: row.short_usd,
            events: row.events,
          });
        }
      }

      return {
        asset_class: resolvedClass,
        mark,
        band_pct: band,
        band_fitted: bandPct === null,
        pending: pendingRow ? parsePending(pendingRow.long_usd, pendingRow.short_usd) : null,
        cells,
        totals,
        sides,
      };
    },

    async liquidationHistory({ base, assetClass, days }) {
      const sql = connect();
      const span = `${days} days`;
      // The asset's markets, its closes by UTC day, and the open interest on the venues those closes
      // came from: a venue with no liquidation feed holds positions this history never sees close, so
      // its open interest would only shrink the share. Hourly OI (market_price_hourly) summed across
      // markets, averaged over the day's hours.
      const rows = await sql<LiquidationDay[]>`
        WITH chosen AS (${chosenClass(sql, base, assetClass)}),
        mk AS (
          SELECT venue_id, venue_symbol FROM market_latest
          WHERE base = ${base} AND asset_class = (SELECT asset_class FROM chosen)
        ),
        closes AS (
          SELECT l.venue_id, l.liquidated_at, l.side, l.notional_usd
          FROM mk
          JOIN liquidations l ON l.venue_id = mk.venue_id AND l.venue_symbol = mk.venue_symbol
          WHERE l.liquidated_at > now() - ${span}::interval AND l.notional_usd IS NOT NULL
        ),
        daily AS (
          SELECT date_trunc('day', liquidated_at, 'UTC') AS day,
                 coalesce(sum(notional_usd) FILTER (WHERE side = 'long'), 0) AS long_usd,
                 coalesce(sum(notional_usd) FILTER (WHERE side = 'short'), 0) AS short_usd,
                 count(*) AS events,
                 count(DISTINCT venue_id) AS venues
          FROM closes GROUP BY 1
        ),
        fed AS (SELECT DISTINCT venue_id FROM closes),
        oi AS (
          SELECT date_trunc('day', h.hour, 'UTC') AS day,
                 sum(h.oi_avg) / nullif(count(DISTINCT h.hour), 0) AS oi_usd
          FROM mk
          JOIN market_price_hourly h ON h.venue_id = mk.venue_id AND h.venue_symbol = mk.venue_symbol
          WHERE h.hour > now() - ${span}::interval
            AND h.oi_avg > 0
            AND mk.venue_id IN (SELECT venue_id FROM fed)
          GROUP BY 1
        )
        SELECT d.day, d.long_usd::float8 AS long_usd, d.short_usd::float8 AS short_usd,
               d.events::int AS events, d.venues::int AS venues, o.oi_usd::float8 AS oi_usd
        FROM daily d LEFT JOIN oi o USING (day)
        ORDER BY d.day`;
      return [...rows];
    },

    async liquidationReplay({ base, assetClass, fromMs, toMs }) {
      const sql = connect();
      const rows = await sql<LiquidationSidePoint[]>`
        WITH markets AS (
          SELECT venue_id, venue_symbol
          FROM market_latest
          WHERE base = ${base} AND asset_class = ${assetClass}
        )
        SELECT date_bin(INTERVAL '5 minutes', l.liquidated_at, TIMESTAMPTZ '1970-01-01') AS bucket_start,
               coalesce(sum(l.notional_usd) FILTER (WHERE l.side = 'long'), 0)::float8 AS long_usd,
               coalesce(sum(l.notional_usd) FILTER (WHERE l.side = 'short'), 0)::float8 AS short_usd,
               count(*)::int AS events
        FROM markets m
        JOIN liquidations l ON l.venue_id = m.venue_id AND l.venue_symbol = m.venue_symbol
        WHERE l.liquidated_at >= to_timestamp(${fromMs / 1000})
          AND l.liquidated_at < to_timestamp(${toMs / 1000})
          AND l.notional_usd IS NOT NULL
        GROUP BY 1 ORDER BY 1`;
      return [...rows];
    },

    async recentCascades(hours) {
      const sql = connectMembership();
      // The member site writes these (profitlock-member src/cascades/); this role is granted SELECT on
      // this one table of its schema and nothing else there.
      const rows = await sql<StoredCascade[]>`
        SELECT base, asset_class, started_at, last_minute, long_usd::float8 AS long_usd,
               short_usd::float8 AS short_usd, events, venues, per_minute::float8 AS per_minute,
               mark_detected::float8 AS mark_detected, mark_1h::float8 AS mark_1h,
               mark_4h::float8 AS mark_4h
        FROM members.liquidation_cascades
        WHERE started_at > now() - ${`${hours} hours`}::interval
        ORDER BY started_at DESC
        LIMIT 200`;
      return [...rows];
    },

    async traderHoldings(addresses) {
      if (addresses.length === 0) return [];
      const sql = connect();
      // One string, split in SQL: no array parameters under fetch_types:false. Lighter's accounts are
      // indexes and dYdX's start dydx1, so a 0x address only ever matches Hyperliquid's (and its
      // HIP-3 dexes').
      const rows = await sql<TraderHolding[]>`
        SELECT p.account AS address, p.coin, p.base, p.asset_class, p.size::float8 AS size,
               p.position_usd::float8 AS position_usd,
               p.unrealized_pnl_usd::float8 AS unrealized_pnl_usd, p.read_at
        FROM whale_positions p
        WHERE lower(p.account) = ANY(string_to_array(${addresses.join(",")}::text, ','))
          AND p.read_at > now() - interval '3 hours'
        ORDER BY p.position_usd DESC
        LIMIT 2000`;
      return [...rows];
    },

    async openInterestByAsset(venues) {
      if (venues.length === 0) return [];
      const sql = connect();
      const list = venues.join(",");
      const rows = await sql<AssetOpenInterest[]>`
        SELECT base AS asset, asset_class, sum(open_interest_usd)::float8 AS oi_usd,
               count(*)::int AS markets
        FROM market_latest
        WHERE venue_id = ANY(string_to_array(${list}::text, ','))
          AND observed_at > now() - ${FRESH_INTERVAL}::interval
          AND open_interest_usd > 0
        GROUP BY base, asset_class`;
      return [...rows];
    },

    async defiYields() {
      const sql = connect();
      // Migration 071's tables and 072's lending-risk table, read only by a paid member's own
      // request. The freshness window is four collector cycles (15 minutes each), so a stopped
      // collector leaves the last rows visible with their fetched_at rather than pretending they
      // are current. The risk query fails soft so the yields block still works before 072 is applied.
      const [protocols, pools, risk] = await Promise.all([
        sql<DefiProtocolRow[]>`
          SELECT p.id, p.name, p.category, p.chain, p.homepage, p.source,
                 s.tvl_usd::float8 AS tvl_usd, s.apy::float8 AS apy, s.fetched_at
          FROM defi_protocols p
          LEFT JOIN defi_protocol_stats s ON s.protocol_id = p.id
          ORDER BY coalesce(s.tvl_usd, 0) DESC, p.name`.catch(() => [] as DefiProtocolRow[]),
        sql<DefiPoolRow[]>`
          SELECT r.protocol_id, p.name AS protocol_name, p.category, r.chain, r.pool_id,
                 r.kind, r.symbol, r.pool_meta, r.stablecoin, r.apy_base::float8 AS apy_base,
                 r.apy_reward::float8 AS apy_reward, r.apy_total::float8 AS apy_total,
                 r.borrow_apy::float8 AS borrow_apy, r.utilization::float8 AS utilization,
                 r.tvl_usd::float8 AS tvl_usd, r.liquidity_usd::float8 AS liquidity_usd,
                 r.supply_usd::float8 AS supply_usd, r.borrow_usd::float8 AS borrow_usd,
                 r.source, r.observed_at, r.fetched_at
          FROM defi_rates r
          JOIN defi_protocols p ON p.id = r.protocol_id
          WHERE r.fetched_at > now() - interval '1 hour'
          ORDER BY r.tvl_usd DESC NULLS LAST, r.protocol_id, r.chain, r.symbol
          LIMIT 1500`.catch(() => [] as DefiPoolRow[]),
        sql<DefiMarketRiskRow[]>`
          SELECT m.protocol_id, p.name AS protocol_name, m.chain, m.market_id, m.kind, m.name,
                 m.collateral_symbol, m.loan_symbol,
                 m.collateral_price_usd::float8 AS collateral_price_usd,
                 m.loan_price_usd::float8 AS loan_price_usd,
                 m.max_ltv::float8 AS max_ltv,
                 m.liquidation_threshold::float8 AS liquidation_threshold,
                 m.liquidation_bonus::float8 AS liquidation_bonus,
                 m.lltv::float8 AS lltv,
                 m.supply_usd::float8 AS supply_usd, m.borrow_usd::float8 AS borrow_usd,
                 m.collateral_usd::float8 AS collateral_usd,
                 m.available_liquidity_usd::float8 AS available_liquidity_usd,
                 m.utilization::float8 AS utilization,
                 m.supply_apy::float8 AS supply_apy, m.borrow_apy::float8 AS borrow_apy,
                 m.projected_liquidation_price_usd::float8 AS projected_liquidation_price_usd,
                 m.liquidation_distance_pct::float8 AS liquidation_distance_pct,
                 m.source, m.observed_at, m.fetched_at
          FROM defi_market_risk m
          JOIN defi_protocols p ON p.id = m.protocol_id
          WHERE m.fetched_at > now() - interval '2 hours'
          ORDER BY m.borrow_usd DESC NULLS LAST, m.protocol_id, m.chain, m.market_id
          LIMIT 1000`.catch(() => [] as DefiMarketRiskRow[]),
      ]);
      return { protocols: [...protocols], pools: [...pools], risk: [...risk] };
    },

    async monthlyReturns({ base, assetClass }) {
      const sql = connect();
      const rows = await sql<
        { base: string; asset_class: AssetClass; month: string | null; ret: number | null }[]
      >`
        WITH top_assets AS (
          SELECT base, asset_class, sum(open_interest_usd)::float8 AS oi
          FROM market_latest
          WHERE observed_at > now() - ${FRESH_INTERVAL}::interval
            AND open_interest_usd > 0
          GROUP BY base, asset_class
          ORDER BY oi DESC
          LIMIT 12
        ),
        current AS (
          SELECT ml.base, ml.asset_class, sum(ml.open_interest_usd)::float8 AS oi
          FROM market_latest ml
          WHERE ml.base = ${base}
            AND (${assetClass}::text IS NULL OR ml.asset_class = ${assetClass}::text)
            AND ml.observed_at > now() - ${FRESH_INTERVAL}::interval
          GROUP BY ml.base, ml.asset_class
          ORDER BY oi DESC NULLS LAST
          LIMIT 1
        ),
        wanted AS (
          SELECT base, asset_class, oi FROM top_assets
          UNION ALL
          SELECT c.base, c.asset_class, c.oi FROM current c
          WHERE NOT EXISTS (
            SELECT 1 FROM top_assets t WHERE t.base = c.base AND t.asset_class = c.asset_class
          )
        ),
        anchors AS (
          SELECT DISTINCT ON (ml.base, ml.asset_class)
                 ml.base, ml.asset_class, ml.venue_id, ml.venue_symbol, w.oi
          FROM market_latest ml
          JOIN wanted w ON w.base = ml.base AND w.asset_class = ml.asset_class
          WHERE ml.observed_at > now() - ${FRESH_INTERVAL}::interval
            AND coalesce(ml.mark_price, ml.index_price) > 0
          ORDER BY ml.base, ml.asset_class, ml.open_interest_usd DESC NULLS LAST, ml.venue_id
        ),
        months AS (
          SELECT a.base, a.asset_class,
                 to_char(date_trunc('month', h.hour, 'UTC'), 'YYYY-MM') AS month,
                 (array_agg(coalesce(h.mark_last, h.index_last) ORDER BY h.hour ASC))[1] AS first_px,
                 (array_agg(coalesce(h.mark_last, h.index_last) ORDER BY h.hour DESC))[1] AS last_px
          FROM anchors a
          JOIN market_price_hourly h
            ON h.venue_id = a.venue_id AND h.venue_symbol = a.venue_symbol
          WHERE h.hour >= date_trunc('month', now() AT TIME ZONE 'UTC') - interval '5 months'
            AND coalesce(h.mark_last, h.index_last) > 0
          GROUP BY a.base, a.asset_class, 3
        )
        SELECT a.base, a.asset_class, m.month,
               CASE WHEN m.first_px > 0 THEN (m.last_px / m.first_px - 1)::float8 ELSE NULL END AS ret
        FROM anchors a
        LEFT JOIN months m ON m.base = a.base AND m.asset_class = a.asset_class
        ORDER BY a.oi DESC NULLS LAST, a.base, a.asset_class, m.month`;
      // Only months the collector actually has hourly prices for: the rollup began in September
      // 2026, so earlier calendar months would otherwise render as empty columns.
      const months = [
        ...new Set(rows.map((row) => row.month).filter((month): month is string => month !== null)),
      ].sort();
      const index = new Map(months.map((month, i) => [month, i]));
      const assets: MonthlyReturns["assets"] = [];
      const byKey = new Map<string, MonthlyReturns["assets"][number]>();
      for (const row of rows) {
        const key = `${row.base}|${row.asset_class}`;
        let asset = byKey.get(key);
        if (!asset) {
          asset = {
            base: row.base,
            asset_class: row.asset_class,
            returns: months.map(() => null),
          };
          byKey.set(key, asset);
          assets.push(asset);
        }
        const at = row.month === null ? undefined : index.get(row.month);
        if (at !== undefined) asset.returns[at] = row.ret;
      }
      return { months, assets };
    },

    async liquidationCascades({ base, assetClass, windowHours }) {
      const sql = connect();
      const windowInterval = `${windowHours} hours`;
      const baselineInterval = `${CASCADE_BASELINE_HOURS} hours`;
      const spanInterval = `${Math.max(windowHours, CASCADE_BASELINE_HOURS)} hours`;
      // One walk of the asset's markets through the (venue, symbol, time) index: the week sets the
      // pace, the window is cut into minutes, and only the minutes that beat the pace come back --
      // a handful, not the thousand-odd minutes of a day. The LEFT JOIN keeps the pace on a row of
      // its own when no minute beat it, which is the common answer.
      const rows = await sql<
        {
          asset_class: AssetClass | null;
          per_minute: number;
          minute: Date | null;
          long_usd: number | null;
          short_usd: number | null;
          events: number | null;
          venues: string | null;
        }[]
      >`
        WITH chosen AS (${chosenClass(sql, base, assetClass)}),
        mk AS (
          SELECT venue_id, venue_symbol FROM market_latest
          WHERE base = ${base} AND asset_class = (SELECT asset_class FROM chosen)
        ),
        closes AS (
          SELECT l.venue_id, l.liquidated_at, l.side, l.notional_usd
          FROM mk
          JOIN liquidations l ON l.venue_id = mk.venue_id AND l.venue_symbol = mk.venue_symbol
          WHERE l.liquidated_at > now() - ${spanInterval}::interval
            AND l.notional_usd IS NOT NULL
        ),
        pace AS (
          SELECT (coalesce(sum(notional_usd) FILTER (
                    WHERE liquidated_at > now() - ${baselineInterval}::interval
                  ), 0) / ${CASCADE_BASELINE_HOURS * 60})::float8 AS per_minute
          FROM closes
        ),
        minutes AS (
          SELECT date_trunc('minute', liquidated_at) AS minute,
                 sum(notional_usd) AS usd,
                 coalesce(sum(notional_usd) FILTER (WHERE side = 'long'), 0) AS long_usd,
                 coalesce(sum(notional_usd) FILTER (WHERE side = 'short'), 0) AS short_usd,
                 count(*) AS events,
                 string_agg(DISTINCT venue_id, ',' ORDER BY venue_id) AS venues
          FROM closes
          WHERE liquidated_at > now() - ${windowInterval}::interval
          GROUP BY 1
        )
        SELECT (SELECT asset_class FROM chosen) AS asset_class, p.per_minute, m.minute, m.long_usd::float8 AS long_usd,
               m.short_usd::float8 AS short_usd, m.events::int AS events, m.venues
        FROM pace p
        LEFT JOIN minutes m
          ON m.usd >= greatest(p.per_minute * ${CASCADE_PACE}, ${CASCADE_MINUTE_FLOOR})
        ORDER BY m.minute`;
      return {
        asset_class: rows[0]?.asset_class ?? null,
        per_minute: rows[0]?.per_minute ?? 0,
        minutes: rows.flatMap((row) =>
          row.minute === null
            ? []
            : [
                {
                  minute: row.minute,
                  long_usd: row.long_usd ?? 0,
                  short_usd: row.short_usd ?? 0,
                  events: row.events ?? 0,
                  venues: row.venues ?? "",
                },
              ],
        ),
      };
    },

    async largestLiquidations({
      windowHours,
      base,
      assetClass,
      venues,
      order,
      minUsd,
      limit,
      until,
    }) {
      const sql = connect();
      const windowInterval = `${windowHours} hours`;
      const inWindow = liquidationWindow(sql, windowInterval, until);
      // One string or null, split in SQL: a list parameter does not survive fetch_types off.
      const venueList = venues === null ? null : venues.join(",");
      // A total order, so a tie cannot swap two rows between one refresh and the next.
      const ranking =
        order === "size"
          ? sql`notional_usd DESC, liquidated_at DESC, venue_id, venue_symbol`
          : sql`liquidated_at DESC, notional_usd DESC, venue_id, venue_symbol`;

      if (base === null) {
        // Every asset: the top rows are cut from the window first and only those few are named, as
        // the map names its buckets, rather than joining every close in the window to market_latest.
        // A market the funding path has never recorded keeps its symbol with the quote stripped.
        const rows = await sql<LiquidationEvent[]>`
          WITH top AS (
            SELECT venue_id, venue_symbol, liquidated_at, side, notional_usd, fill_price
            FROM liquidations
            WHERE ${inWindow}
              AND notional_usd >= ${minUsd}
              AND (${venueList}::text IS NULL
                   OR venue_id = ANY(string_to_array(${venueList}::text, ',')))
            ORDER BY ${ranking}
            LIMIT ${limit}
          )
          SELECT t.venue_id, t.venue_symbol, t.liquidated_at, t.side,
                 t.notional_usd::float8 AS notional_usd, t.fill_price::float8 AS fill_price,
                 coalesce(m.base,
                          nullif(regexp_replace(upper(t.venue_symbol), ${QUOTE_SUFFIX}::text, ''), ''),
                          t.venue_symbol) AS asset,
                 coalesce(m.asset_class, 'crypto') AS asset_class
          FROM top t
          LEFT JOIN market_latest m ON m.venue_id = t.venue_id AND m.venue_symbol = t.venue_symbol
          ORDER BY ${ranking}`;
        return [...rows];
      }

      // One asset: its markets first, the same class resolution as the asset's other tabs, and the
      // closes in those markets through the (venue, symbol, time) index.
      const rows = await sql<LiquidationEvent[]>`
        WITH chosen AS (${chosenClass(sql, base, assetClass)})
        SELECT l.venue_id, l.venue_symbol, l.liquidated_at, l.side,
               l.notional_usd::float8 AS notional_usd, l.fill_price::float8 AS fill_price,
               m.base AS asset, m.asset_class
        FROM liquidations l
        JOIN market_latest m ON m.venue_id = l.venue_id AND m.venue_symbol = l.venue_symbol
        WHERE ${liquidationWindow(sql, windowInterval, until, sql`l.liquidated_at`)}
          AND l.notional_usd >= ${minUsd}
          AND m.base = ${base}
          AND m.asset_class = (SELECT asset_class FROM chosen)
          AND (${venueList}::text IS NULL
               OR l.venue_id = ANY(string_to_array(${venueList}::text, ',')))
        ORDER BY ${
          order === "size"
            ? sql`l.notional_usd DESC, l.liquidated_at DESC, l.venue_id, l.venue_symbol`
            : sql`l.liquidated_at DESC, l.notional_usd DESC, l.venue_id, l.venue_symbol`
        }
        LIMIT ${limit}`;
      return [...rows];
    },

    async cvd({ windowHours, barMinutes, base, assetClass }) {
      const sql = connect();
      // All assets share the same rolling window. The collector database publishes each
      // window in the background. A missing or expired snapshot raises before any chart bars are read.
      const cached = await sql<(CvdAssetRow & { snapshot_at: Date })[]>`
        WITH named AS (
          SELECT ml.base AS asset, ml.asset_class, c.venue_id, c.venue_symbol,
                 c.buy_usd, c.sell_usd, c.priced_usd, c.closes,
                 c.first_price / nullif(mk.multiplier, 0) AS first_price,
                 c.last_price / nullif(mk.multiplier, 0) AS last_price
          FROM cvd_cache_window(${windowHours}::int) c
          JOIN market_latest ml USING (venue_id, venue_symbol)
          JOIN markets mk USING (venue_id, venue_symbol)
        ), ranked AS (
          SELECT n.*, row_number() OVER (
            PARTITION BY asset, asset_class
            ORDER BY (last_price IS NOT NULL) DESC, priced_usd DESC, venue_id, venue_symbol
          ) AS rank
          FROM named n
        )
        SELECT (SELECT window_end FROM cvd_published_window WHERE hours = ${windowHours}) AS snapshot_at,
               asset, asset_class, sum(buy_usd)::float8 AS buy_usd, sum(sell_usd)::float8 AS sell_usd,
               count(DISTINCT venue_id)::int AS venues,
               max(last_price) FILTER (WHERE rank = 1)::float8 AS price,
               max((last_price / nullif(first_price, 0) - 1) * 100)
                 FILTER (WHERE rank = 1 AND closes >= 2 AND first_price > 0)::float8 AS change_pct
        FROM ranked GROUP BY asset, asset_class
        ORDER BY sum(buy_usd + sell_usd) DESC, asset`;

      const snapshot_at = cached[0]?.snapshot_at ?? null;
      const rows = cached.map(({ snapshot_at: _, ...row }) => row);
      const barsQuery = assetBarsQuery(
        sql,
        { windowHours, barMinutes, base, assetClass },
        null,
        true,
      );

      // Five independent reads at once: the chart no longer waits on the class lookup, which it only
      // used to learn whether to run. With no live market the class is null, the chart's market list
      // is empty, and it comes back with no bars -- the same answer the early return gave. The spot
      // book is read for an address that names no class too, and dropped below unless the asset
      // resolves to crypto.
      const [[resolved], newest, bars, spot, rates, quoted] = await Promise.all([
        sql<{ asset_class: AssetClass }[]>`${chosenClass(sql, base, assetClass)}`,
        sql<{ newest: Date | null }[]>`SELECT max(bucket_start) AS newest FROM taker_flow
          WHERE bucket_start > now() - interval '1 day'`,
        barsQuery,
        spotBars(sql, { windowHours, barMinutes, base, assetClass }),
        rateRows(sql, windowHours),
        // Only for an address that can be a rate-only pair; whether it is shows once the class is in.
        ratePair(base, assetClass) ? rateBars(sql, base, barMinutes, { windowHours }) : null,
      ]);
      // A rate-only pair a venue has started to trade is its flow row, not its rate.
      const traded = new Set(
        rows.filter((row) => row.asset_class === "fx").map((row) => row.asset),
      );
      const rateOnly = rates.filter((row) => !traded.has(row.asset));
      const own = resolved ? undefined : rateOnly.find((row) => row.asset === base);
      if (own?.rate && quoted && ratePair(base, assetClass)) {
        const all = [...rows, ...rateOnly];
        return {
          snapshot_at,
          rows: all,
          asset_class: "fx",
          bars: quoted,
          spot: false,
          futures_venues: [],
          spot_venues: [],
          newest: newest[0]?.newest ?? null,
          rate: own.rate,
          // The page's own figures; the chart stands without them if they cannot be read.
          rate_detail: await rateDetail(sql, base, all).catch(() => null),
        };
      }
      // The spot rows were read for the address's class, or crypto's when it names none.
      const spotFits = resolved?.asset_class === (assetClass ?? "crypto");
      const futuresVenues = venueList(bars[0]?.venues);
      const perps: CvdBar[] = bars.map(({ venues: _, ...bar }) => bar);
      const withSpotBook = perps.length > 0 && spotFits && spot.rows.length > 0;

      return {
        snapshot_at,
        rows: [...rows, ...rateOnly],
        asset_class: resolved?.asset_class ?? null,
        bars: withSpotBook ? withSpot(perps, spot.rows) : perps,
        spot: withSpotBook,
        futures_venues: futuresVenues,
        spot_venues: withSpotBook ? spot.venues : [],
        newest: newest[0]?.newest ?? null,
      };
    },

    async assetBars(options) {
      const bars = await assetBarsQuery(connect(), options);
      return [...bars];
    },

    async cvdHistory({ base, assetClass, barMinutes, fromMs, toMs, ref, spot }) {
      const sql = connect();
      // A rate-only pair's chart asks with its rates as the reference (rateBars names them so).
      if (ref?.venue === RATE_VENUE && ref.symbol === base && ratePair(base, assetClass)) {
        return rateBars(sql, base, barMinutes, { fromMs, toMs });
      }
      const options = { base, assetClass, barMinutes, windowHours: 0 };
      const [bars, spotBook] = await Promise.all([
        assetBarsQuery(sql, options, { fromMs, toMs, ref }),
        spot ? spotBars(sql, options, { fromMs, toMs }) : null,
      ]);
      return spotBook ? withSpot(bars, spotBook.rows) : [...bars];
    },

    async cvdDetail({ base, assetClass, windowHours, spans }) {
      const sql = connect();
      const requested = [...new Set([...spans, windowHours])].filter(
        (h) => Number.isInteger(h) && h > 0,
      );
      const published = await sql<{ hours: number }[]>`
        SELECT hours FROM cvd_published_window
        WHERE hours = ANY(string_to_array(${requested.join(",")}, ',')::int[])
          AND window_end > now() - interval '20 minutes'
        ORDER BY hours`;
      const hours = published.map((row) => row.hours);
      if (!hours.includes(windowHours)) throw new Error("CVD snapshot unavailable");
      const longest = `${hours.at(-1) ?? windowHours} hours`;
      // Text, not an array parameter: the client runs with fetch_types off.
      const list = hours.join(",");
      const markets = await sql<CvdSpanMarketRow[]>`
        SELECT c.hours, c.venue_id, c.venue_symbol, c.buy_usd, c.sell_usd, c.priced_usd, c.closes,
               c.first_price / nullif(k.multiplier, 0) AS first_price,
               c.last_price / nullif(k.multiplier, 0) AS last_price
        FROM unnest(string_to_array(${list}, ',')::int[]) AS w(hours)
        CROSS JOIN LATERAL cvd_cache_window(w.hours) c
        JOIN market_latest ml ON ml.venue_id = c.venue_id AND ml.venue_symbol = c.venue_symbol
        JOIN markets k ON k.venue_id = c.venue_id AND k.venue_symbol = c.venue_symbol
        WHERE ml.base = ${base} AND ml.asset_class = ${assetClass}`;
      // Spot books: crypto's, and a stock's tokenized shares (collector migration 054). Tolerant of a
      // database without the table or the grant, as spotBars is.
      const spotBooks = assetClass === "crypto" || assetClass === "equity";
      const spot = spotBooks
        ? sql<CvdSpanSpotRow[]>`
            WITH w AS (SELECT unnest(string_to_array(${list}, ','))::int AS hours)
            SELECT w.hours, s.venue_id,
                   sum(s.buy_usd)::float8 AS buy_usd,
                   sum(s.sell_usd)::float8 AS sell_usd
            FROM spot_taker_flow s
            JOIN w ON s.bucket_start > now() - make_interval(hours => w.hours)
            WHERE s.base = ${base} AND s.asset_class = ${assetClass}
              AND s.bucket_start > now() - ${longest}::interval
            GROUP BY w.hours, s.venue_id`.catch((error) => {
            if (missingOrRefused(error)) return [] as CvdSpanSpotRow[];
            throw error;
          })
        : ([] as CvdSpanSpotRow[]);
      const cap =
        assetClass === "crypto"
          ? sql<{ market_cap_usd: number }[]>`
              SELECT market_cap_usd::float8 AS market_cap_usd FROM asset_market_cap
              WHERE base = ${base} AND fetched_at > now() - interval '2 days'`.then(
              (rows) => rows[0]?.market_cap_usd ?? null,
              (error) => {
                if (missingOrRefused(error)) return null;
                throw error;
              },
            )
          : null;
      const [books, marketCap] = await Promise.all([spot, cap]);
      const busiest = (a: CvdVenueFlow, b: CvdVenueFlow) =>
        b.buy_usd + b.sell_usd - (a.buy_usd + a.sell_usd) ||
        (a.venue_id < b.venue_id ? -1 : a.venue_id > b.venue_id ? 1 : 0);
      return {
        spans: cvdSpans(hours, markets, books),
        futures: markets
          .filter((row) => row.hours === windowHours)
          .map(({ venue_id, venue_symbol, buy_usd, sell_usd }) => ({
            venue_id,
            venue_symbol,
            buy_usd,
            sell_usd,
          }))
          .sort(busiest),
        spot: books
          .filter((row) => row.hours === windowHours)
          .map(({ venue_id, buy_usd, sell_usd }) => ({
            venue_id,
            venue_symbol: null,
            buy_usd,
            sell_usd,
          }))
          .sort(busiest),
        market_cap_usd: marketCap,
      };
    },

    async predictions() {
      const sql = connect();
      const kalshi = PREDICTION_KALSHI.join(",");
      const [polymarket, odds, past, held] = await Promise.all([
        predictionMarketsQuery(
          sql,
          "fed_decision,fed_cuts,fed_rate_end,fed_hike,inflation_high,unemployment,unemployment_high,gdp,gdp_year,recession",
          "3 years",
        ).catch((error) => {
          if (missingOrRefused(error)) return [] as PredictionMarket[];
          throw error;
        }),
        sql<MacroOdds[]>`
          SELECT market, series, event, period, label, strike, strike_type, closes_at, probability,
                 volume, fetched_at
          FROM macro_odds
          WHERE series = ANY(string_to_array(${kalshi}, ',')) AND closes_at > now()
          ORDER BY closes_at, strike`,
        sql<{ market: string; d1: number | null; d7: number | null }[]>`
          SELECT o.market,
                 (SELECT h.probability FROM macro_odds_history h WHERE h.market = o.market
                   AND h.at <= now() - interval '1 day' ORDER BY h.at DESC LIMIT 1)::float8 AS d1,
                 (SELECT h.probability FROM macro_odds_history h WHERE h.market = o.market
                   AND h.at <= now() - interval '7 days' ORDER BY h.at DESC LIMIT 1)::float8 AS d7
          FROM macro_odds o
          WHERE o.series = ANY(string_to_array(${kalshi}, ',')) AND o.closes_at > now()`,
        holdingsQuery(sql),
      ]);
      return {
        polymarket: [...polymarket],
        holdings: held.holdings,
        smartWallets: held.smartWallets,
        kalshi: [...odds],
        kalshiPast: Object.fromEntries(past.map((r) => [r.market, { d1: r.d1, d7: r.d7 }])),
      };
    },

    async indexLevels() {
      const sql = connect();
      // The last quote of each UTC day over the past month, as text: no arrays under fetch_types off.
      // Every session read sits inside its UTC day (Tokyo opens at 00:00 UTC, New York and Sao Paulo
      // close by 21:30 with the feed's delay), so a day's last quote is its close.
      const [levels, closes] = await Promise.all([
        sql<Omit<IndexLevelRow, "closes">[]>`
          SELECT ticker, name, source, price::float8 AS price, prev_close::float8 AS prev_close,
                 day_high::float8 AS day_high, day_low::float8 AS day_low,
                 (extract(epoch FROM at) * 1000)::float8 AS at_ms
          FROM index_levels`,
        sql<{ ticker: string; closes: string }[]>`
          SELECT ticker, string_agg(price::text, ',' ORDER BY day) AS closes
          FROM (
            SELECT DISTINCT ON (ticker, date_trunc('day', at)) ticker, date_trunc('day', at) AS day, price
            FROM index_level_history
            WHERE at > now() - interval '31 days'
            ORDER BY ticker, date_trunc('day', at), at DESC
          ) d
          GROUP BY ticker`,
      ]).catch((error) => {
        // Empty, not a failure, before the tables exist or the web role is granted them.
        if (missingOrRefused(error)) return [[], []] as const;
        throw error;
      });
      const byTicker = new Map(closes.map((c) => [c.ticker, c.closes.split(",").map(Number)]));
      return levels.map((l) => ({ ...l, closes: byTicker.get(l.ticker) ?? [] }));
    },

    async indexDetail(ticker, perpBase) {
      const sql = connect();
      const [levels, daily, intraday, perps] = await Promise.all([
        sql<Omit<IndexLevelRow, "closes">[]>`
          SELECT ticker, name, source, price::float8 AS price, prev_close::float8 AS prev_close,
                 day_high::float8 AS day_high, day_low::float8 AS day_low,
                 (extract(epoch FROM at) * 1000)::float8 AS at_ms
          FROM index_levels WHERE ticker = ${ticker}`,
        // A day's last quote is its close, as on the tab (indexLevels).
        sql<{ t: number; v: number }[]>`
          SELECT (extract(epoch FROM day) * 1000)::float8 AS t, price::float8 AS v
          FROM (
            SELECT DISTINCT ON (date_trunc('day', at)) date_trunc('day', at) AS day, price
            FROM index_level_history
            WHERE ticker = ${ticker} AND at > now() - interval '400 days'
            ORDER BY date_trunc('day', at), at DESC
          ) d
          ORDER BY day`,
        sql<{ t: number; v: number }[]>`
          SELECT (extract(epoch FROM at) * 1000)::float8 AS t, price::float8 AS v
          FROM index_level_history
          WHERE ticker = ${ticker} AND at > now() - interval '36 hours'
          ORDER BY at`,
        perpBase
          ? sql<{ markets: number; open_interest_usd: number }[]>`
              SELECT count(*)::int AS markets, coalesce(sum(open_interest_usd), 0)::float8 AS open_interest_usd
              FROM market_latest
              WHERE asset_class = 'index' AND base = ${perpBase}
                AND observed_at > now() - interval '5 minutes'`
          : Promise.resolve([]),
      ]).catch((error) => {
        if (missingOrRefused(error)) return [[], [], [], []] as const;
        throw error;
      });
      const [level] = levels;
      if (!level) return null;
      const [p] = perps;
      return {
        level,
        daily: daily.map((r) => [r.t, r.v] as [number, number]),
        intraday: intraday.map((r) => [r.t, r.v] as [number, number]),
        perps: perpBase && p && p.markets > 0 ? { base: perpBase, ...p } : null,
      };
    },

    async btcOdds() {
      const sql = connect();
      const [markets, chain, held] = await Promise.all([
        predictionMarketsQuery(sql, "btc_above", "8 days").catch((error) => {
          if (missingOrRefused(error)) return [] as PredictionMarket[];
          throw error;
        }),
        (async (): Promise<OptionChainRead | null> => {
          try {
            const [read] = await sql<{ taken_at: Date; spot: number }[]>`
              SELECT taken_at, spot::float8 AS spot FROM option_chain_reads
              WHERE currency = 'BTC' ORDER BY taken_at DESC LIMIT 1`;
            if (!read) return null;
            // One read is about 1,400 options; only the expiries the ladders can need are shipped.
            const rows = await sql<
              { expiry: number; strike: number; is_call: boolean; iv: number; forward: number }[]
            >`
              SELECT (extract(epoch FROM expiry) * 1000)::float8 AS expiry, strike::float8 AS strike,
                     is_call, iv::float8 AS iv, forward::float8 AS forward
              FROM option_chain
              -- The read is matched in SQL, not by the Date read above: a JavaScript Date keeps
              -- milliseconds and the stored time has microseconds, so the two never compare equal.
              WHERE currency = 'BTC' AND root = ''
                AND taken_at = (SELECT max(taken_at) FROM option_chain_reads WHERE currency = 'BTC')
                AND expiry > now() AND expiry < now() + interval '12 days' AND iv > 0
              ORDER BY expiry, strike, is_call`;
            return {
              taken_at: read.taken_at,
              spot: read.spot,
              options: rows.map((r) => [r.expiry, r.strike, r.is_call, r.iv, r.forward]),
            };
          } catch (error) {
            if (missingOrRefused(error)) return null;
            throw error;
          }
        })(),
        holdingsQuery(sql),
      ]);
      return { markets: [...markets], chain, holdings: held.holdings };
    },

    async etfFlows(asset) {
      return etfFlowsQuery(connect(), asset);
    },

    async positioning(options) {
      return positioningQuery(connect(), options);
    },

    async fundFlow(options) {
      return fundFlowQuery(connect(), options);
    },

    async liquidationFeeds() {
      const rows = await connect()<LiquidationFeedRow[]>`
        SELECT venue_id,
               count(*)::int AS events_24h,
               count(*) FILTER (WHERE liquidated_at > now() - interval '1 hour')::int AS events_1h,
               count(DISTINCT venue_symbol)::int AS markets_24h,
               coalesce(sum(notional_usd), 0)::float8 AS notional_24h,
               count(*) FILTER (WHERE side = 'long')::int AS longs_24h,
               max(liquidated_at) AS last_at
        FROM liquidations
        WHERE liquidated_at > now() - interval '24 hours'
        GROUP BY venue_id`;
      return [...rows];
    },

    async whales({ venue, base, assetClass, windowHours, barMinutes, pulled, wallKey }) {
      const sql = connect();
      // Every venue's tracked markets (80 rows at most), with the picker's figures for this venue's:
      // last price and 24-hour change from the stored candles, walls resting now, and the last
      // day's large trades. 11 ms on hklab on 2026-10-11.
      const all = [
        ...(await sql<(WhaleMarket & { venue_id: string })[]>`
          WITH bars AS (
            SELECT venue_symbol,
                   (array_agg(close ORDER BY open_time DESC))[1] AS last,
                   (array_agg(open ORDER BY open_time))[1] AS first
            FROM perp_candles
            WHERE venue_id = ${venue} AND interval = '5m' AND open_time >= now() - interval '24 hours'
            GROUP BY venue_symbol
          ), resting AS (
            SELECT venue_symbol,
                   sum(current_usd) FILTER (WHERE side = 'bid') AS bid_usd,
                   sum(current_usd) FILTER (WHERE side = 'ask') AS ask_usd
            FROM whale_orders
            WHERE venue_id = ${venue} AND status = 'open'
            GROUP BY venue_symbol
          ), flow AS (
            SELECT venue_symbol,
                   sum(notional_usd) FILTER (WHERE side = 'buy') AS buy_usd,
                   sum(notional_usd) FILTER (WHERE side = 'sell') AS sell_usd
            FROM whale_trades
            WHERE venue_id = ${venue} AND traded_at >= now() - interval '24 hours'
            GROUP BY venue_symbol
          )
          SELECT m.venue_id, m.venue_symbol, m.asset_class, m.base, m.rank,
                 m.global_open_interest_usd::float8 AS global_open_interest_usd,
                 m.floor_usd::float8 AS floor_usd, m.price_step::float8 AS price_step, m.updated_at,
                 b.last::float8 AS last_price,
                 CASE WHEN b.first > 0 THEN ((b.last / b.first - 1) * 100)::float8 END AS change_24h_pct,
                 coalesce(r.bid_usd, 0)::float8 AS bid_walls_usd,
                 coalesce(r.ask_usd, 0)::float8 AS ask_walls_usd,
                 coalesce(f.buy_usd, 0)::float8 AS buy_usd_24h,
                 coalesce(f.sell_usd, 0)::float8 AS sell_usd_24h
          FROM whale_markets m
          LEFT JOIN bars b ON m.venue_id = ${venue} AND b.venue_symbol = m.venue_symbol
          LEFT JOIN resting r ON m.venue_id = ${venue} AND r.venue_symbol = m.venue_symbol
          LEFT JOIN flow f ON m.venue_id = ${venue} AND f.venue_symbol = m.venue_symbol
          ORDER BY m.venue_id, m.rank`),
      ];
      const asked = (m: WhaleMarket) =>
        m.base === base && (assetClass === null || m.asset_class === assetClass);
      const markets: WhaleMarket[] = all
        .filter((m) => m.venue_id === venue)
        .map(({ venue_id: _, ...m }) => m);
      const venues = [...new Set(all.filter(asked).map((m) => m.venue_id))];
      const market = markets.find(asked) ?? null;
      if (!market) {
        return {
          markets,
          venues,
          market: null,
          candles: [],
          walls: [],
          trades: [],
          tally: EMPTY_TALLY,
        };
      }

      // Bars are folded from the 5-minute candles in the database, so a 3-day view draws 72 hourly
      // bars rather than 864 five-minute ones. Open and close come from the first and last candle of
      // each bar by time, not from min/max.
      //
      // Pulled walls are read apart from the rest, and only when asked for: they outnumber the others
      // more than ten to one, and under one shared LIMIT they pushed resting walls off the page (ZEC
      // showed 3 of its 27 on 2026-10-11).
      const symbol = market.venue_symbol;
      const [candles, walls, pulledWalls, trades, tallyRows, comparison, replay] =
        await Promise.all([
          sql<WhaleCandle[]>`
          SELECT date_bin(make_interval(mins => ${barMinutes}), open_time, TIMESTAMPTZ '2000-01-01')
                   AS open_time,
                 (array_agg(open ORDER BY open_time))[1]::float8 AS open,
                 max(high)::float8 AS high,
                 min(low)::float8 AS low,
                 (array_agg(close ORDER BY open_time DESC))[1]::float8 AS close,
                 sum(volume_usd)::float8 AS volume_usd
          FROM perp_candles
          WHERE venue_id = ${venue} AND venue_symbol = ${symbol} AND interval = '5m'
            AND open_time >= now() - make_interval(hours => ${windowHours})
          GROUP BY 1
          ORDER BY 1`,
          sql<WhaleWall[]>`
          SELECT side, price::float8 AS price, first_seen, last_seen,
                 start_usd::float8 AS start_usd, peak_usd::float8 AS peak_usd,
                 current_usd::float8 AS current_usd, status, ended_at, orders
          FROM whale_orders
          WHERE venue_id = ${venue} AND venue_symbol = ${symbol} AND status <> 'pulled'
            AND last_seen >= now() - make_interval(hours => ${windowHours})
          ORDER BY (status = 'open') DESC, peak_usd DESC
          LIMIT 400`,
          pulled
            ? sql<WhaleWall[]>`
              SELECT side, price::float8 AS price, first_seen, last_seen,
                     start_usd::float8 AS start_usd, peak_usd::float8 AS peak_usd,
                     current_usd::float8 AS current_usd, status, ended_at, orders
              FROM whale_orders
              WHERE venue_id = ${venue} AND venue_symbol = ${symbol} AND status = 'pulled'
                AND last_seen >= now() - make_interval(hours => ${windowHours})
              ORDER BY peak_usd DESC
              LIMIT 300`
            : Promise.resolve([] as WhaleWall[]),
          sql<WhaleTrade[]>`
          SELECT side, price::float8 AS price, traded_at, notional_usd::float8 AS notional_usd, fills,
                 taker
          FROM whale_trades
          WHERE venue_id = ${venue} AND venue_symbol = ${symbol}
            AND traded_at >= now() - make_interval(hours => ${windowHours})
          ORDER BY notional_usd DESC
          LIMIT 200`,
          sql<{ kind: string; n: number; usd: number }[]>`
          SELECT status AS kind, count(*)::int AS n, 0::float8 AS usd
          FROM whale_orders
          WHERE venue_id = ${venue} AND venue_symbol = ${symbol} AND status IN ('filled', 'pulled')
            AND last_seen >= now() - make_interval(hours => ${windowHours})
          GROUP BY status
          UNION ALL
          SELECT side, count(*)::int, sum(notional_usd)::float8
          FROM whale_trades
          WHERE venue_id = ${venue} AND venue_symbol = ${symbol}
            AND traded_at >= now() - make_interval(hours => ${windowHours})
          GROUP BY side`,
          compareWhaleVenues(sql, market, windowHours),
          wallKey ? readWallReplay(sql, venue, market, wallKey, windowHours) : null,
        ]);
      const count = (kind: string) => tallyRows.find((r) => r.kind === kind);
      const tally: WhaleTally = {
        filled: count("filled")?.n ?? 0,
        pulled: count("pulled")?.n ?? 0,
        buys: count("buy")?.n ?? 0,
        buy_usd: count("buy")?.usd ?? 0,
        sells: count("sell")?.n ?? 0,
        sell_usd: count("sell")?.usd ?? 0,
      };
      return {
        markets,
        venues,
        market,
        candles: [...candles],
        walls: [...walls, ...pulledWalls],
        comparison: [...comparison],
        ...(wallKey ? { replay } : {}),
        trades: [...trades],
        tally,
      };
    },

    async whalePositions({ base, assetClass }) {
      return whaleBook(connect(), base, assetClass);
    },

    async whaleSummary({ base, assetClass, floorUsd }) {
      const sql = connect();
      const [row] = await sql<WhaleSummary[]>`
        WITH book AS (${whaleBook(sql, base, assetClass, floorUsd)}),
        distances AS (
          SELECT size, position_usd,
                 CASE WHEN mark_price > 0 THEN abs(liquidation_price / mark_price - 1) END AS distance
          FROM book
        )
        SELECT count(*)::int AS positions,
               coalesce(sum(position_usd) FILTER (WHERE size > 0 AND distance <= ${WHALE_NEAR_MARK_DISTANCE}), 0)::float8 AS longs,
               coalesce(sum(position_usd) FILTER (WHERE size <= 0 AND distance <= ${WHALE_NEAR_MARK_DISTANCE}), 0)::float8 AS shorts
        FROM distances`;
      return row ?? { positions: 0, longs: 0, shorts: 0 };
    },

    async gamma({ currency, scope }) {
      const sql = connect();
      const [books, scopes, strikes, curve, expiries, bands, wallDay, wallStat] = await Promise.all(
        [
          sql<GammaBook[]>`
          SELECT currency, source, unit, computed_at, spot, call_gex_usd, put_gex_usd, net_gex_usd,
                 flip_price
          FROM gamma_exposure
          WHERE scope = 'all'`,
          sql<GammaExposure[]>`
          SELECT scope, computed_at, source, unit, spot, options, expiries, first_expiry, last_expiry,
                 next_expiry, call_oi, put_oi, call_gex_usd, put_gex_usd, net_gex_usd, flip_price,
                 call_wall, put_wall, call_delta, put_delta, call_vega, put_vega, call_theta, put_theta
          FROM gamma_exposure
          WHERE currency = ${currency}
          ORDER BY array_position(ARRAY['all', '30d', '7d', 'next'], scope)`,
          sql<GammaStrike[]>`
          SELECT strike, call_oi, put_oi, call_gex_usd, put_gex_usd, call_delta, put_delta, call_vega,
                 put_vega, call_theta, put_theta
          FROM gamma_strikes
          WHERE currency = ${currency} AND scope = ${scope}
          ORDER BY strike`,
          sql<GammaPoint[]>`
          SELECT price, net_gex_usd
          FROM gamma_curve
          WHERE currency = ${currency} AND scope = ${scope}
          ORDER BY step`,
          sql<GammaExpiry[]>`
          SELECT expiry, options, call_oi, put_oi, call_gex_usd, put_gex_usd, atm_iv, forward, premium,
                 max_pain, be_low, be_high, call_delta, put_delta, call_vega, put_vega, call_theta,
                 put_theta
          FROM gamma_expiries
          WHERE currency = ${currency}
          ORDER BY expiry`,
          sql<GammaBandHit[]>`
          SELECT horizon_days, samples, inside_1s, inside_2s, first_day::text AS first_day,
                 last_day::text AS last_day
          FROM gamma_band_hits
          WHERE currency = ${currency}
          ORDER BY horizon_days`,
          // The day's walls, for the reaction zones every option tab shows. Without them (a book the
          // levels job does not keep, or a failed read) the zones are read from the book itself.
          wallDays(sql, currency, LEVEL_DAYS).catch(() => [] as GammaWallDay[]),
          wallStats(sql, currency).catch(() => [] as GammaWallStats[]),
        ],
      );
      return {
        currency,
        books: [...books],
        scopes: [...scopes],
        exposure: scopes.find((row) => row.scope === scope) ?? null,
        strikes: [...strikes],
        curve: [...curve],
        expiries: [...expiries],
        bands: [...bands],
        wall: {
          days: [...wallDay],
          stats: wallStat.find((s) => s.period === "day") ?? null,
        },
      };
    },

    async levels({ currency }) {
      const sql = connect();
      const [gamma, days, stats, weekStrikes] = await Promise.all([
        source.gamma({ currency, scope: "next" }),
        wallDays(sql, currency, LEVEL_DAYS),
        wallStats(sql, currency),
        sql<GammaStrike[]>`
          SELECT strike, call_oi, put_oi, call_gex_usd, put_gex_usd
          FROM gamma_strikes
          WHERE currency = ${currency} AND scope = '7d'
          ORDER BY strike`,
      ]);
      return {
        gamma,
        days: [...days],
        stats: stats.find((s) => s.period === "day") ?? null,
        weekStats: stats.find((s) => s.period === "week") ?? null,
        weekStrikes: [...weekStrikes],
      };
    },

    async bookQuality({ basket, venueId }) {
      const sql = connect();
      // The basket's symbols are letters, so a comma-joined list splits safely (see macro()).
      const list = basket.join(",");
      const [rows, weights] = await Promise.all([
        sql<BookQualityRow[]>`
          SELECT venue_id, base, samples, first_at, last_at, spread_bps, slip_10k_bps, slip_100k_bps,
                 unfilled_100k, depth_usd, depth_near_usd, open_interest_usd, reach_pct
          FROM book_quality
          WHERE window_days = 7 AND base = ANY(string_to_array(${list}, ','))
            ${venueId ? sql`AND venue_id = ${venueId}` : sql``}
          ORDER BY venue_id, base`,
        sql<{ base: string; oi: number }[]>`
          SELECT base, sum(open_interest_usd)::float8 AS oi
          FROM market_latest
          WHERE observed_at > now() - ${FRESH_INTERVAL}::interval AND asset_class = 'crypto'
            AND base = ANY(string_to_array(${list}, ','))
          GROUP BY base`,
      ]);
      const out: Record<string, number> = {};
      for (const w of weights) out[w.base] = w.oi;
      return { rows: [...rows], weights: out };
    },

    async exchangeReserves() {
      const sql = connect();
      const rows = await sql<ExchangeReserveRow[]>`
        SELECT DISTINCT ON (venue_id) venue_id, day, kind, source, total_usd, clean_usd
        FROM exchange_reserves
        WHERE day > current_date - 7
        ORDER BY venue_id, day DESC`;
      return [...rows];
    },

    holdingsCards: () => portfolioCards(connect()),
    holdingsInvestor: (slug) => portfolioPage(connect(), slug),
    holdingsStocks: () => heldStocks(connect()),
    holdingsStock: (ticker) => stockPage(connect(), ticker),
    holdingsMoves: () => portfolioMoves(connect()),
    holdingsOnchain: () => onchainHolders(connect()),
    holdingsRichList: (chain) => richList(connect(), chain),

    async gammaReads({ currency, since }) {
      // The primary key (currency, scope, computed_at) is the index: a range read of ~600 rows.
      const rows = await connect()<
        {
          computed_at: Date;
          spot: number;
          net_gex_usd: number;
          flip_price: number | null;
          call_wall: number | null;
          put_wall: number | null;
        }[]
      >`
        SELECT computed_at, spot, net_gex_usd, flip_price, call_wall, put_wall
        FROM gamma_history
        WHERE currency = ${currency} AND scope = 'all'
          AND computed_at >= ${new Date(since).toISOString()}::timestamptz
        ORDER BY computed_at`;
      return rows.map((r) => ({
        at: new Date(r.computed_at).getTime(),
        spot: Number(r.spot),
        net: Number(r.net_gex_usd),
        flip: r.flip_price === null ? null : Number(r.flip_price),
        callWall: r.call_wall === null ? null : Number(r.call_wall),
        putWall: r.put_wall === null ? null : Number(r.put_wall),
      }));
    },

    async searchIndex() {
      // One pass over market_latest (36 ms for 15,000 markets, measured 2026-10-18) plus the eighty
      // whale_markets rows; served from the edge for five minutes, so it runs a few times an hour.
      const rows = await connect()<SearchAsset[]>`
        SELECT m.base, m.asset_class,
               count(DISTINCT m.venue_id)::int AS venues,
               sum(m.open_interest_usd)::float8 AS open_interest_usd,
               bool_or(m.quotes_at > now() - ${FRESH_INTERVAL}::interval
                       AND m.best_bid > 0 AND m.best_ask > 0) AS quoted,
               (SELECT min(w.venue_id) FROM whale_markets w
                 WHERE w.base = m.base AND w.asset_class = m.asset_class) AS whale_venue
        FROM market_latest m
        WHERE m.observed_at > now() - ${FRESH_INTERVAL}::interval
        GROUP BY m.asset_class, m.base
        ORDER BY sum(m.open_interest_usd) DESC NULLS LAST, m.base, m.asset_class`;
      return [...rows];
    },

    async macro(needs) {
      const sql = connect();
      const ids = Object.keys(needs.series);
      const now = Date.now();
      // One (id, since) tuple per series, as leverageTiers binds its markets: an array parameter is
      // not usable with fetch_types off. FRED's ids are letters and digits, the releases' and Kalshi's
      // keys too, so their lists can be joined and split on a comma.
      const windows = ids.length
        ? ids
            .map((id) => {
              const since = new Date(now - (needs.series[id] ?? 1) * 365.25 * 86_400_000);
              return sql`(${id}, ${since.toISOString().slice(0, 10)}::date)`;
            })
            .reduce((all, one) => sql`${all}, ${one}`)
        : null;
      const [observations, read, releases, odds, cot] = await Promise.all([
        windows
          ? sql<{ series_id: string; ms: number; value: number }[]>`
              SELECT o.series_id, (extract(epoch FROM o.date) * 1000)::float8 AS ms, o.value
              FROM macro_observations o
              JOIN (VALUES ${windows}) AS w(id, since) ON o.series_id = w.id AND o.date >= w.since
              ORDER BY o.series_id, o.date`
          : [],
        ids.length
          ? sql<{ series_id: string; fetched_at: Date }[]>`
              SELECT series_id, fetched_at FROM macro_series
              WHERE series_id = ANY(string_to_array(${ids.join(",")}, ','))`
          : [],
        needs.releases.length
          ? sql<MacroRelease[]>`
              SELECT release, at, projections FROM macro_releases
              WHERE release = ANY(string_to_array(${needs.releases.join(",")}, ','))
                AND at > now() - interval '400 days'
              ORDER BY at`
          : [],
        needs.odds.length
          ? sql<MacroOdds[]>`
              SELECT market, series, event, period, label, strike, strike_type, closes_at, probability,
                     volume, fetched_at
              FROM macro_odds
              WHERE series = ANY(string_to_array(${needs.odds.join(",")}, ',')) AND closes_at > now()
              ORDER BY closes_at, strike`
          : [],
        // Three years and a week, each market's speculators, the other side and the dealers: the
        // groups the tab shows, net. "other" and the non-reportable positions stay in the table.
        needs.cot
          ? sql<CotRow[]>`
              SELECT p.key, (extract(epoch FROM p.report_date) * 1000)::float8 AS ms, r.report,
                     r.open_interest::float8 AS open_interest, p.trader_group,
                     (p.longs - p.shorts)::float8 AS net
              FROM cot_positions p
              JOIN cot_reports r ON r.key = p.key AND r.report_date = p.report_date
              WHERE p.report_date > now() - interval '3 years 7 days'
                AND p.trader_group IN ('leveraged', 'asset_manager', 'dealer', 'managed_money', 'producer', 'swap_dealer')
              ORDER BY p.key, p.report_date`
          : [],
      ]);
      const series: Record<string, MacroPoint[]> = {};
      for (const row of observations) {
        const points = series[row.series_id] ?? [];
        points.push([row.ms, row.value]);
        series[row.series_id] = points;
      }
      const readAt: Record<string, Date> = {};
      for (const row of read) readAt[row.series_id] = row.fetched_at;
      return { series, readAt, releases: [...releases], odds: [...odds], cot: [...cot] };
    },

    async sentimentHistory(hours) {
      const rows = await connect()<SentimentPoint[]>`
        SELECT computed_at, score::float8, label,
               funding_raw::float8, funding_component::float8,
               oi_raw::float8, oi_component::float8,
               liquidation_raw::float8, liquidation_component::float8,
               taker_flow_raw::float8, taker_flow_component::float8
        FROM market_sentiment
        WHERE computed_at > now() - (${hours} || ' hours')::interval
        ORDER BY computed_at`;
      return [...rows];
    },

    async sentimentDaily(hours) {
      // The collector's rollup (migration 068) is the read model: ~90 rows for 90 days. A database
      // that has not applied it yet falls back to folding the 30-minute series, so the page still
      // renders during the deploy window.
      try {
        const rows = await connect()<SentimentDay[]>`
          SELECT to_char(day, 'YYYY-MM-DD') AS day,
                 score::float8,
                 funding_component::float8,
                 oi_component::float8,
                 liquidation_component::float8,
                 taker_flow_component::float8,
                 readings
          FROM market_sentiment_daily
          WHERE day > (now() AT TIME ZONE 'UTC')::date - (${hours} / 24)::int
          ORDER BY day`;
        if (rows.length > 0) return [...rows];
      } catch (error) {
        if ((error as { code?: string }).code !== "42P01") throw error;
      }
      // UTC days, not the session's timezone: a tile is one UTC day on every server.
      const rows = await connect()<SentimentDay[]>`
        SELECT to_char(date_trunc('day', computed_at AT TIME ZONE 'UTC'), 'YYYY-MM-DD') AS day,
               avg(score)::float8 AS score,
               avg(funding_component)::float8 AS funding_component,
               avg(oi_component)::float8 AS oi_component,
               avg(liquidation_component)::float8 AS liquidation_component,
               avg(taker_flow_component)::float8 AS taker_flow_component,
               count(*)::int AS readings
        FROM market_sentiment
        WHERE computed_at > now() - (${hours} || ' hours')::interval
        GROUP BY 1
        ORDER BY 1`;
      return [...rows];
    },

    async exchange(venueId) {
      const rows = await connect()<MarketRow[]>`
        SELECT m.venue_id, m.venue_symbol, m.base, m.asset_class, m.quote, m.apr, s.apr_24h, s.apr_7d, m.interval_hours,
               m.next_funding_at, m.mark_price, m.open_interest_usd, m.volume_24h_usd, m.observed_at,
               k.max_leverage,
               -- Selected but not rendered here: the exchange table is already ten columns wide and
               -- answers "what does this venue list", not "which venue holds its direction". They
               -- are selected anyway because MarketRow declares them, and a query that returned
               -- undefined for a field the type promises would typecheck while lying.
               s.stability_30d, s.stability_days, s.momentum_30d
        FROM market_latest m
        LEFT JOIN market_funding_stats s ON s.venue_id = m.venue_id AND s.venue_symbol = m.venue_symbol
        LEFT JOIN markets k ON k.venue_id = m.venue_id AND k.venue_symbol = m.venue_symbol
        WHERE m.venue_id = ${venueId} AND m.observed_at > now() - ${FRESH_INTERVAL}::interval
        ORDER BY m.open_interest_usd DESC NULLS LAST
        LIMIT 2000`;
      return [...rows];
    },
  };
  return source;
}
