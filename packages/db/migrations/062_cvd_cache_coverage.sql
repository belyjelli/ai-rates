-- Publish each lookback independently. A failure while backfilling a longer lookback
-- leaves shorter snapshots available. Never label a partial lookback as a complete one.
CREATE TABLE cvd_published_window (
  hours integer PRIMARY KEY,
  window_end timestamptz NOT NULL
);
INSERT INTO cvd_published_window
SELECT h, window_end FROM cvd_cache_state CROSS JOIN unnest(ARRAY[8,24,96,384,720]) h;

CREATE OR REPLACE FUNCTION cvd_cache_window(span integer) RETURNS SETOF cvd_market_window
LANGUAGE plpgsql STABLE SET search_path FROM CURRENT AS $$
BEGIN
  IF NOT EXISTS (SELECT FROM cvd_published_window
                 WHERE hours = span AND window_end > now() - interval '20 minutes') THEN
    RAISE EXCEPTION 'CVD snapshot unavailable for % hours', span;
  END IF;
  RETURN QUERY SELECT * FROM cvd_market_window WHERE hours = span;
END;
$$;

CREATE FUNCTION cvd_publish_window(cutoff timestamptz, span integer) RETURNS void
LANGUAGE plpgsql SET search_path FROM CURRENT SET max_parallel_workers_per_gather = 0 AS $$
DECLARE
  window_start timestamptz;
  first_block timestamptz;
  last_block timestamptz := time_bucket(interval '4 hours', cutoff);
BEGIN
  LOCK TABLE cvd_published_window IN SHARE ROW EXCLUSIVE MODE;
  IF EXISTS (SELECT FROM cvd_published_window WHERE hours = span AND window_end > cutoff) THEN
    RETURN;
  END IF;
  DELETE FROM cvd_market_window WHERE hours = span;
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

  INSERT INTO cvd_published_window VALUES (span, cutoff)
  ON CONFLICT (hours) DO UPDATE SET window_end = excluded.window_end;
END;
$$;

CREATE OR REPLACE PROCEDURE cvd_refresh_cache(job_id integer, config jsonb)
LANGUAGE plpgsql AS $$
DECLARE
  cutoff timestamptz := time_bucket(interval '5 minutes', clock_timestamp());
  last_block timestamptz := time_bucket(interval '4 hours', cutoff);
  span integer;
  window_start timestamptz;
  first_block timestamptz;
BEGIN
  PERFORM set_config('search_path', format('%I, public', config->>'schema'), false);
  PERFORM set_config('max_parallel_workers_per_gather', '0', false);
  FOREACH span IN ARRAY ARRAY[8, 24, 96, 384, 720] LOOP
    window_start := cutoff - make_interval(hours => span);
    -- An operator can exclude a known unreadable part of the source. A window becomes
    -- eligible again automatically once its start moves beyond that timestamp.
    IF window_start < (config->>'history_start')::timestamptz THEN CONTINUE; END IF;
    first_block := time_bucket(interval '4 hours', window_start);
    IF first_block < window_start THEN first_block := first_block + interval '4 hours'; END IF;
    CALL refresh_continuous_aggregate('cvd_market_4h', first_block, last_block);
    PERFORM cvd_publish_window(cutoff, span);
    COMMIT;
  END LOOP;
END;
$$;

DROP FUNCTION cvd_publish_windows(timestamptz);
DROP TABLE cvd_cache_state;

DO $$
BEGIN
  IF current_schema() = 'public' AND EXISTS (SELECT FROM pg_roles WHERE rolname='airates_web') THEN
    GRANT SELECT ON cvd_published_window TO airates_web;
  END IF;
END;
$$;
