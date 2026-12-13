import { VENUE_BY_ID } from "../web/venues";
import type { DataSource, MarketRow } from "./data";
import { openInterestWeightedApr } from "./outlook";
import {
  PREDICT_HISTORY_MINUTES,
  PREDICT_INTERVALS,
  type PredictionQuery,
  type PredictRound,
  type PredictSource,
} from "./predict-fun";

export const PREDICTION_STATS_PATH = "/v1/prediction-stats";
export const PREDICTION_QUERY_HINT = "Use BTC, ETH or BNB and optionally 5m, 15m, 1h or 1d.";
const QUOTE_MAX_AGE_MS = 60_000;
const BAR_MINUTES = 5;
const BAR_MS = BAR_MINUTES * 60_000;
const SOURCE = "Predict.fun";

const iso = (ms: number) => new Date(ms).toISOString();
const round4 = (value: number) => Math.round(value * 10_000) / 10_000;
const nonnegative = (value: number | null | undefined) =>
  typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : null;

function level(raw: { price: number; size: number } | null | undefined, complement: boolean) {
  const price = nonnegative(raw?.price);
  const size = nonnegative(raw?.size);
  if (price === null || price > 1 || !size) return null;
  return { price_pct: 100 * (complement ? 1 - price : price), shares: size };
}

function quoteStatus(
  round: PredictRound,
  bid: ReturnType<typeof level>,
  ask: ReturnType<typeof level>,
  at: number | null,
  now: number,
) {
  if (at === null || (!bid && !ask)) return "missing";
  if (at < round.startMs || now - at > QUOTE_MAX_AGE_MS) return "stale";
  if (!bid || !ask) return "one_sided";
  return bid.price_pct > ask.price_pct ? "crossed" : "two_sided";
}

function roundStats(round: PredictRound, now: number) {
  const { quote, stats } = round;
  const flip = !round.upIsIndexOne;
  const upBid = level(flip ? quote?.bestAsk : quote?.bestBid, flip);
  const upAsk = level(flip ? quote?.bestBid : quote?.bestAsk, flip);
  const stamp = nonnegative(quote?.updateTimestampMs);
  const quoteAt = stamp && stamp > 0 && stamp <= now ? stamp : null;
  const status = quoteStatus(round, upBid, upAsk, quoteAt, now);
  const mid =
    status === "two_sided" && upBid && upAsk
      ? round4((upBid.price_pct + upAsk.price_pct) / 2)
      : null;

  // The venue can start quotes and charting before the event clock starts. Keep just this round.
  const historyFrom = Math.max(round.startMs, now - PREDICT_HISTORY_MINUTES * 60_000);
  const points = round.history
    ?.filter(
      ({ x, y }) =>
        Number.isSafeInteger(x) &&
        x * 1_000 >= historyFrom &&
        x * 1_000 <= now &&
        typeof y === "number" &&
        y >= 0 &&
        y <= 100,
    )
    .sort((a, b) => a.x - b.x)
    .map(({ x, y }) => ({ bucket_start: iso(x * 1_000), up_pct: round4(flip ? 100 - y : y) }));
  const first = points?.[0];
  const last = points?.at(-1);

  return {
    market_id: round.marketId,
    series: round.slug,
    interval: round.interval,
    starts_at: iso(round.startMs),
    ends_at: iso(round.endMs),
    seconds_to_end: Math.ceil((round.endMs - now) / 1_000),
    price_feed: {
      provider: round.priceFeedProvider,
      symbol: round.priceFeedSymbol,
      start_price: nonnegative(round.startPrice),
    },
    quote_at: quoteAt === null ? null : iso(quoteAt),
    quote_status: status,
    up_bid: upBid && { ...upBid, price_pct: round4(upBid.price_pct) },
    up_ask: upAsk && { ...upAsk, price_pct: round4(upAsk.price_pct) },
    up_mid_pct: mid,
    down_mid_pct: mid === null ? null : round4(100 - mid),
    up_vs_even_pp: mid === null ? null : round4(mid - 50),
    spread_pp: upBid && upAsk && mid !== null ? round4(upAsk.price_pct - upBid.price_pct) : null,
    fee_rate_bps: nonnegative(round.feeRateBps),
    liquidity_usd: nonnegative(stats?.totalLiquidityUsd),
    volume_24h_usd: nonnegative(stats?.volume24hUsd),
    volume_total_usd: nonnegative(stats?.volumeTotalUsd),
    chance_history_1m: points ?? null,
    chance_change_pp:
      first && last && first.bucket_start !== last.bucket_start
        ? round4(last.up_pct - first.up_pct)
        : null,
  };
}

function fundingContext(rows: readonly MarketRow[]) {
  const markets = rows.filter((row) => !VENUE_BY_ID.get(row.venue_id)?.quarantined);
  if (markets.length === 0) return null;
  const settled = markets.flatMap((market) =>
    market.apr_7d === null || !Number.isFinite(market.apr_7d)
      ? []
      : [{ ...market, apr: market.apr_7d }],
  );
  const sumOi = (items: readonly MarketRow[]) => {
    const reported = items.flatMap((row) => {
      const oi = nonnegative(row.open_interest_usd);
      return oi === null ? [] : [oi];
    });
    return reported.length ? reported.reduce((total, oi) => total + oi, 0) : null;
  };
  return {
    newest_observed_at: iso(Math.max(...markets.map((row) => row.observed_at.getTime()))),
    markets: markets.length,
    venues: new Set(markets.map((row) => row.venue_id)).size,
    open_interest_usd: sumOi(markets),
    current_funding_apr_pct: openInterestWeightedApr(markets),
    settled_7d_funding_apr_pct: openInterestWeightedApr(settled),
    settled_7d_weight_open_interest_usd: sumOi(settled),
  };
}

/** One response shape for REST and MCP, with independent availability for each collector read. */
export async function predictionStats(
  query: PredictionQuery,
  source: PredictSource,
  data: DataSource,
  now: () => number,
) {
  const toMs = Math.floor(now() / BAR_MS) * BAR_MS;
  const fromMs = toMs - PREDICT_HISTORY_MINUTES * 60_000;
  const range = { base: query.asset, assetClass: "crypto" as const, fromMs, toMs };
  const [snapshot, funding, cvd, liquidations] = await Promise.allSettled([
    source.read(),
    data.asset(query.asset, "crypto"),
    data.cvdHistory({ ...range, barMinutes: BAR_MINUTES, ref: null, spot: true }),
    data.liquidationReplay(range),
  ]);
  if (snapshot.status !== "fulfilled" || !snapshot.value) return null;

  const at = now();
  const read = snapshot.value;
  const intervals = query.interval ? [query.interval] : PREDICT_INTERVALS;
  const rounds = read.rounds
    .filter(
      (round) =>
        round.asset === query.asset &&
        intervals.includes(round.interval) &&
        round.startMs <= at &&
        at < round.endMs,
    )
    .map((round) => roundStats(round, at));
  return {
    asset: query.asset,
    as_of: iso(at),
    prediction: {
      source: SOURCE,
      observed_at: iso(read.observedMs),
      unavailable_intervals: intervals.filter((i) =>
        read.failedSeries.includes(`${query.asset.toLowerCase()}-updown-${i}`),
      ),
      rounds,
    },
    airrates: {
      perpetuals: funding.status === "fulfilled" ? fundingContext(funding.value) : null,
      recent_flow: {
        from: iso(fromMs),
        to_exclusive: iso(toMs),
        bar_minutes: BAR_MINUTES,
        taker_flow:
          cvd.status === "fulfilled"
            ? cvd.value.map((bar) => ({
                bucket_start: bar.bucket_start.toISOString(),
                perp_delta_usd:
                  bar.buy_usd > 0 || bar.sell_usd > 0 ? bar.buy_usd - bar.sell_usd : null,
                spot_delta_usd:
                  bar.spot_buy_usd == null || bar.spot_sell_usd == null
                    ? null
                    : bar.spot_buy_usd - bar.spot_sell_usd,
              }))
            : null,
        reported_liquidations:
          liquidations.status === "fulfilled"
            ? liquidations.value.map((bar) => ({
                bucket_start: bar.bucket_start.toISOString(),
                long_usd: bar.long_usd,
                short_usd: bar.short_usd,
                events: bar.events,
              }))
            : null,
      },
    },
  };
}
