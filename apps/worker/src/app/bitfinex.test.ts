import { expect, test } from "bun:test";
import { bitfinexBookQuote } from "./bitfinex";
import type { PriceQuote } from "./data";

const ticker: PriceQuote = {
  venue_id: "bitfinex",
  venue_symbol: "tBTCF0:USTF0",
  asset_class: "crypto",
  best_bid: 95,
  best_ask: 105,
  best_bid_size_usd: null,
  best_ask_size_usd: null,
  observed_at: new Date(0),
  quotes_at: new Date(0),
  mark_price: 100,
  anchor_mark: 100,
  mark_agrees: true,
  volume_24h_usd: 1500,
};

test("book sizes and prices come from the same level, in either response order", async () => {
  const q = await bitfinexBookQuote(ticker, async (url) => {
    expect(url).toBe("https://api-pub.bitfinex.com/v2/book/tBTCF0:USTF0/P0?len=1");
    return Response.json([
      [102, 3, -0.5],
      [99, 1, 2],
    ]);
  });
  expect([q.best_bid, q.best_bid_size_usd, q.best_ask, q.best_ask_size_usd]).toEqual([
    99, 198, 102, 51,
  ]);
  expect(q.observed_at).toBe(ticker.observed_at);
});

test("an unavailable, malformed or stale book preserves the entire bulk quote", async () => {
  const recent = { ...ticker, quotes_at: new Date() };
  for (const response of [
    new Response(null, { status: 429 }),
    Response.json([
      [100, 1, 2],
      [99, 1, -1],
    ]),
    Response.json([
      [100, 0, 2],
      [101, 1, -1],
    ]),
    Response.json(
      [
        [100, 1, 2],
        [101, 1, -1],
      ],
      { headers: { Date: new Date(0).toUTCString() } },
    ),
  ]) {
    expect(await bitfinexBookQuote(recent, async () => response)).toBe(recent);
  }
});
