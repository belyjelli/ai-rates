-- More than one pair per asset, per run (2026-12-16).
--
-- WHY. The settled card is one pair: "what this pair actually settled". The table held one row per
-- asset per run — the widest pair — which is the right answer for "what was best" and the wrong
-- answer for "what did the pair I trade settle". A desk runs binance/bybit; the run stored an obscure
-- pair with a wider headline, so the card could never describe the desk's pair and the order
-- precondition refused every entry.
--
-- The backtest job now stores the assets' widest pairs (by live spread) AND their deepest pairs (by
-- thinner-leg open interest), because those answer the two different questions. That needs the pair
-- identity in the key; the asset alone is no longer unique. The candidate query already ranks among
-- markets with a full seven-day funding history, so an unreplayable pair cannot be stored at all.
--
-- Existing rows are unaffected: each was one pair for its asset and stays unique under the wider key.

ALTER TABLE market_pair_backtests DROP CONSTRAINT IF EXISTS market_pair_backtests_pkey;

ALTER TABLE market_pair_backtests
  ADD CONSTRAINT market_pair_backtests_pkey
  PRIMARY KEY (run_day, asset_class, asset,
               long_venue_id, long_symbol, short_venue_id, short_symbol);

COMMENT ON TABLE market_pair_backtests IS
  'Settled-funding replays per run: several pairs per asset, the widest by spread and the deepest by thinner-leg OI. The card endpoint selects one by asset, and by long/short venues when a caller names a pair.';
