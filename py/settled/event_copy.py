"""Admission control and atomic market-hour copies from the pooled Worker exporter."""
import fcntl
import gzip
import hashlib
import json
import math
import os
import time
import urllib.error
import urllib.parse
import urllib.request
from contextlib import contextmanager
from pathlib import Path

HOUR = 3600
MAX_ROWS = 65536


class Deferred(Exception):
    """Leave the previous copy intact and retry at the next scheduling opportunity."""


def schema(db):
    db.executescript(
        """
        CREATE TABLE IF NOT EXISTS event_hours (
            venue TEXT NOT NULL, symbol TEXT NOT NULL, hour INTEGER NOT NULL,
            digest TEXT NOT NULL, copied INTEGER NOT NULL, raw BLOB NOT NULL,
            PRIMARY KEY (venue,symbol,hour)
        );
        CREATE TABLE IF NOT EXISTS replaced_event_hours (
            digest TEXT PRIMARY KEY, raw BLOB NOT NULL
        );
        CREATE TABLE IF NOT EXISTS event_windows (
            venue TEXT NOT NULL, symbol TEXT NOT NULL, hour INTEGER NOT NULL, horizon INTEGER NOT NULL,
            engine TEXT NOT NULL, signature TEXT NOT NULL, rate REAL,
            PRIMARY KEY(venue,symbol,hour,horizon,engine)
        );
        CREATE TABLE IF NOT EXISTS event_bins (
            digest TEXT NOT NULL, engine TEXT NOT NULL, summary TEXT NOT NULL,
            PRIMARY KEY (digest,engine)
        );
    """
    )


@contextmanager
def exclusive(path):
    with open(str(path) + ".events.lock", "a") as lock:
        try:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError as error:
            raise Deferred("another event job is active") from error
        yield


def cloud_load(minute):
    """Read service latency and error counts out of band, without a database connection."""
    account = os.environ["CLOUDFLARE_ACCOUNT_ID"]
    query = f"""SELECT toUnixTimestamp(toStartOfMinute(timestamp)) AS minute,
                 sum(_sample_interval) AS requests, sum(double2*_sample_interval) AS busy,
                 quantileExactWeighted(0.95)(double1,_sample_interval) AS p95_ms
              FROM airrates_service_load WHERE timestamp>=toDateTime({minute-300})
               AND timestamp<toDateTime({minute}) GROUP BY minute ORDER BY minute"""
    req = urllib.request.Request(
        f"https://api.cloudflare.com/client/v4/accounts/{account}/analytics_engine/sql",
        method="POST",
        data=query.encode(),
        headers={"Authorization": "Bearer " + os.environ["CLOUDFLARE_API_TOKEN"]},
    )
    with urllib.request.build_opener(NoRedirect).open(req, timeout=5) as res:
        data = json.loads(res.read(65536))["data"]
    return [
        {k: float(r[k]) for k in ("minute", "requests", "busy", "p95_ms")} for r in data
    ]


def quiet(path, limits, timestamp, cached=None):
    """Newest five complete UTC minutes from an external public-service monitor."""
    last = int(timestamp) // 60 * 60 - 60
    try:
        if path == "cloudflare":
            minute = last + 60
            if cached is None or minute not in cached:
                rows = cloud_load(minute)
                if cached is not None:
                    cached.clear()
                    cached[minute] = rows
            else:
                rows = cached[minute]
        else:
            rows = json.loads(Path(path).read_text())
        samples = {r["minute"]: r for r in rows}
        for minute in range(last - 240, last + 1, 60):
            row = samples[minute]
            for key, limit in limits.items():
                value = row[key]
                if (
                    type(value) not in (int, float)
                    or not math.isfinite(value)
                    or not 0 <= value <= limit
                ):
                    raise Deferred(f"public service exceeds {key} limit")
        return max(samples[m]["p95_ms"] for m in range(last - 240, last + 1, 60))
    except (OSError, ValueError, TypeError, KeyError) as error:
        raise Deferred("public-service telemetry missing, stale or invalid") from error


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args):
        return None


def fetch_hour(endpoint, token, venue, symbol, hour, admit, timings, max_wait_ms=500):
    rows = []

    def fetch(start, end):
        admit()
        query = urllib.parse.urlencode(
            dict(venue=venue, symbol=symbol, start=start, end=end, wait_ms=max_wait_ms)
        )
        req = urllib.request.Request(
            endpoint + "?" + query,
            method="POST",
            headers={"Authorization": "Bearer " + token},
        )
        try:
            with urllib.request.build_opener(NoRedirect).open(
                req, timeout=5
            ) as response:
                for item in response.headers.get("Server-Timing", "").split(","):
                    name, _, ms = item.strip().partition(";dur=")
                    if name in timings and ms.isdecimal():
                        timings[name] += int(ms)
                body = response.read(2_000_001)
        except urllib.error.HTTPError as error:
            if error.code == 413 and end - start > 1:
                mid = (start + end) // 2
                fetch(start, mid)
                fetch(mid, end)
                return
            if error.code in (429, 502, 503, 504):
                raise Deferred(f"exporter deferred ({error.code})") from error
            raise
        except (TimeoutError, urllib.error.URLError) as error:
            raise Deferred("exporter unavailable") from error
        if len(body) > 2_000_000:
            raise ValueError("oversized export response")
        part = json.loads(body)
        if (
            part["version"],
            part["venue"],
            part["symbol"],
            part["start"],
            part["end"],
        ) != (1, venue, symbol, start, end):
            raise ValueError("slice identity mismatch")
        if len(part["rows"]) > 4096 or len(rows) + len(part["rows"]) > MAX_ROWS:
            raise ValueError("market-hour exceeds configured row budget")
        for row in part["rows"]:
            us = int(row["us"])
            kind = row["kind"]
            value = None if row["value"] is None else float(row["value"])
            if not start * 1_000_000 <= us < end * 1_000_000 or kind not in (
                "daily",
                "funding",
                "long",
                "short",
            ):
                raise ValueError("out-of-slice event")
            if value is not None and not math.isfinite(value):
                raise ValueError("invalid event value")
            hours = None
            if kind in ("funding", "daily"):
                hours = float(row["hours"])
                if value is None or not math.isfinite(hours) or hours <= 0:
                    raise ValueError("invalid settlement")
            elif value is not None and value < 0:
                raise ValueError("negative liquidation notional")
            record = [us, kind, value, hours]
            if kind == "daily":
                if (
                    end % 86400
                    or us != end * 1_000_000 - 1
                    or int(row["settlements"]) <= 0
                ):
                    raise ValueError("invalid daily rollup")
                record.append(int(row["settlements"]))
            rows.append(record)

    fetch(hour, hour + HOUR)
    return rows


def store_hour(db, venue, symbol, hour, rows, timestamp):
    # Stable even when SQL returns equal-time forced closes in a different order.
    rows.sort(key=lambda r: (r[0], r[1], r[2] is None, r[2], r[3]))
    raw = json.dumps(rows, allow_nan=False, separators=(",", ":")).encode()
    digest = hashlib.sha256(raw).hexdigest()
    with db:
        key = (venue, symbol, hour)
        prior = db.execute(
            "SELECT digest FROM event_hours WHERE venue=? AND symbol=? AND hour=?", key
        ).fetchone()
        if prior and prior[0] == digest:
            db.execute(
                "UPDATE event_hours SET copied=? WHERE venue=? AND symbol=? AND hour=?",
                (timestamp, *key),
            )
            return digest
        if prior:
            db.execute(
                "INSERT OR IGNORE INTO replaced_event_hours SELECT digest,raw FROM event_hours WHERE venue=? AND symbol=? AND hour=?",
                key,
            )
        db.execute(
            """INSERT INTO event_hours VALUES(?,?,?,?,?,?)
           ON CONFLICT(venue,symbol,hour) DO UPDATE SET digest=excluded.digest,
           copied=excluded.copied, raw=excluded.raw""",
            (
                venue,
                symbol,
                hour,
                digest,
                timestamp,
                gzip.compress(raw, compresslevel=1, mtime=0),
            ),
        )
    return digest


def capture(db, args, markets, start, end):
    endpoint = os.environ["SETTLED_EXPORT_URL"]
    if urllib.parse.urlsplit(endpoint).scheme != "https":
        raise ValueError("export URL requires HTTPS")
    token = os.environ["SETTLED_EXPORT_TOKEN"]
    limits = dict(
        p95_ms=args.max_p95_ms,
        pool_wait_ms=args.max_wait_ms,
        busy=0,
        requests=args.max_requests,
    )
    if any(not math.isfinite(v) or v < 0 for v in limits.values()):
        raise ValueError("invalid admission threshold")

    if args.traffic == "cloudflare":
        del limits[
            "pool_wait_ms"
        ]  # The exporter times the actual checkout on every request.
    cached = {}

    observed_p95 = 0.0

    def admit():
        nonlocal observed_p95
        observed_p95 = max(
            observed_p95, quiet(args.traffic, limits, time.time(), cached)
        )

    timings = {"checkout": 0, "copy": 0}
    copied = events = 0
    seconds = 0.0
    today = int(time.time()) // 86400 * 86400
    for hour in range(start, end, HOUR):
        for market in markets:
            key = (market["venue"], market["symbol"], hour)
            previous = db.execute(
                "SELECT copied FROM event_hours WHERE venue=? AND symbol=? AND hour=?",
                key,
            ).fetchone()
            # Reconcile recent completed days once each UTC day; explicit refresh handles older corrections.
            if previous:
                if args.recheck_after is not None:
                    if previous[0] >= args.recheck_after:
                        continue
                elif hour < today - 2 * 86400 or previous[0] >= today:
                    continue
            then = time.monotonic()
            rows = fetch_hour(endpoint, token, *key, admit, timings, args.max_wait_ms)
            seconds += time.monotonic() - then
            store_hour(db, *key, rows, int(time.time()))
            copied += 1
            events += len(rows)
            if copied >= args.max_slices:
                return dict(
                    hours_copied=copied,
                    rows=events,
                    export_elapsed_s=seconds,
                    successful_export_timing_ms=timings,
                    highest_minute_public_p95_ms=observed_p95 if copied else None,
                    budget_reached=True,
                )
    return dict(
        hours_copied=copied,
        rows=events,
        export_elapsed_s=seconds,
        successful_export_timing_ms=timings,
        highest_minute_public_p95_ms=observed_p95 if copied else None,
        budget_reached=False,
    )
