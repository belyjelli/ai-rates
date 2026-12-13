-- KOL mentions on the Chart page: market accounts' posts about an asset, marked on its price line
-- and listed by time beside the spot ETF flows.
--
-- WHERE IT COMES FROM. A published Google Sheet, read by the collector's "mentions" job
-- (internal/mentions) every few minutes and stored here. The Worker used to download and parse the
-- CSV on Cloudflare's CPU when a paid member opened the panel; the collector now does that work and
-- the Worker answers /data/mentions with one query.
--
-- THE POST'S REAL DATE is the sheet's `post date` column, not its `Timestamp` column: Timestamp is
-- when the row was written into the sheet, which for a backfilled post can be weeks after the post.
-- The parser keeps `posted_at` as the UTC instant of the post itself, so the site never has to know
-- about the sheet's columns or its Singapore clock.
--
-- One row per post. `id` is X's status id, or "<epoch ms>:<handler>" when the row's link is not a
-- post on X. The collector upserts, keeping first_seen, and drops rows older than 35 days: the Chart
-- cannot be dragged past taker_flow's retention, so an older post could never be marked on it.
CREATE TABLE IF NOT EXISTS mentions (
  id text PRIMARY KEY,
  posted_at timestamptz NOT NULL,
  handler text NOT NULL,
  content text NOT NULL,
  url text,
  tickers text[] NOT NULL DEFAULT '{}',
  first_seen timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS mentions_posted_at ON mentions (posted_at DESC);
CREATE INDEX IF NOT EXISTS mentions_tickers ON mentions USING gin (tickers);

DO $$
BEGIN
  IF current_schema() = 'public' AND EXISTS (SELECT FROM pg_roles WHERE rolname = 'airates_web') THEN
    GRANT SELECT ON mentions TO airates_web;
  END IF;
END;
$$;
