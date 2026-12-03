"""Fail closed before the analysis worker starts preparing a GPU batch on HKLab."""
import os
import time
from pathlib import Path

from event_copy import Deferred


# The HKLab deployment mounts the render device's amdgpu hwmon directory read-only.
def temperature():
    directory = Path(os.environ.get("SETTLED_HWMON", "/run/settled-hwmon"))
    try:
        if (directory / "name").read_text().strip() != "amdgpu":
            raise ValueError("wrong sensor device")
        values = [
            int(path.read_text().strip()) for path in directory.glob("temp*_input")
        ]
        if not values or any(v <= 0 or v > 130000 for v in values):
            raise ValueError("invalid temperature")
        return max(values)
    except (OSError, ValueError) as err:
        raise Deferred("AMD temperature unavailable; GPU job deferred") from err


def ready():
    # Require three seconds of cool readings before starting a GPU-mode worker.
    peak = 0
    for i in range(13):
        temp = temperature()
        if temp > 60000:
            raise Deferred(
                f"AMD sensor {temp/1000:.1f}°C; start requires 60°C or cooler"
            )
        peak = max(peak, temp)
        if i < 12:
            time.sleep(0.25)
    return peak


def check_batch():
    temp = temperature()
    if temp >= 65000:
        raise Deferred(f"AMD sensor {temp/1000:.1f}°C; stopping at 65°C")


def supervise(job):
    """Also guard CPU preparation and readback on the shared APU. SQLite rolls back on kill."""
    import signal
    import sys
    import traceback

    peak = ready()
    sys.stdout.flush()
    sys.stderr.flush()
    pid = os.fork()
    if pid == 0:
        try:
            os.setpgid(0, 0)
            job()
            status = 0
        except Deferred as err:
            print(f"deferred: {err}", file=sys.stderr)
            status = 75
        except Exception as err:
            if getattr(err, "returncode", 0) == 75:
                print(
                    getattr(err, "stderr", b"").decode(errors="replace"),
                    file=sys.stderr,
                )
                status = 75
            else:
                traceback.print_exc()
                status = 1
        finally:
            sys.stdout.flush()
            sys.stderr.flush()
        os._exit(status)

    previous = signal.getsignal(signal.SIGTERM)

    def terminate(signum, frame):
        raise SystemExit(128 + signum)

    finished = False
    try:
        os.setpgid(pid, pid)
        signal.signal(signal.SIGTERM, terminate)
        while True:
            temp = temperature()
            peak = max(peak, temp)
            if temp >= 65000:
                raise Deferred(
                    f"AMD sensor reached {temp/1000:.1f}°C; terminating GPU job"
                )
            done, status = os.waitpid(pid, os.WNOHANG)
            if done:
                finished = True
                code = os.waitstatus_to_exitcode(status)
                if code:
                    raise SystemExit(code if code > 0 else 128 - code)
                break
            time.sleep(0.1)
    finally:
        if not finished:
            try:
                os.killpg(pid, signal.SIGKILL)
            except ProcessLookupError:
                pass
            os.waitpid(pid, 0)
        signal.signal(signal.SIGTERM, previous)
        print(f"AMD supervisor peak {peak/1000:.1f}°C", file=sys.stderr)
