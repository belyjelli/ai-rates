/**
 * Local, read-only GA4 pull for internal product decisions. It writes private JSON and Markdown
 * reports to .local/ga4/ (gitignored); nothing is uploaded or deployed by this command.
 *
 *   bun run ga:evaluate [days]
 *
 * Auth: GA4_ACCESS_TOKEN may be supplied for a one-off run. Otherwise the script uses gcloud's
 * Application Default Credentials, which refresh locally between runs. Set that up once with a
 * Desktop OAuth client file and the read-only Analytics scope (see GA4-INTERNAL-REPORTING.md).
 * The Google account needs Viewer access to the shared GA4 property. The script resolves the
 * numeric property ID from the web stream's G- measurement ID using the read-only Admin API.
 *
 * The shared property G-PJNK8JFLTQ receives events from airrates.net and member.airrates.net.
 * Funnel: campaign session → signup click → completed sign_up → login. Other reports capture
 * campaign/source performance, landing pages, site sections, and named interaction events.
 */
/// <reference types="bun" />
export {};

const args = Bun.argv.slice(2);
const replayOnly = args.includes("--replay");
const days = Math.min(Math.max(Math.round(Number(args.find((arg) => /^\d+$/.test(arg)) ?? 28)) || 28, 1), 365);
const measurementId = Bun.env.GA4_MEASUREMENT_ID ?? "G-PJNK8JFLTQ";
if (!/^G-[A-Z0-9]+$/.test(measurementId)) {
  console.error("GA4_MEASUREMENT_ID must be a web stream measurement ID such as G-PJNK8JFLTQ.");
  process.exit(1);
}

async function oauthToken(): Promise<string> {
  const supplied = Bun.env.GA4_ACCESS_TOKEN?.trim();
  if (supplied) return supplied;

  const proc = Bun.spawn(
    ["gcloud", "auth", "application-default", "print-access-token"],
    { stdout: "pipe", stderr: "pipe" },
  );
  const [status, stdout, stderr] = await Promise.all([
    proc.exited,
    new Response(proc.stdout).text(),
    new Response(proc.stderr).text(),
  ]);
  if (status !== 0 || !stdout.trim()) {
    throw new Error(
      `No Google Analytics read token. Set GA4_ACCESS_TOKEN or configure gcloud ADC. ${stderr.trim()}`,
    );
  }
  return stdout.trim();
}

const token = await oauthToken();
const authHeaders = new Headers({ authorization: `Bearer ${token}`, "content-type": "application/json" });

async function getGoogleJson<T>(url: string): Promise<T> {
  const response = await fetch(url, { headers: authHeaders });
  if (!response.ok) throw new Error(`Google Analytics API ${response.status}: ${await response.text()}`);
  return (await response.json()) as T;
}

async function discoverPropertyId(): Promise<string> {
  let accountPageToken: string | undefined;
  do {
    const accountQuery = new URLSearchParams({ pageSize: "200" });
    if (accountPageToken) accountQuery.set("pageToken", accountPageToken);
    const accounts = await getGoogleJson<{
      accountSummaries?: { propertySummaries?: { property?: string }[] }[];
      nextPageToken?: string;
    }>(`https://analyticsadmin.googleapis.com/v1beta/accountSummaries?${accountQuery}`);
    const properties = (accounts.accountSummaries ?? []).flatMap((account) => account.propertySummaries ?? []);
    for (const property of properties) {
      const resource = property.property;
      if (!resource) continue;
      let streamPageToken: string | undefined;
      do {
        const streamQuery = new URLSearchParams({ pageSize: "200" });
        if (streamPageToken) streamQuery.set("pageToken", streamPageToken);
        const streams = await getGoogleJson<{
          dataStreams?: { webStreamData?: { measurementId?: string } }[];
          nextPageToken?: string;
        }>(`https://analyticsadmin.googleapis.com/v1beta/${resource}/dataStreams?${streamQuery}`);
        if (streams.dataStreams?.some((stream) => stream.webStreamData?.measurementId === measurementId)) {
          return resource.replace(/^properties\//, "");
        }
        streamPageToken = streams.nextPageToken;
      } while (streamPageToken);
    }
    accountPageToken = accounts.nextPageToken;
  } while (accountPageToken);
  throw new Error(`No accessible GA4 property contains web stream ${measurementId}. Check read access and the APIs.`);
}

const propertyId = await discoverPropertyId();
const ranges = [
  { startDate: `${days}daysAgo`, endDate: "yesterday", name: "current" },
  { startDate: `${days * 2}daysAgo`, endDate: `${days + 1}daysAgo`, name: "previous" },
];
async function runReport(
  name: string,
  dimensions: string[],
  metrics: string[],
  limit = 1000,
  eventNames?: string[],
): Promise<Record<string, string | number>[]> {
  const response = await fetch(
    `https://analyticsdata.googleapis.com/v1beta/properties/${propertyId}:runReport`,
    {
      method: "POST",
      headers: authHeaders,
      body: JSON.stringify({
        dateRanges: ranges,
        dimensions: dimensions.map((dimension) => ({ name: dimension })),
        metrics: metrics.map((metric) => ({ name: metric })),
        orderBys: [{ metric: { metricName: metrics[0] }, desc: true }],
        limit,
        keepEmptyRows: false,
        ...(eventNames ? { dimensionFilter: {
          filter: { fieldName: "eventName", inListFilter: { values: eventNames } },
        } } : {}),
      }),
    },
  );
  if (!response.ok) throw new Error(`GA4 ${name} report ${response.status}: ${await response.text()}`);
  const result = (await response.json()) as {
    dimensionHeaders?: { name?: string }[];
    metricHeaders?: { name?: string }[];
    rows?: { dimensionValues?: { value?: string }[]; metricValues?: { value?: string }[] }[];
  };
  const dimensionHeaders = result.dimensionHeaders?.map((header) => header.name ?? "dimension") ?? [];
  const metricHeaders = result.metricHeaders?.map((header) => header.name ?? "metric") ?? [];
  return (result.rows ?? []).map((row) =>
    Object.fromEntries([
      ...(row.dimensionValues ?? []).map((value, i) => [dimensionHeaders[i] ?? `dimension_${i}`, value.value ?? ""]),
      ...(row.metricValues ?? []).map((value, i) => {
        const raw = value.value ?? "0";
        const number = Number(raw);
        return [metricHeaders[i] ?? `metric_${i}`, Number.isFinite(number) ? number : raw];
      }),
    ]),
  );
}

if (replayOnly) {
  const rows = await runReport("cascade replay", ["date", "eventName"], ["eventCount", "totalUsers"], 5000, [
    "liquidation_replay_entry",
    "liquidation_replay_open",
    "liquidation_replay_second",
    "liquidation_replay_failed",
    "liquidation_replay_share",
  ]);
  console.table(rows);
  if (rows.length === 0) console.log("GA4 returned no replay events in the selected complete-date ranges.");
  process.exit(0);
}

async function runFunnel(): Promise<unknown> {
  const signupClick = {
    funnelEventFilter: {
      eventName: "member_link",
      funnelParameterFilterExpression: {
        funnelParameterFilter: {
          eventParameterName: "member_target",
          stringFilter: { matchType: "EXACT", value: "signup" },
        },
      },
    },
  };
  const response = await fetch(
    `https://analyticsdata.googleapis.com/v1alpha/properties/${propertyId}:runFunnelReport`,
    {
      method: "POST",
      headers: authHeaders,
      body: JSON.stringify({
        dateRanges: ranges,
        funnel: {
          isOpenFunnel: false,
          steps: [
            { name: "Campaign session", filterExpression: { funnelEventFilter: { eventName: "session_start" } } },
            { name: "Clicked signup", filterExpression: signupClick },
            { name: "Completed signup", filterExpression: { funnelEventFilter: { eventName: "sign_up" } } },
            { name: "Logged in", filterExpression: { funnelEventFilter: { eventName: "login" } } },
          ],
        },
        funnelBreakdown: { breakdownDimension: { name: "sessionCampaignName" }, limit: 15 },
      }),
    },
  );
  if (!response.ok) throw new Error(`GA4 campaign funnel ${response.status}: ${await response.text()}`);
  return response.json();
}

function markdownTable(rows: Record<string, string | number>[], columns: string[]): string {
  const cell = (value: unknown) => String(value ?? "").replaceAll("|", "\\|").replaceAll("\n", " ");
  return [
    `| ${columns.join(" | ")} |`,
    `| ${columns.map(() => "---").join(" | ")} |`,
    ...rows.map((row) => `| ${columns.map((column) => cell(row[column])).join(" | ")} |`),
  ].join("\n");
}

const [campaigns, landingPages, productAreas, pageInterest, interactions, funnel] = await Promise.all([
  runReport("campaign", ["sessionCampaignName", "sessionSourceMedium"], ["sessions", "totalUsers", "engagedSessions", "engagementRate", "eventCount"]),
  runReport("landing page", ["sessionCampaignName", "landingPage"], ["sessions", "totalUsers", "engagedSessions", "eventCount"]),
  runReport("product area", ["contentGroup"], ["activeUsers", "eventCount"]),
  runReport("market/page interest", ["contentGroup", "pagePath"], ["activeUsers", "screenPageViews"], 1000),
  runReport("interaction", ["eventName", "contentGroup"], ["eventCount", "activeUsers"]),
  runFunnel(),
]);

const generatedAt = new Date().toISOString();
const result = { generatedAt, propertyId, comparisonDays: days, ranges, campaigns, landingPages, productAreas, pageInterest, interactions, funnel };
const funnelTable = (funnel as {
  funnelTable?: {
    dimensionHeaders?: { name?: string }[];
    metricHeaders?: { name?: string }[];
    rows?: { dimensionValues?: { value?: string }[]; metricValues?: { value?: string }[] }[];
  };
}).funnelTable;
const funnelDimensions = funnelTable?.dimensionHeaders?.map((header) => header.name ?? "dimension") ?? [];
const funnelMetrics = funnelTable?.metricHeaders?.map((header) => header.name ?? "metric") ?? [];
const funnelRows = (funnelTable?.rows ?? []).map((row) =>
  Object.fromEntries([
    ...(row.dimensionValues ?? []).map((value, i) => [funnelDimensions[i] ?? `dimension_${i}`, value.value ?? ""]),
    ...(row.metricValues ?? []).map((value, i) => {
      const raw = value.value ?? "0";
      const number = Number(raw);
      return [funnelMetrics[i] ?? `metric_${i}`, Number.isFinite(number) ? number : raw];
    }),
  ]),
);
const outputDir = ".local/ga4";
await Bun.$`mkdir -p ${outputDir}`;
const jsonPath = `${outputDir}/campaign-evaluation.json`;
const markdownPath = `${outputDir}/campaign-evaluation.md`;
await Bun.write(jsonPath, `${JSON.stringify(result, null, 2)}\n`);

const markdown = [
  "# Internal campaign and product evaluation",
  "",
  `Generated ${generatedAt}. Shared GA4 property ${propertyId}. Each section compares the latest ${days} full days with the preceding ${days} full days.`,
  "",
  "## Campaign performance",
  "",
  markdownTable(campaigns, ["dateRange", "sessionCampaignName", "sessionSourceMedium", "sessions", "totalUsers", "engagedSessions", "engagementRate", "eventCount"]),
  "",
  "## Landing pages by campaign",
  "",
  markdownTable(landingPages, ["dateRange", "sessionCampaignName", "landingPage", "sessions", "totalUsers", "engagedSessions", "eventCount"]),
  "",
  "## Product areas",
  "",
  markdownTable(productAreas, ["dateRange", "contentGroup", "activeUsers", "eventCount"]),
  "",
  "## Market/page interest",
  "",
  "Most-viewed paths, grouped by site section. This is a demand signal from reader behavior, not a market-size estimate.",
  "",
  markdownTable(pageInterest, ["dateRange", "contentGroup", "pagePath", "activeUsers", "screenPageViews"]),
  "",
  "## Interaction events by product area",
  "",
  markdownTable(interactions, ["dateRange", "eventName", "contentGroup", "eventCount", "activeUsers"]),
  "",
  "## Campaign signup funnel",
  "",
  "Sequential GA4 funnel: campaign session → signup click → completed signup → login. Rows include step users, completion, and abandonment; the v1alpha API limits this breakdown to 15 campaign values. Full rows are also in the JSON file for machine evaluation.",
  "",
  "```json",
  JSON.stringify(funnelRows, null, 2),
  "```",
  "",
  "## Reading this report",
  "",
  "Treat attributed campaign volume, engaged sessions, section usage, and funnel completion as evidence about acquisition and product interest. Compare periods before changing product direction; small samples and campaign tagging gaps can distort rates. GA4 is not spend or revenue data, so this report does not claim CAC or ROAS.",
  "",
].join("\n");
await Bun.write(markdownPath, markdown);
console.log(`Saved local internal report:\n  ${markdownPath}\n  ${jsonPath}`);
