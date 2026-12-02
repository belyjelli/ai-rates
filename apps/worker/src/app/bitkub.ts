interface SpotBook {
  bid: number;
  ask: number;
  at: number;
}

export interface BahtReference {
  price: number;
  at: Date;
}

export interface BahtSpot {
  bitkub: SpotBook | null;
  coinbase: SpotBook | null;
  interbank: BahtReference | null;
}

type Fetcher = (url: string, init: RequestInit) => Promise<Response>;

function spotBook(bid: unknown, ask: unknown, at: number): SpotBook | null {
  const price = (value: unknown) =>
    typeof value === "string" || typeof value === "number" ? Number(value) : NaN;
  const buy = price(bid);
  const sell = price(ask);
  return Number.isFinite(buy) &&
    Number.isFinite(sell) &&
    buy > 0 &&
    sell >= buy &&
    Number.isFinite(at)
    ? { bid: buy, ask: sell, at }
    : null;
}

async function bitkubBook(fetcher: Fetcher): Promise<SpotBook | null> {
  const response = await fetcher("https://api.bitkub.com/api/v3/market/ticker?sym=usdt_thb", {
    signal: AbortSignal.timeout(1800),
  });
  if (!response.ok) return null;
  const rows: unknown = await response.json();
  if (!Array.isArray(rows)) return null;
  const row = rows.find((item) => item?.symbol === "USDT_THB");
  // The ticker has no event time. Keep the HTTP observation time, including on a cache hit.
  const date = response.headers.get("date");
  return spotBook(row?.highest_bid, row?.lowest_ask, date ? Date.parse(date) : Date.now());
}

async function coinbaseBook(fetcher: Fetcher): Promise<SpotBook | null> {
  const response = await fetcher(
    "https://api.exchange.coinbase.com/products/USDT-USD/book?level=1",
    {
      signal: AbortSignal.timeout(1800),
    },
  );
  if (!response.ok) return null;
  const book = (await response.json()) as {
    bids?: unknown[];
    asks?: unknown[];
    time?: string;
    auction_mode?: boolean;
  } | null;
  const bid = book?.bids?.[0];
  const ask = book?.asks?.[0];
  if (!book?.time || book.auction_mode || !Array.isArray(bid) || !Array.isArray(ask)) return null;
  return spotBook(bid[0], ask[0], Date.parse(book.time));
}

export async function readBahtSpot(
  reference: Promise<BahtReference | null>,
  fetcher: Fetcher = fetch,
): Promise<BahtSpot> {
  const [bitkub, coinbase, interbank] = await Promise.all([
    bitkubBook(fetcher).catch(() => null),
    coinbaseBook(fetcher).catch(() => null),
    reference.catch(() => null),
  ]);
  return { bitkub, coinbase, interbank };
}

export function bahtPrices(spot: BahtSpot, now: number) {
  // FX is collected every five minutes. The two spot books update throughout the day.
  const recent = (at: number, maxAge: number) => at >= now - maxAge && at <= now + 2000;
  const local = spot.bitkub && recent(spot.bitkub.at, 60_000) ? spot.bitkub : null;
  const offshore = spot.coinbase && recent(spot.coinbase.at, 60_000) ? spot.coinbase : null;
  const fx = spot.interbank;
  const usd = offshore ? (offshore.bid + offshore.ask) / 2 : null;
  const mid = local ? (local.ask + local.bid) / 2 : null;
  const premium =
    mid &&
    usd &&
    fx &&
    recent(fx.at.getTime(), 600_000) &&
    Number.isFinite(fx.price) &&
    fx.price > 0
      ? (mid / (usd * fx.price) - 1) * 10_000
      : null;
  return { local, spread: local && mid ? ((local.ask - local.bid) / mid) * 10_000 : null, premium };
}
