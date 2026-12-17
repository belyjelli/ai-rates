-- DeFi lending-market liquidation risk: collateral/loan terms, liquidation thresholds and bonuses,
-- oracle prices, supply/borrow balances and projected liquidation prices (collector/internal/defi,
-- the "defi risk" job). Aave V3 reserves and Morpho Blue markets come from the protocols' own public
-- GraphQL APIs -- no paid RPC and no per-market calls -- and the job runs every 30 minutes.
--
-- One row per lending market (Morpho) or per reserve (Aave V3) in defi_market_risk; the latest
-- reading is replaced on each run. defi_market_risk_history keeps one row per market per UTC hour
-- for 400 days, like the other DeFi history. All APYs, LTV/threshold/bonus and utilization values
-- are FRACTIONS (0.05 = 5%); prices and USD amounts are dollars. A NULL is a figure the source does
-- not publish, never zero.
--
-- projected_liquidation_price_usd and liquidation_distance_pct are only computed where the source
-- gives a collateral/loan pair (Morpho): the collateral price at which the market's aggregate
-- collateral value times its LLTV equals its borrow value, and that price relative to the current
-- collateral price (negative = price must fall that fraction to reach liquidation). Aave V3 is a
-- per-reserve pool without a pair-level liquidation price in the public API, so it carries the
-- reserve's max LTV, liquidation threshold/bonus, prices and balances and leaves the pair projection
-- NULL. Staked/restaked tokens (stETH, wBETH, weETH, EIGEN) appear as collateral symbols in these
-- markets; their staking side has no liquidation price of its own.

CREATE TABLE IF NOT EXISTS defi_market_risk (
  protocol_id text NOT NULL REFERENCES defi_protocols(id) ON DELETE CASCADE,
  chain text NOT NULL,
  market_id text NOT NULL,
  kind text NOT NULL CHECK (kind IN ('lending_market', 'lending_reserve')),
  name text NOT NULL,
  collateral_symbol text NOT NULL,
  loan_symbol text,
  collateral_price_usd double precision,
  loan_price_usd double precision,
  max_ltv double precision,
  liquidation_threshold double precision,
  liquidation_bonus double precision,
  lltv double precision,
  supply_usd double precision,
  borrow_usd double precision,
  collateral_usd double precision,
  available_liquidity_usd double precision,
  utilization double precision,
  supply_apy double precision,
  borrow_apy double precision,
  projected_liquidation_price_usd double precision,
  liquidation_distance_pct double precision,
  source text NOT NULL,
  observed_at timestamptz NOT NULL,
  fetched_at timestamptz NOT NULL,
  PRIMARY KEY (protocol_id, chain, market_id)
);

CREATE TABLE IF NOT EXISTS defi_market_risk_history (
  protocol_id text NOT NULL,
  chain text NOT NULL,
  market_id text NOT NULL,
  at timestamptz NOT NULL,
  collateral_price_usd double precision,
  borrow_apy double precision,
  supply_apy double precision,
  utilization double precision,
  collateral_usd double precision,
  borrow_usd double precision,
  projected_liquidation_price_usd double precision,
  liquidation_distance_pct double precision,
  source text NOT NULL,
  PRIMARY KEY (protocol_id, chain, market_id, at)
);
CREATE INDEX IF NOT EXISTS defi_market_risk_history_at ON defi_market_risk_history (at);

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'airates_web') THEN
    GRANT SELECT ON defi_market_risk, defi_market_risk_history TO airates_web;
  END IF;
END $$;
