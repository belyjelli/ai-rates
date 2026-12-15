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
    [...saved.values()].every((r) => r.headers.get("cache-control") === "public, max-age=600"),
  ).toBe(true);
});

test("a failed fresh load serves the last good shared read for up to ten minutes", async () => {
  const saved = new Map<string, Response>();
  const cache = {
    match: async (key: Request) => saved.get(key.url)?.clone(),
    put: async (key: Request, response: Response) => {
      saved.set(key.url, response);
    },
  };
  let clock = 0;
  let fail = false;
  let reads = 0;
  const newest = new Date("2026-12-01T08:00:00Z");
  const source: DataSource = {
    ...createDataSource(() => {
      throw new Error("unexpected database read");
    }),
    cvd: async () => {
      reads++;
      if (fail) throw new Error("database unavailable");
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
  };
  const data = sharedDataReads(source, cache, () => clock);
  const opts = { base: "BTC", assetClass: null, windowHours: 24, barMinutes: 15 };
  await data.cvd(opts);
  clock = 61_000;
  fail = true;
  const stale = await data.cvd(opts);
  expect(reads).toBe(2);
  expect(stale.newest?.getTime()).toBe(newest.getTime());
  // Past ten minutes the stale copy is released rather than passed off as current.
  clock = 601_000;
  await expect(data.cvd(opts)).rejects.toThrow("database unavailable");
  expect(reads).toBe(3);
  fail = false;
  await data.cvd(opts);
  expect(reads).toBe(4);
});

test("liquidation and whale reads share across cache-key variants within the TTL", async () => {
  const saved = new Map<string, Response>();
  const cache = {
    match: async (key: Request) => saved.get(key.url)?.clone(),
    put: async (key: Request, response: Response) => {
      saved.set(key.url, response);
    },
  };
  let assets = 0;
  let largest = 0;
  let summaries = 0;
  let positions = 0;
  const source: DataSource = {
    ...createDataSource(() => {
      throw new Error("unexpected database read");
    }),
    liquidationAsset: async () => {
      assets++;
      return {
        asset_class: "crypto",
        mark: 100,
        band_pct: 1,
        band_fitted: true,
        pending: null,
        cells: [],
        totals: [],
        sides: [],
      };
    },
    largestLiquidations: async () => {
      largest++;
      return [];
    },
    whaleSummary: async () => {
      summaries++;
      return { positions: 0, longs: 0, shorts: 0 };
    },
    whalePositions: async () => {
      positions++;
      return [];
    },
  };
  const data = () => sharedDataReads(source, cache);
  const assetOptions = {
    base: "ETH",
    assetClass: "crypto" as const,
    windowHours: 24,
    bucketHours: 2,
    bandPct: null,
    bandChoices: [0.25, 0.5, 1],
    reach: 4,
    sideMinutes: 15,
  };
  await data().liquidationAsset({ ...assetOptions, venues: ["okx", "binance"] });
  await data().liquidationAsset({ ...assetOptions, venues: ["binance", "okx"] });
  expect(assets).toBe(1);
  await data().liquidationAsset({ ...assetOptions, base: "BTC" });
  expect(assets).toBe(2);

  const listOptions = {
    windowHours: 24,
    base: "ETH",
    assetClass: "crypto" as const,
    venues: ["okx", "binance"],
    order: "size" as const,
    minUsd: 0,
    limit: 1,
  };
  await data().largestLiquidations(listOptions);
  await data().largestLiquidations({ ...listOptions, venues: ["binance", "okx"] });
  expect(largest).toBe(1);
  await data().largestLiquidations({ ...listOptions, windowHours: 48 });
  expect(largest).toBe(2);

  await data().whaleSummary?.({ base: "ETH", assetClass: "crypto", floorUsd: 1_000_000 });
  await data().whaleSummary?.({ base: "ETH", assetClass: "crypto", floorUsd: 1_000_000 });
  expect(summaries).toBe(1);
  await data().whalePositions({ base: "ETH", assetClass: "crypto" });
  await data().whalePositions({ base: "ETH", assetClass: "crypto" });
  expect(positions).toBe(1);
});
