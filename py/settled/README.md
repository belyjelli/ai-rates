# Settled funding analysis worker

A one-shot job reads 30 completed UTC days from the collector's Postgres tables. It publishes a content-addressed snapshot to its own SQLite file in one transaction. The default universe is BTC and ETH USDT perpetuals on Binance, Bybit, and OKX, in both long/short directions. Use exact collector market IDs when adding instruments to `markets.json`. Compare contracts on the same underlying and compatible notional basis.

## Run

Build from this directory. Give the container a writable data directory and a Postgres connection with SELECT on `markets`, `market_funding_daily`, and `liquidations`. The env file uses standard libpq variables such as PGHOST, PGPORT, PGDATABASE, PGUSER and PGPASSFILE. Mount the password file and CA certificate at their configured paths if used. PGHOST must be reachable from the container's network.

```sh
docker build -t settled-insights .
mkdir -p data
docker run --rm --user "$(id -u):$(id -g)" --env-file ./postgres.env \
  -v "$PWD/data:/data" settled-insights snapshot
```

Schedule this one-shot command daily after the collector refreshes its UTC rollup. A later run can publish a corrected revision after a backfill. Identical inputs and results reuse the same ID. Readers can select the latest revision for a profile by ordering snapshots by cutoff and recorded time descending. The score command always uses explicitly selected snapshot IDs.

The default calculation runs on CPU. To run co-movement on HKLab's Radeon, add `--device /dev/dri/renderD128 --group-add "$(stat -c %g /dev/dri/renderD128)"` before the image name and `--engine amd` after `snapshot`. The Mesa compute shader uses shared valid dates for each cell and prints its renderer to stderr. GPU failures abort publication. Run with `--engine cpu` for a reference or retry.

To run locally with Python 3 and psql, set the same libpq variables. The cutoff is exclusive. For an offline replay, supply `--csv` with the output of `psql -Xq --csv -v ON_ERROR_STOP=1 -v cutoff=YYYY-MM-DD -v markets="$(cat markets.json)" -f extract.sql`.

```sh
python3 worker.py --db data/settled.sqlite3 snapshot --cutoff 2026-12-03 \
  --size 10000 --fee binance=5 --fee bybit=5 --fee okx=5
python3 worker.py --db data/settled.sqlite3 show --snapshot "$snapshot_id"
python3 -m unittest -v
```

## Reading the snapshot

- Each funding day requires a positive settlement count and 24 accrued basis hours on both legs. Missing dates stay null. The gross cash flow is the short leg's settled rate sum minus the long leg's, multiplied by USD notional per leg.
- The distribution uses every complete contiguous one-day or seven-day hold within the 30 days. Seven-day windows overlap. Percentiles use linear interpolation. Each new hold pays four fills once. An existing position held to close pays the two exit fills. Each fill defaults to 5 bps unless overridden by venue. The replay covers funding and specified fees. Execution slippage and changes in the entry/exit basis are outside the calculation.
- Each co-movement cell uses daily funding on shared dates. Pearson correlation requires 20 paired days and nonzero variance on both series. Counts are included for every cell.
- Each liquidation comparison uses observed USD notional for one venue, contract, and liquidated position side. Lag zero aligns with the same UTC day. Lag one compares with funding settled on the following UTC day. The high-volume group exceeds that venue/contract/side's observed 75th percentile for this snapshot. This retrospective split requires 20 priced days. Both groups report their sample counts and median after-fee funding for a new one-day hold. The source rows carry settlement counts, recorded events, and priced events. Missing event days and days with any unpriced closes are excluded from that venue's comparison. A partial feed can still undercount volume on included days.
- The snapshot keeps the source market IDs, dates, daily rate sums, accrued hours, and liquidation totals used in the calculations. Historical associations across overlapping dates and shared venues are descriptive. They do not establish cause or forecasting skill.

## Forward paper trial

Record the trader's free-sheet picks first. Then show the frozen snapshot and record their revised picks. Each picks file contains a JSON array of the exact string keys from the snapshot's `pairs` object. An empty list is valid. The switch from baseline to informed is one-way. Both steps must finish before the first holding day starts at UTC midnight.

```sh
python3 worker.py --db data/settled.sqlite3 baseline --trial desk1-001 \
  --snapshot "$snapshot_id" --starts "$future_utc_day" --hold 7 --position new --picks baseline.json
python3 worker.py --db data/settled.sqlite3 informed --trial desk1-001 --picks revised.json
python3 worker.py --db data/settled.sqlite3 score --trial desk1-001 --snapshot "$later_snapshot_id"
```

Score against a later snapshot with the same universe, per-leg size and fee settings that covers the full holding period. The output lists picks kept, removed and added, including negative outcomes and missing observations. Treat this as a paper comparison per pair. The trial does not model portfolio weights or concurrent capital use.
