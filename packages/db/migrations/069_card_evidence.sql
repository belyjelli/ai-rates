-- The settled card's evidence columns (2026-12-14).
--
-- WHY THESE BELONG ON THE RUN, not computed at the edge. The card reports the count of winning
-- days, each leg's open interest, and the replay's drawdown and payback. The backtest engine already
-- knows all four (BacktestResult.daysWithSettlement, LegResult/thumbnails, maxDrawdownUsd,
-- paybackDays); the table records none of them, so today the card can only say 89.7% of settlement
-- days and leaves both counts null, quotes the thinner leg's OI twice, and marks risk unavailable.
--
-- Recomputing them in the Worker would be the read-time fold that runtime-placement.md moves off
-- the edge, and it would mix last night's settled funding with this second's open interest. Storing
-- them keeps the card a snapshot of one run.
--
-- EVERY COLUMN IS NULLABLE ON PURPOSE. This migration may be applied before the collector writes
-- the fields, and a nullable column reads as "the run did not record it", which the card already
-- renders as unknown rather than as zero. Nothing here changes an existing row.

ALTER TABLE market_pair_backtests
  -- Per leg, so the card can name both venues' depth instead of repeating the thinner one.
  ADD COLUMN IF NOT EXISTS long_open_interest_usd double precision,
  ADD COLUMN IF NOT EXISTS short_open_interest_usd double precision,
  -- The denominator `win_rate_days` divides by, and its numerator. Without both, a share cannot
  -- honestly be turned back into a count.
  ADD COLUMN IF NOT EXISTS days_with_settlement integer,
  ADD COLUMN IF NOT EXISTS days_won integer,
  -- What the carry desk actually asks about: the worst fall in cumulative funding, and how many
  -- days of average funding repaid the round trip.
  ADD COLUMN IF NOT EXISTS max_drawdown_usd double precision,
  ADD COLUMN IF NOT EXISTS payback_days double precision;

COMMENT ON COLUMN market_pair_backtests.long_open_interest_usd IS
  'Open interest on the long leg at the run, USD. Null before the collector records it.';
COMMENT ON COLUMN market_pair_backtests.short_open_interest_usd IS
  'Open interest on the short leg at the run, USD. Null before the collector records it.';
COMMENT ON COLUMN market_pair_backtests.days_with_settlement IS
  'Days in the window with at least one settlement on either leg: the denominator of win_rate_days.';
COMMENT ON COLUMN market_pair_backtests.days_won IS
  'Days whose net funding was positive: the numerator of win_rate_days.';
COMMENT ON COLUMN market_pair_backtests.max_drawdown_usd IS
  'Largest fall in cumulative net funding from a prior high, positive USD, before costs.';
COMMENT ON COLUMN market_pair_backtests.payback_days IS
  'Days of average net funding needed to repay the round trip; null when it never repays.';
