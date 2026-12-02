export const PREDICT_ASSETS = ["BTC", "ETH", "BNB"] as const;
export const PREDICT_INTERVALS = ["5m", "15m", "1h", "1d"] as const;

type PredictAsset = (typeof PREDICT_ASSETS)[number];
type PredictInterval = (typeof PREDICT_INTERVALS)[number];

export interface PredictionQuery {
  asset: PredictAsset;
  interval: PredictInterval | null;
}

export function predictionQuery(asset: unknown, interval: unknown): PredictionQuery | null {
  const ticker = typeof asset === "string" ? asset.trim().toUpperCase() : (asset ?? "BTC");
  const horizon = typeof interval === "string" ? interval.trim().toLowerCase() : interval;
  const picked = PREDICT_ASSETS.find((name) => name === ticker);
  const span = PREDICT_INTERVALS.find((name) => name === horizon);
  return picked && (span || horizon == null) ? { asset: picked, interval: span ?? null } : null;
}

const API = "https://api.predict.fun/v1";
export const PREDICT_HISTORY_MINUTES = 60;

interface Series {
  asset: PredictAsset;
  interval: PredictInterval;
  slug: string;
}

const SERIES = PREDICT_ASSETS.flatMap((asset) =>
  PREDICT_INTERVALS.map((interval) => ({
    asset,
    interval,
    slug: `${asset.toLowerCase()}-updown-${interval}`,
  })),
);

interface Market {
  id: number;
  tradingStatus: string;
  marketVariant: string;
  resolution?: unknown;
  outcomes?: { indexSet: number; name: string }[];
  feeRateBps?: number;
  variantData?: {
    priceFeedProvider?: string;
    priceFeedSymbol?: string;
    startPrice?: number;
    endPrice?: number;
  };
}

interface Round {
  startsAt: string;
  endsAt: string;
  status: string;
  markets: Market[];
}

interface Level {
  price: number;
  size: number;
}

interface Quote {
  marketId: number;
  updateTimestampMs: number;
  bestBid?: Level | null;
  bestAsk?: Level | null;
}

interface MarketStats {
  totalLiquidityUsd: number;
  volume24hUsd: number;
  volumeTotalUsd: number;
}

interface History {
  resolution: string;
  markets: { marketId: number; series: { x: number; y: number }[] }[];
}

interface LiveRound extends Series {
  marketId: number;
  startMs: number;
  endMs: number;
  startPrice: number | null;
  priceFeedProvider: string | null;
  priceFeedSymbol: string | null;
  feeRateBps: number | null;
  upIsIndexOne: boolean;
}

export interface PredictRound extends LiveRound {
  quote: Quote | null;
  stats: MarketStats | null;
  /** Predict.fun publishes x in epoch seconds and chance y on a 0–100 scale. */
  history: { x: number; y: number }[] | null;
}

export interface PredictSnapshot {
  observedMs: number;
  rounds: PredictRound[];
  failedSeries: string[];
}

export interface PredictSource {
  read(): Promise<PredictSnapshot | null>;
}

interface ListedMarket extends Market {
  question: string;
  title: string;
  categorySlug: string;
  isVisible: boolean;
  stats?: MarketStats | null;
}

export interface PredictMarketLeader {
  url: string;
  question: string;
  title: string;
  volume24h: number;
  volume: number | null;
  chance: { label: string; price: number } | null;
}

function liveRound(series: Series, rounds: Round[], now: number): LiveRound | null {
  for (const round of rounds) {
    const startMs = Date.parse(round.startsAt);
    const endMs = Date.parse(round.endsAt);
    if (round.status !== "OPEN" || !(startMs <= now && now < endMs)) continue;
    for (const market of round.markets) {
      const primary = market.outcomes?.find((outcome) => outcome.indexSet === 1)?.name;
      if (
        !Number.isSafeInteger(market.id) ||
        market.marketVariant !== "CRYPTO_UP_DOWN" ||
        market.tradingStatus !== "OPEN" ||
        market.resolution != null ||
        market.variantData?.endPrice != null ||
        (primary !== "Up" && primary !== "Down")
      )
        continue;
      return {
        ...series,
        marketId: market.id,
        startMs,
        endMs,
        startPrice: market.variantData?.startPrice ?? null,
        priceFeedProvider: market.variantData?.priceFeedProvider ?? null,
        priceFeedSymbol: market.variantData?.priceFeedSymbol ?? null,
        feeRateBps: market.feeRateBps ?? null,
        upIsIndexOne: primary === "Up",
      };
    }
  }
  return null;
}

function predictGet(apiKey: string, onBackoff: (untilMs: number) => void) {
  let blockedUntil = 0;
  return async function get<T>(path: string): Promise<T> {
    if (Date.now() < blockedUntil) throw new Error("Predict.fun read budget exhausted");
    const res = await fetch(`${API}${path}`, {
      headers: { "x-api-key": apiKey, accept: "application/json" },
      redirect: "manual",
      signal: AbortSignal.timeout(2_500),
    });
    if (res.status === 429 || res.headers.get("RateLimit-Remaining") === "0") {
      const raw = res.headers.get("RateLimit-Reset");
      const reset = raw === null ? NaN : Number(raw);
      const seconds = Number.isFinite(reset) && reset >= 0 ? reset + 1 : 60;
      blockedUntil = Math.max(blockedUntil, Date.now() + seconds * 1_000);
      onBackoff(blockedUntil);
    }
    if (!res.ok) {
      await res.body?.cancel();
      throw new Error(`Predict.fun HTTP ${res.status}`);
    }
    const response = (await res.json()) as { success?: boolean; data?: T };
    if (response.success !== true || response.data === undefined) {
      throw new Error("Unexpected Predict.fun response");
    }
    return response.data;
  };
}

/** Read the busiest public contract, with the venue's latest chance for its first outcome. */
export async function readPredictMarketLeader(
  apiKey: string,
  onBackoff: (untilMs: number) => void,
): Promise<PredictMarketLeader | null> {
  const get = predictGet(apiKey, onBackoff);
  const markets = await get<ListedMarket[]>(
    "/markets?first=20&status=OPEN&sort=VOLUME_24H_DESC&includeStats=true",
  );
  for (const market of markets) {
    const volume24h = market.stats?.volume24hUsd;
    if (
      !market.isVisible ||
      market.tradingStatus !== "OPEN" ||
      market.resolution != null ||
      !Number.isSafeInteger(market.id) ||
      !/^[a-z0-9][a-z0-9_-]*$/i.test(market.categorySlug ?? "") ||
      typeof volume24h !== "number" ||
      !Number.isFinite(volume24h) ||
      volume24h <= 0
    )
      continue;

    const title = market.title?.trim() ?? "";
    const question = market.question?.trim() || title;
    if (!question) continue;
    const outcome = market.outcomes?.find(({ indexSet }) => indexSet === 1)?.name?.trim();
    const latest = outcome
      ? await get<{ y: number }>(`/markets/${market.id}/timeseries/latest?metric=chance`).catch(
          () => null,
        )
      : null;
    const percent = latest?.y;
    const volume = market.stats?.volumeTotalUsd;
    return {
      url: `https://predict.fun/market/${market.categorySlug}`,
      question,
      title,
      volume24h,
      volume: typeof volume === "number" && Number.isFinite(volume) && volume >= 0 ? volume : null,
      chance:
        outcome && typeof percent === "number" && percent >= 0 && percent <= 100
          ? { label: outcome, price: percent / 100 }
          : null,
    };
  }
  return null;
}

/** One pass uses at most 26 reads across all 12 series. The singleton controls its cadence. */
export async function readPredictSnapshot(
  apiKey: string,
  onBackoff: (untilMs: number) => void,
): Promise<PredictSnapshot> {
  const get = predictGet(apiKey, onBackoff);
  const reads = await Promise.allSettled(
    SERIES.map(async (series) => {
      const rounds = await get<Round[]>(`/series/${series.slug}/rounds?status=ACTIVE&first=3`);
      return liveRound(series, rounds, Date.now());
    }),
  );
  const failedSeries = SERIES.filter((_, i) => reads[i].status === "rejected").map((s) => s.slug);
  if (failedSeries.length === SERIES.length) {
    const first = reads[0];
    throw first.status === "rejected" ? first.reason : new Error("Predict.fun rounds unavailable");
  }

  const active = reads.flatMap((read) =>
    read.status === "fulfilled" && read.value !== null ? [read.value] : [],
  );
  if (active.length === 0) return { observedMs: Date.now(), rounds: [], failedSeries };

  const ids = active.map((round) => round.marketId).join(",");
  const to = Math.floor(Date.now() / 1_000);
  const from = to - PREDICT_HISTORY_MINUTES * 60;
  const [quotes, history, stats] = await Promise.all([
    get<Quote[]>(`/markets/quotes?ids=${ids}`).catch(() => null),
    get<History>(
      `/markets/timeseries?ids=${ids}&metric=chance&resolution=1m&from=${from}&to=${to}&limit=62`,
    ).catch(() => null),
    Promise.all(
      active.map((round) => get<MarketStats>(`/markets/${round.marketId}/stats`).catch(() => null)),
    ),
  ]);
  if (!quotes) throw new Error("Predict.fun quotes unavailable");
  const books = new Map(quotes.map((quote) => [quote.marketId, quote]));
  const lines = new Map(
    (history?.resolution === "1m" ? history.markets : []).map((market) => [
      market.marketId,
      market.series,
    ]),
  );
  return {
    observedMs: Date.now(),
    failedSeries,
    rounds: active.map((round, i) => ({
      ...round,
      quote: books.get(round.marketId) ?? null,
      history: lines.get(round.marketId) ?? null,
      stats: stats[i],
    })),
  };
}
