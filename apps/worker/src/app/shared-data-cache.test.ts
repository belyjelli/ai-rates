import { expect, test } from "bun:test";
import { createDataSource, type DataSource } from "./data";
import { sharedDataReads } from "./shared-data-cache";

test("CVD reads share a completed result and keep different windows, assets and sections apart", async () => {
  const saved = new Map<string, Response>();
  const cache = {
    match: async (key: Request) => saved.get(key.url)?.clone(),
    put: async (key: Request, response: Response) => {
      saved.set(key.url, response);
    },
  };
  let reads = 0;
  let details = 0;
  const newest = new Date("2026-12-01T08:00:00Z");
  const source: DataSource = {
    ...createDataSource(() => {
      throw new Error("unexpected database read");
    }),
    cvd: async () => {
      reads++;
      if (reads === 1) throw new Error("CVD snapshot unavailable");
      return {
        newest,
        rows: [],
        bars: [],
        asset_class: null,
        spot: false,
        futures_venues: [],
        spot_venues: [],
      };
    },
    cvdDetail: async () => {
      details++;
      return { spans: [], futures: [], spot: [], market_cap_usd: null };
    },
  };
  const data = () => sharedDataReads(source, cache);
  const opts = { base: "BTC", assetClass: null, windowHours: 24, barMinutes: 15 };
  await expect(data().cvd(opts)).rejects.toThrow("unavailable");
  expect(saved.size).toBe(0);
  await data().cvd(opts);
  expect((await data().cvd(opts)).newest?.getTime()).toBe(newest.getTime());
  expect(reads).toBe(2);
  await data().cvd({ ...opts, base: "ETH" });
  await data().cvd({ ...opts, windowHours: 8, barMinutes: 5 });
  await data().cvd({ ...opts, assetClass: "equity" });
  expect(reads).toBe(5);
  const detail = { ...opts, assetClass: "crypto" as const, spans: [24, 8] };
  await data().cvdDetail(detail);
  await data().cvdDetail({ ...detail, spans: [8, 24, 8] });
  expect(details).toBe(1);
  await data().cvdDetail({ ...detail, spans: [96] });
  expect(details).toBe(2);
  expect(
    [...saved.values()].every((r) => r.headers.get("cache-control") === "public, max-age=60"),
  ).toBe(true);
});
