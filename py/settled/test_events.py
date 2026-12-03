import json
import sqlite3
import tempfile
import unittest
from argparse import Namespace
from pathlib import Path
from unittest.mock import patch

from event_copy import Deferred, HOUR, quiet, schema, store_hour, capture
from event_study import study, daily_rows, load_hours


class CopyAndReplay(unittest.TestCase):
    def setUp(self):
        self.db = sqlite3.connect(":memory:")
        schema(self.db)
        self.addCleanup(self.db.close)
        self.markets = [dict(venue=v, symbol="BTC", asset="BTC") for v in ("a", "b")]
        self.args = Namespace(size=10000.0, engine="cpu", quantile=0.75)

    def seed(self):
        for h in range(48):
            for v in ("a", "b"):
                us = h * HOUR * 1_000_000
                rows = [
                    [us, "long", h + 0.123456, None],
                    [us, "short", 2, None],
                    [us, "funding", 0.0001 if v == "a" else 0.0002, 1],
                ]
                if h % 24 == 23:
                    rows.append([us + HOUR * 1_000_000 - 1, "daily", 0.0024, 24, 24])
                store_hour(self.db, v, "BTC", h * HOUR, rows, 1)

    def run_study(self):
        return study(self.db, self.args, self.markets, {"a": 5, "b": 5}, 0, 48 * HOUR)

    def test_dirty_windows_and_threshold_replay(self):
        self.seed()
        body, metrics = self.run_study()
        self.assertEqual(metrics["windows_replayed"], 2 * (40 + 24))
        r = next(
            r
            for r in body["results"]
            if r["forward_hours"] == 8 and r["liquidated_side"] == "long"
        )
        self.assertAlmostEqual(r["high_median_net_usd"], -12)
        bins, _, _ = load_hours(self.db, self.markets, 0, 48 * HOUR, "cpu")
        row = next(daily_rows(bins, self.markets, ["one", "two"]))
        self.assertEqual(row["settlements"], 24)
        self.assertAlmostEqual(row["long_usd"], sum(h + 0.123456 for h in range(24)))
        self.args.quantile = 0.9
        _, metrics = self.run_study()
        self.assertEqual((metrics["windows_replayed"], metrics["bins_reduced"]), (0, 0))
        hour = 25 * HOUR
        store_hour(self.db, "a", "BTC", hour, [[hour * 1_000_000, "long", 5, None]], 2)
        body, metrics = self.run_study()
        self.assertEqual(metrics["bins_reduced"], 1)
        self.assertEqual(metrics["windows_replayed"], 8 + 23)
        self.assertTrue(
            all(
                r["high_hours"] + r["other_hours"] < 24
                for r in body["results"]
                if r["forward_hours"] == 24
            )
        )

    def test_busy_stale_and_interrupted_copy(self):
        with tempfile.TemporaryDirectory() as tmp:
            f = Path(tmp) / "traffic"
            limits = dict(requests=60, p95_ms=200, busy=0, pool_wait_ms=25)
            rows = [
                dict(minute=i * 60, requests=10, p95_ms=5, busy=0, pool_wait_ms=2)
                for i in range(5)
            ]
            f.write_text(json.dumps(rows))
            quiet(f, limits, 305)
            with self.assertRaises(Deferred):
                quiet(f, limits, 365)
            rows[-1]["busy"] = 1
            f.write_text(json.dumps(rows))
            with self.assertRaises(Deferred):
                quiet(f, limits, 305)
            args = Namespace(
                max_requests=60,
                max_p95_ms=200,
                max_wait_ms=25,
                traffic=f,
                recheck_after=None,
                max_slices=10,
            )
            with patch.dict(
                "os.environ",
                SETTLED_EXPORT_URL="https://example.invalid/",
                SETTLED_EXPORT_TOKEN="test",
            ), patch(
                "event_copy.fetch_hour", side_effect=[[], Deferred("busy")]
            ) as export:
                with self.assertRaises(Deferred):
                    capture(self.db, args, self.markets, 0, HOUR)
                self.assertEqual(export.call_count, 2)
                self.assertEqual(
                    self.db.execute("select count(*) from event_hours").fetchone()[0], 1
                )
            with patch.dict(
                "os.environ",
                SETTLED_EXPORT_URL="https://example.invalid/",
                SETTLED_EXPORT_TOKEN="test",
            ), patch("event_copy.fetch_hour", return_value=[]) as export:
                capture(self.db, args, self.markets, 0, HOUR)
                self.assertEqual(export.call_count, 1)
            with self.assertRaisesRegex(ValueError, "incomplete local copy"):
                self.run_study()
