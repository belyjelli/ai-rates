import type postgres from "postgres";
import type { WhaleMarket, WhaleWall } from "./data";

export interface WhaleComparison {
  venue_id: string;
  side: WhaleWall["side"];
  price: number | null;
  current_usd: number | null;
  first_seen: Date | null;
  floor_usd: number;
  price_step: number | null;
  mid: number | null;
  checked_at: Date | null;
  healthy: boolean;
  buy_usd: number;
  sell_usd: number;
}

export function compareWhaleVenues(sql: postgres.Sql, market: WhaleMarket, hours: number) {
  return sql<WhaleComparison[]>`
    WITH markets AS (
      SELECT m.*, (SELECT count(*) FROM whale_markets v WHERE v.venue_id=m.venue_id) AS tracked
      FROM whale_markets m WHERE base=${market.base} AND asset_class=${market.asset_class}
    ), venues AS (
      SELECT m.*, q.mid, h.started_at AS checked_at,
        coalesce(h.error IS NULL AND h.markets >= m.tracked AND h.started_at > now()-interval '2 minutes', false) AS healthy,
        coalesce(f.buys,0)::float8 AS buy_usd, coalesce(f.sells,0)::float8 AS sell_usd
      FROM markets m
      LEFT JOIN LATERAL (
        SELECT (best_bid+best_ask)/2 AS mid FROM market_latest
        WHERE venue_id=CASE WHEN m.venue_id='hyperliquid' AND strpos(m.venue_symbol,':')>0
          THEN 'hl-'||split_part(m.venue_symbol,':',1) ELSE m.venue_id END
          AND venue_symbol=m.venue_symbol AND quotes_at > now()-interval '5 minutes'
          AND best_ask>=best_bid AND best_bid>0 LIMIT 1
      ) q ON true
      LEFT JOIN LATERAL (
        SELECT started_at,markets,error FROM collector_runs WHERE venue_id=m.venue_id||':walls'
        ORDER BY started_at DESC LIMIT 1
      ) h ON true
      LEFT JOIN LATERAL (
        SELECT sum(notional_usd) FILTER(WHERE side='buy') AS buys,
               sum(notional_usd) FILTER(WHERE side='sell') AS sells
        FROM whale_trades WHERE venue_id=m.venue_id AND venue_symbol=m.venue_symbol
        AND traded_at>=now()-make_interval(hours=>${hours})
      ) f ON true
    )
    SELECT m.venue_id, s.side, w.price, w.current_usd, w.first_seen, m.floor_usd,
      m.price_step,m.mid,m.checked_at,m.healthy,m.buy_usd,m.sell_usd
    FROM venues m CROSS JOIN (VALUES ('bid'),('ask')) s(side)
    LEFT JOIN LATERAL (
      SELECT price,current_usd,first_seen FROM whale_orders
      WHERE venue_id=m.venue_id AND venue_symbol=m.venue_symbol AND side=s.side AND status='open'
        AND last_seen >= now()-interval '10 minutes'
      ORDER BY CASE WHEN s.side='bid' THEN -price ELSE price END,first_seen DESC LIMIT 1
    ) w ON true`;
}

export interface WallReplay extends WhaleWall {
  near_usd: number;
  liquidations: { at: string; usd: number; side: string }[];
}

export async function readWallReplay(
  sql: postgres.Sql,
  venue: string,
  market: WhaleMarket,
  key: string,
  hours: number,
) {
  const match = /^(bid|ask):([\d.e+-]+):(\d{10,13})$/.exec(key);
  if (!match) return null;
  const [, side, rawPrice, rawTime] = match;
  const price = Number(rawPrice),
    ms = Number(rawTime);
  if (!Number.isFinite(price) || price <= 0) return null;
  const step = market.price_step ?? 0;
  const low = (price - (side === "ask" ? step : 0)) * 0.999;
  const high = (price + (side === "bid" ? step : 0)) * 1.001;
  const [row] = await sql<WallReplay[]>`
    WITH wall AS (
      SELECT *,greatest(first_seen,now()-make_interval(hours=>${hours})) AS from_at,
        coalesce(ended_at,last_seen) AS until_at FROM whale_orders
      WHERE venue_id=${venue} AND venue_symbol=${market.venue_symbol} AND side=${side} AND price=${price}
        AND first_seen>=to_timestamp(${ms}::float8/1000)
        AND first_seen<to_timestamp(${ms}::float8/1000)+interval '1 millisecond'
        AND last_seen>=now()-make_interval(hours=>${hours}) LIMIT 1
    )
    SELECT w.*,coalesce((SELECT sum(notional_usd) FROM whale_trades
      WHERE venue_id=w.venue_id AND venue_symbol=w.venue_symbol AND traded_at BETWEEN w.from_at AND w.until_at
        AND price BETWEEN ${low} AND ${high} AND side=${side === "bid" ? "sell" : "buy"}),0)::float8 AS near_usd,
      coalesce((SELECT json_agg(l ORDER BY l.at) FROM (
        SELECT liquidated_at AS at,notional_usd AS usd,side FROM liquidations
        WHERE venue_id=w.venue_id AND venue_symbol=w.venue_symbol AND liquidated_at BETWEEN w.from_at AND w.until_at
          AND fill_price BETWEEN ${low} AND ${high} AND notional_usd>0
        ORDER BY liquidated_at DESC LIMIT 5) l),'[]'::json) AS liquidations
    FROM wall w`;
  return row ?? null;
}
