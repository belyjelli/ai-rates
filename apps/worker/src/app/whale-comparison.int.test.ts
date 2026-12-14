import { expect, test } from "bun:test";
import postgres from "postgres";
import { handleApp } from "./app";
import { createDataSource } from "./data";

const url = process.env.AIRATES_INTEGRATION === "1" ? process.env.DATABASE_URL : undefined;

test.skipIf(!url)(
  "compares three venue books and resolves a microsecond wall replay from its page link",
  async () => {
    const sql = postgres(url as string, { max: 1 });
    try {
      await sql`CREATE TEMP TABLE whale_markets(venue_id text,venue_symbol text,asset_class text,base text,rank int,global_open_interest_usd float8,floor_usd float8,price_step float8,updated_at timestamptz)`;
      await sql`CREATE TEMP TABLE whale_orders(venue_id text, venue_symbol text,side text,price float8,first_seen timestamptz,last_seen timestamptz,start_usd float8,current_usd float8,peak_usd float8,status text,ended_at timestamptz,orders int)`;
      await sql`CREATE TEMP TABLE collector_runs(venue_id text,started_at timestamptz,markets int,error text)`;
      await sql`CREATE TEMP TABLE market_latest(venue_id text,venue_symbol text,best_bid float8,best_ask float8,quotes_at timestamptz)`;
      await sql`CREATE TEMP TABLE perp_candles(venue_id text,venue_symbol text,interval text,open_time timestamptz,open float8,high float8,low float8,close float8,volume_usd float8)`;
      await sql`CREATE TEMP TABLE whale_trades(venue_id text,venue_symbol text,side text,price float8,traded_at timestamptz,notional_usd float8,fills int,taker text)`;
      await sql`CREATE TEMP TABLE liquidations(venue_id text,venue_symbol text,side text,liquidated_at timestamptz,fill_price float8,notional_usd float8)`;
      await sql`INSERT INTO whale_markets SELECT v,'BTC','crypto','BTC',1,1e10,100000,NULL,now() FROM unnest(ARRAY['binance','bybit','hyperliquid']) v`;
      await sql`INSERT INTO collector_runs VALUES ('binance:walls',now(),1,NULL),('bybit:walls',now(),1,NULL),('hyperliquid:walls',now()-interval '5 minutes',1,NULL)`;
      await sql`INSERT INTO market_latest VALUES ('bybit','BTC',100,102,now())`;
      await sql`INSERT INTO whale_orders SELECT 'bybit','BTC','bid',p,date_trunc('minute',now())-interval '3 minutes'+interval '231 microseconds',now(),2e6,2e6,3e6,'open',NULL,NULL FROM unnest(ARRAY[98,99]) p`;
      await sql`INSERT INTO whale_trades VALUES ('bybit','BTC','sell',99,now()-interval '1 minute',250000,2,NULL),('bybit','BTC','buy',99,now()-interval '1 minute',350000,3,NULL),('bybit','BTC','sell',95,now()-interval '1 minute',750000,2,NULL)`;
      await sql`INSERT INTO liquidations VALUES ('bybit','BTC','long',now()-interval '1 minute',99,125000)`;
      const read = createDataSource(() => sql).whales;
      const opts = {
        venue: "bybit",
        base: "BTC",
        assetClass: "crypto" as const,
        windowHours: 96,
        barMinutes: 60,
        pulled: false,
      };
      const data = await read(opts);
      expect(data.comparison).toHaveLength(6);
      const bid = data.comparison?.find((r) => r.venue_id === "bybit" && r.side === "bid");
      expect(bid).toMatchObject({
        healthy: true,
        price: 99,
        mid: 101,
        buy_usd: 350000,
        sell_usd: 1000000,
      });
      expect(data.comparison?.find((r) => r.venue_id === "binance")).toMatchObject({
        healthy: true,
        price: null,
      });
      expect(data.comparison?.find((r) => r.venue_id === "hyperliquid")).toMatchObject({
        healthy: false,
        price: null,
      });
      const replay = (await read({ ...opts, wallKey: `bid:99:${bid?.first_seen?.getTime()}` }))
        .replay;
      expect(replay).toMatchObject({
        peak_usd: 3000000,
        near_usd: 250000,
        liquidations: [{ side: "long", usd: 125000 }],
      });
      const source = createDataSource(() => sql);
      const deps = {
        now: Date.now,
        data: {
          ...source,
          overview: async () => ({
            markets: 3,
            venues: 3,
            assets: 1,
            open_interest_usd: 1e10,
            updated_at: new Date(),
            sentiment_score: null,
            sentiment_label: null,
          }),
          gamma: async () => {
            throw new Error("no gamma fixture");
          },
        },
      };
      const url = "https://airrates.net/whales/BTC?interval=1h";
      const page = await (await handleApp(new Request(url), deps)).text();
      const link = page.match(
        /href="([^"]*venue=bybit[^"]*wall=bid%3A99%3A[^"]*#wall-replay)"/,
      )?.[1];
      expect(link).toBeDefined();
      if (!link) throw new Error("the page carries no wall replay link");
      const result = await handleApp(
        new Request(new URL(link.replaceAll("&amp;", "&"), url)),
        deps,
      );
      expect(result.status).toBe(200);
      const html = await result.text();
      expect(html).toContain("Wall replay · Bybit");
      expect(html).toContain("Coverage unconfirmed");
      expect(html).toContain("4d: $250k.");
    } finally {
      await sql.end();
    }
  },
);
