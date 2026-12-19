import { ASSET_CLASSES, type AssetClass, backtestDaily, dailyWindowStart } from "@ai-rates/core";
import { VENUES } from "@ai-rates/venues";
import { referralsFor } from "../referrals/policy";
import { about } from "../web/about";
import { ACCESS_PATH, access } from "../web/access";
import { llmsTxt } from "../web/agent-index";
import { AGENTS_PATH, agents } from "../web/agents";
import { BETS_PATH, betsFragment, betsResponse } from "../web/bets";
import {
  CASCADES_PATH,
  cascadeAssetPage,
  cascadeEventPage,
  cascadesIndexPage,
} from "../web/cascades-page";
import { SEARCH_PATH, searchJson } from "../web/command";
import { convergencePage } from "../web/convergence-page";
import { crowdFragment, isCrowdPanel } from "../web/crowd";
import { cvd, cvdSummary } from "../web/cvd";
import { docs } from "../web/docs";
import { BOOK_BASKET } from "../web/exchange-grade";
import { exchangeCosts, exchangesPage, parseExchangeSort } from "../web/exchanges";
import { esc } from "../web/format";
import { FUND_FLOW_PATH } from "../web/fund-flow";
import type { FundingHistory } from "../web/funding-chart";
import { gammaBookFor, gammaFragment } from "../web/gamma";
import { glossary } from "../web/glossary";
import { greekFragment, isGreek } from "../web/greeks";
import { holdingsFragment, holdingsPage, isHoldingsPanel, stockPageView } from "../web/holdings";
import { investorPage } from "../web/holdings-investor";
import { DEFAULT_LOCALE, LOCALES, type Locale, tr, withLocale } from "../web/i18n";
import { indexPage } from "../web/index-page";
import { INDEX_PANEL, INDEX_PERPS, indexesFragment } from "../web/indexes";
import { installAsset } from "../web/install";
import { kBars, kRef, lwcAsset } from "../web/kchart";
import { keyboard } from "../web/keyboard";
import { SITE_ORIGIN, siteCssAsset } from "../web/layout";
import { legal } from "../web/legal";
import { levelsFragment } from "../web/levels";
import { LIVE_LIQUIDATION_VENUES } from "../web/liquidation-feeds";
import { replayAsset } from "../web/liquidation-replay";
import {
  ASSET_LIQUIDATION_TABS,
  liquidations,
  liquidationsOverview,
  liquidationsPanel,
  marketLiquidationText,
  OVERVIEW_LIQUIDATION_TABS,
} from "../web/liquidations";
import { isLocalizable, localizedPath } from "../web/locale-path";
import { isMacroPanel, MACRO_NEEDS, type MacroPanel, macroFragment } from "../web/macro";
import { MODEL_PRICES_PATH, modelPricesFragment, modelPricesResponse } from "../web/model-prices";
import {
  NARRATOR_KEEP,
  NARRATOR_PATH,
  narrate,
  narratorFeed,
  narratorHour,
  narratorResponse,
  narratorSince,
  parseNarratorBook,
} from "../web/narrator";
import * as pages from "../web/pages";
import { assetHref } from "../web/pages";
import { press } from "../web/press";
import { referralCta } from "../web/referral";
import { referralLinks } from "../web/referral-links";
import { sentiment } from "../web/sentiment";
import { settings } from "../web/settings";
import { CARD_PATH, settledCardPage } from "../web/settled-card-page";
import { telegramAlerts } from "../web/telegram-alerts";
import { tos } from "../web/tos";
import { PNL_WINDOW_OF, WINNERS_ROWS } from "../web/trader";
import { VENUE_BY_ID } from "../web/venues";
import { whalesNearMark } from "../web/whale-map";
import { whales, whaleVenueName } from "../web/whales";
import { A2A_PATH, agentCard, handleA2a } from "./a2a";
import { type Plan, upgradeUrl } from "./agent-access";
import type { BetsSource } from "./bets";
import {
  barHoursFor,
  CASCADE_BAR_MINUTES,
  cascadeReplayRange,
  cascadeView,
  findCascades,
} from "./cascades";
import {
  type DataSource,
  isCvdSnapshotUnavailable,
  type LiquidationEvent,
  type LiquidationMap,
  type MarketRow,
  RATE_PAIRS,
  STALE_MS,
} from "./data";
import { type Referral, requestGeo } from "./geo";
import { richChain } from "./holdings-data";
import type { HyperliquidSource } from "./hyperliquid";
import { handleMcp, MCP_PATH, mcpServerCard } from "./mcp";
import type { ModelPricesSource } from "./model-prices";
import {
  AUTH_MD,
  aiCatalog,
  apiCatalog,
  openApiSpec,
  protectedResource,
  SKILL_PATH,
  skillMd,
  skillsIndex,
} from "./openapi";
import {
  buildOutlook,
  OUTLOOK_BAR_MINUTES,
  OUTLOOK_WINDOW_HOURS,
  openInterestWeightedApr,
} from "./outlook";
import {
  arbitrageToQuery,
  asksForGamma,
  type BacktestParams,
  CONVERGENCE_WINDOWS,
  CVD_INTERVAL_KEYS,
  CVD_INTERVALS,
  type CvdInterval,
  DEFAULT_FILTERS,
  DEFAULT_LIQUIDATION_ASSETS,
  filtersToQuery,
  HEATMAP_MIN_VENUES,
  heatmapToQuery,
  LARGEST_FLOORS,
  LARGEST_ROWS,
  LIQUIDATION_BAND_REACH,
  LIQUIDATION_BANDS,
  LIQUIDATION_PANELS,
  LIQUIDATION_WINDOWS,
  liquidationsToQuery,
  liquidationVenues,
  MAX_HEATMAP_LIMIT,
  parseArbitrageParams,
  parseBacktestDays,
  parseBacktestParams,
  parseConvergenceParams,
  parseCvdHistoryParams,
  parseCvdParams,
  parseFundFlowParams,
  parseGammaParams,
  parseHeatmapParams,
  parseLiquidationAssetParams,
  parseLiquidationParams,
  parseScreenerFilters,
  parseSentimentParams,
  parseWhaleParams,
  SENTIMENT_WINDOWS,
  WHALE_FLOORS,
  WHALE_INTERVALS,
} from "./params";
import { type PredictSource, predictionQuery } from "./predict-fun";
import { PREDICTION_QUERY_HINT, PREDICTION_STATS_PATH, predictionStats } from "./prediction-stats";
import { contentSecurityPolicy } from "./security-headers";
import type { SettledCard } from "./settled-card";
import {
  type CardMiss,
  cardById,
  cardForAsset,
  cardHistory,
  cardHistoryRange,
  cardsCsv,
  cardsList,
  parseCardAsset,
  parseCardClass,
} from "./settled-card-api";
import type { Study } from "./settled-insights";

export interface AppDeps {
  publicStudy?: () => Promise<Study | null>;
  data: DataSource;
  /**
   * Which gate state the caller is in (app/agent-access.ts). Absent means anonymous. The card's
   * history, bulk and CSV live on the paid plan, and this is what tells the route so; the rate
   * limiter has already been applied above, in index.ts.
   */
  agentPlan?: Plan;
  now: () => number;
  log?: (message: string) => void;
  /**
   * Per-colo rate limit: resolves true when the request may proceed. Absent means no limit, which
   * is the case in tests and in local dev.
   */
  rateLimit?: (key: string) => Promise<boolean>;
  /** Venue id to referral link and code, from REFERRAL_LINKS. Absent or empty means no page shows a CTA. */
  referrals?: Readonly<Record<string, Referral>>;
  /**
   * The language pages render in, chosen in index.ts before the cache is consulted because it is part
   * of the cache key. Absent means English. The JSON API is never translated.
   */
  locale?: Locale;
  /**
   * True when index.ts found a good member pass on a member tab's request (app/live-pass.ts
   * MEMBER_PANELS): that tab is rendered with its data rather than locked. Absent means locked.
   */
  member?: boolean;
  /**
   * Hyperliquid's own public reads (app/hyperliquid.ts), for the member Top traders tab. Absent means
   * that tab says the leaderboard could not be read.
   */
  hyperliquid?: HyperliquidSource;
  /**
   * Market reads for the homepage's prediction section (app/bets.ts). Absent means that section
   * says the markets could not be read.
   */
  bets?: BetsSource;
  /**
   * OpenRouter's model token prices for the homepage chart (app/model-prices.ts). Absent means that
   * section says the prices could not be read.
   */
  modelPrices?: ModelPricesSource;
  /** Predict.fun's current crypto rounds, shared across all Worker locations. */
  predict?: PredictSource;
}

const PAGE_MAX_AGE = 30;
const API_MAX_AGE = 15;
/**
 * Letters and digits in any script, plus . _ -. It was ASCII-only, which 404ed every asset page for
 * the tickers venues list in Chinese -- 龙虾, 牛来, 币安人生 -- while the site's own tables linked
 * to them: measured 2026-09-17, the homepage's /pair/龙虾 and three /cvd rows were dead links.
 * Still no slash, dot-dot is harmless as a single segment, and the length bound is unchanged.
 */
const ASSET_PATTERN = /^[\p{L}\p{N}._-]{1,40}$/u;

interface AssetAddress {
  asset: string;
  /** Null when the URL names no class: the data layer resolves it (crypto first, else deepest). */
  assetClass: AssetClass | null;
}

/**
 * Reads an asset address from the path segments after the route name: `BB`, or `equity/BB`.
 *
 * The class is a path segment rather than a query parameter so that the pages' existing
 * `?long=&short=` links keep working unchanged. Null for anything malformed, which each route
 * answers exactly as it answers an asset nobody lists.
 */
function assetAddress(parts: readonly string[]): AssetAddress | null {
  const [first, second] = parts;
  if (parts.length === 1 && first !== undefined) {
    return ASSET_PATTERN.test(first) ? { asset: first.toUpperCase(), assetClass: null } : null;
  }
  if (parts.length === 2 && first !== undefined && second !== undefined) {
    const assetClass = ASSET_CLASSES.find((c) => c === first.toLowerCase());
    return assetClass && ASSET_PATTERN.test(second)
      ? { asset: second.toUpperCase(), assetClass }
      : null;
  }
  return null;
}

/** The asset's name for a not-found message, even when the address did not parse. */
const askedAsset = (parts: readonly string[]) => (parts.at(-1) ?? "").toUpperCase();
/** Rows in the homepage's verified ranking, and in /v1/verified. The original plan asked for ten. */
const VERIFIED_LIMIT = 10;

/** How long after the hour the narrator's liquidation line waits before reading that hour's window. */
export const NARRATOR_LIQ_SETTLE_MS = 2 * 60_000;

/**
 * The narrator's liquidation line for one hour: the whole market's map and its single biggest close,
 * over the 24 hours up to `hour`. Everything in it is fixed by the hour, so it is read once per isolate
 * and kept for that hour; a failed read is not kept, so the next poll tries again. Only finished
 * answers are kept, never a read in flight (a promise shared across requests hangs them).
 */
let narratorLiqKept: {
  hour: number;
  map: LiquidationMap;
  biggest: LiquidationEvent | null;
} | null = null;

async function narratorLiquidations(
  data: DataSource,
  hour: number,
): Promise<{ map: LiquidationMap; biggest: LiquidationEvent | null } | null> {
  if (narratorLiqKept?.hour === hour) return narratorLiqKept;
  const { hours, bucketHours } = LIQUIDATION_WINDOWS["24h"];
  const until = new Date(hour);
  const [map, biggest] = await Promise.all([
    data.liquidationMap({ windowHours: hours, bucketHours, assets: 3, until }).catch(() => null),
    data
      .largestLiquidations({
        windowHours: hours,
        base: null,
        assetClass: null,
        venues: null,
        order: "size",
        minUsd: 0,
        limit: 1,
        until,
      })
      .then((rows) => rows[0] ?? null)
      .catch(() => undefined),
  ]);
  // A map that failed leaves no line; a biggest close that failed would drop a sentence, so neither
  // is kept and the next poll reads the hour again.
  if (!map) return null;
  if (biggest === undefined) return { map, biggest: null };
  narratorLiqKept = { hour, map, biggest };
  return narratorLiqKept;
}

/** Tests only: forget the kept hour, as a fresh isolate would. */
export function forgetNarratorLiquidations(): void {
  narratorLiqKept = null;
}

/** Public site and JSON API. Probe routes are handled before this in index.ts. */
export async function handleApp(request: Request, deps: AppDeps): Promise<Response> {
  const url = new URL(request.url);
  const path = url.pathname.length > 1 ? url.pathname.replace(/\/+$/, "") : "/";
  const now = deps.now();
  const locale = deps.locale ?? DEFAULT_LOCALE;
  // A render is handed over rather than its result, so that every string in it -- the not-found
  // messages built below included -- is produced inside the reader's language (web/i18n.ts).
  const page = (render: () => string, status = 200) =>
    htmlResponse(withLocale(locale, render), status);

  // MCP's transport is POST-only here: there is no server-to-client stream to open with a GET.
  if (path === MCP_PATH && request.method === "POST") {
    if (!(await withinRate(deps, request, "mcp"))) {
      return retryLater(json({ error: "rate_limited" }, 429, 0));
    }
    try {
      return await handleMcp(request, deps.data, deps.now, deps.predict);
    } catch (error) {
      deps.log?.(`${path}: ${error instanceof Error ? error.message : String(error)}`);
      return json({ error: "data_unavailable" }, 503, 0);
    }
  }

  // The POSTs: an A2A agent's question, answered from the same reads as the pages. They change nothing.
  if (path === A2A_PATH && request.method === "POST") {
    if (!(await withinRate(deps, request, "a2a"))) {
      return retryLater(json({ error: "rate_limited" }, 429, 0));
    }
    try {
      return await handleA2a(request, deps.data, now);
    } catch (error) {
      deps.log?.(`${path}: ${error instanceof Error ? error.message : String(error)}`);
      return json({ error: "data_unavailable" }, 503, 0);
    }
  }

  // Neither endpoint has anything for a GET: MCP opens no server-to-client stream here, and the spec
  // asks for a 405 in that case, which a client takes as "carry on with POSTs". A 404 page made some
  // clients report the server as broken. A person who opens the URL in a browser saw a blank page,
  // so a GET that asks for HTML (a client asks for JSON or an event stream) goes to the page that
  // explains the endpoint.
  if (path === MCP_PATH || path === A2A_PATH) {
    if ((request.headers.get("accept") ?? "").includes("text/html")) {
      return new Response(null, {
        status: 302,
        headers: {
          location: `${AGENTS_PATH}#${path === MCP_PATH ? "start" : "a2a"}`,
          "cache-control": "no-store",
          vary: "accept",
        },
      });
    }
    return new Response(null, {
      status: 405,
      headers: { allow: "POST", "cache-control": "no-store", vary: "accept" },
    });
  }

  // Read-only: nothing else on the site or the API accepts a write.
  if (request.method !== "GET" && request.method !== "HEAD") {
    return json({ error: "method_not_allowed" }, 405, 0);
  }

  try {
    let segments: string[];
    try {
      segments = path.split("/").filter(Boolean).map(decodeURIComponent);
    } catch (error) {
      if (!(error instanceof URIError)) throw error;
      return path.startsWith("/data/") || path.startsWith("/v1/")
        ? json({ error: "bad_request" }, 400, 0)
        : page(() => pages.notFound(path, now), 404);
    }
    // The app manifest, its icons and the shared stylesheet: no data, so ahead of every read.
    const installable = installAsset(path);
    if (installable) return installable;
    const stylesheet = siteCssAsset(path);
    if (stylesheet) return stylesheet;
    // The trading chart's library (web/kchart.ts), served from here so the policy needs no new origin.
    const library = lwcAsset(path);
    if (library) return library;
    const replay = replayAsset(path);
    if (replay) return replay;

    if (segments[0] === "data" && segments[1] === "liquidation-replay") {
      const address = assetAddress(segments.slice(2, -1));
      const id = segments.at(-1) ?? "";
      const at = /^\d{13}$/.test(id) ? Number(id) : 0;
      const { hours } = LIQUIDATION_WINDOWS[parseLiquidationParams(url.searchParams).window];
      if (!address?.assetClass || !at || at % 60_000 || at <= now - hours * 3_600_000 || at > now) {
        return json({ error: "invalid_replay" }, 400, 0);
      }

      const scope = { base: address.asset, assetClass: address.assetClass };
      const read = await deps.data.liquidationCascades({ ...scope, windowHours: hours });
      const event = findCascades(read).find((cascade) => cascade.start.getTime() === at);
      if (!event) return json({ error: "cascade_not_found" }, 404, 0);

      const range = cascadeReplayRange(event, now);
      const { fromMs, toMs } = range;
      const venue = url.searchParams.get("venue");
      const symbol = url.searchParams.get("market");
      const ref =
        venue && /^[a-z0-9-]{1,40}$/.test(venue) && symbol && symbol.length <= 64
          ? { venue, symbol }
          : null;
      const [flows, prices] = await Promise.all([
        deps.data.liquidationReplay({ ...scope, fromMs, toMs }),
        deps.data
          .cvdHistory({
            ...scope,
            fromMs,
            toMs,
            ref,
            barMinutes: CASCADE_BAR_MINUTES,
          })
          .catch(() => null),
      ]);
      // If the source named by the tab has no candle in the interval, leave the price pane blank.
      // Swapping to another exchange would make its replay and the reaction table disagree.
      const namedPrices = ref
        ? (prices ?? []).filter(
            (bar) => bar.price_venue === ref.venue && bar.price_symbol === ref.symbol,
          )
        : (prices ?? []);
      return json(
        {
          ...range,
          priceVenue: namedPrices[0]?.price_venue ?? null,
          priceSymbol: namedPrices[0]?.price_symbol ?? null,
          candles: kBars(namedPrices).map((bar) => bar.slice(0, 5)),
          flows: flows.map((bar) => [
            bar.bucket_start.getTime(),
            bar.long_usd,
            bar.short_usd,
            bar.events,
          ]),
        },
        200,
        prices === null || range.end + 90 * 60_000 > now ? 30 : 3600,
      );
    }

    // One page of an asset's CVD bars, for the trading chart dragged back past what the page shipped.
    // A page that ended a quarter of an hour ago is final -- OKX's last revision lands ~7.5 minutes
    // after its bucket -- so it is kept an hour; the newest page, a minute, like the page itself.
    // /data/cvd is its address from before the page was renamed, for a tab still open on the old page.
    if (path === "/data/chart" || path === "/data/cvd") {
      const asked = parseCvdHistoryParams(url.searchParams, now);
      if (!asked) return json({ error: "bad_request" }, 400, 0);
      const bars = await deps.data.cvdHistory({
        base: asked.asset,
        assetClass: asked.assetClass,
        barMinutes: asked.barMinutes,
        fromMs: asked.fromMs,
        toMs: asked.toMs,
        ref: asked.ref,
        spot: asked.spot,
      });
      return Response.json(
        { from: asked.fromMs, to: asked.toMs, ref: kRef(bars), bars: kBars(bars) },
        {
          headers: {
            "cache-control": `public, max-age=${asked.toMs < now - 900_000 ? 3600 : 60}`,
            "x-robots-tag": "noindex, nofollow",
          },
        },
      );
    }

    // The Chart page's fund-flow dropdown (web/fund-flow.ts): one asset's spot and futures taker flow
    // over each window from 5 minutes to 30 days, and its market cap. Read when the dropdown opens;
    // the newest bucket moves every five minutes, so the edge keeps an answer a minute.
    if (path === FUND_FLOW_PATH) {
      const asked = parseFundFlowParams(url.searchParams);
      if (!asked) return json({ error: "bad_request" }, 400, 0);
      const flow = await deps.data.fundFlow({ base: asked.asset, assetClass: asked.assetClass });
      return Response.json(
        { asset: asked.asset, asset_class: asked.assetClass, ...flow },
        { headers: { "cache-control": "public, max-age=60", "x-robots-tag": "noindex, nofollow" } },
      );
    }

    // The market narrator's list (web/narrator.ts), fetched by the masthead strip after the page loads
    // and every minute after: the book's reads since yesterday's UTC midnight told as events, in the
    // reader's language. Kept a minute at the edge; the gamma job writes every five.
    if (path === NARRATOR_PATH) {
      const book = parseNarratorBook(url.searchParams.get("book"));
      if (!book) return json({ error: "bad_request" }, 400, 0);
      // With it, the whole market's last day of liquidations, once an hour; a failed read of those
      // leaves the book's own lines.
      // The line is the 24 hours up to the hour it is stamped with, read a couple of minutes after that
      // hour so the last closes have landed; every read in the hour is then the same, so it is read
      // once per isolate (narratorLiquidations) rather than on every page's minute poll.
      const stamp = narratorHour(now - NARRATOR_LIQ_SETTLE_MS);
      const [reads, liq] = await Promise.all([
        deps.data.gammaReads({ currency: book, since: narratorSince(now) }),
        narratorLiquidations(deps.data, stamp),
      ]);
      const entries = narrate(reads).slice(-NARRATOR_KEEP);
      return narratorResponse(
        withLocale(locale, () => {
          const text = liq ? marketLiquidationText(liq.map, liq.biggest) : null;
          return narratorFeed(book, entries, text === null ? [] : [{ at: stamp, text }]);
        }),
      );
    }

    // The homepage's "What the crowd is betting on" (web/bets.ts), loaded after the page: the pinned
    // event and Polymarket's and Kalshi's busiest, read at most every five minutes per location and
    // kept five at the edge. A failed read is a 503 the edge cache answers with its last good copy.
    if (path === BETS_PATH) {
      const read = deps.bets ? await deps.bets.bets().catch(() => null) : null;
      return betsResponse(read ? withLocale(locale, () => betsFragment(read)) : null);
    }

    // The homepage's AI model token price chart (web/model-prices.ts), loaded after the page from
    // OpenRouter's public models list. Kept five minutes at the edge, like the read behind it.
    if (path === MODEL_PRICES_PATH) {
      const read = deps.modelPrices ? await deps.modelPrices.prices().catch(() => null) : null;
      return modelPricesResponse(read ? withLocale(locale, () => modelPricesFragment(read)) : null);
    }

    // The site-wide search's asset list (web/command.ts), fetched when a reader first opens it. The
    // edge keeps it five minutes: a new listing waits that long to be found, and the query runs a few
    // times an hour rather than once per search.
    if (path === SEARCH_PATH) {
      const [rows, levels] = await Promise.all([
        deps.data.searchIndex(),
        // The index levels are an extra: a failed read leaves the tickers searchable.
        deps.data.indexLevels().catch(() => []),
      ]);
      // The currency pairs no exchange trades are on the Chart page as their interbank rate
      // (data.ts RATE_PAIRS), so they are found here too: a row with no venues, which the overlay
      // opens on the Chart alone. One a venue has started to trade is its market row instead.
      const rated = RATE_PAIRS.filter(
        (pair) => !rows.some((row) => row.asset_class === "fx" && row.base === pair),
      ).map((base) => ({
        base,
        asset_class: "fx" as const,
        venues: 0,
        open_interest_usd: null,
        quoted: false,
        whale_venue: null,
      }));
      return new Response(searchJson([...rows, ...rated], levels), {
        headers: {
          "content-type": "application/json; charset=utf-8",
          "cache-control": "public, max-age=300",
          "x-robots-tag": "noindex, nofollow",
        },
      });
    }

    if (path === "/") {
      const rankings = deps.data.homeRankings
        ? deps.data.homeRankings(VERIFIED_LIMIT).catch((error) => {
            deps.log?.(
              `verified ranking unavailable: ${error instanceof Error ? error.message : String(error)}`,
            );
            return { verified: [], best: null };
          })
        : Promise.all([
            // Compatibility for alternate data sources used by local tools and tests.
            deps.data.verifiedPairs(VERIFIED_LIMIT).catch((error) => {
              deps.log?.(
                `verified ranking unavailable: ${error instanceof Error ? error.message : String(error)}`,
              );
              return [];
            }),
            deps.data.bestVerifiedPair().catch((error) => {
              deps.log?.(
                `headline pair unavailable: ${error instanceof Error ? error.message : String(error)}`,
              );
              return null;
            }),
          ]).then(([verified, best]) => ({ verified, best }));
      const [overview, pairs, homeRankings] = await Promise.all([
        deps.data.overview(),
        deps.data.screener({ ...DEFAULT_FILTERS, limit: 12 }),
        // Precomputed nightly, so this is one indexed read rather than ~650 replays per request.
        // Fail-soft because this ranking is an extra section, not the live spreads table.
        rankings,
      ]);
      return page(() => pages.home({ overview, pairs, ...homeRankings, now }));
    }

    if (path === "/screener") {
      const filters = parseScreenerFilters(url.searchParams);
      const [overview, pairs] = await Promise.all([
        deps.data.overview(),
        // The one screener view that names a flipped leg's side, so it alone pairs an FX market
        // quoted the other way round (data.ts PairingOptions).
        deps.data.screener(filters, { crossFx: true }),
      ]);
      const response = page(() => pages.screener({ overview, pairs, filters, now }));
      // Search results have started surfacing sortable/filter variants of this live table. They
      // already canonicalize to /screener; noindex keeps those temporary views out of the index.
      if (url.search) response.headers.set("x-robots-tag", "noindex, follow");
      return response;
    }

    // Renamed from /heatmap: every other nav item is a plain noun naming its contents, and
    // "heatmap" in perp trading means a liquidation heatmap, which Phase 4 may yet build. The old
    // paths redirect rather than 404, and the internal identifiers keep the heatmap spelling
    // because the rendering genuinely is one.
    if (path === "/heatmap") return redirect(`/rates${url.search}`);
    if (path === "/v1/heatmap") return redirect(`/v1/rates${url.search}`);

    if (path === "/rates") {
      const params = parseHeatmapParams(url.searchParams);
      const gammaParams = parseGammaParams(url.searchParams);
      // The Gamma Exposure tab, read for its own `?panel=gamma` (what the placeholder and the tab's
      // switches load) or when the address names its choices. A failed read says so in the tab --
      // before the collector's migration 034 and the web role's grant, every read fails -- rather than
      // taking the grid down with it.
      const readGamma = () =>
        deps.data.gamma(gammaParams).catch((error) => {
          deps.log?.(
            `gamma unavailable: ${error instanceof Error ? error.message : String(error)}`,
          );
          return null;
        });
      if (url.searchParams.get("panel") === "gamma") {
        const gamma = await readGamma();
        return page(() =>
          gammaFragment({ data: gamma, params: gammaParams, heatmap: params, now }),
        );
      }
      // The Delta, Vega and Theta tabs read the same book as gamma's (collector migration 047).
      const greekTab = url.searchParams.get("panel");
      if (isGreek(greekTab)) {
        const gamma = await readGamma();
        return page(() =>
          greekFragment(greekTab, { data: gamma, params: gammaParams, heatmap: params, now }),
        );
      }
      // The IV Walls and Ceiling & Floor tabs: the book's nearest expiry, its days and its measured
      // history (collector migration 045), each tab read for its own `?panel=`. A failed read says so.
      const levelsTab = url.searchParams.get("panel");
      if (levelsTab === "ivwalls" || levelsTab === "levels") {
        const levels = await deps.data.levels({ currency: gammaParams.currency }).catch((error) => {
          deps.log?.(
            `levels unavailable: ${error instanceof Error ? error.message : String(error)}`,
          );
          return null;
        });
        return page(() =>
          levelsFragment(levelsTab, { data: levels, params: gammaParams, heatmap: params, now }),
        );
      }
      // The macro tabs, each read for its own `?panel=<tab>` alone; `?macro=<tab>` fills that one in
      // the page, for a reader without JavaScript. A failed read says so in the tab, as gamma's does.
      const readMacro = (panel: MacroPanel) =>
        deps.data.macro(MACRO_NEEDS[panel]).catch((error) => {
          deps.log?.(
            `macro ${panel} unavailable: ${error instanceof Error ? error.message : String(error)}`,
          );
          return null;
        });
      const askedPanel = url.searchParams.get("panel");
      // The prediction-market tabs (web/crowd.ts), each read for its own `?panel=`; a failed read
      // says so in the tab.
      if (isCrowdPanel(askedPanel)) {
        const read = askedPanel === "crowd" ? deps.data.predictions() : deps.data.btcOdds();
        const data = await (read as Promise<unknown>).catch((error) => {
          deps.log?.(
            `${askedPanel} unavailable: ${error instanceof Error ? error.message : String(error)}`,
          );
          return null;
        });
        return page(() => crowdFragment(askedPanel, data as never, now));
      }
      // The World indexes tab (web/indexes.ts), read for its own `?panel=`.
      if (askedPanel === INDEX_PANEL) {
        const data = await deps.data.indexLevels().catch((error) => {
          deps.log?.(
            `indexes unavailable: ${error instanceof Error ? error.message : String(error)}`,
          );
          return null;
        });
        return page(() => indexesFragment(data, now));
      }
      if (isMacroPanel(askedPanel)) {
        const data = await readMacro(askedPanel);
        return page(() => macroFragment(askedPanel, data, now));
      }
      const askedMacro = url.searchParams.get("macro");
      const macroTab = isMacroPanel(askedMacro) ? askedMacro : null;
      const [overview, cells, gamma, macroData] = await Promise.all([
        deps.data.overview(),
        deps.data.heatmap({
          ...params,
          timestamps: true,
          minVenues: params.symbol || params.venueIds ? 1 : HEATMAP_MIN_VENUES,
        }),
        asksForGamma(url.searchParams) ? readGamma() : undefined,
        macroTab ? readMacro(macroTab) : undefined,
      ]);
      const macro = macroTab ? { panel: macroTab, data: macroData ?? null } : undefined;
      const response = page(() =>
        pages.heatmap({ overview, cells, params, gamma, gammaParams, macro, now }),
      );
      if (params.symbol || params.venueIds) response.headers.set("x-robots-tag", "noindex, follow");
      return response;
    }

    // The phase's actual title: where one venue's bid sits above another's ask. Only three venues
    // publish top of book, so this reads far fewer rows than the rates grid.
    if (path === "/arbitrage") {
      const params = parseArbitrageParams(url.searchParams);
      const [overview, rows] = await Promise.all([
        deps.data.overview(),
        deps.data.arbitrage(params, { crossFx: true }),
      ]);
      return page(() => pages.arbitrage({ overview, rows, params, now }));
    }

    // The page was /cvd until 2026-10-28, when it became Chart (price, spot and futures CVD, and
    // their delta). Every old address, asset and query included, moves for good to the same place.
    if (path === "/cvd" || segments[0] === "cvd") {
      return new Response(null, {
        status: 301,
        headers: {
          location: `/chart${path.slice("/cvd".length)}${url.search}`,
          "cache-control": "public, max-age=86400",
        },
      });
    }

    // Every polled asset's taker flow in the table, and one asset charted above it -- BTC unless the
    // address names another, so /chart opens on the market's reference asset rather than an empty
    // chart.
    if (
      path === "/chart" ||
      (segments[0] === "chart" && (segments.length === 2 || segments.length === 3))
    ) {
      const address = segments.length > 1 ? assetAddress(segments.slice(1)) : null;
      if (segments.length > 1 && !address) {
        return page(
          () =>
            pages.notFound(
              path,
              now,
              tr("{asset} is not an asset address.", { asset: askedAsset(segments) }),
            ),
          404,
        );
      }
      const params = parseCvdParams(url.searchParams);
      const { hours, barMinutes } = CVD_INTERVALS[params.interval];
      const asset = address?.asset ?? "BTC";
      const wantDetail = params.view === "detail";
      // The Detail view's reads, beside the page's: the asset's flow over every interval's span and
      // by exchange, and its live markets. Read for the address's class, crypto for one naming none,
      // and again below in the rare case the asset resolves to another class.
      const guess = address?.assetClass ?? "crypto";
      const readDetail = async (assetClass: AssetClass) => {
        const [detailFlow, markets] = await Promise.all([
          deps.data.cvdDetail({
            base: asset,
            assetClass,
            windowHours: hours,
            spans: CVD_INTERVAL_KEYS.map((key) => CVD_INTERVALS[key].hours),
          }),
          deps.data.asset(asset, assetClass),
        ]);
        return { flow: detailFlow, markets };
      };
      // The spot ETFs' daily flows, pinned on the price (crypto only: a stock's ETFs are not read).
      // Fail-soft: the chart is the page, the pins an extra. The Detail view draws no chart.
      const etfAsset = guess === "crypto" && !wantDetail;
      const bahtPair =
        /^(?:THB[A-Z]{3}|[A-Z]{3}THB)$/.test(asset) && (!address?.assetClass || guess === "fx");
      const [overview, flow, etf, early, baht] = await Promise.all([
        deps.data.overview(),
        deps.data.cvd({
          windowHours: hours,
          barMinutes,
          base: asset,
          assetClass: address?.assetClass ?? null,
        }),
        etfAsset
          ? deps.data.etfFlows(asset).catch((error) => {
              deps.log?.(`etf flows: ${error instanceof Error ? error.message : String(error)}`);
              return null;
            })
          : null,
        wantDetail ? readDetail(guess) : null,
        bahtPair ? deps.data.bahtSpot().catch(() => null) : null,
      ]);
      if (address && flow.asset_class === null) {
        return page(
          () => pages.notFound(path, now, tr("No live market for {asset}.", { asset })),
          404,
        );
      }
      const detail =
        wantDetail && flow.asset_class !== null && flow.asset_class !== guess
          ? await readDetail(flow.asset_class)
          : early;
      return page(() =>
        cvd({
          overview,
          cvd: flow,
          asset,
          params,
          now,
          etf,
          detail,
          baht: bahtPair && flow.asset_class === "fx" ? baht : undefined,
        }),
      );
    }

    // Whale orders: /whales is BTC, /whales/<asset> (or /whales/<class>/<asset>) one of the forty
    // markets the collector keeps a Binance book for. An asset outside the forty is a 404 that says
    // so, unless the feed has not ranked any yet, which the page explains instead.
    if (
      path === "/whales" ||
      (segments[0] === "whales" && (segments.length === 2 || segments.length === 3))
    ) {
      const address = segments.length > 1 ? assetAddress(segments.slice(1)) : null;
      if (segments.length > 1 && !address) {
        return page(
          () =>
            pages.notFound(
              path,
              now,
              tr("{asset} is not an asset address.", { asset: askedAsset(segments) }),
            ),
          404,
        );
      }
      const params = parseWhaleParams(url.searchParams);
      const { hours, barMinutes } = WHALE_INTERVALS[params.interval];
      const asset = address?.asset ?? "BTC";
      // The option book drawn over the chart (whales.ts GEX switch), read alongside when the ticker
      // has one; the market's class is checked once the book is in. A failed read only leaves the
      // switch out.
      const gexBook = gammaBookFor(
        asset,
        address?.assetClass ?? (asset === "BTC" || asset === "ETH" ? "crypto" : "equity"),
      );
      const [overview, book, gex] = await Promise.all([
        deps.data.overview(),
        deps.data.whales({
          venue: params.venue,
          base: asset,
          assetClass: address?.assetClass ?? null,
          windowHours: hours,
          barMinutes,
          pulled: params.pulled,
          ...(url.searchParams.has("wall") ? { wallKey: url.searchParams.get("wall") ?? "" } : {}),
        }),
        gexBook ? deps.data.gamma({ currency: gexBook, scope: "all" }).catch(() => null) : null,
      ]);
      if (address && book.markets.length > 0 && book.market === null) {
        return page(
          () =>
            pages.notFound(
              path,
              now,
              tr("{asset} is not one of the markets tracked on {venue}.", {
                asset: esc(asset),
                venue: whaleVenueName(params.venue),
              }),
            ),
          404,
        );
      }
      const assetClass = book.market?.asset_class ?? address?.assetClass ?? "crypto";
      const gamma = gex && gammaBookFor(asset, assetClass) === gex.currency ? gex : null;
      return page(() => whales({ overview, whales: book, asset, assetClass, params, gamma, now }));
    }

    // One asset page and one market-wide overview: /liquidations and /liquidations/<asset> carry
    // the asset-scoped tabs (with the header asset picker), and /liquidations/overview carries the
    // market-wide views (largest, top traders, vs OI, asset timeline, all cascades).
    const overviewPage = path === "/liquidations/overview";
    if (
      overviewPage ||
      path === "/liquidations" ||
      (segments[0] === "liquidations" && (segments.length === 2 || segments.length === 3))
    ) {
      const address = !overviewPage && segments.length > 1 ? assetAddress(segments.slice(1)) : null;
      const asked =
        !overviewPage && segments.length > 1 ? (address?.asset ?? askedAsset(segments)) : null;
      if (!overviewPage && segments.length > 1 && !address) {
        return page(
          () =>
            pages.notFound(
              path,
              now,
              tr("{asset} is not an asset address.", { asset: asked ?? "" }),
            ),
          404,
        );
      }
      const params = parseLiquidationParams(url.searchParams);
      const venues = liquidationVenues(params);
      const assetParams = parseLiquidationAssetParams(url.searchParams);
      const { hours, bucketHours, sideMinutes } = LIQUIDATION_WINDOWS[params.window];
      // `?panel=<tab>` asks for one tab on its own, which is what a lazy tab loads itself from, and
      // what the map tab reloads itself from when the reader picks venues (LQ_VENUE_SCRIPT).
      const askedPanel = url.searchParams.get("panel");
      const pagePanels = overviewPage ? OVERVIEW_LIQUIDATION_TABS : ASSET_LIQUIDATION_TABS;
      const panel =
        LIQUIDATION_PANELS.find(
          (id) => id === askedPanel && (pagePanels as readonly string[]).includes(id),
        ) ?? null;
      const activeTab = overviewPage ? (panel ?? "largest") : panel;
      const [overview, map] = await Promise.all([
        deps.data.overview(),
        deps.data.liquidationMap({
          windowHours: hours,
          bucketHours,
          assets: params.assets,
          ...(venues && { venues }),
        }),
      ]);
      // With no asset in the address the per-asset tabs show the day's busiest, which is the row a
      // reader would have clicked anyway.
      const busiest = map.assets[0];
      const wanted: { asset: string; assetClass: AssetClass | null } | null = overviewPage
        ? null
        : address
          ? { asset: address.asset, assetClass: address.assetClass }
          : busiest
            ? { asset: busiest.asset, assetClass: busiest.asset_class }
            : null;
      // What this render reads beyond the map. The per-asset read when a tab that draws it is asked
      // for, when the address names an asset (that page opens on its prices), or when the query
      // carries a control that only those tabs have -- a reader who just clicked Zoom out should
      // land on a drawn tab, not a spinner. The week of bars only for the Odds tab itself.
      const wantsAsset =
        !overviewPage &&
        panel !== "cascades" &&
        wanted !== null &&
        ((panel !== null && panel !== "map" && panel !== "whales") ||
          address !== null ||
          assetParams.band !== null ||
          !assetParams.pending ||
          assetParams.zoom === "wide");
      // The Odds tab is a member tab since 2026-11-19 (owner: "the odd tab in the liquidation moves to
      // membership only tab"): its model is built only for a member's own request for it.
      const wantsOdds = deps.member === true && wanted !== null && panel === "odds";
      // The whale map is read for its own tab or for the bare page, which opens on it (owner,
      // 2026-11-10). An asset's own page opens on Prices, so the whale map is a hidden lazy tab
      // there; the summary it needs is read separately below. Do not let hidden-tab controls such
      // as wzoom/whale make an asset render wait for the full positions book.
      const wantsWhales =
        wanted !== null && (panel === "whales" || (panel === null && address === null));
      // The full Largest list is a lazy tab. The asset page's visible summary needs only its top row,
      // fetched separately below; loading fifty rows for a hidden tab made the initial page slower.
      const wantsLargest = activeTab === "largest";
      const largestScope = {
        windowHours: hours,
        base: address?.asset ?? null,
        assetClass: address?.assetClass ?? null,
      };
      const listed = {
        ...largestScope,
        venues,
        order: assetParams.order === "newest" ? ("time" as const) : ("size" as const),
        minUsd: assetParams.order === "newest" ? LARGEST_FLOORS[assetParams.min] : 0,
        limit: LARGEST_ROWS,
      };
      // A failed read of the bars or the funding leaves the Odds tab saying it has too little
      // history, not the page 500. A failed Largest read says so in its tab.
      // Cascades only for their own tab: a week of the asset's closes cut into minutes, and the price
      // bars around them only when there is a cascade to price.
      const wantsCascades = wanted !== null && activeTab === "cascades";
      // The member tabs' data only for a member's own request for that tab (index.ts checked the
      // pass); every other render ships them locked and reads nothing for them.
      const member = deps.member === true;
      const wantsHistory = member && wanted !== null && activeTab === "history";
      const wantsOi = member && activeTab === "oi";
      const wantsFeed = member && activeTab === "feed";
      const wantsWinners = member && activeTab === "winners";
      // The DeFi yields and lending-risk block lives on the paid History tab only (Insights): read
      // once per paid History request, never for the locked copy or any other member tab.
      const wantsDefi = member && activeTab === "history";
      const hyperliquid = deps.hyperliquid;
      const [
        assetMap,
        oddsBars,
        oddsMarkets,
        monthly,
        whales,
        whaleSummary,
        largest,
        biggestAlone,
        cascades,
        history,
        openInterest,
        feed,
        winners,
        trader,
        positioning,
        defi,
      ] = await Promise.all([
        wantsAsset && wanted
          ? deps.data.liquidationAsset({
              base: wanted.asset,
              assetClass: wanted.assetClass,
              windowHours: hours,
              bucketHours,
              bandPct: assetParams.band,
              bandChoices: LIQUIDATION_BANDS,
              ...(venues && { venues }),
              reach: LIQUIDATION_BAND_REACH,
              sideMinutes,
              pendingWide: assetParams.pending && assetParams.zoom === "wide",
            })
          : undefined,
        wantsOdds && wanted
          ? deps.data
              .assetBars({
                base: wanted.asset,
                assetClass: wanted.assetClass,
                windowHours: OUTLOOK_WINDOW_HOURS,
                barMinutes: OUTLOOK_BAR_MINUTES,
              })
              .catch(() => [])
          : [],
        wantsOdds && wanted ? deps.data.asset(wanted.asset, wanted.assetClass).catch(() => []) : [],
        wantsOdds && wanted
          ? deps.data
              .monthlyReturns({ base: wanted.asset, assetClass: wanted.assetClass })
              .catch(() => null)
          : undefined,
        wantsWhales && wanted
          ? deps.data
              .whalePositions({ base: wanted.asset, assetClass: wanted.assetClass })
              .catch(() => null)
          : undefined,
        address !== null && panel === null && wanted
          ? (deps.data.whaleSummary
              ? deps.data.whaleSummary({
                  base: wanted.asset,
                  assetClass: wanted.assetClass,
                  floorUsd: WHALE_FLOORS["1m"],
                })
              : deps.data
                  .whalePositions({ base: wanted.asset, assetClass: wanted.assetClass })
                  .then((positions) => whalesNearMark(positions, "1m"))
            ).catch(() => null)
          : undefined,
        wantsLargest ? deps.data.largestLiquidations(listed).catch(() => null) : undefined,
        panel === null && address !== null
          ? deps.data
              .largestLiquidations({
                ...largestScope,
                venues,
                order: "size",
                minUsd: 0,
                limit: 1,
              })
              .then((rows) => rows[0] ?? null)
              .catch(() => null)
          : undefined,
        wantsCascades && wanted
          ? deps.data
              .liquidationCascades({
                base: wanted.asset,
                assetClass: wanted.assetClass,
                windowHours: hours,
              })
              .then(async (read) => {
                const found = findCascades(read);
                const barHours = barHoursFor(found, now);
                const bars =
                  barHours > 0
                    ? await deps.data
                        .assetBars({
                          base: wanted.asset,
                          assetClass: wanted.assetClass,
                          windowHours: barHours,
                          barMinutes: CASCADE_BAR_MINUTES,
                        })
                        .catch(() => [])
                    : [];
                return cascadeView(read, found, bars, now);
              })
              .catch(() => null)
          : undefined,
        wantsHistory && wanted
          ? deps.data
              .liquidationHistory({
                base: wanted.asset,
                assetClass: wanted.assetClass,
                days: assetParams.span,
              })
              .catch(() => null)
          : undefined,
        wantsOi
          ? deps.data
              .openInterestByAsset(map.totals.map((total) => total.venue_id))
              .catch(() => null)
          : undefined,
        wantsFeed ? deps.data.recentCascades(hours).catch(() => null) : undefined,
        // The list: the leaderboard's top and what the whale tracker holds for them. Not when a
        // trader is opened, which reads that trader from Hyperliquid instead.
        wantsWinners && assetParams.trader === null
          ? (async () => {
              const board = hyperliquid ? await hyperliquid.leaders().catch(() => null) : null;
              const shown = board
                ? board.top[PNL_WINDOW_OF[assetParams.top]]
                    .slice(0, WINNERS_ROWS)
                    .map((leader) => leader.address)
                : [];
              const holdings = await deps.data.traderHoldings(shown).catch(() => null);
              return { board, holdings };
            })()
          : undefined,
        wantsWinners && assetParams.trader !== null && hyperliquid
          ? Promise.all([
              hyperliquid.trader(assetParams.trader),
              hyperliquid.leaders().catch(() => null),
            ]).then(([read, board]) => ({ read, board }))
          : undefined,
        // The Longs vs shorts tab's positioning strip, whenever that tab is drawn. A failed read
        // leaves the tab without the strip, not the page 500. An address without a class
        // (/liquidations/BTC, the page's own links) reads the class the figures are held under.
        wanted !== null && wantsAsset && panel === "sides"
          ? deps.data
              .positioning({
                base: wanted.asset,
                assetClass: wanted.assetClass,
                windowHours: hours,
                bucketMinutes: sideMinutes,
              })
              .catch(() => null)
          : undefined,
        wantsDefi ? deps.data.defiYields().catch(() => null) : undefined,
      ]);
      if (
        address &&
        (panel === "cascades"
          ? cascades?.asset_class === null
          : !assetMap || assetMap.asset_class === null)
      ) {
        return page(
          () =>
            pages.notFound(
              path,
              now,
              tr("No live market for {asset}, so nothing to band against.", { asset: asked ?? "" }),
            ),
          404,
        );
      }
      const view = {
        map,
        basePath: overviewPage ? "/liquidations/overview" : undefined,
        asset: wanted?.asset ?? null,
        addressed: address !== null,
        assetClass: cascades?.asset_class ?? address?.assetClass ?? null,
        assetMap: wanted === null ? null : assetMap,
        outlook:
          wanted === null
            ? null
            : !wantsOdds
              ? undefined
              : assetMap
                ? buildOutlook({
                    mark: assetMap.mark,
                    bars: oddsBars,
                    cells: assetMap.cells,
                    sides: assetMap.sides,
                    bandPct: assetMap.band_pct,
                    reach: LIQUIDATION_BAND_REACH,
                    fundingApr: openInterestWeightedApr(oddsMarkets),
                    sentimentScore: overview.sentiment_score,
                    now,
                  })
                : null,
        monthly: wanted === null ? null : !wantsOdds ? undefined : monthly,
        whales: wanted === null ? null : whales,
        whaleSummary: wanted === null ? null : whaleSummary,
        largest,
        cascades: wanted === null ? null : cascades,
        member,
        defi,
        history: wanted === null ? null : history,
        openInterest,
        feed,
        winners,
        trader,
        positioning:
          wanted === null
            ? null
            : positioning?.filter((v) => !venues || venues.includes(v.venue_id)),
        biggest: panel !== null ? undefined : (biggestAlone ?? null),
        params,
        assetParams,
        now,
      };
      if (panel !== null) return page(() => liquidationsPanel(view, panel));
      if (overviewPage) {
        return page(() => liquidationsOverview({ ...view, overview, active: "largest" }));
      }
      const study = await deps.publicStudy?.().catch(() => null);
      return page(() =>
        liquidations({ ...view, study, overview, active: address ? "price" : "whales" }),
      );
    }

    // Holdings (web/holdings.ts): the idea grid with its topics, each investor's page and each
    // stock's. A topic is read for its own `?panel=`, as the Rates page's tabs are. A failed read of
    // a topic says so in the tab; the grid and the pages fail like any page.
    if (path === "/holdings") {
      const askedPanel = url.searchParams.get("panel");
      // The Rich list's chain; an unknown one is Bitcoin's list rather than a 404.
      const chain = richChain(url.searchParams.get("chain"));
      if (isHoldingsPanel(askedPanel)) {
        const read = {
          investors: () => deps.data.holdingsCards().then((cards) => ({ cards })),
          stocks: () => deps.data.holdingsStocks().then((stocks) => ({ stocks })),
          moves: () => deps.data.holdingsMoves().then((moves) => ({ moves })),
          onchain: () => deps.data.holdingsOnchain().then((onchain) => ({ onchain })),
          richlist: () => deps.data.holdingsRichList(chain).then((richlist) => ({ richlist })),
        }[askedPanel];
        const data = await read().catch((error) => {
          deps.log?.(
            `holdings ${askedPanel} unavailable: ${error instanceof Error ? error.message : String(error)}`,
          );
          return null;
        });
        return page(() => holdingsFragment(askedPanel, data));
      }
      const [overview, cards] = await Promise.all([
        deps.data.overview(),
        deps.data.holdingsCards(),
      ]);
      return page(() => holdingsPage({ cards, overview, now, chain }));
    }
    if (segments[0] === "holdings" && segments[1] === "stock" && segments.length === 3) {
      const ticker = (segments[2] as string).toUpperCase();
      const notFound = () =>
        page(
          () => pages.notFound(path, now, tr("No tracked investor holds {ticker}.", { ticker })),
          404,
        );
      if (!/^[A-Z0-9][A-Z0-9.-]{0,15}$/.test(ticker)) return notFound();
      const [overview, stock] = await Promise.all([
        deps.data.overview(),
        deps.data.holdingsStock(ticker),
      ]);
      if (!stock) return notFound();
      return page(() => stockPageView({ stock, overview, now }));
    }
    if (segments[0] === "holdings" && segments.length === 2) {
      const slug = (segments[1] as string).toLowerCase();
      const notFound = () =>
        page(() => pages.notFound(path, now, tr("No investor {slug}.", { slug })), 404);
      if (!/^[a-z0-9][a-z0-9-]{0,63}$/.test(slug)) return notFound();
      const [overview, investor] = await Promise.all([
        deps.data.overview(),
        deps.data.holdingsInvestor(slug),
      ]);
      if (!investor) return notFound();
      return page(() => investorPage({ page: investor, overview, now }));
    }

    // One index's page (web/index-page.ts): any ticker the collector reads a level for.
    if (segments[0] === "indexes" && segments.length === 2) {
      const ticker = (segments[1] as string).toUpperCase();
      if (!/^[A-Z0-9]{1,16}$/.test(ticker)) {
        return page(() => pages.notFound(path, now, tr("No index {ticker}.", { ticker })), 404);
      }
      const [overview, detail] = await Promise.all([
        deps.data.overview(),
        deps.data.indexDetail(ticker, INDEX_PERPS[ticker] ?? null),
      ]);
      if (!detail) {
        return page(() => pages.notFound(path, now, tr("No index {ticker}.", { ticker })), 404);
      }
      return page(() => indexPage({ detail, overview, now }));
    }

    if (segments[0] === "price-pair" && (segments.length === 2 || segments.length === 3)) {
      const address = assetAddress(segments.slice(1));
      const asset = address?.asset ?? askedAsset(segments);
      const [overview, quotes] = await Promise.all([
        deps.data.overview(),
        address ? deps.data.priceQuotes(address.asset, address.assetClass) : [],
      ]);
      const [first] = quotes;
      if (!first) {
        // Funding coverage can put an asset in the sitemap before a venue has a fresh quote.
        const [market] = address ? await deps.data.asset(asset, address.assetClass) : [];
        if (market) {
          return page(() =>
            pages.pricePair({
              asset,
              assetClass: market.asset_class,
              quotes,
              overview,
              now,
            }),
          );
        }
        return page(
          () =>
            pages.notFound(
              path,
              now,
              tr("No exchange is quoting a {asset} book right now.", { asset }),
            ),
          404,
        );
      }
      // A pair named in the address is the convergence page: the two legs' history and costs.
      const pair = parseConvergenceParams(url.searchParams);
      if (pair) {
        const legs = [pair.longVenueId, pair.shortVenueId].flatMap((id) => {
          const quote = quotes.find((q) => q.venue_id === id && q.mark_agrees);
          return quote ? [{ venue_id: quote.venue_id, venue_symbol: quote.venue_symbol }] : [];
        });
        const [markets, history] = await Promise.all([
          deps.data.asset(asset, first.asset_class),
          legs.length === 2
            ? deps.data
                .priceHistory(legs, CONVERGENCE_WINDOWS[pair.window])
                // The history is extra: without it the page still prices the gap now.
                .catch(() => null)
            : Promise.resolve([]),
        ]);
        // A sign-up link for each leg, only where this visitor may see that exchange's public offer.
        const geo = requestGeo(request);
        const offers = Object.fromEntries(
          [pair.longVenueId, pair.shortVenueId].flatMap((id) => {
            const referral = deps.referrals?.[id];
            return referral ? [[id, referral]] : [];
          }),
        );
        const allowed = referralsFor(offers, "public", geo);
        const links = Object.fromEntries(
          Object.entries(allowed).map(([id, referral]) => [id, referral?.url]),
        );
        return page(() =>
          convergencePage({
            asset,
            assetClass: first.asset_class,
            quotes,
            markets,
            params: pair,
            history,
            links,
            overview,
            now,
          }),
        );
      }
      return page(() =>
        pages.pricePair({ asset, assetClass: first.asset_class, quotes, overview, now }),
      );
    }

    if (path === "/sentiment") {
      const params = parseSentimentParams(url.searchParams);
      const { hours } = SENTIMENT_WINDOWS[params.window];
      const [overview, history, daily] = await Promise.all([
        deps.data.overview(),
        deps.data.sentimentHistory(hours),
        deps.data.sentimentDaily(30 * 24),
      ]);
      return page(() => sentiment({ overview, history, daily, params, now }));
    }

    if (path === "/about") {
      const overview = await deps.data.overview();
      return page(() => about({ overview, now }));
    }

    if (path === "/press-releases") {
      const overview = await deps.data.overview();
      return page(() => press({ overview, now }));
    }

    if (path === "/alerts") return page(() => telegramAlerts(now));

    if (path === "/legal") {
      const overview = await deps.data.overview();
      return page(() => legal({ overview, now }));
    }

    if (path === "/keys") {
      const overview = await deps.data.overview();
      return page(() => keyboard({ overview, now }));
    }

    if (path === "/settings") {
      const overview = await deps.data.overview();
      return page(() => settings({ overview, now }));
    }

    if (path === "/glossary") {
      const overview = await deps.data.overview();
      return page(() => glossary({ overview, now }));
    }

    // The data-access rules: what is free, what needs a key and the limits the gate enforces.
    if (path === ACCESS_PATH) {
      const overview = await deps.data.overview();
      return page(() => access({ overview, now }));
    }

    if (path === "/tos") {
      const overview = await deps.data.overview();
      return page(() => tos({ overview, now }));
    }

    if (path === "/referrals") {
      const overview = await deps.data.overview();
      return page(() =>
        referralLinks({
          overview,
          now,
          geo: requestGeo(request),
          links: deps.referrals ?? {},
        }),
      );
    }

    if (path === "/status") {
      const [overview, venues, feeds, checks] = await Promise.all([
        deps.data.overview(),
        deps.data.venueStatus(),
        // Fail-soft for the same reason the identity checks below are: a worker that ships before
        // the collector has applied migration 012 has no liquidations table, and /status is exactly
        // where a reader goes to diagnose a half-finished deploy. Null, not [], so the page can say
        // the counts are missing rather than report every feed as silent.
        deps.data.liquidationFeeds().catch(() => null),
        // Fail-soft, for the reason the homepage's verified ranking is: a missing
        // market_identity_checks is the state of any deployment where the worker ships before
        // migration 015 has been applied. Verification is a section of this page; collector health
        // is the page itself. And a 503 here would be the worst possible one -- /status is where a
        // reader goes to diagnose exactly the sort of half-finished deploy that caused it.
        // Null, not an empty array: "no market diverges" and "we have not checked" are different
        // claims, and only one of them is reassuring. The page must not report a clean bill of
        // health it never actually took.
        deps.data.identityChecks().catch((error) => {
          deps.log?.(
            `identity checks unavailable: ${error instanceof Error ? error.message : String(error)}`,
          );
          return null;
        }),
      ]);
      return page(() => pages.status({ overview, venues, liquidationFeeds: feeds, checks, now }));
    }

    if (path === "/markets") {
      const sort = parseExchangeSort(url.searchParams.get("sort"));
      // The order-book grades read alongside; before the collector's migration 040 and the web role's
      // grant the read fails, and the page shows every exchange ungraded rather than going down. The
      // reserves (migration 043) likewise: without them the grade goes on without its Reserves pillar.
      const [overview, exchanges, quality, reserves] = await Promise.all([
        deps.data.overview(),
        deps.data.exchanges(),
        deps.data.bookQuality({ basket: BOOK_BASKET }).catch((error) => {
          deps.log?.(
            `book quality unavailable: ${error instanceof Error ? error.message : String(error)}`,
          );
          return null;
        }),
        deps.data.exchangeReserves().catch((error) => {
          deps.log?.(
            `exchange reserves unavailable: ${error instanceof Error ? error.message : String(error)}`,
          );
          return null;
        }),
      ]);
      return page(() => exchangesPage({ overview, exchanges, quality, reserves, sort, now }));
    }

    if (segments[0] === "markets" && segments[1] === "exchange" && segments.length === 3) {
      const venue = VENUE_BY_ID.get((segments[2] as string).toLowerCase());
      if (!venue)
        return page(
          () => pages.notFound(path, now, tr("There's no exchange with that name.")),
          404,
        );
      // The status line reads the overview; without it the page claimed no venue had reported.
      // The grade is relative, so its costs section reads every venue's medians and summaries; a failed
      // read leaves the section out.
      const [overview, markets, exchanges, quality, reserves, liquidationSummary] =
        await Promise.all([
          deps.data.overview(),
          deps.data.exchange(venue.id),
          deps.data.exchanges(),
          deps.data.bookQuality({ basket: BOOK_BASKET }).catch(() => null),
          deps.data.exchangeReserves().catch(() => null),
          LIVE_LIQUIDATION_VENUES.includes(venue.id)
            ? deps.data
                .liquidationMap({
                  windowHours: 24,
                  bucketHours: 2,
                  assets: DEFAULT_LIQUIDATION_ASSETS,
                })
                .then((map) => map.totals.find((row) => row.venue_id === venue.id) ?? null)
                .catch(() => undefined)
            : undefined,
        ]);
      const cta = referralCta(venue, deps.referrals?.[venue.id], requestGeo(request));
      return page(() =>
        pages.exchange({
          venue,
          markets,
          overview,
          now,
          cta,
          liquidationSummary,
          costs: exchangeCosts(venue.id, quality, exchanges, reserves),
        }),
      );
    }

    if (
      segments[0] === "markets" &&
      segments[1] === "asset" &&
      (segments.length === 3 || segments.length === 4)
    ) {
      const address = assetAddress(segments.slice(2));
      const asset = address?.asset ?? askedAsset(segments);
      const [overview, markets] = await Promise.all([
        deps.data.overview(),
        address ? deps.data.asset(address.asset, address.assetClass) : [],
      ]);
      const [first] = markets;
      if (!first) {
        return page(
          () =>
            pages.notFound(
              path,
              now,
              tr("No exchange has a live {asset} perpetual right now.", { asset }),
            ),
          404,
        );
      }
      return page(() =>
        pages.asset({ asset, assetClass: first.asset_class, markets, overview, now }),
      );
    }

    if (path === "/docs") {
      const overview = await deps.data.overview();
      return page(() => docs({ overview, now }));
    }

    if (path === AGENTS_PATH) {
      const overview = await deps.data.overview();
      return page(() => agents({ overview, now }));
    }

    // Plain bodies, not json(): the attribution field it adds is not part of either document.
    if (path === "/.well-known/api-catalog") {
      return new Response(JSON.stringify(apiCatalog()), {
        headers: {
          "content-type":
            'application/linkset+json; profile="https://www.rfc-editor.org/info/rfc9727"',
          "cache-control": "public, max-age=3600",
        },
      });
    }
    if (path === "/.well-known/agent-skills/index.json") {
      return new Response(JSON.stringify(await skillsIndex()), {
        headers: { "content-type": "application/json", "cache-control": "public, max-age=3600" },
      });
    }
    if (path === SKILL_PATH) {
      return new Response(skillMd(), {
        headers: {
          "content-type": "text/markdown; charset=utf-8",
          "cache-control": "public, max-age=3600",
        },
      });
    }
    if (path === "/.well-known/agent-card.json") {
      return new Response(JSON.stringify(agentCard()), {
        headers: { "content-type": "application/json", "cache-control": "public, max-age=3600" },
      });
    }
    if (path === "/.well-known/mcp/server-card.json") {
      return new Response(JSON.stringify(mcpServerCard()), {
        headers: { "content-type": "application/json", "cache-control": "public, max-age=3600" },
      });
    }
    if (path === "/.well-known/ai-catalog.json") {
      return new Response(JSON.stringify(aiCatalog()), {
        headers: {
          "content-type": "application/json",
          "access-control-allow-origin": "*",
          "cache-control": "public, max-age=3600",
        },
      });
    }
    if (path === "/.well-known/oauth-protected-resource") {
      return new Response(JSON.stringify(protectedResource()), {
        headers: {
          "content-type": "application/json",
          "access-control-allow-origin": "*",
          "cache-control": "public, max-age=3600",
        },
      });
    }
    if (path === "/auth.md") {
      return new Response(AUTH_MD, {
        headers: {
          "content-type": "text/markdown; charset=utf-8",
          "cache-control": "public, max-age=3600",
        },
      });
    }
    if (path === "/v1/openapi.json") {
      return new Response(JSON.stringify(openApiSpec()), {
        headers: { "content-type": "application/json", "cache-control": "public, max-age=3600" },
      });
    }

    if (path === "/v1/health") {
      const overview = await deps.data.overview();
      const updatedAt = overview.updated_at?.getTime() ?? null;
      const ok = updatedAt !== null && now - updatedAt < STALE_MS;
      return json(
        {
          ok,
          service: "airates",
          time: new Date(now).toISOString(),
          markets: overview.markets,
          updatedAt: overview.updated_at,
        },
        ok ? 200 : 503,
        0,
      );
    }

    if (path === "/v1/venues") return json(VENUES);

    if (path === "/v1/screener") {
      const filters = parseScreenerFilters(url.searchParams);
      // The page joins an FX pair quoted the other way; the API must return the same pairs.
      const pairs = await deps.data.screener(filters, { crossFx: true });
      return json({ filters, query: filtersToQuery(filters), count: pairs.length, pairs });
    }

    if (path === "/v1/exchanges") return json({ exchanges: await deps.data.exchanges() });

    if (path === "/v1/verified") {
      const pairs = await deps.data.verifiedPairs(VERIFIED_LIMIT);
      return json({ count: pairs.length, runDay: pairs[0]?.run_day ?? null, pairs });
    }

    // The settled card (app/settled-card.ts): one pair, one run day, a verdict and an ID. It lives
    // HERE, inside handleApp, on purpose. A handler dispatched from index.ts (as /insights and the
    // sentiment fragment are) runs before the agent gate and the edge cache, so it would bypass
    // both and give the crawler flood an uncapped per-request database read on the hottest surface.
    if (path === "/v1/settled-card" || path.startsWith("/v1/settled-card/")) {
      return settledCardsRequest(url, deps, now, path);
    }

    if (path === "/v1/rates") {
      const params = parseHeatmapParams(url.searchParams);
      const cells = await deps.data.heatmap({
        ...params,
        minVenues: params.symbol || params.venueIds ? 1 : HEATMAP_MIN_VENUES,
      });
      return json({ params, query: heatmapToQuery(params), count: cells.length, cells });
    }

    if (path === "/v1/status") {
      const [venues, checks] = await Promise.all([
        deps.data.venueStatus(),
        // Fail-soft for the same reason as the page above; a consumer polling venue health must not
        // lose it because the verification table is not there yet.
        deps.data.identityChecks().catch(() => null),
      ]);
      return json({ count: venues.length, venues, identity_checks: checks });
    }

    if (path === "/v1/liquidations") {
      const params = parseLiquidationParams(url.searchParams);
      const { hours, bucketHours } = LIQUIDATION_WINDOWS[params.window];
      const named = liquidationVenues(params);
      const map = await deps.data.liquidationMap({
        ...(named && { venues: named }),
        windowHours: hours,
        bucketHours,
        assets: params.assets,
      });
      // The named venues narrow the response the way they narrow the page. It was once parsed and
      // echoed back in `params` but never applied, so ?venue=okx returned every venue's cells,
      // binance's included.
      const picked = named ? new Set(named) : null;
      const cells = picked ? map.cells.filter((cell) => picked.has(cell.venue_id)) : map.cells;
      const shown = new Set(cells.map((cell) => `${cell.asset_class}:${cell.asset}`));
      return json({
        params,
        query: liquidationsToQuery(params),
        count: cells.length,
        venues: picked ? map.totals.filter((total) => picked.has(total.venue_id)) : map.totals,
        assets: picked
          ? map.assets.filter((asset) => shown.has(`${asset.asset_class}:${asset.asset}`))
          : map.assets,
        cells,
      });
    }

    // The Chart page's taker flow as data (web/cvd.ts cvdSummary): every polled asset over the
    // interval's span, and one asset's futures and spot CVD with its last bars.
    if (path === "/v1/cvd") {
      const read = cvdQuery(url.searchParams);
      if (!read)
        return json({ error: "bad_request", hint: "asset is a ticker such as BTC" }, 400, 0);
      const { hours, barMinutes } = CVD_INTERVALS[read.interval];
      const flow = await deps.data.cvd({
        windowHours: hours,
        barMinutes,
        base: read.asset,
        assetClass: read.assetClass,
      });
      const summary = cvdSummary(flow, read.asset, read.interval);
      return json({
        ...summary,
        count: summary.rows.length,
        rows: summary.rows.slice(0, read.limit),
      });
    }
    if (path === PREDICTION_STATS_PATH) {
      const query = predictionQuery(
        url.searchParams.get("asset"),
        url.searchParams.get("interval"),
      );
      if (!query) return json({ error: "bad_request", hint: PREDICTION_QUERY_HINT }, 400, 0);
      if (!(await withinRate(deps, request, "prediction-stats"))) {
        return retryLater(json({ error: "rate_limited" }, 429, 0));
      }
      const result = deps.predict
        ? await predictionStats(query, deps.predict, deps.data, deps.now)
        : null;
      // The shared snapshot controls upstream reads. Edge copies could outlive a five-minute round.
      return result ? json(result, 200, 0) : unavailableResponse(path, now, locale);
    }
    if (path === "/v1/arbitrage") {
      const params = parseArbitrageParams(url.searchParams);
      // The page joins an FX pair quoted the other way; the API must return the same pairs.
      // The size a gap is good for belongs to the paid version, so the public rows carry neither
      // it nor the two side depths it is the smaller of.
      const rows = (await deps.data.arbitrage(params, { crossFx: true })).map(
        ({ buy_depth_usd, sell_depth_usd, thinner_depth_usd, ...row }) => row,
      );
      return json({ params, query: arbitrageToQuery(params), count: rows.length, rows });
    }

    if (
      segments[0] === "v1" &&
      segments[1] === "price-pair" &&
      (segments.length === 3 || segments.length === 4)
    ) {
      const address = assetAddress(segments.slice(2));
      const asset = address?.asset ?? askedAsset(segments);
      const quotes = address ? await deps.data.priceQuotes(address.asset, address.assetClass) : [];
      return json({
        asset,
        asset_class: quotes[0]?.asset_class ?? address?.assetClass ?? null,
        count: quotes.length,
        quotes,
      });
    }

    if (segments[0] === "v1" && segments[1] === "exchanges" && segments.length === 3) {
      const venue = VENUE_BY_ID.get((segments[2] as string).toLowerCase());
      if (!venue) return json({ error: "unknown_exchange" }, 404);
      const markets = await deps.data.exchange(venue.id);
      return json({ exchange: { id: venue.id, name: venue.name, type: venue.type }, markets });
    }

    if (
      segments[0] === "v1" &&
      segments[1] === "assets" &&
      (segments.length === 3 || segments.length === 4)
    ) {
      const address = assetAddress(segments.slice(2));
      const asset = address?.asset ?? askedAsset(segments);
      const markets = address ? await deps.data.asset(address.asset, address.assetClass) : [];
      const [first] = markets;
      if (!first) return json({ error: "no_live_markets", asset }, 404);
      return json({ asset, asset_class: first.asset_class, markets });
    }

    if (
      segments[0] === "v1" &&
      segments[1] === "pairs" &&
      segments.at(-1) === "backtest" &&
      (segments.length === 4 || segments.length === 5)
    ) {
      const address = assetAddress(segments.slice(2, -1));
      const asset = address?.asset ?? askedAsset(segments.slice(0, -1));
      // Ahead of everything, including validation: the point is to bound volume, and the limiter
      // costs far less than the database read below.
      if (!(await withinRate(deps, request, "backtest"))) {
        return retryLater(
          json({ error: "rate_limited", detail: "Too many backtests from this address." }, 429, 0),
        );
      }
      const params = parseBacktestParams(url.searchParams);
      if (!params) {
        return json(
          { error: "bad_request", detail: "long and short must name two different exchanges" },
          400,
          0,
        );
      }
      const markets = address ? await deps.data.asset(address.asset, address.assetClass) : [];
      const long = pickMarket(markets, params.longVenueId);
      const short = pickMarket(markets, params.shortVenueId);
      if (!long || !short) {
        return json(
          {
            error: "no_live_market",
            asset,
            missing: [long ? null : params.longVenueId, short ? null : params.shortVenueId].filter(
              Boolean,
            ),
          },
          404,
        );
      }

      const result = await runBacktest(deps, long, short, params, now);
      // The rollup refreshes hourly, so an hour-old answer is still the same answer.
      return json({ asset, request: params, ...result }, 200, 3600);
    }

    if (segments[0] === "pair" && (segments.length === 2 || segments.length === 3)) {
      const address = assetAddress(segments.slice(1));
      const asset = address?.asset ?? askedAsset(segments);
      const requested = parseBacktestParams(url.searchParams);
      const days = requested?.days ?? parseBacktestDays(url.searchParams);
      // Only a request that computes a backtest is limited; browsing /pair/:asset to pick two legs
      // stays free.
      if (requested && !(await withinRate(deps, request, "pair"))) {
        return retryLater(page(() => pages.tooMany(path, now), 429));
      }
      const markets = address ? await deps.data.asset(address.asset, address.assetClass) : [];
      const [first] = markets;
      if (!first) {
        return page(
          () =>
            pages.notFound(
              path,
              now,
              tr("No exchange has a live {asset} perpetual right now.", { asset }),
            ),
          404,
        );
      }
      const assetClass = first.asset_class;
      const params = requested;
      const long = params ? pickMarket(markets, params.longVenueId) : undefined;
      const short = params ? pickMarket(markets, params.shortVenueId) : undefined;
      // Only the two chosen legs need ladders, and only when there is a pair to price at all. The
      // chart reads every listed market, legs or not.
      const [result, tiers, history, overview] = await Promise.all([
        params && long && short ? runBacktest(deps, long, short, params, now) : null,
        long && short ? deps.data.leverageTiers([long, short]) : [],
        fundingHistory(deps, markets, days, now),
        // The status line reads it; without it the page claimed no venue had reported.
        deps.data.overview(),
      ]);
      return page(() =>
        pages.pair({
          asset,
          assetClass,
          markets,
          params,
          days,
          result,
          tiers,
          history,
          overview,
          origin: url.origin,
          now,
        }),
      );
    }

    // Liquidation cascades as permanent, citable pages: the watch's stored events, indexed by
    // recency and by asset, with one page per event.
    if (path === CASCADES_PATH) {
      const [overview, cascades] = await Promise.all([
        deps.data.overview(),
        deps.data.recentCascades(24).catch(() => null),
      ]);
      return page(() => cascadesIndexPage({ overview, cascades, now }));
    }
    if (segments[0] === "cascades") {
      let parts = segments.slice(1);
      let at: number | null = null;
      const last = parts.at(-1);
      if (parts.length >= 2 && last !== undefined && /^\d{12,16}$/.test(last)) {
        at = Number(last);
        parts = parts.slice(0, -1);
      }
      const address = assetAddress(parts);
      if (!address) {
        const asked = askedAsset(segments.slice(1));
        return page(
          () => pages.notFound(path, now, tr("{asset} is not an asset address.", { asset: asked })),
          404,
        );
      }
      if (at === null) {
        const [overview, list] = await Promise.all([
          deps.data.overview(),
          deps.data.recentCascades(168).catch(() => null),
        ]);
        const own =
          list?.filter(
            (c) =>
              c.base === address.asset &&
              (address.assetClass === null || c.asset_class === address.assetClass),
          ) ?? null;
        return page(() =>
          cascadeAssetPage({
            overview,
            asset: address.asset,
            assetClass: address.assetClass,
            path,
            cascades: own,
            now,
          }),
        );
      }
      const [overview, list] = await Promise.all([
        deps.data.overview(),
        deps.data.recentCascades(24 * 31).catch(() => null),
      ]);
      const event =
        list?.find(
          (c) =>
            c.base === address.asset &&
            (address.assetClass === null || c.asset_class === address.assetClass) &&
            c.started_at.getTime() === at,
        ) ?? null;
      if (!event) {
        return page(() => pages.notFound(path, now, "No cascade lives at this address."), 404);
      }
      return page(() => cascadeEventPage({ overview, event, path, now }));
    }

    // `/card` alone names no pair; the rules page explains the grading a card is held to.
    if (path === CARD_PATH) return redirect("/access#card");

    // The card as a page (/card/BTC): the human copy of the same object, so a reader who follows a
    // card link lands on the evidence rather than on JSON. It reads the card once and renders the
    // verdict, the print and the checks; the raw copy stays the API's own.
    if (segments[0] === "card") {
      const address = assetAddress(segments.slice(1));
      if (!address) {
        const asked = askedAsset(segments.slice(1));
        return page(
          () => pages.notFound(path, now, tr("{asset} is not an asset address.", { asset: asked })),
          404,
        );
      }
      const [overview, card] = await Promise.all([
        deps.data.overview(),
        cardForAsset(deps.data, address.asset, address.assetClass, now).catch(() => null),
      ]);
      return page(() => settledCardPage({ overview, asset: address.asset, card, now }));
    }

    if (path === "/sitemap.xml") {
      // The assets with the most open interest, one page of the rates grid. The fixed pages must
      // still list when the database is busy, so a failed read costs only the asset pages.
      const cells = await deps.data
        .heatmap({ limit: MAX_HEATMAP_LIMIT, offset: 0, minVenues: HEATMAP_MIN_VENUES })
        .catch(() => []);
      const unique = [...new Map(cells.map((c) => [`${c.asset_class}:${c.base}`, c])).values()];
      // Each asset's market page, and since 2026-11-14 its liquidations and its chart: the pages people
      // search an asset by. Only addresses that name themselves canonical are listed, so BTC's chart,
      // which is the bare /chart, is not listed twice.
      const assets = unique.flatMap((c) => {
        const tail =
          c.asset_class === "crypto"
            ? encodeURIComponent(c.base)
            : `${c.asset_class}/${encodeURIComponent(c.base)}`;
        const chart = c.asset_class === "crypto" && c.base === "BTC" ? [] : [`/chart/${tail}`];
        return [
          assetHref(c.base, c.asset_class),
          `/liquidations/${tail}`,
          `/card/${tail}`,
          `/cascades/${tail}`,
          ...chart,
        ];
      });
      // Since 2026-11-19 also every exchange, world index and investor page, and the backtest and
      // price-gap pages of the 50 crypto assets with the most open interest. Each list that fails to
      // read costs only its own pages.
      const [exchanges, indexes, investors] = await Promise.all([
        deps.data.exchanges().catch(() => []),
        deps.data.indexLevels().catch(() => []),
        deps.data.holdingsCards().catch(() => []),
      ]);
      const topCrypto = unique
        .filter((c) => c.asset_class === "crypto")
        .slice(0, 50)
        .map((c) => encodeURIComponent(c.base));
      const more = [
        ...exchanges.map((e) => `/markets/exchange/${encodeURIComponent(e.id)}`),
        ...indexes.map((i) => `/indexes/${encodeURIComponent(i.ticker)}`),
        ...investors.map((h) => `/holdings/${encodeURIComponent(h.portfolio)}`),
        ...topCrypto.flatMap((base) => [`/pair/${base}`, `/price-pair/${base}`]),
      ];
      const english = [...new Set([...SITEMAP_PATHS, ...assets, ...more])];
      // Every translated page once per language (web/locale-path.ts); each page's own hreflang set
      // ties the versions together.
      const paths = LOCALES.flatMap((locale) =>
        locale === DEFAULT_LOCALE
          ? english
          : english.filter(isLocalizable).map((p) => localizedPath(locale, p)),
      );
      const body = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${paths.map((p) => `  <url><loc>${SITE_ORIGIN}${esc(p)}</loc></url>`).join("\n")}\n</urlset>\n`;
      return new Response(body, {
        headers: {
          "content-type": "application/xml; charset=utf-8",
          "cache-control": "public, max-age=3600",
        },
      });
    }

    // The index an AI assistant reads first (llmstxt.org): web/agent-index.ts.
    if (path === "/llms.txt") {
      return new Response(llmsTxt(), {
        headers: {
          "content-type": "text/plain; charset=utf-8",
          "access-control-allow-origin": "*",
          "cache-control": "public, max-age=3600",
        },
      });
    }
    if (path === "/robots.txt") {
      return new Response(
        `# airrates.net — search engines and AI answers are welcome; model training is not.
User-agent: *
Content-Signal: ai-train=no, search=yes, ai-input=yes
Allow: /

# AI answer and search crawlers: read, quote and cite the pages.
User-agent: OAI-SearchBot
User-agent: ChatGPT-User
User-agent: PerplexityBot
User-agent: Perplexity-User
User-agent: Claude-SearchBot
User-agent: Claude-User
User-agent: Googlebot
User-agent: Bingbot
Allow: /

# Model-training crawlers.
User-agent: GPTBot
User-agent: ClaudeBot
User-agent: CCBot
User-agent: Bytespider
User-agent: Applebot-Extended
User-agent: meta-externalagent
Disallow: /

# For AI assistants: what each page answers and its Markdown copy, ${SITE_ORIGIN}/llms.txt
Sitemap: ${SITE_ORIGIN}/sitemap.xml
`,
        {
          headers: {
            "content-type": "text/plain; charset=utf-8",
            "cache-control": "public, max-age=3600",
          },
        },
      );
    }

    if (segments[0] === "v1") return json({ error: "not_found" }, 404);
    return page(() => pages.notFound(path, now), 404);
  } catch (error) {
    deps.log?.(`${path}: ${error instanceof Error ? error.message : String(error)}`);
    if (isCvdSnapshotUnavailable(error)) {
      const response =
        path === "/v1/cvd"
          ? json({ error: "cvd_snapshot_unavailable" }, 503, 0)
          : unavailableResponse(path, now, locale);
      response.headers.set("x-airrates-cvd", "unavailable");
      response.headers.set("retry-after", "300");
      return response;
    }
    return unavailableResponse(path, now, locale);
  }
}

/** The public pages with a fixed address. The busiest assets are added from the data. */
const SITEMAP_PATHS = [
  "/",
  "/screener",
  "/rates",
  "/arbitrage",
  "/chart",
  "/whales",
  "/holdings",
  "/liquidations",
  "/liquidations/overview",
  "/cascades",
  "/alerts",
  "/sentiment",
  "/markets",
  "/status",
  "/about",
  "/press-releases",
  "/legal",
  "/tos",
  "/docs",
  AGENTS_PATH,
  "/keys",
  "/glossary",
  "/access",
];

/** Seconds a client is told to wait after a 503. Past the cooldown the edge cache applies to a failed render. */
const UNAVAILABLE_RETRY_SECONDS = 10;

/**
 * The answer when the data cannot be read: the busy page, or a JSON error for the API. Exported
 * because the edge cache needs the same answer for a reader whose render did not finish in time.
 */
export function unavailableResponse(
  path: string,
  now: number,
  locale: Locale = DEFAULT_LOCALE,
): Response {
  const statusPath = path === "/status";
  const response =
    path === "/v1" || path.startsWith("/v1/") || path.startsWith("/data/liquidation-replay/")
      ? json({ error: "data_unavailable" }, 503, 0)
      : htmlResponse(
          withLocale(locale, () =>
            // The one page that still has something to say: the list of exchanges comes from the
            // catalog this Worker is built with, each marked unknown (pages.ts, `unreadVenueRows`).
            statusPath
              ? pages.status({ venues: null, liquidationFeeds: null, checks: null, now })
              : pages.unavailable(path, now),
          ),
          503,
        );
  response.headers.set("retry-after", String(UNAVAILABLE_RETRY_SECONDS));
  // The compact busy page has no executable scripts: pin its policy here so the response is not
  // scanned for script hashes on every timeout.
  if (!statusPath && response.headers.get("content-type")?.startsWith("text/html")) {
    response.headers.set("content-security-policy", contentSecurityPolicy([]));
  }
  return response;
}

/**
 * Per-colo rate limit, when a binding is present.
 *
 * Cloudflare's limiter is per-location, so this bounds one client hammering one colo, which is what
 * a scraper looks like. A distributed caller gets past it, and that is now acceptable: a backtest is
 * a read of two markets' daily rollup, not a replay. Keyed on the connecting IP within a named
 * bucket, so the page and the API do not share an allowance.
 */
async function withinRate(deps: AppDeps, request: Request, bucket: string): Promise<boolean> {
  if (!deps.rateLimit) return true;
  const ip = request.headers.get("cf-connecting-ip") ?? "anonymous";
  return deps.rateLimit(`${bucket}:${ip}`);
}

/** The limiter's window, as BACKTEST_LIMITER declares it in wrangler.jsonc. */
const RATE_PERIOD_SECONDS = 60;

/**
 * Says when a limited caller may ask again. The page's backtest button polls until its report is
 * ready (web/await.ts) and waits this long rather than spending more of the allowance on retries.
 */
function retryLater(response: Response): Response {
  response.headers.set("retry-after", String(RATE_PERIOD_SECONDS));
  return response;
}

/**
 * A permanent move, cached like a page: the rename is settled, so there is no reason to ask the
 * edge or a browser to re-check it. Query strings are carried through so a shared
 * /heatmap?tf=60d link lands on the same view it named.
 */
function redirect(location: string): Response {
  return new Response(null, {
    status: 301,
    headers: { location, "cache-control": `public, max-age=${PAGE_MAX_AGE}` },
  });
}

/**
 * Shared by the JSON endpoint and the page, so the two can't drift apart.
 *
 * Reads the collector's daily rollup instead of replaying settlements: two markets times at most 60
 * small rows, where the replay walked every settlement in the window. That is what let the
 * Turnstile gate go -- there is no expensive path left for it to protect.
 */
async function runBacktest(
  deps: AppDeps,
  long: MarketRow,
  short: MarketRow,
  params: BacktestParams,
  now: number,
) {
  const fromMs = dailyWindowStart(now, params.days);
  const rows = await deps.data.dailyFunding(
    [long, short],
    new Date(fromMs).toISOString().slice(0, 10),
  );
  const leg = (market: MarketRow) => ({
    venueId: market.venue_id,
    venueSymbol: market.venue_symbol,
    days: rows
      .filter((r) => r.venue_id === market.venue_id && r.venue_symbol === market.venue_symbol)
      .map((r) => ({
        date: r.day,
        rateSum: r.rate_sum,
        basisHoursSum: r.basis_hours_sum,
        settlements: r.settlements,
      })),
  });
  // Both legs must carry a fee before costs mean anything: charging one leg and not the other
  // would understate a round trip by half, which is worse than reporting nothing.
  const fees =
    params.longTakerBps !== null && params.shortTakerBps !== null
      ? { longTakerBps: params.longTakerBps, shortTakerBps: params.shortTakerBps }
      : undefined;
  return backtestDaily({
    long: leg(long),
    short: leg(short),
    sizeUsd: params.sizeUsd,
    fromMs,
    toMs: now,
    ...(fees ? { fees } : {}),
  });
}

/** The longest window the chart draws from the hourly rollup; beyond it the grain is a day. */
const HOURLY_CHART_MAX_DAYS = 7;

/**
 * Every listed market's funding over the window, for the pair page's comparison chart: hourly up to
 * a week, daily beyond. Fail-soft, like the verified ranking: the chart is one section of the page,
 * and the hourly rollup exists only once the collector has applied migration 014, so a missing table
 * must cost the chart and never the backtest beside it.
 */
async function fundingHistory(
  deps: AppDeps,
  markets: readonly MarketRow[],
  days: number,
  now: number,
): Promise<FundingHistory | null> {
  const fromMs = dailyWindowStart(now, days);
  try {
    if (days <= HOURLY_CHART_MAX_DAYS) {
      const rows = await deps.data.hourlyFunding(markets, fromMs);
      return {
        grain: "hour",
        fromMs,
        toMs: now,
        buckets: rows.map((row) => ({
          venue_id: row.venue_id,
          venue_symbol: row.venue_symbol,
          atMs: row.hour_ms,
          rate_sum: row.rate_sum,
          basis_hours_sum: row.basis_hours_sum,
        })),
      };
    }
    const rows = await deps.data.dailyFunding(markets, new Date(fromMs).toISOString().slice(0, 10));
    return {
      grain: "day",
      fromMs,
      toMs: now,
      buckets: rows.map((row) => ({
        venue_id: row.venue_id,
        venue_symbol: row.venue_symbol,
        atMs: Date.parse(`${row.day}T00:00:00Z`),
        rate_sum: row.rate_sum,
        basis_hours_sum: row.basis_hours_sum,
      })),
    };
  } catch (error) {
    deps.log?.(
      `funding chart unavailable: ${error instanceof Error ? error.message : String(error)}`,
    );
    return null;
  }
}

/**
 * One venue can list the same asset more than once (MEXC carries BTC_USDT and BTC_USDC), so pick
 * the deepest market rather than whichever happened to sort first.
 */
function pickMarket(markets: readonly MarketRow[], venueId: string): MarketRow | undefined {
  return markets
    .filter((market) => market.venue_id === venueId)
    .sort((a, b) => (b.open_interest_usd ?? 0) - (a.open_interest_usd ?? 0))[0];
}

/** Where an agent landing on any page finds the API: RFC 9727's catalog, and the spec and docs it lists. */
const DISCOVERY_LINKS = [
  '</.well-known/api-catalog>; rel="api-catalog"',
  '</llms.txt>; rel="describedby"; type="text/plain"',
  '</v1/openapi.json>; rel="service-desc"; type="application/json"',
  '</docs>; rel="service-doc"; type="text/html"',
  '</v1/openapi.json>; rel="describedby"; type="application/json"',
].join(", ");

function htmlResponse(html: string, status = 200): Response {
  return new Response(html, {
    status,
    headers: {
      "content-type": "text/html; charset=utf-8",
      "cache-control": status === 200 ? `public, max-age=${PAGE_MAX_AGE}` : "no-store",
      link: DISCOVERY_LINKS,
      // A not-found page is for no search engine. The busy page (503) is not marked: it stands in for
      // a real page for a few minutes, and "noindex" on it told Googlebot to drop that page. Through
      // the Hyperdrive outage of 2026-10-09 every page it fetched said so for six hours. The 503
      // status and Retry-After already tell a crawler to come back.
      ...(status >= 400 && status < 500 ? { "x-robots-tag": "noindex" } : {}),
    },
  });
}

/** Said in every successful API answer, as a field and a header, so a copy of the data names its source. */
const ATTRIBUTION =
  "Data from airrates.net. Please credit and link https://airrates.net when you reuse it.";

/** /v1/cvd's query: the asset (BTC by default), its class when not crypto, the interval, a row cap. */
function cvdQuery(params: URLSearchParams): {
  asset: string;
  assetClass: AssetClass | null;
  interval: CvdInterval;
  limit: number;
} | null {
  const asset = (params.get("asset") ?? "BTC").trim().toUpperCase();
  if (!/^[A-Z0-9._-]{1,24}$/.test(asset)) return null;
  const named = (params.get("class") ?? "").trim().toLowerCase();
  const assetClass = ASSET_CLASSES.find((c) => c === named) ?? null;
  const limit = Number(params.get("limit") ?? 100);
  return {
    asset,
    assetClass,
    interval: parseCvdParams(params).interval,
    limit: Number.isFinite(limit) ? Math.min(Math.max(Math.trunc(limit), 1), 1000) : 100,
  };
}

/**
 * `/v1/settled-card`: the day's cards, one asset's, or one ID checked.
 *
 * The four states are deliberate and the errors are not interchangeable. `no_settled_card` means
 * there is no run or this asset is not in it — an agent must not propose. `card_mismatch` means the
 * ID does not describe the figures we rebuild now, which is the honest answer to a tampered or
 * reformatted card. `card_not_found` means the run is past retention.
 */
async function settledCardsRequest(
  url: URL,
  deps: AppDeps,
  now: number,
  path: string,
): Promise<Response> {
  if (path.startsWith("/v1/settled-card/")) {
    const id = decodeURIComponent(path.slice("/v1/settled-card/".length)).replace(/\/+$/, "");
    const result = await cardById(deps.data, id, now);
    return "error" in result ? cardMiss(result) : json(result, 200, 60);
  }

  // History, bulk and CSV are the paid read. The current card, one by ID, and the ten-row list stay
  // free: the stamp is the demo and the citation surface, and depth is what the plan sells.
  const format = url.searchParams.get("format");
  if (format !== null || url.searchParams.has("from") || url.searchParams.has("to")) {
    if (deps.agentPlan !== "api") return upgradeRequired(url);
    if (format !== null && format !== "json" && format !== "csv") {
      return json({ error: "bad_request", detail: "format must be json or csv" }, 400, 0);
    }
    const range = cardHistoryRange(url.searchParams.get("from"), url.searchParams.get("to"), now);
    if (!range) {
      return json(
        {
          error: "bad_request",
          detail: "from and to must be YYYY-MM-DD, with from on or before to",
        },
        400,
        0,
      );
    }
    const askedAsset = url.searchParams.get("asset");
    const asset = askedAsset === null ? null : parseCardAsset(askedAsset);
    if (askedAsset !== null && !asset) {
      return json({ error: "bad_request", detail: "asset must be a ticker such as BTC" }, 400, 0);
    }
    const assetClass = parseCardClass(url.searchParams.get("class"));
    if (assetClass === undefined) return badClass();
    const cards = await cardHistory(
      deps.data,
      { ...(asset ? { asset } : {}), assetClass, ...range },
      now,
    );
    if (format === "csv") return cardsCsvResponse(cards, range);
    // Paid content: never store on the shared edge cache, where an anonymous request for the same
    // URL would be served this response before the plan check (index.ts / app/edge-cache.ts).
    return json({ from: range.from, to: range.to, count: cards.length, cards }, 200, 0);
  }

  const asked = url.searchParams.get("asset");
  if (asked === null) {
    const list = await cardsList(deps.data, VERIFIED_LIMIT, now);
    return json({ run_day: list.run_day, count: list.cards.length, cards: list.cards }, 200, 60);
  }
  const asset = parseCardAsset(asked);
  if (!asset) {
    return json({ error: "bad_request", detail: "asset must be a ticker such as BTC" }, 400, 0);
  }
  const assetClass = parseCardClass(url.searchParams.get("class"));
  if (assetClass === undefined) return badClass();
  // A pair is named by its two venues, both or neither. Naming one leaves the question open, so it is
  // refused rather than answered with a different pair than the caller asked for.
  const long = url.searchParams.get("long");
  const short = url.searchParams.get("short");
  if ((long === null) !== (short === null)) {
    return json({ error: "bad_request", detail: "long and short must be given together" }, 400, 0);
  }
  let pair: { long: string; short: string } | undefined;
  if (long !== null && short !== null) {
    if (!VENUE_PARAM.test(long) || !VENUE_PARAM.test(short)) {
      return json({ error: "bad_request", detail: "long and short must be exchange ids" }, 400, 0);
    }
    pair = { long, short };
  }
  const result = await cardForAsset(deps.data, asset, assetClass, now, pair);
  return "error" in result ? cardMiss(result) : json(result, 200, 60);
}

function badClass(): Response {
  return json(
    { error: "bad_request", detail: "class must be crypto, equity, commodity, index or fx" },
    400,
    0,
  );
}

/** A depth request from a caller whose plan does not include depth. 402, not 429: this is the plan. */
function upgradeRequired(url: URL): Response {
  return json(
    {
      error: "upgrade_required",
      message:
        "Settled card history, bulk and CSV are on the API plan. The free plan keeps the current card and the ten-row list.",
      endpoint: url.pathname,
      upgrade: upgradeUrl(),
    },
    402,
    0,
  );
}

function cardsCsvResponse(
  cards: readonly SettledCard[],
  range: { from: string; to: string },
): Response {
  return new Response(cardsCsv(cards), {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="settled-cards-${range.from}-${range.to}.csv"`,
      "cache-control": "private, no-store",
      "x-robots-tag": "noindex, nofollow",
      link: `<${SITE_ORIGIN}>; rel="canonical"`,
    },
  });
}

/** An exchange id, as /v1/exchanges and the card's own legs carry it. */
const VENUE_PARAM = /^[a-z0-9][a-z0-9._-]{0,23}$/i;

/** A miss, with 404 for "no such card" and 400 for a malformed request. */
function cardMiss(miss: CardMiss): Response {
  const status =
    miss.error === "no_settled_card" ||
    miss.error === "pair_not_in_run" ||
    miss.error === "card_not_found" ||
    miss.error === "card_mismatch"
      ? 404
      : 400;
  return json(miss, status, 0);
}

function json(body: unknown, status = 200, maxAge = API_MAX_AGE): Response {
  const credited =
    status === 200 && body !== null && typeof body === "object" && !Array.isArray(body)
      ? { ...body, attribution: ATTRIBUTION, source: SITE_ORIGIN }
      : body;
  return Response.json(credited, {
    status,
    headers: {
      link: `<${SITE_ORIGIN}>; rel="canonical"`,
      "x-attribution": ATTRIBUTION,
      "cache-control": status === 200 && maxAge > 0 ? `public, max-age=${maxAge}` : "no-store",
      "x-robots-tag": "noindex, nofollow",
    },
  });
}
