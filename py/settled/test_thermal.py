import os
from pathlib import Path
import tempfile
import time
import unittest
from unittest.mock import patch

import thermal
from event_copy import Deferred


class ThermalGuard(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        (self.root / "name").write_text("amdgpu\n")
        self.sensor = self.root / "temp1_input"
        self.enterContext(patch.dict(os.environ, SETTLED_HWMON=tmp.name))

    def test_fail_closed_and_initial_limit(self):
        for raw in ("", "", "0", "bad", "60001", "72000"):
            self.sensor.write_text(raw)
            with self.assertRaises(Deferred):
                thermal.ready()
        self.sensor.write_text("58000")
        (self.root / "temp2_input").write_text("65000")
        with self.assertRaises(Deferred):
            thermal.check_batch()

    def test_kill_active_process_on_rise_or_sensor_loss(self):
        for raw in ("65500", "bad"):
            self.sensor.write_text("55000")
            finished = self.root / "finished"

            def active():
                self.sensor.write_text(raw)
                time.sleep(0.5)
                finished.touch()

            with patch.object(thermal, "ready", return_value=55000), self.assertRaises(
                Deferred
            ):
                thermal.supervise(active)
            self.assertFalse(finished.exists())
