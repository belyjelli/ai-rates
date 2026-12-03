"""Settled funding and observed liquidation associations for explicit directional pairs."""
from datetime import timedelta
from itertools import combinations, permutations
from math import floor, ceil, isfinite, sqrt, fsum
from statistics import mean
import json
import os
import sys
import struct
import subprocess


def finite(value):
    number = float(value)
    if not isfinite(number):
        raise ValueError(f"non-finite input: {value}")
    return number


def percentile(values, q):
    if not values:
        return None
    ordered = sorted(values)
    i = q * (len(values) - 1)
    return ordered[floor(i)] + (i % 1) * (ordered[ceil(i)] - ordered[floor(i)])


def correlation(a, b):
    shared = [(x, y) for x, y in zip(a, b) if x is not None and y is not None]
    n = len(shared)
    r = None
    if n >= 20:
        x, y = zip(*shared)
        mx, my = mean(x), mean(y)
        dx, dy = [v - mx for v in x], [v - my for v in y]
        denom = sqrt(fsum(v * v for v in dx) * fsum(v * v for v in dy))
        if denom:
            r = max(-1.0, min(1.0, fsum(u * v for u, v in zip(dx, dy)) / denom))
    return {"shared_days": n, "pearson": r}


def liquidation_context(volume, gross, exit_cost):
    """Descriptive upper-quartile split across dated, observed market days."""
    stats = correlation(volume, gross)
    observed = [v for v in volume if v is not None]
    threshold = percentile(observed, 0.75) if len(observed) >= 20 else None
    high, other = [], []
    for v, outcome in zip(volume, gross):
        if threshold is not None and v is not None and outcome is not None:
            (high if v > threshold else other).append(outcome - 2 * exit_cost)
    return dict(
        **stats,
        observed_p75_usd=threshold,
        high_days=len(high),
        other_days=len(other),
        high_median_new_net_usd=percentile(high, 0.5),
        other_median_new_net_usd=percentile(other, 0.5),
    )


def matrix(pairs, engine):
    keys = list(pairs)
    indexes = combinations(range(len(keys)), 2)
    values = [pairs[key]["gross_daily_usd"] for key in keys]
    if engine == "cpu":
        return [
            dict(a=keys[i], b=keys[j], **correlation(values[i], values[j]))
            for i, j in indexes
        ]
    # Center each series before converting to float32. The shader recenters again on shared days.
    packed = bytearray()
    for row in values:
        usable = [v for v in row if v is not None]
        center = mean(usable) if usable else 0.0
        packed.extend(
            struct.pack(
                "=30f", *(float("nan") if v is None else v - center for v in row)
            )
        )
    binary = os.environ.get("INSIGHTS_GPU_BIN", "/usr/local/bin/settled-matrix")
    result = subprocess.run(
        [binary, str(len(keys))], input=packed, capture_output=True, timeout=60
    )
    if result.returncode == 75:
        raise subprocess.CalledProcessError(75, result.args, stderr=result.stderr)
    if result.returncode:
        raise RuntimeError(
            f"GPU matrix failed: {result.stderr.decode(errors='replace')}"
        )
    print(result.stderr.decode().strip(), file=sys.stderr)
    if len(result.stdout) != 8 * len(keys) * len(keys):
        raise ValueError("incomplete GPU output")
    cells = []
    for i, j in indexes:
        r, n = struct.unpack_from("=ff", result.stdout, 8 * (i * len(keys) + j))
        cells.append(
            dict(
                a=keys[i],
                b=keys[j],
                shared_days=int(n),
                pearson=max(-1.0, min(1.0, r)) if isfinite(r) else None,
            )
        )
    return cells


def build(rows, markets, cutoff, size, fees, engine="cpu"):
    if finite(size) <= 0:
        raise ValueError("size must be positive")
    dates = [(cutoff - timedelta(days=n)).isoformat() for n in range(30, 0, -1)]
    indexed = {}
    for row in rows:
        key = (row["asset"], row["venue_id"], row["venue_symbol"], row["day"])
        if key in indexed or row["day"] not in dates:
            raise ValueError(f"invalid or duplicate market day: {key}")
        indexed[key] = row
    if not indexed:
        raise ValueError("empty collector extract")
    pairs = {}
    for asset in sorted({m["asset"] for m in markets}):
        legs = sorted((m["venue"], m["symbol"]) for m in markets if m["asset"] == asset)
        for long, short in permutations(legs, 2):
            if long[0] == short[0]:
                continue
            key = json.dumps([asset, *long, *short], separators=(",", ":"))
            gross = []
            observed = {leg: {"long": [], "short": []} for leg in (long, short)}
            for day in dates:
                rates = []
                for leg in (long, short):
                    row = indexed.get((asset, *leg, day), {})
                    hours = finite(row.get("basis_hours_sum") or 0)
                    full = (
                        abs(hours - 24) < 1e-6 and int(row.get("settlements") or 0) > 0
                    )
                    rates.append(finite(row["rate_sum"]) if full else None)
                    for side in ("long", "short"):
                        amount = row.get(side + "_usd")
                        observed[leg][side].append(
                            finite(amount) if amount not in ("", None) else None
                        )
                gross.append(None if None in rates else size * (rates[1] - rates[0]))
            exit_cost = size * (finite(fees[long[0]]) + finite(fees[short[0]])) / 10000
            outcomes = []
            for horizon in (1, 7):
                windows = [gross[i : i + horizon] for i in range(31 - horizon)]
                eligible = [fsum(window) for window in windows if None not in window]
                for position, cost in (
                    ("new", 2 * exit_cost),
                    ("existing_to_close", exit_cost),
                ):
                    net = [v - cost for v in eligible]
                    outcomes.append(
                        dict(
                            hold_days=horizon,
                            position=position,
                            fees_usd=cost,
                            eligible=len(net),
                            possible=len(windows),
                            positive=sum(v > 0 for v in net),
                            p10=percentile(net, 0.1),
                            p50=percentile(net, 0.5),
                            p90=percentile(net, 0.9),
                        )
                    )
            associations = []
            for leg, sides in observed.items():
                for side, volume in sides.items():
                    for lag in (0, 1):
                        outcome = gross[lag:] + [None] * lag
                        associations.append(
                            dict(
                                venue=leg[0],
                                symbol=leg[1],
                                closed_side=side,
                                lag_days=lag,
                                **liquidation_context(volume, outcome, exit_cost),
                            )
                        )
            pairs[key] = dict(
                asset=asset,
                long=long,
                short=short,
                gross_daily_usd=gross,
                outcomes=outcomes,
                liquidation_associations=associations,
            )
    if not any(
        any(v is not None for v in p["gross_daily_usd"]) for p in pairs.values()
    ):
        raise ValueError("no complete paired funding days")
    return dict(
        version=1,
        cutoff_exclusive=cutoff.isoformat(),
        days=dates,
        size_usd_per_leg=size,
        fee_bps_per_fill=fees,
        markets=markets,
        source_rows=list(indexed.values()),
        pairs=pairs,
        co_movement=matrix(pairs, engine),
    )
