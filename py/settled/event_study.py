"""Local rolling event study. All data access here is to the SQLite copy."""
from array import array
import gzip
import hashlib
from itertools import permutations
import sys
import json
import math
import os
import subprocess
import time

from thermal import check_batch
from analysis import percentile
from event_copy import HOUR


def reduce_batch(batch, engine):
    # Raw event arrays stay bounded to the current batch; each GPU group reduces
    # 128 signed notionals into independent long and short partial dollar sums.
    packed = array("Q")
    summaries = []
    spans = []
    for blob in batch:
        start = len(packed) // 128
        daily = None
        funding = []
        totals = [0, 0]
        events = unpriced = 0
        for record in json.loads(gzip.decompress(blob)):
            us, kind, value, hours = record[:4]
            if kind == "daily":
                if daily is not None:
                    raise ValueError("duplicate daily rollup")
                daily = [value, hours, record[4]]
                continue
            if kind == "funding":
                funding.append([us, value, hours])
                continue
            events += 1
            if value is None:
                unpriced += 1
            else:
                units = round(value * 1_000_000)
                if not 0 <= units < 1 << 57:
                    raise ValueError("event outside microdollar reduction range")
                if engine == "amd":
                    packed.append(units | ((kind == "short") << 63))
                else:
                    totals[kind == "short"] += units
        packed.extend([0] * (-len(packed) % 128))
        spans.append((start, len(packed) // 128))
        summaries.append(
            dict(
                daily=daily,
                funding=funding,
                events=events,
                unpriced=unpriced,
                usd=[v / 1_000_000 for v in totals],
            )
        )
    gpu_ms = 0.0
    if packed:
        binary = os.environ.get("INSIGHTS_GPU_BIN", "/usr/local/bin/settled-matrix")
        then = time.monotonic()
        result = subprocess.run(
            [binary, "sum", str(len(packed) // 128)],
            input=packed.tobytes(),
            capture_output=True,
            timeout=60,
            check=True,
        )
        gpu_ms = (time.monotonic() - then) * 1000
        print(result.stderr.decode().strip(), file=sys.stderr)
        partial = array("Q")
        partial.frombytes(result.stdout)
        if len(partial) != len(packed) // 64 or not all(
            math.isfinite(v) for v in partial
        ):
            raise ValueError("invalid GPU sums")
        for summary, (a, b) in zip(summaries, spans):
            summary["usd"] = [
                sum(partial[2 * a + side : 2 * b : 2]) / 1_000_000 for side in (0, 1)
            ]
    return summaries, gpu_ms


def load_hours(db, markets, start, end, engine):
    hours = {}
    manifest = []
    elapsed_ms = 0.0
    changed = 0
    for market in markets:
        venue, symbol = market["venue"], market["symbol"]
        key = (venue, symbol)
        hours[key] = []
        cursor = db.execute(
            """SELECT h.hour,h.digest,b.summary FROM event_hours h
             LEFT JOIN event_bins b ON b.digest=h.digest AND b.engine=?
             WHERE h.venue=? AND h.symbol=? AND h.hour>=? AND h.hour<? ORDER BY h.hour""",
            (engine, venue, symbol, start, end),
        )
        entries = cursor.fetchall()
        if [row[0] for row in entries] != list(range(start, end, HOUR)):
            raise ValueError(f"incomplete local copy for {venue}/{symbol}")
        for pos in range(0, len(entries), 16):
            if engine == "amd":
                check_batch()
            group = entries[pos : pos + 16]
            missing = {digest: hour for hour, digest, cached in group if cached is None}
            computed = {}
            if missing:
                blobs = [
                    db.execute(
                        "SELECT raw FROM event_hours WHERE venue=? AND symbol=? AND hour=?",
                        (*key, hour),
                    ).fetchone()[0]
                    for hour in missing.values()
                ]
                bins, ms = reduce_batch(blobs, engine)
                elapsed_ms += ms
                changed += len(bins)
                computed = dict(zip(missing, bins))
                with db:
                    db.executemany(
                        "INSERT OR IGNORE INTO event_bins VALUES(?,?,?)",
                        [
                            (digest, engine, json.dumps(b, allow_nan=False))
                            for digest, b in computed.items()
                        ],
                    )
            for hour, digest, cached in group:
                manifest.append((venue, symbol, hour, digest))
                hours[key].append(
                    computed[digest] if cached is None else json.loads(cached)
                )
    return (
        hours,
        manifest,
        dict(bins_reduced=changed, gpu_batch_ms=elapsed_ms),
    )


def daily_rows(series, markets, dates):
    for market in markets:
        key = market["venue"], market["symbol"]
        for i, day in enumerate(dates):
            bins = series[key][i * 24 : (i + 1) * 24]
            rollup = bins[-1]["daily"]
            events = sum(b["events"] for b in bins)
            unpriced = sum(b["unpriced"] for b in bins)
            yield dict(
                asset=market["asset"],
                venue_id=key[0],
                venue_symbol=key[1],
                day=day,
                rate_sum=rollup[0] if rollup else None,
                basis_hours_sum=rollup[1] if rollup else None,
                settlements=rollup[2] if rollup else 0,
                events=events,
                priced=events - unpriced,
                long_usd=math.fsum(b["usd"][0] for b in bins)
                if events and not unpriced
                else None,
                short_usd=math.fsum(b["usd"][1] for b in bins)
                if events and not unpriced
                else None,
            )


def funding_windows(db, series, start, engine):
    """Invalidate only horizons whose underlying settlement rates or coverage changed."""
    rates = {}
    dirty = []
    elapsed = 0.0
    updates = 0

    def flush():
        nonlocal elapsed, updates
        if not dirty:
            return
        computed = []
        if engine == "amd":
            data = array("f")
            for _, _, _, horizon, window, _ in dirty:
                for rate, hours in window:
                    data.extend((rate, hours))
                data.extend([0.0] * (2 * (24 - horizon)))
                data.append(horizon)
            then = time.monotonic()
            result = subprocess.run(
                [
                    os.environ.get("INSIGHTS_GPU_BIN", "/usr/local/bin/settled-matrix"),
                    "forward",
                    str(len(dirty)),
                ],
                input=data.tobytes(),
                capture_output=True,
                timeout=60,
                check=True,
            )
            elapsed += (time.monotonic() - then) * 1000
            print(result.stderr.decode().strip(), file=sys.stderr)
            out = array("f")
            out.frombytes(result.stdout)
            if len(out) != len(dirty):
                raise ValueError("incomplete GPU funding results")
            computed = [v if math.isfinite(v) else None for v in out]
        else:
            for _, _, _, horizon, window, _ in dirty:
                covered = abs(math.fsum(v[1] for v in window) - horizon) < 1e-6
                computed.append(math.fsum(v[0] for v in window) if covered else None)
        cache = []
        for (key, i, hour, horizon, _, signature), v in zip(dirty, computed):
            rates[key, horizon][i] = v
            cache.append((*key, hour, horizon, engine, signature, v))
        with db:
            db.executemany(
                "INSERT OR REPLACE INTO event_windows VALUES(?,?,?,?,?,?,?)", cache
            )
        updates += len(dirty)
        dirty.clear()

    for key, bins in series.items():
        hourly = []
        for b in bins:
            prints = b["funding"]
            if len({row[0] for row in prints}) != len(prints):
                raise ValueError("duplicate settlement in copied hour")
            hourly.append(
                (
                    math.fsum(row[1] for row in prints),
                    math.fsum(row[2] for row in prints),
                )
            )
        for h in (8, 24):
            rates[key, h] = [None] * max(0, len(bins) - h)
            cached = {
                hour: (sig, r)
                for hour, sig, r in db.execute(
                    "SELECT hour,signature,rate FROM event_windows WHERE venue=? AND symbol=? AND horizon=? AND engine=? AND hour>=? AND hour<?",
                    (*key, h, engine, start, start + len(bins) * HOUR),
                )
            }
            for i in range(len(rates[key, h])):
                hour = start + i * HOUR
                window = hourly[i + 1 : i + 1 + h]
                sig = hashlib.sha256(json.dumps(window).encode()).hexdigest()
                if hour in cached and cached[hour][0] == sig:
                    rates[key, h][i] = cached[hour][1]
                else:
                    dirty.append((key, i, hour, h, window, sig))
                    if len(dirty) >= 4096:
                        flush()
    flush()
    return rates, updates, elapsed


def study(db, args, markets, fees, start, end):
    if not 0 < args.quantile < 1 or not math.isfinite(args.size) or args.size <= 0:
        raise ValueError("invalid study quantile or notional")
    series, revision, metrics = load_hours(db, markets, start, end, args.engine)
    forward, metrics["windows_replayed"], ms = funding_windows(
        db, series, start, args.engine
    )
    metrics["gpu_batch_ms"] += ms
    rows = []
    for long, short in permutations(markets, 2):
        if long["asset"] != short["asset"] or long["venue"] == short["venue"]:
            continue
        legs = [(m["venue"], m["symbol"]) for m in (long, short)]
        cost = 2 * args.size * (fees[legs[0][0]] + fees[legs[1][0]]) / 10000
        for origin in legs:
            bins = series[origin]
            for side, name in enumerate(("long", "short")):
                volume = [
                    b["usd"][side] if b["events"] and not b["unpriced"] else None
                    for b in bins
                ]
                valid = [v for v in volume if v is not None]
                threshold = (
                    percentile(valid, args.quantile) if len(valid) >= 20 else None
                )
                for horizon in (8, 24):
                    high, other = [], []
                    for v, a, b in zip(
                        volume, forward[legs[0], horizon], forward[legs[1], horizon]
                    ):
                        if None in (threshold, v, a, b):
                            continue
                        (high if v > threshold else other).append(
                            args.size * (b - a) - cost
                        )
                    rows.append(
                        dict(
                            asset=long["asset"],
                            long=legs[0],
                            short=legs[1],
                            observed_on=origin,
                            liquidated_side=name,
                            forward_hours=horizon,
                            observed_hours=len(valid),
                            threshold_usd=threshold,
                            fees_usd=cost,
                            high_hours=len(high),
                            other_hours=len(other),
                            high_median_net_usd=percentile(high, 0.5),
                            other_median_net_usd=percentile(other, 0.5),
                        )
                    )
    return dict(
        version="hourly-1",
        source_revision=hashlib.sha256(json.dumps(revision).encode()).hexdigest(),
        source_manifest=revision,
        from_epoch=start,
        until_epoch=end,
        engine=args.engine,
        quantile=args.quantile,
        size_usd_per_leg=args.size,
        fee_bps_per_fill=fees,
        markets=markets,
        results=rows,
    ), metrics


def attach(commands):
    for cmd in ("copy-events", "hourly-study"):
        p = commands.add_parser(cmd)
        p.add_argument(
            "--markets", default=os.path.join(os.path.dirname(__file__), "markets.json")
        )
        p.add_argument("--from-day", required=True)
        p.add_argument("--until-day", required=True)
        if cmd == "copy-events":
            p.add_argument(
                "--traffic",
                default="cloudflare",
                help="cloudflare or a monitoring JSON file",
            )
            p.add_argument("--max-p95-ms", type=float, required=True)
            p.add_argument("--max-wait-ms", type=float, required=True)
            p.add_argument("--max-requests", type=int, required=True)
            p.add_argument("--max-slices", type=int, default=144)
            p.add_argument(
                "--recheck-after",
                type=int,
                help="refresh copies older than this Unix timestamp",
            )
        else:
            p.add_argument("--size", type=float, default=10000.0)
            p.add_argument("--fee", action="append", default=[])
            p.add_argument("--quantile", type=float, default=0.75)
            p.add_argument("--engine", choices=["cpu", "amd"], default="amd")
