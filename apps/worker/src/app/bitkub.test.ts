import { expect, test } from "bun:test";
import { type BahtSpot, bahtPrices, readBahtSpot } from "./bitkub";

const now = Date.parse("2026-12-02T09:00:00Z");
const fx = { price: 34, at: new Date(now - 300_000) };
const ticker = { symbol: "USDT_THB", highest_bid: "34.16", lowest_ask: "34.18" };

test("compares two midpoints in baht, accounting for off-peg USDT", async () => {
  const spot = await readBahtSpot(Promise.resolve(fx), async (url) => {
    if (url === "https://api.bitkub.com/api/v3/market/ticker?sym=usdt_thb") {
      return Response.json([{ ...ticker, symbol: "BTC_THB", highest_bid: "100" }, ticker], {
        headers: { date: new Date(now).toUTCString() },
      });
    }
    expect(url).toBe("https://api.exchange.coinbase.com/products/USDT-USD/book?level=1");
    return Response.json({
      bids: [["0.989", "500", 1]],
      asks: [["0.991", "800", 2]],
      time: new Date(now).toISOString(),
    });
  });
  const { local, premium, spread } = bahtPrices(spot, now);
  expect(local?.ask).toBe(34.18);
  expect(spread).toBeCloseTo(5.8531, 4);
  expect(premium).toBeCloseTo(151.51515, 4);
});

test("a stale, missing or future reference leaves the Bitkub quote and spread available", () => {
  const bitkub = { bid: 33.95, ask: 33.96, at: now };
  const coinbase = { bid: 1, ask: 1, at: now };
  const spot = { bitkub, coinbase, interbank: fx };
  const gaps: Partial<BahtSpot>[] = [
    { coinbase: { ...coinbase, at: now - 60_001 } },
    { interbank: { ...fx, at: new Date(now - 600_001) } },
    { interbank: { ...fx, at: new Date(now + 86_400_000) } },
    { coinbase: null },
  ];
  for (const gap of gaps) {
    const result = bahtPrices({ ...spot, ...gap }, now);
    expect(result.local).toEqual(bitkub);
    expect(result.spread).toBeCloseTo(2.945, 3);
    expect(result.premium).toBeNull();
  }
  expect(bahtPrices(spot, now + 60_001)).toEqual({ local: null, spread: null, premium: null });
});

test("rejects a crossed local book and tolerates unreachable reference feeds", async () => {
  const spot = await readBahtSpot(Promise.reject(new Error("FX unavailable")), async (url) => {
    if (url.includes("bitkub")) return Response.json([{ ...ticker, lowest_ask: "34.10" }]);
    throw new Error("unreachable");
  });
  expect(spot).toEqual({ bitkub: null, coinbase: null, interbank: null });
});
