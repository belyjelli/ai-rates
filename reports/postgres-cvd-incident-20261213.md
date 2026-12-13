# PostgreSQL / CVD cache incident — 2026-12-13

Status: **mitigated, not fully repaired.** The 5-minute CVD refresh job is running again. One
`taker_flow` week remains detached while its valid rows are rebuilt.

## Symptom

The shared `vaultdeck` PostgreSQL cluster restarted roughly every five minutes. Kernel logs showed a
`postgres` backend segfault; the postmaster logged:

```
background worker "User-Defined Action [1015]" was terminated by signal 11
DETAIL: Failed process was running: CALL public.cvd_refresh_cache()
```

Job 1015 runs every five minutes and refreshes the `cvd_market_4h` continuous aggregate, then
publishes the 8/24/96/384/720-hour windows. By the time it was found, the job had 215 failures.

## Root cause

`pg_amcheck` found corrupted heap pages in three `taker_flow` chunks:

| Chunk | Range (UTC) | Corrupt block | Finding |
|---|---|---|---|
| `_hyper_15_715_chunk` | 2026-10-29 → 11-05 | 105803 | invalid line pointers / attribute lengths |
| `_hyper_15_782_chunk` | 2026-11-19 → 11-26 | 74084 | invalid line pointers / attribute lengths |
| `_hyper_15_807_chunk` | 2026-12-03 → 12-10 | 158533 | three tuples with huge/garbage `venue_id` and `venue_symbol` |

The `_807` page contained rows whose `venue_symbol` was 594 MB and 661 MB, and whose `bucket_start`
was year 2215. The 96-hour publish grouped those rows and crashed the backend. The `_715` and `_782`
pages also produced missing `pg_xact` transaction-status errors on scans.

This is storage/page corruption, not a query bug. The host has a history of memory-fault resets, and
`data_checksums` is off, so the damage was not detected when written.

## Actions taken

1. Disabled TimescaleDB job 1015 (`alter_job(1015, scheduled => false)`) to stop the restart loop.
2. Confirmed the CAGG refresh itself was healthy; the crash was in `cvd_publish_window`.
3. On `_807`, marked the three corrupt tuples dead with `pg_surgery.heap_force_kill` and vacuumed
   the chunk. The 96-hour publish and all five windows then completed.
4. Detached the two other corrupt chunks with `detach_chunk`, preserving them as standalone tables.
5. Rebuilt `_782` from every block except the corrupt page (`ctid` TID range scan). The valid copy
   had 13,345,195 rows. The detached chunk was truncated and reloaded from that copy in one
   transaction, then re-attached with `attach_chunk` after `pg_amcheck` passed. The 720-hour CVD
   window was refreshed and the missing week is present again.
6. Rebuilt `_715` the same way (excluding block 105803): 13,215,939 valid rows, `pg_amcheck`
   clean, re-attached, and its `cvd_market_4h` range refreshed (305,886 aggregate rows).
7. Ran `cvd_refresh_cache` manually, then re-enabled job 1015. The first scheduled run at
   `2026-12-12 21:09:05Z` succeeded in 3.4 s. No segfaults after that run.
8. Took a fresh encrypted membership backup and restored it in isolation: 12 members, 11 wallets,
   both snapshot schemas present. Added a launchd job so the daily backup no longer depends on Codex.

## Secrets and backup actions taken the same day

- Moved the contents of `ai-rates/plans/access.md`, `profitlock-member/plans/access.md` and
  `profitlock-worker/creditiential.txt` into the macOS Keychain and deleted the plaintext files.
  Retrieval uses `keyring` (the `security` CLI truncates long values at 128 characters).
- Removed 13 token-bearing `url.*.insteadof` entries from `~/.gitconfig` and replaced the token
  remotes of `profitlock-worker`, `profitmining` and `vault` with clean HTTPS URLs. All five repos
  authenticate through `gh` again. The removed tokens still need to be revoked in GitHub if they
  were not already rotated.
- Confirmed the payment service has `SWEEPS_ENABLED=0`; the membership Worker has
  `CHECKOUT_ENABLED=0`.
- Created a fresh encrypted membership backup and restored it in isolation: 12 members, 11 wallets,
  both snapshot schemas.
- Added `net.profitlock.membership-backup` (launchd, daily 03:30 local, Sunday restore check) so the
  backup no longer depends on the Codex heartbeat. The first run passed.

## Host exposure still to review

Port bindings on hklab:

| Container | Binding |
|---|---|
| `postgres_container` | `0.0.0.0:5432` |
| `timescaledb_container` | `0.0.0.0:5437` |
| `portainer` | `0.0.0.0:9443` and `0.0.0.0:9023` |
| `profitlock-members-postgres` | `172.17.0.1:5438` (already restricted) |

A TCP test from the Mac to `hub.msbit.cn:5432` and `:9443` timed out, so the provider firewall may
already block them. The bindings are still all-interface, and the deploy README says the Postgres
port is exposed with TLS not enforced. Verify the provider firewall, then rebind these to
`127.0.0.1`/`172.17.0.1` or restrict them at the edge in a maintenance window. Do not change
Portainer without an access and rollback plan.

## Payment signer

`sweeps` and `checkout` remain disabled. `payment-service/signer-policy` is still a fail-closed
placeholder; the offline `transaction-policy.ts` tests pass, but there is no KMS/HSM, no separate
payment identity and no independent review. This remains blocked on the Turnkey/KMS administrator
and the controlled mainnet rehearsal.

## Data impact

- `_807` (Dec 3–10): only the corrupt tuples were removed; the rest of the week is intact.
- `_782` (Nov 19–26): recovered from all valid pages (13,345,195 rows); only the corrupt page's rows
  are lost.
- `_715` (Oct 29–Nov 5): recovered from all valid pages (13,215,939 rows); only the corrupt page's
  rows are lost.
- The 30-day and 720-hour CVD windows are complete again. The current job run at 21:21 UTC succeeded.

## Remaining work

- Enable `data_checksums` and run `pg_checksums` during a maintenance window.
- Run memtest/BIOS/DIMM checks on the host; the corruption is consistent with the known memory fault.
- Establish an off-box encrypted backup (Cloudflare R2 is not enabled on the account yet).
- Keep `plans/access.md`-style secrets out of disk; they now live in the macOS Keychain.
- Revoke the GitHub tokens that were removed from `~/.gitconfig` and the three remotes.
- Watch the `airates_web` connection count: 50 of its 60 allowed sessions were idle/active on the
  shared database. Review the Hyperdrive origin pool before it reaches the limit.

## Reproduction / verification commands

```sql
-- Job state
select job_id, scheduled, schedule_interval from timescaledb_information.jobs where job_id = 1015;

-- Chunk corruption
select chunk_name, range_start, range_end
from timescaledb_information.chunks
where hypertable_name = 'taker_flow'
order by range_start;

-- CVD publish windows (safe inside a transaction)
begin;
select cvd_publish_window(time_bucket('5 minutes', clock_timestamp()), 96);
rollback;
```

`pg_amcheck -d vaultdeck --heapallindexed --table=_timescaledb_internal.<chunk>` is the read-only
check used to find the bad blocks. Do not run `VACUUM FULL`, `REINDEX` or table rewrites on the
shared cluster without a maintenance window.

## Addendum, 2026-12-13 (08:00 UTC): a transaction id the database cannot account for is failing queries

Observed while verifying an unrelated change, the member and strategy Workers' own database role
(`connection-headroom-20261213.md`). That change did not cause it: the first occurrence in the
retained log is about six hours earlier, and none of the failing statements comes from the new role.
Nothing was changed on the database in response.

- **The error.** In the hours 02 to 07 UTC the log holds 5, 22, 21, 20, 27 and 41 copies of
  `ERROR: could not access status of transaction 2658069311`, each with
  `DETAIL: Could not open file "pg_xact/09E6": No such file or directory.`
- **The id is not one this database issued.** Its transaction counter stood at about 57.9 million at
  08:00 UTC, and the commit-status files present run from `0000` to `0037`. The id being asked about
  is about 2.6 billion ahead of the counter. So this is not an old transaction whose status file was
  cleaned away: it is a value that should not be stored in a row. Whether it was damaged in storage
  here, or arrived with data copied physically from another database, was not determined.
- **What fails.** Three statements, in the last three hours of log: 58 times a statement beginning
  `SELECT symbol, max(bucket_start) FROM spot_taker_flow`, 20 times one beginning
  `WITH w AS (SELECT unnest(string_to_array($1, ','))::int AS hours)`, and 12 times one beginning
  `WITH flow AS (`. The sessions that raised them were logged in as `airates_web` and `mmdata`. The
  first names `spot_taker_flow`; the tables of the other two were not identified.
- **Not from a restart.** The database has run since 2026-12-10 20:14 UTC.

**Located (2026-12-13, ~08:30 UTC).** Everything reads `spot_taker_flow`, whose nine chunks all
count cleanly except one; `verify_heapam` (amcheck is installed) pins the damage to a single page.

- Chunk `_timescaledb_internal._hyper_19_810_chunk`, the week **2026-12-03 → 2026-12-10**.
- **One bad page: block 70671.** 43 anomalies, all on that page: 8 tuples whose attribute-length
  field reads `4294967295` (`0xFFFFFFFF`) with offsets running past the tuple, 29 misdirected or
  re-pointed line pointers, and header offsets that do not match an 11-attribute tuple.
- The bogus transaction id is decoded from that page's torn headers, not a real id: the missing
  `pg_xact/09E6` file (segment 2534) simply does not exist because this database's counter is at
  segment 55. It is a symptom, and so are the "attribute length 4294967295" values — page-level
  corruption, the same class as the `taker_flow` pages that this report's main body describes.
- Confirmed read-only and localised: `pageinspect` was used once to confirm the page, `verify_heapam`
  to bound it, and no repair was attempted. The page is within the site's spot-CVD lookback, so the
  public spot-CVD query fails on it.

**Re-collection ruled out (2026-12-13).** Dropping the week and re-reading it is not available:

- `spot_taker_flow` mixes two sources. Binance crypto is read by REST from `/api/v3/klines` and is the
  only part that is backfillable. Every other venue (mexc, bingx, gate, bitget, okx, kucoin, bybit,
  coinbase, hyperliquid) arrives on live WebSocket tapes whose history cannot be replayed — the
  collector notes *"history starts when a tape does: no venue serves its tape back further than a few
  fills"*. Dropping the week would destroy those venues' spot CVD for 2026-12-03 → 12-10 for good.
- There is no spot backfill command. `collector takerflow` targets the futures `taker_flow`; the spot
  REST sweep re-reads only the last two buckets, so nothing would refill even Binance's part.
- The damage is not confined to this week. `verify_heapam` also reports a torn page in the preceding
  chunk `_timescaledb_internal._hyper_19_794_chunk` (2026-11-26 → 12-03), block 19380, which surfaces
  to queries as `compressed pglz data is corrupt`. `count(*)` had missed it because it never reads the
  text columns.

**Repair is possible but not attempted.** `pg_surgery` 1.0 is installed, and the exact targets are
mapped below. It was not run, for the reasons in the *repair plan* note at the end.

The two pages fail in different ways (read with `pageinspect`'s `heap_page_items`, then removed):

- `_hyper_19_810_chunk` block 70671: a scrambled line-pointer array. 19 misaligned normal line
  pointers (offsets not a multiple of 8, index 71–79 and 81–90) read as garbage tuples and are the
  likely source of the bogus xid error; 12 further tuples (index 94, 95, 96, 97, 99, 100, 102, 103,
  104, 117, 118, 123) have valid headers but corrupt data (`verify_heapam` attribute-length
  `4294967295`); and a few redirect line pointers point beyond the page (offsets 231/234/131) or into
  redirect chains. The page also holds about 130 sound, readable tuples. It is a heavily
  HOT-updated page (this table is upserted every scan), which is why redirect and dead pointers are
  everywhere.
- `_hyper_19_794_chunk` block 19380: a different mode — four tuples (index 71, 72, 76, 82) have valid
  headers but corrupt data (the `compressed pglz data is corrupt` source), and `verify_heapam` also
  reported phantom misaligned line pointers at offsets beyond the array `heap_page_items` reads.

**Wider scan, 2026-12-13: four torn pages in three tables, all written before the RAM skip.** Beyond
`spot_taker_flow`, a full `verify_heapam` of the continuously-written tables found one torn page in
`whale_orders` (block 8916: 4 tuples whose `last_seen` reads years 2214/146140) and one in
`market_price_hourly` (block 444581: 4 tuples whose `hour` reads years 147587/148425). `market_latest`,
`perp_candles` and `gamma_exposure` are clean. Every damaged page holds rows written 2026-11-08 → 12-10,
before the `memmap=32M$0x395000000` skip took effect on 2026-12-11; the whole post-skip set (~15 GB) is
clean. See [`memory-fault-leakage-20261213.md`](memory-fault-leakage-20261213.md).

**Full sweep of all nine chunks (`verify_heapam`, 2026-12-13): exactly two torn pages, nothing else.**

| chunk | week | bad pages | `verify_heapam` issues |
|---|---|---|---|
| `_hyper_19_712_chunk` | 10-15 → 10-22 | 0 | 0 |
| `_hyper_19_711_chunk` | 10-22 → 10-29 | 0 | 0 |
| `_hyper_19_719_chunk` | 10-29 → 11-05 | 0 | 0 |
| `_hyper_19_740_chunk` | 11-05 → 11-12 | 0 | 0 |
| `_hyper_19_762_chunk` | 11-12 → 11-19 | 0 | 0 |
| `_hyper_19_784_chunk` | 11-19 → 11-26 | 0 | 0 |
| `_hyper_19_794_chunk` | 11-26 → 12-03 | **1** (block 19380) | 27 |
| `_hyper_19_810_chunk` | 12-03 → 12-10 | **1** (block 70671) | 43 |
| `_hyper_19_855_chunk` | 12-10 → 12-17 | 0 | 0 |

So the scope is two adjacent weeks, one torn page each. Trial of the repair:

1. `heap_force_kill('_timescaledb_internal._hyper_19_810_chunk', tids)` on the misaligned and
   data-corrupt line pointers listed above (indices 71–79, 81–90, 94–100, 102–104, 117, 118, 123),
   as an array of `'(70671,n)'::tid`. Each is a `LP_NORMAL` item and `heap_force_kill` marks it
   `LP_UNUSED` without reading the tuple at the bad offset, so the misaligned ones are safe to kill.
   The off-page redirects (offsets 231/234/131) are handled separately: do not dereference the target,
   only mark the redirect item unused (or leave them, since killing their roots already orphanes
   them), and re-run `verify_heapam` after to confirm.
2. `heap_force_kill('_timescaledb_internal._hyper_19_794_chunk', tids)` on index 71, 72, 76, 82, then
   re-run `verify_heapam` to see whether the phantom line pointers have settled to a fixed max offset.
3. After both, `SELECT count(*)` and a `GROUP BY venue_id` on each chunk must return, and the public
   spot-CVD query (`/data/cvd`) and the collector's `LatestTakerFlowByMarket` must stop raising
   `could not access status of transaction` and `compressed pglz data is corrupt`.

That work is deliberately left for the maintenance window: the host's memory fault is the root cause
and `data_checksums` is off, so any repair written now is written over unreliable memory with no
backup to fall back to, and the two pages need different, careful handling. The window sequence is
memtest/DIMM → take a backup → `pg_checksums` → the `pg_surgery` steps above → re-check with
`verify_heapam`. `verify_heapam` is page-structural and does not scan index, TOAST or VM forks, so
`pg_checksums` is what will catch any other data-level damage.
