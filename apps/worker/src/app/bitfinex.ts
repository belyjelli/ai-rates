import type { PriceQuote } from "./data";

/** Read executable size only for the asset being viewed. Bulk tickers quote 25 levels of size. */
export async function bitfinexBookQuote(
  quote: PriceQuote,
  fetcher: (url: string, init: RequestInit) => Promise<Response> = fetch,
): Promise<PriceQuote> {
  if (quote.venue_id !== "bitfinex" || !/^t[A-Z0-9]+F0:USTF0$/.test(quote.venue_symbol)) {
    return quote;
  }
  const url = `https://api-pub.bitfinex.com/v2/book/${quote.venue_symbol}/P0?len=1`;
  try {
    const options = {
      signal: AbortSignal.timeout(1500),
      cf: { cacheEverything: true, cacheTtl: 3 },
    };
    const response = await fetcher(url, options);
    if (!response.ok) return quote;
    const levels: unknown = await response.json();
    if (!Array.isArray(levels) || levels.length !== 2) return quote;
    let bid: number | undefined;
    let ask: number | undefined;
    let bidSize: number | undefined;
    let askSize: number | undefined;
    for (const level of levels) {
      if (!Array.isArray(level)) return quote;
      const [price, count, amount] = level;
      if (
        !Number.isFinite(price) ||
        price <= 0 ||
        !Number.isInteger(count) ||
        count <= 0 ||
        !Number.isFinite(amount) ||
        amount === 0
      )
        return quote;
      if (amount > 0) {
        bid = price;
        bidSize = price * amount;
      } else {
        ask = price;
        askSize = price * -amount;
      }
    }
    if (
      bid == null ||
      ask == null ||
      bid >= ask ||
      bidSize == null ||
      askSize == null ||
      !Number.isFinite(bidSize) ||
      !Number.isFinite(askSize)
    )
      return quote;
    const stamp = Date.parse(response.headers.get("Date") ?? "");
    const at = Number.isFinite(stamp) ? Math.min(stamp, Date.now()) : Date.now();
    if (at < quote.quotes_at.getTime() - 1000) return quote;
    return {
      ...quote,
      best_bid: bid,
      best_ask: ask,
      best_bid_size_usd: bidSize,
      best_ask_size_usd: askSize,
      quotes_at: new Date(at),
    };
  } catch {
    return quote;
  }
}
