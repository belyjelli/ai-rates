import { mkdir } from "node:fs/promises";
import { oauthToken, signupFunnel } from "../ga4-shared";
import {
  closedFunnel,
  matureDates,
  percent,
  poolCohorts,
  retention,
  shift,
  type Table,
  unpack,
} from "./metrics";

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
  google<{ timeZone: string }>(admin),
  google<{
    dataStreams: { webStreamData?: { measurementId: string } }[];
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
function limited(table: Table) {
  return !!(
    table.metadata?.subjectToThresholding ||
    table.metadata?.dataLossFromOtherRow ||
    table.metadata?.samplingMetadatas?.length
  );
}
async function report(label: string, body: object) {
  const table = await google<Table>(`${api}v1beta/properties/${property}:runReport`, body);
  if (table.metadata?.timeZone !== config.timeZone) throw Error("Property timezone mismatch");
  if (limited(table))
    warnings.add(`${label} has GA4 thresholding, sampling or high-cardinality rollup.`);
  return table;
}
const names = (fields: string[]) => fields.map((name) => ({ name }));
const range = (startDate: string, endDate: string) => ({ startDate, endDate });
const currentWindow = range(shift(end, -6), end);
const priorWindow = range(shift(end, -13), shift(end, -7));
const apiCallFilter = {
  filter: { fieldName: "eventName", stringFilter: { matchType: "EXACT", value: "api_call" } },
};

const [
  daily,
  weekAggregateRows,
  acquisitionNow,
  acquisitionPrior,
  featuresNow,
  featuresPrior,
  funnelNow,
  funnelPrior,
  apiCallsByPlan,
  apiCallsByPlanPrior,
  apiCallsByClient,
  apiCallsByEndpoint,
  agentEvents,
] = await Promise.all([
  report("Daily", {
    dateRanges: [range(shift(end, -59), end)],
    dimensions: names(["date"]),
    metrics: names(["sessions", "activeUsers", "newUsers", "engagedSessions", "screenPageViews"]),
    limit: 100000,
    orderBys: [{ dimension: { dimensionName: "date" } }],
  }).then(unpack),
  report("Week total", {
    dateRanges: [currentWindow],
    metrics: names(["sessions", "activeUsers", "newUsers", "engagedSessions"]),
  }).then(unpack),
  report("Acquisition", {
    dateRanges: [currentWindow],
    dimensions: names(["sessionSourceMedium"]),
    metrics: names(["sessions", "engagedSessions"]),
    limit: 100000,
    orderBys: [{ metric: { metricName: "sessions" }, desc: true }],
  }).then(unpack),
  report("Acquisition prior", {
    dateRanges: [priorWindow],
    dimensions: names(["sessionSourceMedium"]),
    metrics: names(["sessions", "engagedSessions"]),
    limit: 100000,
    orderBys: [{ metric: { metricName: "sessions" }, desc: true }],
  }).then(unpack),
  report("Feature events", {
    dateRanges: [currentWindow],
    dimensions: names(["contentGroup", "eventName"]),
    metrics: names(["activeUsers", "eventCount"]),
    limit: 100000,
  }).then(unpack),
  report("Feature events prior", {
    dateRanges: [priorWindow],
    dimensions: names(["contentGroup", "eventName"]),
    metrics: names(["activeUsers", "eventCount"]),
    limit: 100000,
  }).then(unpack),
  google<{ funnelTable: Table }>(`${api}v1alpha/properties/${property}:runFunnelReport`, {
    dateRanges: [currentWindow],
    funnel: signupFunnel(),
  }).then((r) => {
    if (limited(r.funnelTable)) warnings.add("Signup funnel has limited GA4 data.");
    return closedFunnel(
      r.funnelTable,
      signupFunnel().steps.map((step) => step.name),
    );
  }),
  google<{ funnelTable: Table }>(`${api}v1alpha/properties/${property}:runFunnelReport`, {
    dateRanges: [priorWindow],
    funnel: signupFunnel(),
  }).then((r) => {
    if (limited(r.funnelTable)) warnings.add("Prior signup funnel has limited GA4 data.");
    return closedFunnel(
      r.funnelTable,
      signupFunnel().steps.map((step) => step.name),
    );
  }),
  // Agent metrics are deliberately separate from the human sessions and funnel above.
  report("API calls by plan", {
    dateRanges: [currentWindow],
    dimensions: names(["customEvent:api_plan"]),
    metrics: names(["eventCount", "totalUsers"]),
    dimensionFilter: apiCallFilter,
    limit: 50,
    orderBys: [{ metric: { metricName: "eventCount" }, desc: true }],
  }).then(unpack),
  report("API calls by plan prior", {
    dateRanges: [priorWindow],
    dimensions: names(["customEvent:api_plan"]),
    metrics: names(["eventCount", "totalUsers"]),
    dimensionFilter: apiCallFilter,
    limit: 50,
    orderBys: [{ metric: { metricName: "eventCount" }, desc: true }],
  }).then(unpack),
  report("API calls by client", {
    dateRanges: [currentWindow],
    dimensions: names(["customEvent:api_client"]),
    metrics: names(["eventCount"]),
    dimensionFilter: apiCallFilter,
    limit: 100000,
    orderBys: [{ metric: { metricName: "eventCount" }, desc: true }],
  }).then(unpack),
  report("API calls by endpoint", {
    dateRanges: [currentWindow],
    dimensions: names(["customEvent:api_endpoint"]),
    metrics: names(["eventCount"]),
    dimensionFilter: apiCallFilter,
    limit: 100000,
    orderBys: [{ metric: { metricName: "eventCount" }, desc: true }],
  }).then(unpack),
  report("Agent onboarding", {
    dateRanges: [currentWindow],
    dimensions: names(["eventName"]),
    metrics: names(["eventCount", "totalUsers"]),
    dimensionFilter: {
      orGroup: {
        expressions: [
          "agent_signup_started",
          "agent_approve",
          "agent_key_issued",
          "agent_deny",
        ].map((v) => ({
          filter: { fieldName: "eventName", stringFilter: { matchType: "EXACT", value: v } },
        })),
      },
    },
    limit: 10,
  }).then(unpack),
]);

interface Day {
  date: string;
  sessions: number;
  activeUsers: number;
  newUsers: number;
  engagedSessions: number;
  screenPageViews: number;
}
const iso = (value: string) => String(value).replace(/^(....)(..)(..)$/, "$1-$2-$3");
const zero: Day = {
  date: "",
  sessions: 0,
  activeUsers: 0,
  newUsers: 0,
  engagedSessions: 0,
  screenPageViews: 0,
};
const byDay = new Map(
  daily.map((row) => [
    iso(row.date as string),
    {
      date: iso(row.date as string),
      sessions: Number(row.sessions),
      activeUsers: Number(row.activeUsers),
      newUsers: Number(row.newUsers),
      engagedSessions: Number(row.engagedSessions),
      screenPageViews: Number(row.screenPageViews),
    },
  ]),
);
const day = (date: string): Day => byDay.get(date) ?? { ...zero, date };
const series = (start: string, count = 7) =>
  Array.from({ length: count }, (_, i) => day(shift(start, i)));
const sum = (rows: Day[], key: keyof Omit<Day, "date">) =>
  rows.reduce((total, row) => total + Number(row[key]), 0);
const total = (rows: Day[]) => ({
  sessions: sum(rows, "sessions"),
  activeUsers: sum(rows, "activeUsers"),
  newUsers: sum(rows, "newUsers"),
  engagedSessions: sum(rows, "engagedSessions"),
  screenPageViews: sum(rows, "screenPageViews"),
});
const change = (latest: number, prior: number) => (prior ? percent(latest - prior, prior) : null);
const engagement = (t: ReturnType<typeof total>) =>
  t.sessions ? (100 * t.engagedSessions) / t.sessions : null;

const yesterday = day(end);
const sameWeekday = day(shift(end, -7));
const current = series(shift(end, -6));
const prior = series(shift(end, -13));
const currentTotals = total(current);
const priorTotals = total(prior);
const currentEngagement = engagement(currentTotals);
const priorEngagement = engagement(priorTotals);

interface SourceRow {
  source: string;
  sessions: number;
  engaged: number;
  priorSessions: number;
  priorEngaged: number;
}
const priorBySource = new Map(
  acquisitionPrior.map((row) => [String(row.sessionSourceMedium), row]),
);
const sources: SourceRow[] = acquisitionNow.map((row) => {
  const source = String(row.sessionSourceMedium);
  const before = priorBySource.get(source);
  return {
    source,
    sessions: Number(row.sessions),
    engaged: Number(row.engagedSessions),
    priorSessions: Number(before?.sessions ?? 0),
    priorEngaged: Number(before?.engagedSessions ?? 0),
  };
});
const moved = sources
  .filter((row) => {
    const diff = row.sessions - row.priorSessions;
    const base = Math.max(row.sessions, row.priorSessions);
    return base >= 25 && Math.abs(diff) >= Math.max(25, 0.3 * base);
  })
  .sort((a, b) => Math.abs(b.sessions - b.priorSessions) - Math.abs(a.sessions - a.priorSessions));

interface GroupRow {
  group: string;
  users: number;
  views: number;
  clicks: number;
  failures: number;
  priorUsers: number;
  priorViews: number;
}
function groups(rows: Record<string, string | number>[]) {
  const map = new Map<string, GroupRow>();
  const ensure = (group: string) => {
    let row = map.get(group);
    if (!row) {
      row = { group, users: 0, views: 0, clicks: 0, failures: 0, priorUsers: 0, priorViews: 0 };
      map.set(group, row);
    }
    return row;
  };
  for (const row of rows) {
    const entry = ensure(String(row.contentGroup || "(not set)"));
    if (row.eventName === "page_view") {
      entry.users += Number(row.activeUsers);
      entry.views += Number(row.eventCount);
    }
    if (row.eventName === "ui_click") entry.clicks += Number(row.eventCount);
    if (row.eventName === "market_data_unavailable") entry.failures += Number(row.eventCount);
  }
  return map;
}
const nowGroups = groups(featuresNow);
const priorGroups = groups(featuresPrior);
for (const [group, before] of priorGroups) {
  const row = nowGroups.get(group) ?? {
    group,
    users: 0,
    views: 0,
    clicks: 0,
    failures: 0,
    priorUsers: 0,
    priorViews: 0,
  };
  row.priorUsers = before.users;
  row.priorViews = before.views;
  nowGroups.set(group, row);
}
const rankedGroups = [...nowGroups.values()].sort((a, b) => b.users - a.users);

const failuresNow = rankedGroups.reduce((sum, row) => sum + row.failures, 0);
const failuresPrior = [...priorGroups.values()].reduce((sum, row) => sum + row.failures, 0);
const eventUsers = (rows: Record<string, string | number>[], event: string) =>
  rows
    .filter((row) => row.eventName === event)
    .reduce((sum, row) => sum + Number(row.activeUsers), 0);
const signupsNow = eventUsers(featuresNow, "sign_up");

interface CohortRow {
  date: string;
  offset: number;
  limited: boolean;
  users: number;
  returned: number;
}
const cohorts: CohortRow[] = [];
for (const offset of [1, 7]) {
  const days = matureDates(end, offset);
  for (let i = 0; i < days.length; i += 4) {
    const dates = days.slice(i, i + 4);
    const definitions = dates.map((date) => ({
      name: `d${date.replaceAll("-", "")}`,
      dimension: "firstSessionDate",
      dateRange: range(date, date),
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
const retentionRows = [1, 7].map((offset) => {
  const rows = cohorts.filter((row) => row.offset === offset);
  return { offset, ...poolCohorts(rows) };
});

const dailyTotal = currentTotals.sessions;
const sourceTotal = sources.reduce((sum, row) => sum + row.sessions, 0);
const weekAggregate = Number(weekAggregateRows[0]?.sessions ?? 0);
if (weekAggregate !== dailyTotal || sourceTotal !== weekAggregate)
  warnings.add("Session reconciliation differs by report scope. See the data checks.");

const notes: string[] = [];
const weekChange = change(currentTotals.sessions, priorTotals.sessions);
const yesterdayChange = change(yesterday.sessions, sameWeekday.sessions);
if (weekChange !== null && Math.abs(weekChange) >= 20 && priorTotals.sessions >= 50)
  notes.push(
    `7-day sessions are ${weekChange >= 0 ? "up" : "down"} ${Math.abs(weekChange).toFixed(1)}% against the prior week (${priorTotals.sessions.toLocaleString("en-US")} → ${currentTotals.sessions.toLocaleString("en-US")}).`,
  );
if (yesterdayChange !== null && Math.abs(yesterdayChange) >= 40 && sameWeekday.sessions >= 50)
  notes.push(
    `${end} had ${yesterday.sessions.toLocaleString("en-US")} sessions, ${Math.abs(yesterdayChange).toFixed(1)}% ${yesterdayChange >= 0 ? "above" : "below"} the same weekday last week.`,
  );
if (
  currentEngagement !== null &&
  priorEngagement !== null &&
  currentEngagement <= priorEngagement - 5
)
  notes.push(
    `Engagement rate fell from ${priorEngagement.toFixed(1)}% to ${currentEngagement.toFixed(1)}% week over week.`,
  );
for (const row of moved.slice(0, 2)) {
  const diff = row.sessions - row.priorSessions;
  notes.push(
    `${row.source} sessions moved ${diff >= 0 ? "+" : ""}${diff.toLocaleString("en-US")} week over week (${row.priorSessions.toLocaleString("en-US")} → ${row.sessions.toLocaleString("en-US")}).`,
  );
}
if (failuresNow >= 20 && failuresNow >= 1.5 * Math.max(failuresPrior, 1))
  notes.push(
    `Market-data failures rose to ${failuresNow.toLocaleString("en-US")} from ${failuresPrior.toLocaleString("en-US")} in the prior week.`,
  );
if (signupsNow === 0) notes.push("No sign_up events in the last 7 days.");
if (!notes.length) notes.push("No threshold crossed this run.");

const format = new Intl.NumberFormat("en-US");
const fmt = (value: number | null) => (value === null ? "—" : format.format(value));
const pct = (value: number | null) => (value === null ? "—" : `${value.toFixed(1)}%`);
const signed = (value: number | null) =>
  value === null ? "—" : `${value > 0 ? "+" : ""}${value.toFixed(1)}%`;
const cell = (value: unknown) => String(value).replaceAll("|", "\\|").replaceAll("\n", " ");

const trend = current.map((row) => {
  const rate = row.sessions ? (100 * row.engagedSessions) / row.sessions : null;
  return `| ${row.date} | ${fmt(row.sessions)} | ${fmt(row.activeUsers)} | ${fmt(row.newUsers)} | ${pct(rate)} | ${fmt(row.screenPageViews)} |`;
});
const sourceRows = sources
  .filter((row) => row.sessions >= 5 || row.priorSessions >= 5)
  .slice(0, 12)
  .map(
    (row) =>
      `| ${cell(row.source)} | ${fmt(row.sessions)} | ${fmt(row.priorSessions)} | ${signed(change(row.sessions, row.priorSessions))} | ${pct(percent(row.engaged, row.sessions))} |`,
  );
const groupRows = rankedGroups
  .filter((row) => row.users > 0 || row.priorUsers > 0)
  .slice(0, 12)
  .map(
    (row) =>
      `| ${cell(row.group)} | ${fmt(row.views)} | ${fmt(row.users)} | ${signed(change(row.users, row.priorUsers))} | ${fmt(row.clicks)} | ${fmt(row.failures)} |`,
  );
const funnelRows = funnelNow.map((step, i) => {
  const before = funnelPrior[i];
  const first = funnelNow[0]?.users ?? 0;
  const previous = i ? funnelNow[i - 1].users : null;
  const share = step.users === null ? "—" : pct(percent(step.users, first));
  const drop = step.users === null || previous === null ? "—" : pct(percent(step.users, previous));
  return `| ${step.step} | ${step.users === null ? "—" : fmt(step.users)} | ${share} | ${drop} | ${fmt(before.users)} |`;
});
const retentionMarkdown = retentionRows.map(
  (row) => `| D${row.offset} | ${fmt(row.users)} | ${fmt(row.returned)} | ${pct(row.rate)} |`,
);

type ApiPlanRow = { plan: string; calls: number; clients: number; priorCalls: number };
const planPrior = new Map(
  apiCallsByPlanPrior.map((row) => [String(row["customEvent:api_plan"]), Number(row.eventCount)]),
);
const apiPlans: ApiPlanRow[] = apiCallsByPlan.map((row) => ({
  plan: String(row["customEvent:api_plan"]),
  calls: Number(row.eventCount),
  clients: Number(row.totalUsers),
  priorCalls: planPrior.get(String(row["customEvent:api_plan"])) ?? 0,
}));
const apiTotal = apiPlans.reduce((sum, row) => sum + row.calls, 0);
const apiTotalPrior = [...planPrior.values()].reduce((sum, n) => sum + n, 0);
const apiClients = apiCallsByClient.slice(0, 8).map((row) => ({
  client: String(row["customEvent:api_client"]),
  calls: Number(row.eventCount),
}));
const apiEndpoints = apiCallsByEndpoint.slice(0, 8).map((row) => ({
  endpoint: String(row["customEvent:api_endpoint"]),
  calls: Number(row.eventCount),
}));
const agentEventCounts: Record<string, { events: number; users: number }> = {};
for (const row of agentEvents) {
  agentEventCounts[String(row.eventName)] = {
    events: Number(row.eventCount),
    users: Number(row.totalUsers),
  };
}
const planRows = apiPlans.map(
  (row) =>
    `| ${cell(row.plan)} | ${fmt(row.calls)} | ${fmt(row.clients)} | ${fmt(row.priorCalls)} |`,
);
const agentClientsLine =
  apiClients.map((row) => `${cell(row.client)} (${fmt(row.calls)})`).join(" · ") || "none";
const agentEndpointsLine =
  apiEndpoints.map((row) => `\`${cell(row.endpoint)}\` (${fmt(row.calls)})`).join(" · ") || "none";

const markdown = `# AirRates daily GA4 review — ${end}

Property ${property} · stream ${measurement} · ${config.timeZone} · complete day ${end}
GA4 may still revise the most recent 24–48 hours.

## Yesterday

| Metric | ${end} | ${shift(end, -7)} (same weekday) | Change |
| --- | ---: | ---: | ---: |
| Sessions | ${fmt(yesterday.sessions)} | ${fmt(sameWeekday.sessions)} | ${signed(yesterdayChange)} |
| Active users | ${fmt(yesterday.activeUsers)} | ${fmt(sameWeekday.activeUsers)} | ${signed(change(yesterday.activeUsers, sameWeekday.activeUsers))} |
| New users | ${fmt(yesterday.newUsers)} | ${fmt(sameWeekday.newUsers)} | ${signed(change(yesterday.newUsers, sameWeekday.newUsers))} |
| Engaged sessions | ${fmt(yesterday.engagedSessions)} | ${fmt(sameWeekday.engagedSessions)} | ${signed(change(yesterday.engagedSessions, sameWeekday.engagedSessions))} |

## Last 7 complete days (${shift(end, -6)} – ${end})

| Date | Sessions | Active users | New users | Engaged | Page views |
| --- | ---: | ---: | ---: | ---: | ---: |
${trend.join("\n")}
| **Total** | **${fmt(currentTotals.sessions)}** | **${fmt(currentTotals.activeUsers)}** | **${fmt(currentTotals.newUsers)}** | **${pct(currentEngagement)}** | **${fmt(currentTotals.screenPageViews)}** |

Against the prior 7 days (${shift(end, -13)} – ${shift(end, -7)}): sessions ${signed(weekChange)}, active users ${signed(change(currentTotals.activeUsers, priorTotals.activeUsers))}, new users ${signed(change(currentTotals.newUsers, priorTotals.newUsers))}, engagement ${pct(priorEngagement)} → ${pct(currentEngagement)}.

## What stands out

${notes.map((note) => `- ${note}`).join("\n")}

## Acquisition (${shift(end, -6)} – ${end})

| Source / medium | Sessions | Prior 7d | Change | Engaged |
| --- | ---: | ---: | ---: | ---: |
${sourceRows.join("\n") || "| No attributed sessions | 0 | 0 | — | — |"}

## Product usage (${shift(end, -6)} – ${end})

| Content group | Page views | Users | User change | UI clicks | Market-data failures |
| --- | ---: | ---: | ---: | ---: | ---: |
${groupRows.join("\n") || "| No feature events | 0 | 0 | — | 0 | 0 |"}

## Signup funnel (${shift(end, -6)} – ${end})

| Step | Users | % of first | % of previous | Prior 7d |
| --- | ---: | ---: | ---: | ---: |
${funnelRows.join("\n")}

## Retention

| Exact return | Cohort users | Returned | Rate |
| --- | ---: | ---: | ---: |
${retentionMarkdown.join("\n")}

## Agents — separate from human metrics (${shift(end, -6)} – ${end})

Agent activity is machine API calls and agent onboarding; it is not comparable with the human sessions and engagement above.

| Plan | API calls | Clients | Prior 7d calls |
| --- | ---: | ---: | ---: |
${planRows.join("\n") || "| No api_call events | 0 | 0 | 0 |"}
| **Total** | **${fmt(apiTotal)}** | | **${fmt(apiTotalPrior)}** |

Top clients: ${agentClientsLine}
Top endpoints: ${agentEndpointsLine}
Agent onboarding this window: started ${fmt(agentEventCounts.agent_signup_started?.events ?? 0)} (${fmt(agentEventCounts.agent_signup_started?.users ?? 0)} clients), approved ${fmt(agentEventCounts.agent_approve?.events ?? 0)}, keys issued ${fmt(agentEventCounts.agent_key_issued?.events ?? 0)}, denied ${fmt(agentEventCounts.agent_deny?.events ?? 0)}.

## Data checks

Sessions over the 7-day window: aggregate ${fmt(weekAggregate)}, daily sum ${fmt(dailyTotal)}, source sum ${fmt(sourceTotal)}.
${warnings.size ? `${warnings.size} warning${warnings.size === 1 ? "" : "s"}: ${[...warnings].join(" ")}` : "No GA4 warnings."}
`;

const root = ".local/growth";
await mkdir(root, { recursive: true, mode: 0o700 });
const base = `${root}/${end}-daily`;
await Bun.write(`${base}.md`, markdown);
await Bun.write(
  `${base}.json`,
  JSON.stringify(
    {
      generatedAt: generatedAt.toISOString(),
      property,
      measurement,
      timeZone: config.timeZone,
      end,
      yesterday,
      sameWeekday,
      current: { range: currentWindow, totals: currentTotals, engagement: currentEngagement },
      prior: { range: priorWindow, totals: priorTotals, engagement: priorEngagement },
      sources,
      groups: rankedGroups,
      funnel: { current: funnelNow, prior: funnelPrior },
      retention: retentionRows,
      agents: {
        apiPlans,
        apiClients,
        apiEndpoints,
        apiTotal,
        apiTotalPrior,
        agentEvents: agentEventCounts,
      },
      validation: { aggregate: weekAggregate, dailySum: dailyTotal, sourceSum: sourceTotal },
      notes,
      warnings: [...warnings],
    },
    null,
    2,
  ),
);
console.log(`Wrote ${base}.md and ${base}.json`);
for (const note of notes) console.log(`- ${note}`);
