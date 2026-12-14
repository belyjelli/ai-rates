/**
 * One-time GA4 provisioning for the agent/API surface. This is the only script here that WRITES to
 * Google Analytics, and it needs the analytics.edit scope:
 *
 *   bun run ga:provision            create the missing custom dimensions and a Measurement Protocol
 *                                   secret, printing the secret masked
 *   bun run ga:provision --rotate   delete the named secret and create a fresh one
 *   bun run ga:provision --print-secret
 *                                   print the new secret to stdout and nothing else, for piping:
 *
 *     bun run ga:provision --print-secret | npx wrangler secret put GA_API_SECRET
 *
 * The Worker only sends `api_call` events when GA_API_SECRET is set (app/api-analytics.ts). The five
 * api_* custom dimensions are what make those events queryable in the feature heatmap.
 *
 * Re-running is safe: existing dimensions and an existing secret are left alone. A Measurement
 * Protocol secret's value is only returned at creation, so use --rotate when the Worker's copy is
 * lost.
 */
/// <reference types="bun" />
import { oauthToken } from "./ga4-shared";

const measurementId = Bun.env.GA4_MEASUREMENT_ID ?? "G-PJNK8JFLTQ";
const args = Bun.argv.slice(2);
const printSecret = args.includes("--print-secret");
const rotate = args.includes("--rotate");
const secretName = "AirRates Worker api_call";
const token = await oauthToken();
const headers = { authorization: `Bearer ${token}`, "content-type": "application/json" };

/** Human progress goes to stderr when stdout is reserved for the secret. */
function note(message: string) {
  if (printSecret) console.error(message);
  else console.log(message);
}

async function google<T>(url: string, body?: object): Promise<T> {
  const response = await fetch(url, {
    method: body ? "POST" : "GET",
    headers,
    body: body && JSON.stringify(body),
  });
  if (!response.ok) {
    const detail = await response.text();
    if (response.status === 403 && /SCOPE_INSUFFICIENT/.test(detail)) {
      throw new Error(
        "The saved Google credentials lack analytics.edit. Re-run the ADC login with " +
          "https://www.googleapis.com/auth/analytics.edit in --scopes (see GA4-INTERNAL-REPORTING.md).",
      );
    }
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
          dataStreams?: { name: string; webStreamData?: { measurementId?: string } }[];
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
const admin = `https://analyticsadmin.googleapis.com/v1beta/properties/${property}`;
note(`Property ${property} (${measurementId})`);

const dimensions = await google<{
  customDimensions?: { parameterName: string }[];
}>(`${admin}/customDimensions?pageSize=200`);
const have = new Set((dimensions.customDimensions ?? []).map((item) => item.parameterName));
const wanted = [
  ["api_endpoint", "API endpoint", "api_call: the endpoint path"],
  ["api_method", "API method", "api_call: the HTTP method"],
  ["api_status", "API status", "api_call: the HTTP response status"],
  ["api_client", "API client", "api_call: the calling program from its User-Agent"],
  ["api_plan", "API plan", "api_call: anonymous, free key or paid API key"],
  ["session_kind", "Session kind", "api_call: human_member, agent_keyed or anonymous"],
  ["api_rpc", "API RPC method", "api_call to MCP or A2A: the JSON-RPC method"],
  ["api_tool", "API tool", "api_call to MCP or A2A: the tool name"],
] as const;
for (const [parameterName, displayName, description] of wanted) {
  if (have.has(parameterName)) {
    note(`Dimension ${parameterName}: present`);
    continue;
  }
  await google(`${admin}/customDimensions`, {
    parameterName,
    displayName,
    description,
    scope: "EVENT",
  });
  note(`Dimension ${parameterName}: created`);
}

const streams = await google<{
  dataStreams?: {
    name: string;
    webStreamData?: { measurementId?: string };
  }[];
}>(`${admin}/dataStreams`);
const stream = streams.dataStreams?.find(
  (item) => item.webStreamData?.measurementId === measurementId,
);
if (!stream) throw new Error(`No data stream has ${measurementId}`);
const secretsUrl = `https://analyticsadmin.googleapis.com/v1beta/${stream.name}/measurementProtocolSecrets`;
const secrets = await google<{
  measurementProtocolSecrets?: { name: string; displayName?: string }[];
}>(secretsUrl);
const existing = (secrets.measurementProtocolSecrets ?? []).find(
  (secret) => secret.displayName === secretName,
);
if (existing && !rotate) {
  const message =
    `Measurement Protocol secret "${secretName}" already exists and its value cannot be read.` +
    " Use --rotate to replace it.";
  if (printSecret) {
    console.error(message);
    process.exit(1);
  }
  note(message);
  process.exit(0);
}
if (existing && rotate) {
  await fetch(`https://analyticsadmin.googleapis.com/v1beta/${existing.name}`, {
    method: "DELETE",
    headers,
  }).then((response) => {
    if (!response.ok) throw new Error(`Could not delete the old secret: ${response.status}`);
  });
  note(`Deleted the previous "${secretName}" secret.`);
}

/**
 * Google refuses a Measurement Protocol secret until the property owner has accepted the user data
 * collection terms (either in the GA UI or through this call). The wording is fixed by Google.
 */
await google(`${admin}:acknowledgeUserDataCollection`, {
  acknowledgement:
    "I acknowledge that I have the necessary privacy disclosures and rights from my end users for the collection and processing of their data, including the association of such data with the visitation information Google Analytics collects from my site and/or app property.",
});
note("User data collection acknowledgement: attested");

const created = await google<{ secretValue?: string }>(secretsUrl, { displayName: secretName });
const value = created.secretValue;
if (!value) throw new Error("GA4 created the secret without returning its value");
if (printSecret) {
  console.log(value);
} else {
  note(`Measurement Protocol secret created: ${value.slice(0, 6)}…${value.slice(-4)}`);
  note("Next: bun run ga:provision --print-secret | npx wrangler secret put GA_API_SECRET");
  note(
    "Then: deploy or wait for the secret to propagate, call an /v1/ or /mcp endpoint, and check.",
  );
}
