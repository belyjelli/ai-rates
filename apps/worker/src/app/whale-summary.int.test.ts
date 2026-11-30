import { expect, test } from "bun:test";
import postgres from "postgres";
import { whalesNearMark } from "../web/whale-map";
import { createDataSource } from "./data";
import { WHALE_FLOORS } from "./params";

const url = process.env.AIRATES_INTEGRATION === "1" ? process.env.DATABASE_URL : undefined;

test.skipIf(!url)(
  "the SQL whale summary matches the map at both boundaries and at the book limit",
  async () => {
    const sql = postgres(url as string, { max: 1, fetch_types: false, prepare: true });
    const data = createDataSource(() => sql);
    const asset = { base: "ETH", assetClass: "crypto" as const };
    const compare = async (expected: { positions: number; longs: number; shorts: number }) => {
      expect(whalesNearMark(await data.whalePositions(asset), "1m")).toEqual(expected);
      expect(await data.whaleSummary?.({ ...asset, floorUsd: WHALE_FLOORS["1m"] })).toEqual(
        expected,
      );
    };
    try {
      await sql`CREATE TEMP TABLE market_latest AS
      SELECT 'test'::text AS venue_id, 'ETH'::text AS base, coin AS venue_symbol, mark AS mark_price,
             'crypto'::text AS asset_class, now() AS observed_at, 1 AS open_interest_usd
      FROM (VALUES ('ETH', 100), ('ZERO', 0)) AS markets(coin, mark)`;
      await sql`CREATE TEMP TABLE whale_positions (
      account text, coin text DEFAULT 'ETH', venue_id text DEFAULT 'test', base text DEFAULT 'ETH',
      asset_class text DEFAULT 'crypto', read_at timestamptz DEFAULT now(), size float8,
      position_usd float8, liquidation_price float8, liquidation_reported boolean DEFAULT true,
      entry_price float8, leverage float8, leverage_type text, unrealized_pnl_usd float8,
      account_value_usd float8
    )`;
      await sql`INSERT INTO whale_positions (account, size, position_usd, liquidation_price, coin)
      VALUES ('a', 1, 1e6, 95, 'ETH'), ('b', 1, 2e6, 105, 'ETH'),
             ('c', -1, 4e6, 95, 'ETH'), ('d', -1, 8e6, 105, 'ETH'),
             ('e', 1, 1e6, 105.001, 'ETH'), ('f', -1, 1e6, 94.999, 'ETH'),
             ('g', 1, 1e6, NULL, 'ETH'), ('h', -1, 1e6, 100, 'ZERO'),
             ('i', 1, 1e6, 100, 'NO_MARK'), ('j', 1, 999999, 100, 'ETH')`;
      await compare({ positions: 9, longs: 3e6, shorts: 12e6 });

      // Equal notionals at the cutoff. Only the last account has a price outside the band.
      await sql`INSERT INTO whale_positions (account, size, position_usd, liquidation_price)
      SELECT lpad(i::text, 4, '0'), 1, 9e6, CASE WHEN i = 3001 THEN 120 ELSE 100 END
      FROM generate_series(1, 3001) AS i`;
      await compare({ positions: 3000, longs: 3000 * 9e6, shorts: 0 });
    } finally {
      await sql.end();
    }
  },
);
