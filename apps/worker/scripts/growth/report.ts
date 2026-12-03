import { mkdir, mkdtemp, rename, rm } from "node:fs/promises";
import { oauthToken, signupFunnel } from "../ga4-shared";
import {
  closedFunnel,
  matureDates,
  percent,
  type RankResponse,
  rankHistory,
  retention,
  shift,
  type Table,
  unpack,
  windows,
} from "./metrics";
import { render } from "./view";

const property = "555065971";
const measurement = "G-PJNK8JFLTQ";
const admin = `https://analyticsadmin.googleapis.com/v1beta/properties/${property}`;
const api = "https://analyticsdata.googleapis.com/";
const token = await oauthToken();
async function google<T>(url: string, body?: object): Promise<T> {
  const r = await fetch(url, {
    method: body ? "POST" : "GET",
    redirect: "error",
    signal: AbortSignal.timeout(60000),
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
    body: body && JSON.stringify(body),
  });
  if (!r.ok)
    throw Error(`GA4 ${url.split("/").pop()} HTTP ${r.status} ${(await r.json()).error?.status}`);
  return r.json() as Promise<T>;
}
const [config, streams] = await Promise.all([
  google<{ timeZone: string; createTime: string }>(admin),
  google<{
    dataStreams: { webStreamData?: { measurementId: string }; name: string }[];
    nextPageToken?: string;
  }>(`${admin}/dataStreams`),
]);
// Cohort and funnel APIs use property scope. Refuse a mixed-stream property.
if (
  streams.nextPageToken ||
  streams.dataStreams.length !== 1 ||
  streams.dataStreams[0].webStreamData?.measurementId !== measurement
)
  throw Error("Expected exactly the AirRates stream");
const generatedAt = new Date();
const formatDay = (date: Date) =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: config.timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
const end = shift(formatDay(generatedAt), -1);
const warnings = new Set<string>();
async function report(label: string, body: object) {
  const table = await google<Table>(`${api}v1beta/properties/${property}:runReport`, body);
  if (table.metadata?.timeZone !== config.timeZone) throw Error("Property timezone mismatch");
  if (limited(table))
    warnings.add(`${label} has GA4 thresholding, sampling or high-cardinality rollup.`);
  return table;
}
function limited(table: Table) {
  return !!(
    table.metadata?.subjectToThresholding ||
    table.metadata?.dataLossFromOtherRow ||
    table.metadata?.samplingMetadatas?.length
  );
}
const names = (fields: string[]) => fields.map((name) => ({ name }));
const [month] = windows(end, 30);
async function query(label: string, dimensions: string[], metrics: string[], range = month) {
  return unpack(
    await report(label, {
      dateRanges: [range],
      dimensions: names(dimensions),
      metrics: names(metrics),
      limit: 100000,
      orderBys: [{ metric: { metricName: metrics[0] }, desc: true }],
    }),
  );
}

const firstPossible = formatDay(new Date(config.createTime));
const daily = await query("Coverage", ["date"], ["sessions"], {
  startDate: shift(end, -179),
  endDate: end,
});
const sessionDays = daily
  .filter((r) => Number(r.sessions) > 0)
  .map((r) => String(r.date).replace(/^(....)(..)(..)$/, "$1-$2-$3"))
  .sort();
const observed = sessionDays[0];
const growth = [];
for (const days of [7, 30, 90]) {
  const [current, previous] = windows(end, days);
  const metrics = ["sessions", "activeUsers", "newUsers"];
  const [now, before] = await Promise.all(
    [current, previous].map((range) => query("Growth", [], metrics, range)),
  );
  const covered =
    !!observed && previous.startDate >= firstPossible && previous.startDate >= observed;
  for (const metric of metrics) {
    const latest = Number(now[0]?.[metric] ?? 0),
      prior = Number(before[0]?.[metric] ?? 0);
    growth.push({
      days,
      metric,
      current,
      previous,
      latest,
      prior,
      change: covered ? percent(latest - prior, prior) : null,
      covered,
    });
  }
}
const [acquisition, features, funnelReport] = await Promise.all([
  query("Acquisition", ["sessionSourceMedium"], ["sessions", "engagedSessions"]),
  query("Feature events", ["contentGroup", "eventName"], ["activeUsers", "eventCount"]),
  google<{ funnelTable: Table }>(`${api}v1alpha/properties/${property}:runFunnelReport`, {
    dateRanges: [month],
    funnel: signupFunnel(),
  }),
]);
const funnel = closedFunnel(
  funnelReport.funnelTable,
  signupFunnel().steps.map((step) => step.name),
);

const cohorts = [];
for (const offset of [1, 7, 30]) {
  const days = matureDates(end, offset);
  for (let i = 0; i < days.length; i += 4) {
    const dates = days.slice(i, i + 4);
    const definitions = dates.map((date) => ({
      name: `d${date.replaceAll("-", "")}`,
      dimension: "firstSessionDate",
      dateRange: { startDate: date, endDate: date },
    }));
    const table = await report(`Retention D${offset}`, {
      dimensions: names(["cohort", "cohortNthDay"]),
      metrics: names(["cohortActiveUsers", "cohortTotalUsers"]),
      cohortSpec: {
        cohorts: definitions,
        cohortsRange: { granularity: "DAILY", startOffset: 0, endOffset: offset },
      },
      keepEmptyRows: true,
    });
    for (const [j, date] of dates.entries())
      cohorts.push({
        date,
        offset,
        limited: limited(table),
        ...retention(table, definitions[j].name, offset),
      });
  }
}
const ranks = [];
for (const domain of ["airrates.net", "coinglass.com", "coinank.com", "cryptoquant.com"]) {
  const r = await fetch(`https://rank.to/api/?d=${domain}&n=30`, {
    signal: AbortSignal.timeout(30000),
  });
  if (!r.ok) throw Error(`Rank.to ${domain} HTTP ${r.status}`);
  ranks.push(rankHistory(domain, (await r.json()) as RankResponse));
}
for (const rank of ranks) {
  if (rank.snapshot < end)
    warnings.add(`Rank.to snapshot for ${rank.domain} precedes the GA4 cutoff.`);
}
if (limited(funnelReport.funnelTable)) warnings.add("Signup funnel has limited GA4 data.");
const monthTotal = growth.find((r) => r.days === 30 && r.metric === "sessions");
if (!monthTotal) throw Error("Missing monthly session total");
const monthSessions = monthTotal.latest;
const attributed = acquisition.reduce((sum, row) => sum + Number(row.sessions), 0);
const dailyTotal = daily
  .filter((r) => String(r.date) >= month.startDate.replaceAll("-", ""))
  .reduce((sum, r) => sum + Number(r.sessions), 0);
if (dailyTotal !== monthSessions || attributed !== monthSessions)
  warnings.add("Session reconciliation differs by report scope. See the validation totals.");
const result = {
  generatedAt: generatedAt.toISOString(),
  property,
  measurement,
  timeZone: config.timeZone,
  end,
  month,
  firstPossible,
  observed,
  growth,
  acquisition,
  features,
  funnel,
  cohorts,
  ranks,
  validation: { monthSessions, dailyTotal, attributed },
  warnings: [...warnings],
};
const root = ".local/growth";
await mkdir(root, { recursive: true, mode: 0o700 });
const dir = await mkdtemp(`${root}/.partial-`);
const target = `${root}/${generatedAt.toISOString().replaceAll(":", "-")}`;
try {
  await Bun.write(`${dir}/report.json`, JSON.stringify(result, null, 2));
  await Bun.write(`${dir}/index.html`, render(result));
  await rename(dir, target);
} finally {
  await rm(dir, { recursive: true, force: true });
}
console.log(`Saved internal dashboard to ${target}/index.html`);
export type Snapshot = typeof result;
