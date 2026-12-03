-- psql -Xq -v ON_ERROR_STOP=1 -v cutoff=YYYY-MM-DD -v markets='<json>' -f extract.sql
BEGIN READ ONLY;
SET LOCAL TIME ZONE 'UTC';
SET LOCAL statement_timeout = '90s';
WITH selected AS (
  SELECT m.base AS asset, m.venue_id, m.venue_symbol
  FROM jsonb_to_recordset(:'markets'::jsonb) s(asset text, venue text, symbol text)
  JOIN markets m ON (m.base,m.venue_id,m.venue_symbol) = (s.asset,s.venue,s.symbol)
), funding AS (
  SELECT s.*, d.day, d.rate_sum, d.basis_hours_sum, d.settlements
  FROM selected s JOIN market_funding_daily d USING (venue_id,venue_symbol)
  WHERE d.day >= :'cutoff'::date - 30 AND d.day < :'cutoff'::date
), closes AS (
  SELECT s.*, l.liquidated_at::date AS day, count(*) AS events,
         count(l.notional_usd) AS priced,
         sum(l.notional_usd) FILTER (WHERE side='long') AS long_usd,
         sum(l.notional_usd) FILTER (WHERE side='short') AS short_usd
  FROM selected s JOIN liquidations l USING (venue_id,venue_symbol)
  WHERE l.liquidated_at >= :'cutoff'::date - 30 AND l.liquidated_at < :'cutoff'::date
  GROUP BY s.asset,s.venue_id,s.venue_symbol,l.liquidated_at::date
)
SELECT asset,venue_id,venue_symbol,day,rate_sum,basis_hours_sum,settlements,events,priced,
       CASE WHEN events=priced THEN coalesce(long_usd,0) END AS long_usd,
       CASE WHEN events=priced THEN coalesce(short_usd,0) END AS short_usd
FROM funding FULL JOIN closes USING(asset,venue_id,venue_symbol,day)
ORDER BY asset,venue_id,venue_symbol,day;
COMMIT;
