-- The Chart, public API and MCP share five rolling windows. Only the scheduled publisher reads
-- the raw history for these figures. Completed four-hour blocks are reused across all windows.
CREATE MATERIALIZED VIEW cvd_market_4h
WITH (timescaledb.continuous, timescaledb.materialized_only = true) AS
SELECT time_bucket(interval '4 hours', bucket_start) AS block, venue_id, venue_symbol,
       sum(buy_usd) AS buy_usd, sum(sell_usd) AS sell_usd,
       sum(buy_usd + sell_usd) FILTER (WHERE close_price > 0) AS priced_usd,
       count(*) FILTER (WHERE close_price > 0) AS closes,
       first(close_price, bucket_start) FILTER (WHERE close_price > 0) AS first_price,
       last(close_price, bucket_start) FILTER (WHERE close_price > 0) AS last_price
FROM taker_flow GROUP BY 1, 2, 3 WITH NO DATA;

CREATE TABLE cvd_market_window (
  hours integer NOT NULL,
  venue_id text NOT NULL,
  venue_symbol text NOT NULL,
  buy_usd double precision NOT NULL,
  sell_usd double precision NOT NULL,
  priced_usd double precision NOT NULL,
  closes integer NOT NULL,
  first_price double precision,
  last_price double precision,
  PRIMARY KEY (hours, venue_id, venue_symbol)
);

CREATE TABLE cvd_cache_state (
  singleton boolean PRIMARY KEY CHECK (singleton),
  window_end timestamptz NOT NULL
);

CREATE FUNCTION cvd_cache_window(span integer) RETURNS SETOF cvd_market_window
LANGUAGE plpgsql STABLE SET search_path FROM CURRENT AS $$
BEGIN
  IF span NOT IN (8, 24, 96, 384, 720) OR NOT EXISTS (
    SELECT FROM cvd_cache_state WHERE window_end > now() - interval '20 minutes'
  ) THEN
    RAISE EXCEPTION 'CVD snapshot unavailable';
  END IF;
  RETURN QUERY SELECT * FROM cvd_market_window WHERE hours = span;
END;
$$;

-- Raw rows are needed only for the two partial blocks. Their combined width is at most four
-- hours per span, including the 30-day window. Every interval is half-open [start, end).
CREATE FUNCTION cvd_publish_windows(cutoff timestamptz) RETURNS void
LANGUAGE plpgsql SET search_path FROM CURRENT SET max_parallel_workers_per_gather = 0 AS $$
DECLARE
  span integer;
  window_start timestamptz;
  first_block timestamptz;
  last_block timestamptz := time_bucket(interval '4 hours', cutoff);
BEGIN
  -- Serializes manual and scheduled publication. A delayed refresh cannot replace a newer copy.
  LOCK TABLE cvd_cache_state IN SHARE ROW EXCLUSIVE MODE;
  IF EXISTS (SELECT FROM cvd_cache_state WHERE window_end > cutoff) THEN RETURN; END IF;
  DELETE FROM cvd_market_window;
  FOREACH span IN ARRAY ARRAY[8, 24, 96, 384, 720] LOOP
    window_start := cutoff - make_interval(hours => span);
    first_block := time_bucket(interval '4 hours', window_start);
    IF first_block < window_start THEN first_block := first_block + interval '4 hours'; END IF;

    INSERT INTO cvd_market_window
    WITH edges AS (
      SELECT venue_id, venue_symbol, bucket_start, buy_usd, sell_usd, close_price
      FROM taker_flow WHERE bucket_start >= window_start AND bucket_start < first_block
      UNION ALL
      SELECT venue_id, venue_symbol, bucket_start, buy_usd, sell_usd, close_price
      FROM taker_flow WHERE bucket_start >= last_block AND bucket_start < cutoff
    ), parts AS (
      SELECT block, venue_id, venue_symbol, buy_usd, sell_usd, priced_usd, closes,
             first_price, last_price
      FROM cvd_market_4h WHERE block >= first_block AND block < last_block
      UNION ALL
      SELECT bucket_start, venue_id, venue_symbol, buy_usd, sell_usd,
             CASE WHEN close_price > 0 THEN buy_usd + sell_usd END,
             CASE WHEN close_price > 0 THEN 1 ELSE 0 END,
             CASE WHEN close_price > 0 THEN close_price END,
             CASE WHEN close_price > 0 THEN close_price END
      FROM edges
    )
    SELECT span, venue_id, venue_symbol, sum(buy_usd), sum(sell_usd),
           coalesce(sum(priced_usd), 0), sum(closes)::integer,
           first(first_price, block) FILTER (WHERE first_price IS NOT NULL),
           last(last_price, block) FILTER (WHERE last_price IS NOT NULL)
    FROM parts GROUP BY venue_id, venue_symbol;
  END LOOP;
  INSERT INTO cvd_cache_state VALUES (true, cutoff)
  ON CONFLICT (singleton) DO UPDATE SET window_end = excluded.window_end;
END;
$$;

-- Refresh invalidated completed blocks first, including historical corrections. Timescale can
-- commit batches during this CALL. Publish all windows only after the refreshed range is complete.
CREATE PROCEDURE cvd_refresh_cache(job_id integer, config jsonb)
LANGUAGE plpgsql AS $$
DECLARE
  cutoff timestamptz := time_bucket(interval '5 minutes', clock_timestamp());
  last_block timestamptz := time_bucket(interval '4 hours', cutoff);
BEGIN
  PERFORM set_config('search_path', format('%I, public', config->>'schema'), false);
  PERFORM set_config('max_parallel_workers_per_gather', '0', false);
  CALL refresh_continuous_aggregate('cvd_market_4h', last_block - interval '30 days', last_block);
  PERFORM cvd_publish_windows(cutoff);
END;
$$;

-- Integration schemas populate their own fixtures explicitly. The production scheduler owns the
-- refresh so a cold request, a crawler or a second Cloudflare location cannot start one.
DO $$
BEGIN
  IF current_schema() = 'public' THEN
    PERFORM add_job('cvd_refresh_cache', interval '5 minutes',
                    config => jsonb_build_object('schema', current_schema()));
    PERFORM add_retention_policy('cvd_market_4h', interval '40 days');
    IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'airates_web') THEN
      GRANT SELECT ON cvd_market_window, cvd_cache_state TO airates_web;
    END IF;
  END IF;
END;
$$;
