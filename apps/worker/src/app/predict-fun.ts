const API = "https://api.predict.fun/v1";

interface Market {
  id: number;
  tradingStatus: string;
  resolution?: unknown;
  outcomes?: { indexSet: number; name: string }[];
}

interface MarketStats {
  volume24hUsd: number;
  volumeTotalUsd: number;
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

