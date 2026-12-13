# The non-ECC memory fault: what can be done without new RAM (2026-12-13)

The host's memory is faulty and a replacement is not affordable now. This records what the hardware can
and cannot do, and the operating procedure that follows from it. Measurements are from `epos` on
2026-12-13; nothing here has been executed yet.

## 1. What the hardware is

`sudo dmidecode -t memory`:

```
Error Correction Type: None
Total Width: 64 bits          Data Width: 64 bits
Size: 32 GB                   Type: DDR5   Speed: 5600 MT/s
(second slot: No Module Installed)
```

- **Non-ECC.** 64-bit total width with no correction means the module cannot detect a bit flip, let alone
  correct one.
- **One 32 GB SO-DIMM.** Every bad cell sits in that single stick, so one replacement later fixes it
  completely. There is no second DIMM to mirror or to isolate.
- **CPU:** Ryzen 9 7940HS (family 19h, mobile APU). Its memory controller is not one `amd64_edac`
  supports on this kernel — `sudo modprobe amd64_edac` answers `No such device` and registers nothing.
  That is expected on a non-ECC part, not a misconfiguration.

## 2. What that rules out

- **No corrected-error counting.** EDAC cannot report what the hardware cannot detect. `/sys/devices/
  system/edac/mc` will stay empty.
- **No DIMM or channel to blame.** With one non-ECC module there is nothing to rank or to fail over.
- **No live address map.** Bad cells cannot be observed at runtime. The kernel only reports an
  uncorrectable event once something has already failed.

The hourly memory line in `~/hwcheck/hourly.sh` is not wrong, but it can only ever count the last kind:
errors severe enough to reach the kernel log. Its 331-of-332 zero readings are therefore weaker evidence
than they look, and the one non-zero reading (2026-12-06, 2 errors) was the fault announcing itself five
days before the skip.

## 3. What is already in place

- `memmap=32M$0x395000000` on the kernel command line since the **2026-12-11 04:14** boot reserves a
  32 MB region (≈14.75 GB) as unusable.
- Damage found so far is confined to rows written **before** that boot: four torn pages in three tables
  (`postgres-cvd-incident-20261213.md`). About 15 GB written since is clean.
- `data_checksums` is **off**, which is why the damage was silent until a query happened to read it.

## 4. What to remove that misleads

- **`memtest=4` in the kernel command line does not test RAM.** It is the MTD driver's parameter. Remove
  it so nobody assumes memory is being checked at boot; the real check is the offline one below.

## 5. The procedure

Order matters: nothing destructive until a verified backup exists, and checksums after the repair.

### Step 1 — a verified backup (no downtime)

The nightly `airates-backup.sh` keeps up to three `pg_basebackup` copies on the USB drive at
`/srv/backup`, and only renames a copy after `pg_verifybackup` passes. The drive is currently
unplugged, so no copy exists.

```sh
# plug the drive in, then:
bash ~/help/airates-backup.sh --check     # must report the drive mounted and room for a copy
bash ~/help/airates-backup.sh             # takes the copy; Telegram reports ✅ or ⚠️
ls -1 /srv/backup/airates/ | tail -3      # newest verified copies
```

Do not proceed while `--check` says the drive is not mounted. Restore steps are in the script's header.

### Step 2 — repair the torn pages

The page list and the analysis are in `postgres-cvd-incident-20261213.md`. The work is
`pg_surgery`'s `heap_force_kill` on the corrupt line pointers, one page at a time, with a verification
after each. Derive the exact list from the database itself rather than from a saved list, because a page's
line-pointer array is what decides it:

```sql
-- per page: the offsets to kill, and what kind of damage each is
SELECT offnum, attnum, msg
FROM verify_heapam('<chunk or table>', startblock => <blk>, endblock => <blk>)
ORDER BY offnum, attnum;
```

```sql
-- kill them, one call per tuple; the TID is (block, offset)
SELECT heap_force_kill('<chunk or table>', ARRAY['(<blk>,<offnum>)'::tid]);
```

Then re-run `verify_heapam` on that page. Two outcomes:

- **Clean** — done. The rows on that page are gone; the rest of the week is intact and readable.
- **Still failing on the line-pointer array itself** (a redirect pointing past the page, a line pointer
  the kill refuses) — `heap_force_kill` cannot rewrite a page's header, so that page needs to be replaced
  rather than repaired. The two options are to restore that table from the Step 1 backup (rewinds the
  whole cluster, so it is a last resort), or to drop the affected chunk and accept the loss of that week
  (`spot_taker_flow`'s tape weeks cannot be re-fetched — see the incident report). Decide with the
  backup in hand, not before.

### Step 3 — turn on `data_checksums` (short stop)

On non-ECC memory this is the only runtime detector: a flipped bit becomes a checksum failure on read
instead of silently wrong data.

```sh
docker stop airates-collector-go airates-holdings-go timescaledb_container
# turn the checksums ON in every page that lacks one; it also reports pages that are already wrong,
# which is why it runs after the repair, not before
docker run --rm --network postgres_postgres -v /srv/postgres/timesc_data:/var/lib/postgresql/data \
  timescale/timescaledb-ha:pg17 /usr/lib/postgresql/17/bin/pg_checksums --enable -D /var/lib/postgresql/data
docker start timescaledb_container airates-collector-go airates-holdings-go
docker exec timescaledb_container psql -U root -d vaultdeck -Atc "SHOW data_checksums;"
```

Expect minutes, not seconds, at ~37 GB. `--enable` refuses to run while the server is running, which is
the point; verify the container's data path before running it.

### Step 4 — map the remaining bad addresses (one reboot)

`memtest86+` is the only tool that reports physical addresses. It must own the machine.

```sh
sudo apt install memtest86+     # adds a GRUB entry; or write the USB image from memtest.org
# reboot → memtest86+ → "Errors: ECC/Show errors" on → at least two full passes
```

Record every failing range it prints. Each becomes one line beside the existing one:

```
memmap=32M$0x395000000         # what the host has now
memmap=<size>$<start>          # one line per bad range
```

Then rebuild GRUB and reboot. Two things this answers that nothing else can: whether the 32 MB reserved
today covers **all** the bad cells, and where the next range is before it tears another page.

Notes: a full pass on 29 GB is roughly 1–2 hours; the map drifts as the stick ages, so re-run quarterly
or whenever a torn page appears outside the reserved range; while in the BIOS, check whether an
EXPO/overclock memory profile is enabled — at the JEDEC default the failing stick errors less.

### Step 5 — the standing bar

- **Backup nightly, and check the drive is mounted.** A backup that did not run is indistinguishable from
  one that did until it is needed.
- **`pg_checksums` monthly** (or `pg_amcheck` on the hot tables) to find damage before a page is read.
- **A torn page outside `0x395000000-0x397ffffff` is the trigger** to run Step 4 again: it means the bad
  region grew and the exclusion needs extending.
- **Do not rely on any runtime memory metric.** There is none on this hardware.

## 6. What would change this

A replacement DIMM. Any ECC-capable part with an `amd64_edac`-supported controller turns on corrected
error counting, per-DIMM attribution, and lets the kernel offline a failing page before it damages data.
Until then the only protection is detection after the fact and a backup to recover from.
