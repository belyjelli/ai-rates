/**
 * Local, read-only GA4 feature-demand heatmap for internal decisions.
 *
 *   bun run ga:heatmap [days]
 *
 * It pulls the last N complete property days and the N before them, then writes three private
 * files under .local/ga4/ (gitignored):
 *
 *   feature-heatmap.html  a self-contained heatmap to open in a browser
 *   feature-heatmap.md    the same numbers as a brief
 *   feature-heatmap.json  every row returned, for follow-up analysis
 *
 * Rows are content groups (the page's first path segment, sent as content_group by the GA tag).
 * Columns are demand and friction signals built from the events analytics.ts and api-analytics.ts
 * already send. Nothing is uploaded or deployed.
 *
 * Auth: same read-only setup as ga:evaluate — GA4_ACCESS_TOKEN, or gcloud ADC with the
 * analytics.readonly scope. See GA4-INTERNAL-REPORTING.md.
 */
/// <reference types="bun" />
import { mkdir, writeFile } from "node:fs/promises";
import { oauthToken } from "./ga4-shared";
import { shift, type Table, unpack } from "./growth/metrics";

const days = Math.min(
  Math.max(Math.round(Number(Bun.argv.slice(2).find((arg) => /^\d+$/.test(arg)) ?? 28)) || 28, 1),
  180,
);
const measurementId = Bun.env.GA4_MEASUREMENT_ID ?? "G-PJNK8JFLTQ";
const token = await oauthToken();
const headers = { authorization: `Bearer ${token}`, "content-type": "application/json" };

async function google<T>(url: string, body?: object): Promise<T> {
  const response = await fetch(url, {
    method: body ? "POST" : "GET",
    redirect: "error",
    signal: AbortSignal.timeout(60000),
    headers,
    body: body && JSON.stringify(body),
  });
  if (!response.ok) {
    const detail = await response.text();
    throw new Error(`Google Analytics ${url.split("/").pop()} ${response.status}: ${detail}`);
  }
  return (await response.json()) as T;
}

async function discoverPropertyId(): Promise<string> {
  let pageToken: string | undefined;
  do {
    const query = new URLSearchParams({ pageSize: "200" });
    if (pageToken) query.set("pageToken", pageToken);
    const accounts = await google<{
      accountSummaries?: { propertySummaries?: { property?: string }[] }[];
      nextPageToken?: string;
    }>(`https://analyticsadmin.googleapis.com/v1beta/accountSummaries?${query}`);
    const properties = (accounts.accountSummaries ?? []).flatMap(
      (account) => account.propertySummaries ?? [],
    );
    for (const property of properties) {
      if (!property.property) continue;
      let streamToken: string | undefined;
      do {
        const streamQuery = new URLSearchParams({ pageSize: "200" });
        if (streamToken) streamQuery.set("pageToken", streamToken);
        const streams = await google<{
          dataStreams?: { webStreamData?: { measurementId?: string } }[];
          nextPageToken?: string;
        }>(
          `https://analyticsadmin.googleapis.com/v1beta/${property.property}/dataStreams?${streamQuery}`,
        );
        if (
          streams.dataStreams?.some(
            (stream) => stream.webStreamData?.measurementId === measurementId,
          )
        ) {
          return property.property.replace(/^properties\//, "");
        }
        streamToken = streams.nextPageToken;
      } while (streamToken);
    }
    pageToken = accounts.nextPageToken;
  } while (pageToken);
  throw new Error(`No GA4 property has the web stream ${measurementId}`);
}

const property = await discoverPropertyId();
const config = await google<{ timeZone: string }>(
  `https://analyticsadmin.googleapis.com/v1beta/properties/${property}`,
);
const today = new Intl.DateTimeFormat("en-CA", {
  timeZone: config.timeZone,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
}).format(new Date());
const end = shift(today, -1);
const start = shift(end, 1 - days);
const half = Math.floor(days / 2);
const firstHalf = { startDate: start, endDate: shift(start, half - 1) };
const secondHalf = { startDate: shift(start, half), endDate: end };
const current = { startDate: start, endDate: end };
const names = (fields: string[]) => fields.map((name) => ({ name }));

async function report(body: object): Promise<Table> {
  const table = await google<Table>(
    `https://analyticsdata.googleapis.com/v1beta/properties/${property}:runReport`,
    body,
  );
  if (table.metadata?.timeZone !== config.timeZone) throw new Error("Property timezone mismatch");
  return table;
}

async function eventsReport(range: { startDate: string; endDate: string }) {
  return unpack(
    await report({
      dateRanges: [range],
      dimensions: names(["contentGroup", "eventName"]),
      metrics: names(["activeUsers", "eventCount"]),
      limit: 100000,
    }),
  );
}

async function sectionsReport(range: { startDate: string; endDate: string }) {
  return unpack(
    await report({
      dateRanges: [range],
      dimensions: names(["contentGroup"]),
      metrics: names([
        "screenPageViews",
        "activeUsers",
        "sessions",
        "engagedSessions",
        "userEngagementDuration",
      ]),
      limit: 100000,
    }),
  );
}

const [currentEvents, currentSections, firstHalfSections, secondHalfSections] = await Promise.all([
  eventsReport(current),
  sectionsReport(current),
  sectionsReport(firstHalf),
  sectionsReport(secondHalf),
]);
const halfViews = (rows: Record<string, string | number>[]) => {
  const map = new Map<string, number>();
  for (const row of rows) map.set(String(row.contentGroup ?? ""), Number(row.screenPageViews ?? 0));
  return map;
};
const firstViews = halfViews(firstHalfSections);
const secondViews = halfViews(secondHalfSections);

/**
 * Agent and API callers report through the Measurement Protocol (api-analytics.ts). Their event
 * parameters are only queryable as dimensions once GA4 registers them as custom dimensions; until
 * then the endpoint/tool breakdown is unavailable and we fall back to the event count alone.
 */
type AgentRow = Record<string, string | number>;
async function agentReport(range: { startDate: string; endDate: string }) {
  try {
    return {
      detailed: true,
      rows: unpack(
        await report({
          dateRanges: [range],
          dimensions: names([
            "customEvent:api_endpoint",
            "customEvent:api_tool",
            "customEvent:api_method",
            "customEvent:api_status",
            "customEvent:api_client",
          ]),
          metrics: names(["eventCount", "activeUsers"]),
          limit: 100000,
          dimensionFilter: {
            filter: { fieldName: "eventName", stringFilter: { value: "api_call" } },
          },
        }),
      ),
    };
  } catch {
    const rows = unpack(
      await report({
        dateRanges: [range],
        dimensions: names(["eventName"]),
        metrics: names(["eventCount", "activeUsers"]),
        limit: 100000,
        dimensionFilter: {
          filter: { fieldName: "eventName", stringFilter: { value: "api_call" } },
        },
      }),
    );
    const total = rows.find((row) => row.eventName === "api_call");
    return { detailed: false, rows: total ? [total] : [] };
  }
}
const agents = await agentReport(current);

interface Feature {
  key: string;
  label: string;
  views: number;
  viewers: number;
  sessions: number;
  engaged: number;
  engagementSeconds: number;
  interactors: number;
  clicks: number;
  tabSwitches: number;
  changes: number;
  scrolls: number;
  intent: number;
  ready: number;
  unavailable: number;
  firstHalfViews: number;
  secondHalfViews: number;
}

const LABELS: Record<string, string> = {
  chart: "Chart",
  liquidations: "Liquidations",
  rates: "Rates",
  markets: "Markets",
  whales: "Whales",
  screener: "Screener",
  arbitrage: "Arbitrage",
  sentiment: "Sentiment",
  holdings: "Holdings",
  pair: "Pair",
  "price-pair": "Price pair",
  member: "Member",
  alerts: "Alerts",
  agents: "Agents / MCP",
  gamma: "Gamma",
  options: "Options",
  gex: "GEX",
  indexes: "Indexes",
  narrator: "Narrator",
  home: "Home",
  settings: "Settings",
};
/** Locale mirrors and legal/status pages are not product surfaces; leave them out of the grid. */
const SKIP = new Set([
  "zh",
  "th",
  "ru",
  "ko",
  "ja",
  "de",
  "pt",
  "about",
  "tos",
  "legal",
  "status",
  "probe",
  "glossary",
  "docs",
  "openapi.json",
  "download",
  "keys",
  "btc",
  "(not set)",
  "",
  "contact",
  "contact-us",
  "about-us",
  "privacy",
  "privacy-policy",
  "support",
  "team",
  "help",
  "impressum",
  "imprint",
  "insight",
  "insights",
  "login",
  "terms",
]);

function features(
  rows: Record<string, string | number>[],
  sections: Record<string, string | number>[],
) {
  const map = new Map<string, Feature>();
  const get = (key: string) => {
    let feature = map.get(key);
    if (!feature) {
      feature = {
        key,
        label: LABELS[key] ?? key,
        views: 0,
        viewers: 0,
        sessions: 0,
        engaged: 0,
        engagementSeconds: 0,
        interactors: 0,
        clicks: 0,
        tabSwitches: 0,
        changes: 0,
        scrolls: 0,
        intent: 0,
        ready: 0,
        unavailable: 0,
        firstHalfViews: 0,
        secondHalfViews: 0,
      };
      map.set(key, feature);
    }
    return feature;
  };
  for (const section of sections) {
    const key = String(section.contentGroup ?? "");
    if (SKIP.has(key)) continue;
    const feature = get(key);
    feature.views = Number(section.screenPageViews ?? 0);
    feature.sessions = Number(section.sessions ?? 0);
    feature.engaged = Number(section.engagedSessions ?? 0);
    feature.engagementSeconds = Number(section.userEngagementDuration ?? 0);
  }
  for (const row of rows) {
    const key = String(row.contentGroup ?? "");
    if (SKIP.has(key)) continue;
    const feature = get(key);
    const event = String(row.eventName ?? "");
    const users = Number(row.activeUsers ?? 0);
    const count = Number(row.eventCount ?? 0);
    if (event === "page_view") feature.viewers = Math.max(feature.viewers, users);
    if (event === "ui_click") {
      feature.interactors = Math.max(feature.interactors, users);
      feature.clicks += count;
    }
    if (event === "select_tab") feature.tabSwitches += count;
    if (event === "ui_change") feature.changes += count;
    if (event === "scroll") feature.scrolls += count;
    if (event === "member_link" || event === "form_start") feature.intent += count;
    if (event === "market_data_ready") feature.ready += count;
    if (event === "market_data_unavailable") feature.unavailable += count;
  }
  return map;
}

const currentFeatures = features(currentEvents, currentSections);
for (const [key, feature] of currentFeatures) {
  feature.firstHalfViews = firstViews.get(key) ?? 0;
  feature.secondHalfViews = secondViews.get(key) ?? 0;
}

/** One-off junk paths (percent-encoded fragments, stray landings) are not product surfaces. */
const MIN_VIEWS = 10;
const rows = [...currentFeatures.values()]
  .filter((feature) => feature.views >= MIN_VIEWS)
  .sort((a, b) => b.views - a.views || a.label.localeCompare(b.label));

/** A per-row signal, formatted for the grid. */
interface Column {
  key: keyof Feature | "trend" | "engagementRate" | "clickRate" | "failureRate" | "priority";
  label: string;
  hint: string;
  value: (row: Feature) => number | null;
  format: (value: number | null) => string;
  heat: "positive" | "negative";
}
const ratio = (a: number, b: number) => (b ? a / b : null);
const columns: Column[] = [
  {
    key: "views",
    label: "Page views",
    hint: "page_view events in the period",
    value: (row) => row.views,
    format: (value) => (value === null ? "—" : Math.round(value).toLocaleString()),
    heat: "positive",
  },
  {
    key: "viewers",
    label: "Viewers",
    hint: "active users who loaded a page in the group",
    value: (row) => row.viewers,
    format: (value) => (value === null ? "—" : Math.round(value).toLocaleString()),
    heat: "positive",
  },
  {
    key: "trend",
    label: "Views Δ",
    hint: "page views in the second half of the window against the first half",
    value: (row) => (row.firstHalfViews ? row.secondHalfViews / row.firstHalfViews - 1 : null),
    format: (value) =>
      value === null ? "—" : `${value >= 0 ? "+" : ""}${(value * 100).toFixed(0)}%`,
    heat: "positive",
  },
  {
    key: "engagementRate",
    label: "Engaged",
    hint: "engaged sessions as a share of sessions",
    value: (row) => ratio(row.engaged, row.sessions),
    format: (value) => (value === null ? "—" : `${(value * 100).toFixed(0)}%`),
    heat: "positive",
  },
  {
    key: "clickRate",
    label: "Interactors",
    hint: "share of viewers who sent at least one ui_click",
    value: (row) => ratio(row.interactors, row.viewers),
    format: (value) => (value === null ? "—" : `${(value * 100).toFixed(0)}%`),
    heat: "positive",
  },
  {
    key: "clicks",
    label: "Clicks / interactor",
    hint: "ui_click events divided by users who clicked",
    value: (row) => ratio(row.clicks, row.interactors),
    format: (value) => (value === null ? "—" : value.toFixed(1)),
    heat: "positive",
  },
  {
    key: "tabSwitches",
    label: "Tab switches",
    hint: "select_tab events; panel changes that never load a page",
    value: (row) => row.tabSwitches,
    format: (value) => (value === null ? "—" : Math.round(value).toLocaleString()),
    heat: "positive",
  },
  {
    key: "changes",
    label: "Settings changes",
    hint: "ui_change events from dropdowns, sliders and dates",
    value: (row) => row.changes,
    format: (value) => (value === null ? "—" : Math.round(value).toLocaleString()),
    heat: "positive",
  },
  {
    key: "intent",
    label: "Intent events",
    hint: "member_link + form_start events per 100 viewers",
    value: (row) => (row.viewers ? (100 * row.intent) / row.viewers : null),
    format: (value) => (value === null ? "—" : value.toFixed(1)),
    heat: "positive",
  },
  {
    key: "failureRate",
    label: "Failures / 100 viewers",
    hint: "market_data_unavailable events per 100 page viewers",
    value: (row) => (row.viewers ? (100 * row.unavailable) / row.viewers : null),
    format: (value) => (value === null ? "—" : value.toFixed(1)),
    heat: "negative",
  },
  {
    key: "scrolls",
    label: "Scrolls / viewer",
    hint: "scroll events divided by page viewers",
    value: (row) => ratio(row.scrolls, row.viewers),
    format: (value) => (value === null ? "—" : value.toFixed(2)),
    heat: "positive",
  },
];

/**
 * Priority asks which surface already has demand and is still failing the person using it.
 * Engaged sessions are the reach term, because a page view from a crawler is not demand;
 * interactions stand in for repeated use; failures are the cost. Each term is normalized
 * against the busiest row so the score stays 0–100 and readable. This is a triage aid, not a
 * causal model: a UI click is not proof of success or of friction.
 */
const maxTraffic = Math.max(...rows.map((row) => row.engaged), 1);
const maxClicks = Math.max(...rows.map((row) => row.clicks), 1);
const failures = (row: Feature) => (row.viewers ? (100 * row.unavailable) / row.viewers : 0);
const maxFailure = Math.max(...rows.map(failures), 0.0001);
for (const row of rows) {
  const traffic = row.engaged / maxTraffic;
  const interaction = row.clicks / maxClicks;
  const failure = failures(row) / maxFailure;
  const score = 100 * (0.45 * traffic + 0.3 * interaction + 0.25 * failure);
  (row as Feature & { priority: number }).priority = score;
}
const sharp = rows as (Feature & { priority: number })[];
/** A busy surface with almost no engaged session is a crawl or a mis-tag, not a product demand. */
const lowQuality = sharp.filter(
  (row) => row.sessions >= 100 && (ratio(row.engaged, row.sessions) ?? 0) < 0.2,
);

const shared = {
  generatedAt: new Date().toISOString(),
  property,
  measurementId,
  timeZone: config.timeZone,
  window: { ...current, days },
  halves: { first: firstHalf, second: secondHalf },
  columns: columns.map(({ key, label, hint }) => ({ key, label, hint })),
  features: sharp.map((row) => ({
    ...row,
    engagementRate: ratio(row.engaged, row.sessions),
    clickRate: ratio(row.interactors, row.viewers),
    failuresPer100Viewers: failures(row),
  })),
  agents: { detailed: agents.detailed, rows: agents.rows },
};

await mkdir(".local/ga4", { recursive: true });
await writeFile(".local/ga4/feature-heatmap.json", JSON.stringify(shared, null, 2));

const esc = (value: string) =>
  value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const cellFormat = (column: Column, row: Feature) => column.format(column.value(row));
const heat = (column: Column, row: Feature) => {
  const value = column.value(row);
  if (value === null) return 0;
  const values = rows
    .map((candidate) => column.value(candidate))
    .filter((candidate): candidate is number => candidate !== null);
  const max = Math.max(...values, 0);
  if (max <= 0) return 0;
  return Math.sqrt(Math.max(0, Math.min(1, value / max)));
};

const table = [
  '<table><thead><tr><th class="feature">Feature</th>',
  ...columns.map((column) => `<th title="${esc(column.hint)}">${esc(column.label)}</th>`),
  '<th title="0.45 × engaged sessions + 0.3 × clicks + 0.25 × data failures, each against the busiest row">Priority</th></tr></thead><tbody>',
  ...sharp.map((row) => {
    const cells = columns.map((column) => {
      const value = column.value(row);
      const level = heat(column, row);
      const color =
        value === null
          ? "transparent"
          : column.heat === "negative"
            ? `rgba(190,48,38,${(0.08 + 0.82 * level).toFixed(2)})`
            : `rgba(28,102,168,${(0.06 + 0.8 * level).toFixed(2)})`;
      return `<td style="background:${color}" title="${esc(column.hint)}">${esc(cellFormat(column, row))}</td>`;
    });
    return `<tr><th class="feature">${esc(row.label)}<span class="key">${esc(row.key)}</span></th>${cells.join(
      "",
    )}<td class="priority" style="background:rgba(170,110,0,${(0.05 + 0.7 * (row.priority / 100)).toFixed(2)})">${row.priority.toFixed(0)}</td></tr>`;
  }),
  "</tbody></table>",
].join("\n");

const agentRows = agents.rows as AgentRow[];
const agentTable =
  agents.detailed && agentRows.length
    ? `<table><thead><tr><th>Endpoint</th><th>Tool</th><th>Method</th><th>Status</th><th>Client</th><th>Calls</th></tr></thead><tbody>${agentRows
        .map(
          (row) =>
            `<tr><td>${esc(String(row["customEvent:api_endpoint"] ?? ""))}</td><td>${esc(
              String(row["customEvent:api_tool"] ?? ""),
            )}</td><td>${esc(String(row["customEvent:api_method"] ?? ""))}</td><td>${esc(
              String(row["customEvent:api_status"] ?? ""),
            )}</td><td>${esc(String(row["customEvent:api_client"] ?? ""))}</td><td>${Number(
              row.eventCount ?? 0,
            ).toLocaleString()}</td></tr>`,
        )
        .join("")}</tbody></table>`
    : `<p class="note">No api_call events reached GA4 in this window. The Worker only sends them when
the GA_API_SECRET secret is set, so the agent and API surface is currently unmeasured here. When
calls do arrive, register api_endpoint, api_tool, api_method, api_status and api_client as custom
dimensions to get the endpoint breakdown.</p>`;

const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>AirRates feature demand heatmap</title>
<style>
:root{color-scheme:light dark;--ink:#1b1b1f;--muted:#6b6b76;--line:#d9d9e0;--bg:#fbfbfd;--card:#fff}
@media(prefers-color-scheme:dark){:root{--ink:#ececf1;--muted:#a0a0ab;--line:#33333d;--bg:#101014;--card:#17171c}}
*{box-sizing:border-box}
body{margin:0;padding:32px 24px 64px;background:var(--bg);color:var(--ink);font:14px/1.5 ui-sans-serif,system-ui,-apple-system,"Segoe UI",sans-serif}
main{max-width:1180px;margin:0 auto}
h1{font-size:24px;margin:0 0 4px}
h2{font-size:18px;margin:36px 0 10px}
p,li{color:var(--ink)}
.sub,.note,.key{color:var(--muted)}
.sub{margin:0 0 24px}
table{border-collapse:separate;border-spacing:3px;width:100%;font-variant-numeric:tabular-nums}
th,td{padding:8px 9px;text-align:right;border-radius:5px;white-space:nowrap}
thead th{font-weight:600;color:var(--muted);font-size:12px;line-height:1.3;vertical-align:bottom;white-space:normal;background:var(--card)}
td{background:var(--card)}
th.feature{text-align:left;font-weight:600;background:var(--card)}
th.feature .key{display:block;font-weight:400;font-size:11px}
td.priority{font-weight:700}
.legend{display:flex;gap:16px;align-items:center;margin:10px 0 20px;color:var(--muted);font-size:12px}
.swatch{display:inline-block;width:14px;height:14px;border-radius:3px;vertical-align:-2px;margin-right:5px}
ul{padding-left:20px}
code{font-size:12px;background:var(--card);padding:1px 5px;border-radius:3px}
</style></head><body><main>
<h1>Feature demand heatmap</h1>
<p class="sub">AirRates · GA4 property ${esc(property)} · ${esc(current.startDate)} to ${esc(
  current.endDate,
)} (${days} days, ${esc(config.timeZone)}) · halves ${esc(firstHalf.startDate)} to ${esc(
  firstHalf.endDate,
)} and ${esc(secondHalf.startDate)} to ${esc(secondHalf.endDate)}</p>
<div class="legend"><span><i class="swatch" style="background:rgba(28,102,168,.35)"></i>demand signal, darker is higher within the column</span>
<span><i class="swatch" style="background:rgba(190,48,38,.55)"></i>data failures, darker is worse</span>
<span>— means the denominator had no observations</span></div>
${table}
<h2>What the grid says</h2>
<ul>
<li>Ranked by page views, the busiest surface is <strong>${esc(sharp[0]?.label ?? "—")}</strong> at ${Math.round(
  sharp[0]?.views ?? 0,
).toLocaleString()} views; <strong>${esc(sharp[1]?.label ?? "—")}</strong> is next at ${Math.round(
  sharp[1]?.views ?? 0,
).toLocaleString()}.</li>
<li>The most data failures per 100 viewers is <strong>${esc(
  [...sharp].sort((a, b) => failures(b) - failures(a))[0]?.label ?? "—",
)}</strong>; the highest intent rate is <strong>${esc(
  [...sharp].sort(
    (a, b) => (b.viewers ? b.intent / b.viewers : 0) - (a.viewers ? a.intent / a.viewers : 0),
  )[0]?.label ?? "—",
)}</strong>.</li>
<li>Priority combines engaged sessions, repeated clicking and data failures. Read it as a triage order,
not a causal claim: a click can be a successful task or a struggle.</li>
${
  lowQuality.length
    ? `<li><strong>Traffic warning:</strong> ${lowQuality
        .map(
          (row) =>
            `${esc(row.label)} (${Math.round(
              (ratio(row.engaged, row.sessions) ?? 0) * 100,
            )}% engaged over ${row.sessions.toLocaleString()} sessions)`,
        )
        .join(", ")} has the volume but not the engagement. Check the source before treating it as
demand; a direct or unnamed referrer with almost no engaged sessions is usually a crawler, a
preview bot or a mis-tag rather than readers.</li>`
    : ""
}
</ul>
<h2>Agent and API surface</h2>
${agentTable}
<p class="note">api_call events come from the Worker's Measurement Protocol sender; each calling
program is one client id, so users are programs, not people.</p>
</main></body></html>`;

await writeFile(".local/ga4/feature-heatmap.html", html);

const md = [
  "# AirRates feature demand heatmap",
  "",
  `GA4 property ${property} · ${current.startDate} to ${current.endDate} (${days} days, ${config.timeZone})`,
  `First half ${firstHalf.startDate} to ${firstHalf.endDate}; second half ${secondHalf.startDate} to ${secondHalf.endDate}.`,
  "",
  "| Feature | Page views | Viewers | Views Δ | Engaged | Interactors | Clicks / interactor | Tab switches | Settings changes | Intent / 100 viewers | Failures / 100 viewers | Scrolls / viewer | Priority |",
  "| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |",
  ...sharp.map(
    (row) =>
      `| ${row.label} | ${cellFormat(columns[0], row)} | ${cellFormat(columns[1], row)} | ${cellFormat(
        columns[2],
        row,
      )} | ${cellFormat(columns[3], row)} | ${cellFormat(columns[4], row)} | ${cellFormat(
        columns[5],
        row,
      )} | ${cellFormat(columns[6], row)} | ${cellFormat(columns[7], row)} | ${cellFormat(
        columns[8],
        row,
      )} | ${cellFormat(columns[9], row)} | ${cellFormat(columns[10], row)} | ${row.priority.toFixed(
        0,
      )} |`,
  ),
  "",
  "Priority = 0.45 × engaged sessions + 0.3 × clicks + 0.25 × data failures, each normalized",
  "against the busiest row. Engaged sessions are the reach term because a page view from a crawler",
  "is not demand. Signals come from content_group and the events in web/analytics.ts. A click is",
  "not proof of success; use it to choose where to measure next.",
  "",
  ...(lowQuality.length
    ? [
        "**Traffic warning.** " +
          lowQuality
            .map(
              (row) =>
                `${row.label} (${Math.round((ratio(row.engaged, row.sessions) ?? 0) * 100)}% engaged over ${row.sessions.toLocaleString()} sessions)`,
            )
            .join(", ") +
          " has volume but not engagement. Check the source before treating it as demand; an unnamed referrer with almost no engaged sessions is usually a crawler, a preview bot or a mis-tag rather than readers.",
        "",
      ]
    : []),
  "## Agent and API surface",
  "",
  agents.detailed && agentRows.length
    ? "| Endpoint | Tool | Method | Status | Client | Calls |\n| --- | --- | --- | --- | --- | ---: |\n" +
      agentRows
        .map(
          (row) =>
            `| ${row["customEvent:api_endpoint"] ?? ""} | ${row["customEvent:api_tool"] ?? ""} | ${
              row["customEvent:api_method"] ?? ""
            } | ${row["customEvent:api_status"] ?? ""} | ${row["customEvent:api_client"] ?? ""} | ${Number(
              row.eventCount ?? 0,
            ).toLocaleString()} |`,
        )
        .join("\n")
    : "No api_call events reached GA4 in this window. The Worker sends them only when GA_API_SECRET is set, so the agent and API surface is currently unmeasured. Register api_endpoint, api_tool, api_method, api_status and api_client as custom dimensions once calls arrive.",
  "",
].join("\n");
await writeFile(".local/ga4/feature-heatmap.md", md);

console.log(
  `Wrote .local/ga4/feature-heatmap.html, .md and .json — ${rows.length} features, ${current.startDate} to ${current.endDate}.`,
);
