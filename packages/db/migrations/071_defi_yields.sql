-- DeFi protocol yields: lending, liquid staking, restaking and savings rates from protocols that
-- are not perpetual-futures venues (collector/internal/defi, the "defi yields" job). Morpho, Aave,
-- Lido, Binance staked ETH, JustLend, Ethena, Sky, Spark, EigenCloud and ether.fi are read from
-- DefiLlama's public yields and protocol TVL feeds, with Lido's own APR endpoint overlaid where it
-- answers; see internal/defi/protocols.go for the per-protocol slugs and the measurements behind
-- choosing that source.
--
-- Every APY is a FRACTION, like the perp funding rates: 0.038 is 3.8%, not 3.8. DefiLlama publishes
-- percentages, and internal/defi divides by 100 once at ingest so the database never has to guess
-- which convention a row used. NULL means the source did not publish the figure, never zero; a
-- pool with no reward component has apy_reward 0 when the source reports zero, and NULL when it
-- reports nothing.
--
-- defi_protocols is the registry the job upserts on every run. defi_protocol_stats is the protocol's
-- latest total TVL and, where a source publishes one, a protocol-level APY; it is what gives
-- EigenCloud a number when DefiLlama has its TVL but no per-pool yield series. defi_rates is the
-- latest reading per pool/market; defi_rate_history keeps one row per pool per UTC hour for 400
-- days, the same horizon as index_level_history and market_price_hourly. Latest rows are never
-- deleted: a pool that disappears from the source keeps its last values and its fetched_at shows
-- how old they are.

CREATE TABLE IF NOT EXISTS defi_protocols (
  id          text PRIMARY KEY,
  name        text NOT NULL,
  category    text NOT NULL CHECK (category IN ('lending', 'liquid_staking', 'restaking', 'savings', 'basis', 'yield')),
  chain       text NOT NULL,
  homepage    text NOT NULL DEFAULT '',
  source      text NOT NULL,
  updated_at  timestamptz NOT NULL
);

CREATE TABLE IF NOT EXISTS defi_protocol_stats (
  protocol_id text PRIMARY KEY REFERENCES defi_protocols(id) ON DELETE CASCADE,
  tvl_usd     double precision CHECK (tvl_usd IS NULL OR tvl_usd >= 0),
  apy         double precision,
  source      text NOT NULL,
  observed_at timestamptz NOT NULL,
  fetched_at  timestamptz NOT NULL
);

CREATE TABLE IF NOT EXISTS defi_protocol_history (
  protocol_id text NOT NULL,
  at          timestamptz NOT NULL,
  tvl_usd     double precision,
  apy         double precision,
  source      text NOT NULL,
  PRIMARY KEY (protocol_id, at)
);
CREATE INDEX IF NOT EXISTS defi_protocol_history_at ON defi_protocol_history (at);

CREATE TABLE IF NOT EXISTS defi_rates (
  protocol_id   text NOT NULL REFERENCES defi_protocols(id) ON DELETE CASCADE,
  chain         text NOT NULL,
  pool_id       text NOT NULL,
  kind          text NOT NULL CHECK (kind IN ('lending', 'liquid_staking', 'restaking', 'savings', 'basis', 'yield')),
  symbol        text NOT NULL,
  pool_meta     text,
  stablecoin    boolean NOT NULL DEFAULT false,
  apy_base      double precision,
  apy_reward    double precision,
  apy_total     double precision,
  borrow_apy    double precision,
  utilization   double precision,
  tvl_usd       double precision,
  liquidity_usd double precision,
  supply_usd    double precision,
  borrow_usd    double precision,
  source        text NOT NULL,
  observed_at   timestamptz NOT NULL,
  fetched_at    timestamptz NOT NULL,
  PRIMARY KEY (protocol_id, chain, pool_id)
);

CREATE TABLE IF NOT EXISTS defi_rate_history (
  protocol_id text NOT NULL,
  chain       text NOT NULL,
  pool_id     text NOT NULL,
  at          timestamptz NOT NULL,
  apy_base    double precision,
  apy_reward  double precision,
  apy_total   double precision,
  borrow_apy  double precision,
  utilization double precision,
  tvl_usd     double precision,
  liquidity_usd double precision,
  supply_usd  double precision,
  borrow_usd  double precision,
  source      text NOT NULL,
  PRIMARY KEY (protocol_id, chain, pool_id, at)
);
CREATE INDEX IF NOT EXISTS defi_rate_history_at ON defi_rate_history (at);

-- The site's role reads them. The collector's migration owner runs the write; the role is granted
-- here when it exists (production applies it by hand, as for the other read models).
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'airates_web') THEN
    GRANT SELECT ON defi_protocols, defi_protocol_stats, defi_protocol_history, defi_rates, defi_rate_history TO airates_web;
  END IF;
END $$;
