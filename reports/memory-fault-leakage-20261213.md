# Memory-fault leakage into the database — assessment (2026-12-13)

Question asked: the host's RAM has a bad region, now skipped with `memmap=32M$0x395000000`. Is damage
from it still leaking into the database? A new DIMM is not affordable now, so the aim is to know whether
the skip is holding, what is already damaged, and what can safely be repaired.

All checks were read-only. Nothing on the host or the database was changed.

## 1. The skip, and when it started

`/proc/cmdline` carries `memmap=32M$0x395000000`. The boot that first used it began **2026-12-11
04:14:06 CST**; the previous boot ran from 2026-10-30 to that moment. So the 32 MB region at
`0x395000000` (≈14.75 GB) has been excluded from use for **two days** only.

The kernel registers it as an e820 RAM buffer exclusion (`e820: register RAM buffer resource [mem
0x395000000-0x397ffffff]`), which is what a `memmap=` reservation looks like. No EDAC memory-controller
device is registered (`amd64_edac_mod` is not present in this kernel package, only `edac_mce_amd`), so
corrected DRAM errors are not counted in `/sys/devices/system/edac`. That is a monitoring gap, not a sign
of health.

## 2. What is damaged, and when it was written

`verify_heapam` (amcheck) over the whole of each relation found **four corrupt pages in three tables**.
Every one of them holds rows written in the window **2026-11-08 → 2026-12-10** — all before the skip.

| Table | Page | Live rows on that page | Damage |
|---|---|---|---|
| `spot_taker_flow` `_hyper_19_794_chunk` | blk 19380 | week 2026-11-26 → 12-03 | 4 data-corrupt tuples (`0xFFFFFFFF` attribute lengths) + ~23 misaligned line pointers |
| `spot_taker_flow` `_hyper_19_810_chunk` | blk 70671 | week 2026-12-03 → 12-10 | 43 issues: scrambled line pointers, off-page redirects, 12 data-corrupt tuples |
| `whale_orders` | blk 8916 | last_seen 2026-11-20 → 2026-12-09 | 4 tuples whose timestamps read years 2214 / 146140 |
| `market_price_hourly` | blk 444581 | hours 2026-11-08 → 2026-11-22 | 4 tuples whose `hour` reads years 147587 / 148425 |

The garbage years are the signature: a torn attribute length is read as a timestamp. `market_price_hourly`
and `whale_orders` serve those rows to queries today, which is why `whale_orders` still carries the
`xmax`/`relfrozenxid` warnings noted in the handoff, and why the public spot-CVD query fails.

## 3. What was written after the skip: clean

Everything written under the skipped-RAM boot was scanned and is clean.

| Relation (chunk or table) | Window | Result |
|---|---|---|
| `spot_taker_flow` `_hyper_19_855_chunk` | 12-10 → 12-17 | 0 issues |
| `taker_flow` `_hyper_15_853_chunk` | 12-10 → 12-17 | 0 issues |
| `funding_snapshots` `_hyper_1_857_chunk` | 12-11 | 0 issues |
| `funding_snapshots` `_hyper_1_858_chunk` | 12-12 | 0 issues |
| `funding_snapshots` `_hyper_1_861_chunk` | 12-13 | 0 issues |
| `funding_events` `_hyper_3_809_chunk` | 12-03 → 01-02 | 0 issues |
| `liquidations` `_hyper_13_854_chunk` | 12-10 → 12-17 | 0 issues |
| `option_chain` `_hyper_17_856_chunk` | 12-10 → 12-17 | 0 issues |
| `collector_runs` `_hyper_5_852_chunk` | 12-10 → 12-17 | 0 issues |
| `market_latest` (plain) | live | 0 issues |
| `perp_candles` (plain) | live | 0 issues |
| `gamma_exposure` (plain) | live | 0 issues |

That is about 15 GB of post-skip data with no damage. `market_price_hourly` (12 GB) and `whale_orders`
(827 MB) were each scanned in full; each has exactly one bad page, and both date from before the skip.

## 4. The hardware record around the damage

`~/hwcheck/hourly.sh` writes one line an hour counting the kernel's drive and memory errors. Of **332
readings, 331 say "0 drive errors, 0 memory errors". The single exception is 2026-12-06 21:00 CST: "2
memory errors"** — five days before the skip, inside the window in which the corrupted pages were written.

- No uncorrectable machine check, no page-offline event, no bad-page event in any retained kernel log.
- PCIe link: 20 correctable AER messages on 2026-12-11 at boot (link training), none since; zero
  uncorrectable. The NVMe drive is not the source of this damage.
- The lone `MCE:` line is "In-kernel MCE decoding enabled", a boot banner.

So the sequence is consistent: faulty DRAM produced the errors on 2026-12-06, the four pages were torn in
the following days, the bad region was identified and skipped on 2026-12-11, and nothing written since
shows damage.

## 5. The hardware cannot detect it

`sudo dmidecode -t memory` on 2026-12-13: **`Error Correction Type: None`**, 64-bit total width, one
32 GB DDR5-5600 SO-DIMM (the second slot is empty). `sudo modprobe amd64_edac` answers `No such
device`; the CPU is a Ryzen 9 7940HS and the module is non-ECC, so there is no memory controller for
EDAC to attach to.

So there is no corrected-error count, no DIMM to blame and no live address map: a flipped bit is
invisible until something downstream reads the wrong value. `memtest=4` in the kernel command line is
the MTD driver's parameter, not a RAM test, so it tests nothing.

The operating procedure that follows — backup, page repair, `data_checksums`, then an offline
`memtest86+` pass to map addresses — is [`ram-non-ecc-runbook-20261213.md`](ram-non-ecc-runbook-20261213.md).

## 6. Conclusion

**No evidence of leakage since the skip.** Damage is confined to four pages written before 2026-12-11, and
the first two days of post-skip data are clean at the ~15 GB level.

Two caveats keep this from being a clean bill of health:

- **The window is short and the monitor is partly blind.** Two days is a small sample, `data_checksums` is
  off (so new corruption appears silently until a page is read), and with no EDAC controller driver,
  corrected errors that do not reach the kernel log are invisible. The 32 MB skip may also be smaller than
  the failing region: DRAM faults can move, and a region that stayed just outside `0x395000000-0x397ffffff`
  would still be in use.
- **There is no backup.** `airates-backup.sh` is designed to keep three verified `pg_basebackup` copies on
  the USB drive at `/srv/backup`, but that drive is **unplugged**: `/srv/backup` does not exist, no copy is
  listed, and the script's own check reports "the backup drive is not mounted". Any repair today is
  unrecoverable if it goes wrong.

## 7. What to do, in order

1. **Plug in the backup drive and take a verified backup.** Nothing destructive before this. One
   `bash ~/help/airates-backup.sh` run, which only renames the copy after `pg_verifybackup` passes.
2. **Repair the four pages** with `pg_surgery` `heap_force_kill`, one page at a time, re-running
   `verify_heapam` on that chunk after each. Target tids are in `postgres-cvd-incident-20261213.md`; the
   extra pages are `whale_orders` blk 8916 and `market_price_hourly` blk 444581. Expected loss: the
   handful of rows on each page, nothing else.
3. **Then re-check what the site reads**: the spot-CVD query, `whale_orders` newest rows, and the
   `market_price_hourly` rows around 2026-11-08 → 11-22.
4. **Turn on `data_checksums` and run `pg_checksums`** in the same window, so future corruption is detected
   at read time rather than months later.
5. **Add the memory-error counter that is missing.** Either install the kernel package that provides
   `amd64_edac_mod` and load it (EDAC then counts corrected errors per DIMM), or accept the hourly kernel-log
   count as the only signal. The 2026-12-06 reading shows that count did catch a real event.
6. **Keep the skip, but treat 32 MB as provisional.** If a new torn page appears outside
   `0x395000000-0x397ffffff`, the bad region has grown and the exclusion needs extending — that is the
   signal to look for, and the hourly memory-error line is where it will show first.
