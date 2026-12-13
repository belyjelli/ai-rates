import { expect, test } from "bun:test";
import {
  closedFunnel,
  matureDates,
  percent,
  poolCohorts,
  rankHistory,
  retention,
  shift,
  unpack,
  windows,
} from "./metrics";
import { escapeHtml } from "./view";

test("inclusive periods meet across leap day without overlap", () => {
  expect(windows("2024-03-01", 7)).toEqual([
    { startDate: "2024-02-24", endDate: "2024-03-01" },
    { startDate: "2024-02-17", endDate: "2024-02-23" },
  ]);
  expect(percent(1, 0)).toBeNull();
});
const headers = (...names: string[]) => names.map((name) => ({ name }));
const vals = (...values: string[]) => values.map((value) => ({ value }));
const cohort = {
  dimensionHeaders: headers("cohort", "cohortNthDay"),
  metricHeaders: headers("cohortActiveUsers", "cohortTotalUsers"),
  rows: [
    { dimensionValues: vals("a", "0000"), metricValues: vals("10", "10") },
    { dimensionValues: vals("a", "0007"), metricValues: vals("2", "10") },
  ],
};
test("exact-day cohorts preserve denominators and distinguish missing cohorts", () => {
  expect(retention(cohort, "a", 7)).toEqual({ users: 10, returned: 2 });
  expect(retention(cohort, "a", 1)).toEqual({ users: 10, returned: 0 });
  expect(retention(cohort, "b", 30)).toEqual({ users: 0, returned: 0 });
  expect(() =>
    retention(
      {
        ...cohort,
        rows: [
          cohort.rows[0],
          { dimensionValues: vals("a", "0007"), metricValues: vals("20", "10") },
        ],
      },
      "a",
      7,
    ),
  ).toThrow();
});
test("fail on truncation, malformed numbers or missing columns", () => {
  expect(() => unpack({ ...cohort, rowCount: 50 })).toThrow();
  for (const metrics of [["2"], ["", "0"], ["no", "9"]])
    expect(() =>
      unpack({
        ...cohort,
        rows: [{ dimensionValues: vals("a", "0007"), metricValues: vals(...metrics) }],
      }),
    ).toThrow();
});
test("preview funnel handles repeated headers and unreached trailing steps", () => {
  const table = {
    dimensionHeaders: headers("funnelStepName"),
    metricHeaders: headers("activeUsers", "activeUsers"),
    rows: [{ dimensionValues: vals("1. Start"), metricValues: vals("8") }],
  };
  expect(closedFunnel(table, ["Start", "Finish"])).toEqual([
    { step: "Start", users: 8 },
    { step: "Finish", users: null },
  ]);
  expect(() => closedFunnel(table, ["Finish"])).toThrow();
});
const rank = {
  domain: "airrates.net",
  date: "2026-12-02",
  range: { start: "2026-11-03", end: "2026-12-02" },
  points: 2,
  ranks: { "2026-12-02": 8, "2026-11-03": 19 },
  summary: {
    first: { date: "2026-11-03", rank: 19 },
    latest: { date: "2026-12-02", rank: 8 },
    change: 11,
  },
};
test("rank positions improve downwards, sparse days stay missing", () => {
  expect(rankHistory(rank.domain, rank)).toMatchObject({ gained: 11, points: 2, latest: 8 });
  expect(() => rankHistory("other", rank)).toThrow();
  expect(() => rankHistory(rank.domain, { ...rank, points: 3 })).toThrow();
  expect(() =>
    rankHistory(rank.domain, { ...rank, summary: { ...rank.summary, change: -11 } }),
  ).toThrow();
  expect(
    rankHistory(rank.domain, { ...rank, points: 0, ranks: {}, summary: undefined }).latest,
  ).toBeNull();
});
test("dashboard escapes upstream labels", () => {
  expect(escapeHtml('<img src="x">&')).toBe("&lt;img src=&quot;x&quot;&gt;&amp;");
});

test("each horizon includes only seven mature acquisition dates", () => {
  for (const days of [1, 7, 30]) {
    const dates = matureDates("2026-12-02", days);
    expect(dates.length).toBe(7);
    expect(shift(dates[6], days)).toBe("2026-12-02");
    expect(shift(dates[0], days)).toBe("2026-11-26");
  }
});
test("pool return counts before dividing and suppress limited or empty rates", () => {
  const small = { users: 1, returned: 1, limited: false };
  const large = { users: 99, returned: 1, limited: false };
  expect(poolCohorts([small, large]).rate).toBe(2);
  expect(poolCohorts([small, { ...large, limited: true }]).rate).toBeNull();
  expect(poolCohorts([]).rate).toBeNull();
});
