"""Run once per completed UTC day, or record and score a forward paper comparison."""
import argparse
import thermal
import event_copy
import event_study
import resource
import csv
from datetime import date, datetime, timedelta, timezone
from hashlib import sha256
import json
from pathlib import Path
import sqlite3
import subprocess
import sys

from analysis import build, finite

HERE = Path(__file__).resolve().parent


def now():
    return datetime.now(timezone.utc)


def encode(obj):
    return json.dumps(obj, sort_keys=True, separators=(",", ":"), allow_nan=False)


def database(path):
    db = sqlite3.connect(path, timeout=30)
    db.execute("PRAGMA foreign_keys=ON")
    db.executescript(
        """
      CREATE TABLE IF NOT EXISTS snapshots (
        id TEXT PRIMARY KEY, profile TEXT NOT NULL, cutoff TEXT NOT NULL,
        recorded TEXT NOT NULL, body TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS by_cutoff ON snapshots(profile,cutoff,recorded);
      CREATE TABLE IF NOT EXISTS trials (
        name TEXT PRIMARY KEY, snapshot TEXT NOT NULL REFERENCES snapshots(id),
        starts TEXT NOT NULL, hold INTEGER NOT NULL, position TEXT NOT NULL,
        baseline TEXT NOT NULL, baseline_at TEXT NOT NULL, informed TEXT, informed_at TEXT
      );
    """
    )
    return db


def configuration(args):
    markets = json.loads(Path(args.markets).read_text())
    seen = set()
    for market in markets:
        if set(market) != {"asset", "venue", "symbol"} or not all(
            isinstance(v, str) and v for v in market.values()
        ):
            raise ValueError("each market requires asset, venue and symbol")
        key = market["venue"], market["symbol"]
        if key in seen:
            raise ValueError(f"duplicate market {key}")
        seen.add(key)
    markets.sort(key=lambda m: (m["asset"], m["venue"], m["symbol"]))
    venues = {m["venue"] for m in markets}
    fees = dict.fromkeys(venues, 5.0)
    for entry in getattr(args, "fee", []):
        venue, bps = entry.split("=", 1)
        if venue not in venues:
            raise ValueError(f"unknown venue {venue}")
        fees[venue] = finite(bps)
    return markets, fees


def snapshot(db, args):
    cutoff = args.cutoff or now().date()
    if cutoff > now().date():
        raise ValueError("cutoff includes an unfinished UTC day")
    markets, fees = configuration(args)
    if args.csv:
        with open(args.csv, newline="") as f:
            rows = list(csv.DictReader(f))
    else:
        end = (cutoff - date(1970, 1, 1)).days * 86400
        with event_copy.exclusive(args.db):
            event_copy.schema(db)
            series, _, _ = event_study.load_hours(
                db, markets, end - 30 * 86400, end, args.engine
            )
        dates = [(cutoff - timedelta(days=i)).isoformat() for i in range(30, 0, -1)]
        rows = list(event_study.daily_rows(series, markets, dates))
    result = build(rows, markets, cutoff, args.size, fees, args.engine)
    body = encode(result)
    digest = sha256(body.encode()).hexdigest()
    profile = sha256(
        encode([result["version"], markets, fees, args.size]).encode()
    ).hexdigest()
    with db:
        db.execute(
            "INSERT OR IGNORE INTO snapshots VALUES(?,?,?,?,?)",
            (digest, profile, cutoff.isoformat(), now().isoformat(), body),
        )
    return dict(
        snapshot=digest,
        profile=profile,
        cutoff=cutoff.isoformat(),
        pairs=len(result["pairs"]),
        associations=sum(
            len(p["liquidation_associations"]) for p in result["pairs"].values()
        ),
        co_movement_cells=len(result["co_movement"]),
    )


def read_snapshot(db, key):
    row = db.execute("SELECT body,profile FROM snapshots WHERE id=?", (key,)).fetchone()
    if not row:
        raise ValueError("unknown snapshot")
    return json.loads(row[0]), row[1]


def picks(path, snap):
    selected = json.loads(Path(path).read_text())
    if not isinstance(selected, list) or any(
        not isinstance(k, str) or k not in snap["pairs"] for k in selected
    ):
        raise ValueError("supply a JSON array of pair keys from the snapshot")
    if len(set(selected)) != len(selected):
        raise ValueError("duplicate selection")
    return encode(selected)


def record(db, args):
    # Serialize clock checks and inserts with competing writers at the UTC boundary.
    with db:
        db.execute("BEGIN IMMEDIATE")
        timestamp = now()
        if args.command == "baseline":
            snap, _ = read_snapshot(db, args.snapshot)
            if "pairs" not in snap:
                raise ValueError("paper selections require a daily pair snapshot")
            if (
                timestamp.date() >= args.starts
                or date.fromisoformat(snap["cutoff_exclusive"]) > timestamp.date()
            ):
                raise ValueError("freeze selections before the first holding day")
            db.execute(
                "INSERT INTO trials VALUES(?,?,?,?,?,?,?,NULL,NULL)",
                (
                    args.trial,
                    args.snapshot,
                    args.starts.isoformat(),
                    args.hold,
                    args.position,
                    picks(args.picks, snap),
                    timestamp.isoformat(),
                ),
            )
        else:
            row = db.execute(
                "SELECT starts,snapshot,informed FROM trials WHERE name=?",
                (args.trial,),
            ).fetchone()
            if not row or row[2] is not None or timestamp.date().isoformat() >= row[0]:
                raise ValueError("trial is missing, already frozen, or has started")
            snap, _ = read_snapshot(db, row[1])
            db.execute(
                "UPDATE trials SET informed=?, informed_at=? WHERE name=?",
                (picks(args.picks, snap), timestamp.isoformat(), args.trial),
            )
    return dict(trial=args.trial, stage=args.command, recorded=timestamp.isoformat())


def score(db, args):
    row = db.execute(
        "SELECT snapshot,starts,hold,position,baseline,informed FROM trials WHERE name=?",
        (args.trial,),
    ).fetchone()
    if not row or row[5] is None:
        raise ValueError("both selections must be frozen")
    original, starts, hold, position, baseline, informed = row
    _, profile = read_snapshot(db, original)
    outcome, target = read_snapshot(db, args.snapshot)
    end = date.fromisoformat(starts) + timedelta(days=hold)
    if (
        target != profile
        or starts not in outcome["days"]
        or end.isoformat() > outcome["cutoff_exclusive"]
    ):
        raise ValueError(
            "scoring requires the same profile and the full forward date range"
        )
    offset = outcome["days"].index(starts)
    baseline, informed = set(json.loads(baseline)), set(json.loads(informed))
    groups = {}
    for label, keys in (
        ("kept", baseline & informed),
        ("removed", baseline - informed),
        ("added", informed - baseline),
    ):
        assessed = []
        for key in sorted(keys):
            pair = outcome["pairs"][key]
            values = pair["gross_daily_usd"][offset : offset + hold]
            cost = next(
                r["fees_usd"]
                for r in pair["outcomes"]
                if r["position"] == position and r["hold_days"] == hold
            )
            assessed.append(
                dict(pair=key, net_usd=None if None in values else sum(values) - cost)
            )
        groups[label] = assessed
    return dict(
        trial=args.trial,
        selection_snapshot=original,
        outcome_snapshot=args.snapshot,
        starts=starts,
        hold_days=hold,
        position=position,
        groups=groups,
    )


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--db", default="settled.sqlite3")
    commands = parser.add_subparsers(dest="command", required=True)
    event_study.attach(commands)
    run = commands.add_parser("snapshot")
    run.add_argument("--markets", default=HERE / "markets.json")
    run.add_argument("--size", type=float, default=10000.0)
    run.add_argument("--fee", action="append", default=[], metavar="VENUE=BPS")
    run.add_argument("--cutoff", type=date.fromisoformat)
    run.add_argument("--csv", help="replay a saved extract.sql output")
    run.add_argument("--engine", choices=["cpu", "amd"], default="cpu")
    for name in ("show", "baseline", "score"):
        cmd = commands.add_parser(name)
        cmd.add_argument("--snapshot", required=True)
        if name != "show":
            cmd.add_argument("--trial", required=True)
        if name == "baseline":
            cmd.add_argument("--starts", type=date.fromisoformat, required=True)
            cmd.add_argument("--hold", type=int, choices=[1, 7], default=1)
            cmd.add_argument(
                "--position", choices=["new", "existing_to_close"], default="new"
            )
            cmd.add_argument("--picks", required=True)
    informed = commands.add_parser("informed")
    informed.add_argument("--trial", required=True)
    informed.add_argument("--picks", required=True)
    args = parser.parse_args()
    if getattr(args, "engine", None) == "amd":
        thermal.supervise(lambda: execute(args))
    else:
        execute(args)


def execute(args):
    db = database(args.db)
    try:
        if args.command in ("copy-events", "hourly-study"):
            starts, ends = (
                date.fromisoformat(v) for v in (args.from_day, args.until_day)
            )
            if not starts < ends <= now().date() or (ends - starts).days > 30:
                raise ValueError("select up to 30 fully closed UTC days")
            start, end = ((v - date(1970, 1, 1)).days * 86400 for v in (starts, ends))
            markets, fees = configuration(args)
            with event_copy.exclusive(args.db):
                event_copy.schema(db)
                if args.command == "copy-events":
                    if args.max_slices < 1:
                        raise ValueError("copy budget must be positive")
                    result = event_copy.capture(db, args, markets, start, end)
                else:
                    body, metrics = event_study.study(
                        db, args, markets, fees, start, end
                    )
                    payload = encode(body)
                    digest = sha256(payload.encode()).hexdigest()
                    profile = sha256(
                        encode(
                            [
                                "hourly-1",
                                markets,
                                fees,
                                args.size,
                                args.quantile,
                                args.engine,
                                (end - start),
                            ]
                        ).encode()
                    ).hexdigest()
                    with db:
                        db.execute(
                            "INSERT OR IGNORE INTO snapshots VALUES(?,?,?,?,?)",
                            (
                                digest,
                                profile,
                                ends.isoformat(),
                                now().isoformat(),
                                payload,
                            ),
                        )
                    result = dict(
                        snapshot=digest,
                        rows=len(body["results"]),
                        **metrics,
                        process_peak_rss=resource.getrusage(
                            resource.RUSAGE_SELF
                        ).ru_maxrss,
                    )
        elif args.command == "snapshot":
            result = snapshot(db, args)
        elif args.command == "show":
            result = read_snapshot(db, args.snapshot)[0]
        elif args.command == "score":
            result = score(db, args)
        else:
            result = record(db, args)
        print(encode(result))
    finally:
        db.close()


if __name__ == "__main__":
    try:
        main()
    except event_copy.Deferred as err:
        print(f"deferred: {err}", file=sys.stderr)
        sys.exit(75)
    except subprocess.CalledProcessError as err:
        if err.returncode == 75:
            print(
                err.stderr.decode() if isinstance(err.stderr, bytes) else err.stderr,
                file=sys.stderr,
            )
            sys.exit(75)
        sys.exit(err.stderr)
