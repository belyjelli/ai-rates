import json
import sqlite3
import tempfile
import unittest
from argparse import Namespace
from datetime import date, timedelta
from pathlib import Path
from unittest.mock import patch
from datetime import datetime, timezone

from analysis import build, correlation
from worker import database, encode, record, score

END = date(2026, 12, 1)
MARKETS = [dict(asset="BTC", venue=v, symbol="BTC") for v in "ab"]
FEES = {"a": 2, "b": 4}


def data():
    for i in range(30):
        for v in "ab":
            yield dict(
                asset="BTC",
                venue_id=v,
                venue_symbol="BTC",
                day=str(END - timedelta(days=30 - i)),
                rate_sum=0 if v == "a" else i / 10000,
                basis_hours_sum=24,
                settlements=3,
                long_usd=i * 100,
                short_usd=0,
            )


class AnalysisTests(unittest.TestCase):
    def test_windows_and_associations(self):
        rows = list(data())
        rows[0]["basis_hours_sum"] = 16
        rows[-1]["long_usd"] = None
        result = build(rows, MARKETS, END, 10000, FEES)
        pair = next(iter(result["pairs"].values()))
        self.assertIsNone(pair["gross_daily_usd"][0])
        day, existing, week, week_existing = pair["outcomes"]
        self.assertEqual((day["eligible"], week["eligible"]), (29, 23))
        self.assertEqual(
            (
                day["fees_usd"],
                week["fees_usd"],
                existing["fees_usd"],
                week_existing["fees_usd"],
            ),
            (12, 12, 6, 6),
        )
        self.assertAlmostEqual(week["p50"], sum(range(12, 19)) - 12)
        self.assertEqual(day["positive"], 17)
        self.assertAlmostEqual(result["co_movement"][0]["pearson"], -1)
        same, following = pair["liquidation_associations"][:2]
        self.assertEqual((same["shared_days"], following["shared_days"]), (29, 29))
        self.assertEqual(following["high_days"] + following["other_days"], 29)
        self.assertEqual(pair["liquidation_associations"][4]["shared_days"], 28)
        self.assertIsNone(pair["liquidation_associations"][2]["pearson"])
        self.assertIsNone(correlation([1] * 19, [1] * 19)["pearson"])

    def test_forward_comparison(self):
        snap = build(list(data()), MARKETS, END, 10000, FEES)
        db = database(":memory:")
        self.addCleanup(db.close)
        with db:
            db.execute(
                "INSERT INTO snapshots VALUES(?,?,?,?,?)",
                ("out", "profile", str(END), "test", encode(snap)),
            )
            earlier = build(
                [
                    {**r, "day": str(date.fromisoformat(r["day"]) - timedelta(days=30))}
                    for r in data()
                ],
                MARKETS,
                END - timedelta(days=30),
                10000,
                FEES,
            )
            db.execute(
                "INSERT INTO snapshots VALUES(?,?,?,?,?)",
                (
                    "first",
                    "profile",
                    earlier["cutoff_exclusive"],
                    "test",
                    encode(earlier),
                ),
            )
        keys = list(snap["pairs"])
        with tempfile.TemporaryDirectory() as d, patch(
            "worker.now", return_value=datetime(2026, 11, 1, tzinfo=timezone.utc)
        ):
            file = Path(d) / "picks"
            args = Namespace(
                command="baseline",
                trial="t",
                starts=date(2026, 11, 2),
                snapshot="first",
                hold=7,
                position="new",
                picks=file,
            )
            file.write_text(json.dumps(keys[:1]))
            record(db, args)
            with self.assertRaises(sqlite3.IntegrityError):
                record(db, args)
            args.command = "informed"
            file.write_text(json.dumps(keys[1:]))
            record(db, args)
            result = score(db, Namespace(trial="t", snapshot="out"))
            self.assertAlmostEqual(result["groups"]["removed"][0]["net_usd"], 28 - 12)
            self.assertAlmostEqual(result["groups"]["added"][0]["net_usd"], -28 - 12)
            with self.assertRaises(ValueError):
                record(db, args)
            with self.assertRaises(ValueError):
                score(db, Namespace(trial="t", snapshot="first"))


if __name__ == "__main__":
    unittest.main()
