import { SITE_ORIGIN } from "../web/layout";
import { PREDICT_ASSETS, PREDICT_INTERVALS } from "./predict-fun";
import { PREDICTION_STATS_PATH } from "./prediction-stats";

/** One query parameter of an endpoint. Names are the ones app/params.ts reads. */
interface Param {
  name: string;
  description: string;
  type?: "string" | "integer" | "number" | "boolean";
  in?: "path" | "query";
  required?: boolean;
  enum?: readonly string[];
}

/** One read-only endpoint. The spec and the /docs page are both built from this list. */
export interface Endpoint {
  path: string;
  summary: string;
  params: Param[];
}

const asset: Param = {
  name: "asset",
  in: "path",
  required: true,
  description: "Base asset, for example BTC. A non-crypto class goes before it: equity/BB.",
};

/** Every public endpoint of the API. Keep it in step with the routes in app/app.ts. */
export const ENDPOINTS: Endpoint[] = [
  {
    path: "/v1/health",
    summary: "Whether the collector has reported recently. Answers 503 when it has not.",
    params: [],
  },
  {
    path: "/v1/venues",
    summary:
      "Every exchange airrates reads, with its type. A quarantined exchange (quarantined: date and evidence) is collected but left out of the default rankings.",
    params: [],
  },
  {
    path: "/v1/screener",
    summary: "Funding-rate spreads between exchanges for the same asset, widest first.",
    params: [
      { name: "min_oi", description: "Minimum open interest in USD on the thinner leg." },
      { name: "min_vol", description: "Minimum 24h volume in USD." },
      {
        name: "venues",
        description:
          "Comma-separated exchange ids to include. Without it, every exchange but the quarantined ones (see quarantined in /v1/venues), which are ranked only when named here.",
      },
      { name: "types", description: "Comma-separated exchange types to include." },
      { name: "extremes", description: "Set to 1 to keep rates above the usual APR ceiling." },
      {
        name: "quote",
        description: "Set to same to require the same quote currency on both legs.",
      },
      { name: "class", description: "crypto, or tradfi for every other asset class." },
      {
        name: "spread",
        description: "The spread now, as a band: 1-10, 10-50, 50-200 or 200- (APR %).",
      },
      { name: "interval", description: "Both legs settle at this interval: 1h, 4h or 8h." },
      { name: "q", description: "Assets whose name contains this text." },
      {
        name: "sort",
        description: "spread, settled_7d, settled_30d, settled_60d, venues or stability.",
      },
      { name: "limit", type: "integer", description: "Rows to return." },
    ],
  },
  { path: "/v1/exchanges", summary: "A summary of each exchange's live markets.", params: [] },
  {
    path: "/v1/exchanges/{exchange}",
    summary: "Every live market on one exchange.",
    params: [{ name: "exchange", in: "path", required: true, description: "Exchange id." }],
  },
  {
    path: "/v1/verified",
    summary: "Pairs that the last replay shows could actually have been held.",
    params: [],
  },
  {
    path: "/v1/rates",
    summary: "Annualised funding rate of each asset on each exchange.",
    params: [
      { name: "tf", description: "Timeframe: now, 7d, 30d or 60d." },
      { name: "limit", type: "integer", description: "Assets per page." },
      { name: "offset", type: "integer", description: "Assets to skip." },
    ],
  },
  {
    path: "/v1/status",
    summary: "Whether each exchange's data is fresh, and the price-identity checks.",
    params: [],
  },
  {
    path: "/v1/liquidations",
    summary: "Liquidations by asset and exchange over a window.",
    params: [
      { name: "window", description: "Time window." },
      { name: "venue", description: "One exchange id, or all." },
      { name: "assets", description: "Comma-separated assets." },
    ],
  },
  {
    path: "/v1/cvd",
    summary:
      "Cumulative volume delta (taker buys less taker sells) of every polled asset's perpetuals over an interval's span, busiest first, and one asset's futures and spot CVD with its last bars.",
    params: [
      { name: "asset", description: "The charted asset, a ticker such as BTC (default)." },
      {
        name: "class",
        description: "The asset's class when it is not crypto: equity, commodity, index or fx.",
      },
      {
        name: "interval",
        description:
          "Bar size, which sets the span: 5m (8h), 15m (24h, default), 1h (4d), 4h (16d) or 24h (30d).",
      },
      { name: "limit", type: "integer", description: "Asset rows to return (default 100)." },
    ],
  },
  {
    path: PREDICTION_STATS_PATH,
    summary:
      "Live Predict.fun crypto Up/Down odds, spread, volume, liquidity and same-round chance history, alongside AirRates funding, open interest, taker flow and reported liquidations for the asset. Rate limited per address.",
    params: [
      { name: "asset", enum: PREDICT_ASSETS, description: "Asset ticker. Defaults to BTC." },
      {
        name: "interval",
        enum: PREDICT_INTERVALS,
        description: "Round length. Omit to return all live intervals for the asset.",
      },
    ],
  },
  {
    path: "/v1/arbitrage",
    summary: "Price gaps where one exchange's bid sits above another's ask.",
    params: [
      { name: "min_bps", type: "number", description: "Minimum gap in basis points." },
      { name: "min_depth", description: "Minimum depth in USD." },
      { name: "gap", description: "The gap as a band: 1-10, 10-50, 50-200 or 200- (bps)." },
      {
        name: "venues",
        description:
          "Comma-separated exchange ids both legs come from. Without it, every exchange but the quarantined ones (see quarantined in /v1/venues), which are ranked only when named here.",
      },
      { name: "class", description: "crypto, or tradfi for every other asset class." },
      { name: "min_oi", description: "Minimum open interest in USD on each leg." },
      { name: "min_vol", description: "Minimum 24h volume in USD on each leg." },
      { name: "interval", description: "Both legs settle at this interval: 1h, 4h or 8h." },
      { name: "limit", type: "integer", description: "Rows to return." },
    ],
  },
  {
    path: "/v1/assets/{asset}",
    summary: "Every live market for one asset.",
    params: [asset],
  },
  {
    path: "/v1/price-pair/{asset}",
    summary: "Quotes for one asset on each exchange that publishes them.",
    params: [asset],
  },
  {
    path: "/v1/settled-card",
    summary:
      "The day's settled carry cards, or one asset's: the fee-inclusive funding a venue pair actually settled, the kill conditions it was graded against, and a content-addressed card_id an agent cites before proposing a trade. Returns verdict pass or fail; 404 when no card exists.",
    params: [
      {
        name: "asset",
        description: "Base asset, for example BTC. Omit for the day's cards.",
      },
      {
        name: "class",
        description:
          "The asset's class when a ticker exists in more than one: crypto, equity, commodity, index or fx.",
      },
      {
        name: "long",
        description:
          "Exchange id of the long leg. With `short`, selects that pair's card from the run instead of the asset's best; both are required together.",
      },
      { name: "short", description: "Exchange id of the short leg. See `long`." },
      {
        name: "from",
        description:
          "API plan. First run day (YYYY-MM-DD) of a history read; defaults to 30 days before `to`.",
      },
      {
        name: "to",
        description: "API plan. Last run day (YYYY-MM-DD) of a history read; defaults to today.",
      },
      { name: "format", description: "API plan. json (default) or csv." },
    ],
  },
  {
    path: "/v1/settled-card/{card_id}",
    summary:
      "Check a card by ID: recomputes the figure hash and answers whether the card still stands and has not been altered.",
    params: [
      {
        name: "card_id",
        in: "path",
        required: true,
        description: "sc_YYYY-MM-DD_ASSET_xxxxxxxxxxxx, as returned by /v1/settled-card.",
      },
    ],
  },
  {
    path: "/v1/pairs/{asset}/backtest",
    summary: "What a long/short funding pair paid over past days. Rate limited per address.",
    params: [
      asset,
      { name: "long", required: true, description: "Exchange id of the long leg." },
      { name: "short", required: true, description: "Exchange id of the short leg." },
      { name: "size", type: "number", description: "Position size in USD." },
      { name: "days", type: "integer", description: "Days of history." },
      { name: "fee_long", type: "number", description: "Taker fee in bps on the long leg." },
      { name: "fee_short", type: "number", description: "Taker fee in bps on the short leg." },
    ],
  },
];

/** The OpenAPI 3.1 description of the API, built from ENDPOINTS. */
export function openApiSpec(): Record<string, unknown> {
  const gated = new Set([
    "/v1/liquidations",
    "/v1/rates",
    "/v1/cvd",
    "/v1/arbitrage",
    "/v1/settled-card",
    "/v1/settled-card/{card_id}",
  ]);
  const paths: Record<string, unknown> = {};
  for (const endpoint of ENDPOINTS) {
    paths[endpoint.path] = {
      get: {
        summary: endpoint.summary,
        ...(gated.has(endpoint.path) ? { security: [{ bearer: [] }] } : {}),
        parameters: endpoint.params.map((p) => ({
          name: p.name,
          in: p.in ?? "query",
          required: p.required ?? false,
          description: p.description,
          schema: { type: p.type ?? "string", ...(p.enum ? { enum: p.enum } : {}) },
        })),
        responses: {
          "200": {
            description: "JSON. Objects carry `attribution` and `source` fields.",
            content: { "application/json": { schema: { type: "object" } } },
          },
          "404": { description: "Unknown asset or exchange." },
          ...(gated.has(endpoint.path)
            ? {
                "401": { description: "The bearer key is not valid or was revoked." },
                "429": {
                  description:
                    "Rate limit reached. `error` is `key_required` for anonymous callers or `upgrade_required` for a free key.",
                },
              }
            : {}),
          ...(endpoint.path === "/v1/settled-card"
            ? {
                "402": {
                  description:
                    "`upgrade_required`: history, bulk and CSV (`from`, `to`, `format=csv`) need the API plan. The current card and the ten-row list are free.",
                },
              }
            : {}),
          "503": { description: "Data unavailable. Retry after the delay in Retry-After." },
        },
      },
    };
  }
  paths["/v1/mentions"] = {
    post: {
      summary: "Ingest market-account posts directly (write).",
      description:
        "Bearer-token-authenticated write endpoint replacing the old Google Sheet job. Accepts one post object or {posts:[...]}, up to 1,000 posts and 4 MB per request. Content is sanitized (markup stripped, control/bidi characters removed, whitespace normalized, capped at 2,000 characters) and validated before a bulk upsert; any invalid post rejects the whole batch with 422. The token is the MENTIONS_INGEST_TOKEN secret, never a member API key.",
      security: [{ mentionsIngest: [] }],
      requestBody: {
        required: true,
        content: {
          "application/json": {
            schema: {
              type: "object",
              properties: {
                posts: {
                  type: "array",
                  maxItems: 1000,
                  items: {
                    type: "object",
                    required: ["handler", "content", "posted_at", "tickers"],
                    properties: {
                      handler: { type: "string", description: "X account, e.g. @WatcherGuru." },
                      content: { type: "string", description: "Post text; sanitized on ingest." },
                      posted_at: {
                        type: "string",
                        description:
                          "RFC3339 timestamp (or integer epoch milliseconds) when the post was published.",
                      },
                      url: {
                        type: "string",
                        description: "Optional https://x.com/<account>/status/<id> URL.",
                      },
                      tickers: {
                        type: "array",
                        items: { type: "string" },
                        description: "Asset symbols, e.g. BTC, GOLD (max 12).",
                      },
                    },
                  },
                },
              },
            },
          },
        },
      },
      responses: {
        "200": {
          description: "Rows sanitized, validated and upserted.",
          content: { "application/json": { schema: { type: "object" } } },
        },
        "400": { description: "Malformed JSON." },
        "401": { description: "Missing or invalid bearer token." },
        "405": { description: "Method not allowed; use POST." },
        "413": { description: "Body exceeds 4 MB." },
        "415": { description: "Content-Type must be application/json." },
        "422": { description: "Validation failed; details name each index and field." },
        "429": { description: "Rate limit reached. Wait for Retry-After." },
        "503": { description: "Ingestion not configured or storage unavailable." },
      },
    },
  };
  return {
    openapi: "3.1.0",
    info: {
      title: "airrates API",
      version: "1",
      description:
        "Funding-rate and market data across perpetual-futures exchanges, with a read-only public view and authenticated write ingestion for market-account mentions. The public view is free; bulk access to liquidations, funding rates, taker flow and arbitrage takes a key. The free plan includes two keys; the API plan raises the limit. Please credit and link https://airrates.net when you reuse it.",
    },
    servers: [{ url: SITE_ORIGIN }],
    components: {
      securitySchemes: {
        bearer: {
          type: "http",
          scheme: "bearer",
          description:
            "A plk_live_ or plk_test_ key from https://member.airrates.net/member/workers. Anonymous callers get 60 requests a minute per address; a free key 120; the API plan 600.",
        },
        mentionsIngest: {
          type: "http",
          scheme: "bearer",
          description:
            "The MENTIONS_INGEST_TOKEN secret, sent as Authorization: Bearer <token>. Not a member API key.",
        },
      },
    },
    externalDocs: { url: `${SITE_ORIGIN}/docs` },
    paths,
  };
}

/** RFC 9727 catalog: one entry, the API, pointing at its spec, its docs and its health check. */
export function apiCatalog(): Record<string, unknown> {
  return {
    linkset: [
      {
        anchor: `${SITE_ORIGIN}/v1`,
        "service-desc": [{ href: `${SITE_ORIGIN}/v1/openapi.json`, type: "application/json" }],
        "service-doc": [{ href: `${SITE_ORIGIN}/docs`, type: "text/html" }],
        status: [{ href: `${SITE_ORIGIN}/v1/health`, type: "application/json" }],
      },
    ],
  };
}

/**
 * /auth.md: how an agent gets access. The public view needs no credentials; the high-volume routes
 * take a member key. Keep it true of app/agent-access.ts and the member service's api-access.sql.
 */
export const AUTH_MD = `# airrates auth.md

This file tells an agent how to get access to airrates.

## Audience

Software agents and scripts reading airrates data.

## Access

The public API at ${SITE_ORIGIN}/v1 needs **no registration** and no credential for discovery and
low-volume reads. The high-volume routes — \`/v1/liquidations\`, \`/v1/rates\`, \`/v1/cvd\`,
\`/v1/arbitrage\` — and the \`/liquidations/*\` pages allow 60 requests a minute from one address. Past
that they answer \`429\` with \`error: "key_required"\` and a link to create a key.

A key is a \`plk_live_\` or \`plk_test_\` bearer token from
https://member.airrates.net/member/workers. The free plan includes two keys and 120 requests a
minute on those routes; the API plan raises the limit to 600 a minute and adds bulk history. Send it
as \`Authorization: Bearer <key>\`. Keys are never accepted in a URL. A person creates a key by signing
in; an agent can start the request itself with a human-approved agent signup and receive its own key.

- Endpoints: ${SITE_ORIGIN}/docs
- Rules and limits: ${SITE_ORIGIN}/access
- Membership plans and trial: https://member.airrates.net/member/membership
- OpenAPI: ${SITE_ORIGIN}/v1/openapi.json
- Discovery: ${SITE_ORIGIN}/.well-known/api-catalog
- Agent onboarding: https://member.airrates.net/auth.md

## Plans and trial

Free live data needs no account. A free account includes alerts and two API keys; verifying the account's
email starts a 14-day trial of the 90-day sentiment map, no card required. Paid plans: Insights
($95/month or $969/year) adds settled funding history, fee-adjusted tables and member tabs; API
($199/month or $2,029.80/year) raises limits to 600 requests a minute and adds bulk history and CSV
exports. Payment is USDT or USDC on BNB Smart Chain or Base. A person creates the account at
https://member.airrates.net/member/signup?next=%2Fmember%2Fmembership.

## Registration methods

**Agent onboarding (device-style, human-approved).** An agent asks for a key itself and a person approves
it in a browser:

1. \`POST https://member.airrates.net/api/agent/signup\` with \`{"client":"<your name>"}\`. The reply
   carries \`device_code\`, \`user_code\`, \`verification_uri_complete\`, \`expires_in\` (900) and
   \`interval\` (5).
2. Show \`verification_uri_complete\` to the person using you. They log in or create a free account and
   approve or deny the request. An agent cannot approve its own request, and the approving account must
   have a verified email before its key is delivered.
3. \`POST https://member.airrates.net/api/agent/token\` with \`{"device_code":"…"}\` every 5 seconds:
   \`{"status":"pending"}\` while waiting; once approved,
   \`{"status":"approved","api_key":"plk_test_…","network":"testnet","relay_url":"wss://member.airrates.net/relay/connect","next":{…}}\`.
   The key is shown once. \`409 {"status":"approved","error":"email_unverified"}\` means the person still
   has to verify their email; poll again after they do. It is both this API's bearer token and the relay
   key for the profitlock worker (install it, then add its MCP server to your client; docs at
   https://member.airrates.net/docs/agents).

There is no OAuth authorization server and no dynamic client registration: airrates publishes
OAuth Protected Resource Metadata (https://member.airrates.net/.well-known/oauth-protected-resource) for
the bearer method only, and no anonymous or self-verified registration. The member service publishes
its own auth.md (https://member.airrates.net/auth.md).

## Limits

- \`/v1/liquidations\`, \`/v1/rates\`, \`/v1/cvd\` and \`/v1/arbitrage\` allow 60 requests a minute per address without a key, 120 with a free key and 600 with the API plan. A 429 carries \`error\` (\`key_required\` or \`upgrade_required\`), \`retry-after\`, and a \`create_key\` or \`upgrade\` link, plus \`agent_signup\` for agents.
- \`/v1/pairs/{asset}/backtest\` is rate limited per client address. A 429 carries a \`Retry-After\` header; wait that long.
- On a 503, wait for \`Retry-After\` and try again.
- Please credit and link ${SITE_ORIGIN} when you reuse the data.

## Keys

The member area at https://member.airrates.net/ issues keys from a signed-in person's account or through
the human-approved agent signup above. A key is accepted by this API as \`Authorization: Bearer <key>\`:
the free plan unlocks 120 requests a minute on the high-volume routes, and the API plan 600 plus bulk
history. The member service publishes its own auth.md (https://member.airrates.net/auth.md) and OAuth
Protected Resource Metadata (https://member.airrates.net/.well-known/oauth-protected-resource).
`;

/** The skill an agent can load to use the API. Built from ENDPOINTS so it lists what exists. */
export const SKILL_NAME = "airrates-api";
export const SKILL_DESCRIPTION =
  "Read perpetual-futures funding rates, cross-exchange spreads, liquidations and markets from the airrates JSON API, and credit the source.";
export const SKILL_PATH = `/.well-known/agent-skills/${SKILL_NAME}/SKILL.md`;

export function skillMd(): string {
  const endpoints = ENDPOINTS.map((e) => {
    const params = e.params.map((p) => `\`${p.name}\``).join(", ");
    return `- \`GET ${e.path}\`: ${e.summary}${params ? ` Parameters: ${params}.` : ""}`;
  }).join("\n");
  return `---
name: ${SKILL_NAME}
description: ${SKILL_DESCRIPTION}
---

# airrates API

Read-only JSON at ${SITE_ORIGIN}. Public discovery needs no key; bulk access to liquidations,
funding rates, taker flow and arbitrage takes a free member key (see ${SITE_ORIGIN}/auth.md).

## Plans and trial

Free live data needs no account. A free account includes two API keys; verifying the account's email
starts a 14-day trial of the 90-day sentiment map, no card required. Insights ($95/month or $969/year)
adds settled funding history and member tabs; API ($199/month or $2,029.80/year) raises limits to 600
requests a minute and adds bulk history and CSV. Plans: https://member.airrates.net/member/membership
· Sign up: https://member.airrates.net/member/signup?next=%2Fmember%2Fmembership.

## Endpoints

${endpoints}

Full parameter list: ${SITE_ORIGIN}/v1/openapi.json. Human docs: ${SITE_ORIGIN}/docs.

## Using it

- Funding rates are annualised (APR). Spreads and backtests are before fees and slippage; do not present them as a promise of return.
- Check \`/v1/health\` first when freshness matters. A 503 means the data is stale or unavailable; wait for \`Retry-After\`.
- Backtests and prediction stats are rate limited per address. On a 429, wait for \`Retry-After\`.
- Not financial advice. Credit and link ${SITE_ORIGIN} when you reuse the data. Every object response carries \`attribution\` and \`source\` fields for this.

## Predict.fun crypto direction stats

Use \`GET ${PREDICTION_STATS_PATH}?asset=BTC&interval=5m\` or the MCP tool \`get_prediction_stats\`.

- \`prediction.rounds\` covers current, started contracts. Each row carries the market ID, round times, resolution feed, fee rate, reported USD volume and displayed book liquidity. Bid and ask sizes are shares. Quote prices are percentages of a $1 payout before fees.
- A quote midpoint, its distance from 50%, and the bid/ask spread are available when both sides are present, uncrossed, and updated in the current round within the last 60 seconds. Changes and spreads use percentage points.
- \`chance_history_1m\` is Predict.fun's one-minute series, clipped to the live round and the trailing hour. \`chance_change_pp\` is the last minus the first available point in that series. Each market ID has its own history.
- \`airrates.perpetuals\` uses current reported open interest as the weight for current and seven-day settled funding APR. Positive funding means longs pay. The settled funding weight shows how much open interest has seven-day funding data.
- \`airrates.recent_flow\` contains five-minute taker buy minus sell volumes and separately reported liquidations over the last hour of completed buckets. Data can be joined on UTC timestamps. Missing bars and null fields represent gaps or unavailable data. Liquidations cover the feeds AirRates collects.
`;
}

/** SHA-256 of a string as "sha256:<hex>", the digest the skills index asks for. */
async function digest(text: string): Promise<string> {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return `sha256:${[...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, "0")).join("")}`;
}

/** The Agent Skills Discovery index (v0.2.0): one skill, with the digest of exactly the bytes served. */
export async function skillsIndex(): Promise<Record<string, unknown>> {
  return {
    $schema: "https://schemas.agentskills.io/discovery/0.2.0/schema.json",
    skills: [
      {
        name: SKILL_NAME,
        type: "skill-md",
        description: SKILL_DESCRIPTION,
        url: `${SITE_ORIGIN}${SKILL_PATH}`,
        digest: await digest(skillMd()),
      },
    ],
  };
}

/** ARD capability manifest at /.well-known/ai-catalog.json: one entry per way an agent can use the site. */
export function aiCatalog(): Record<string, unknown> {
  const entry = (
    name: string,
    displayName: string,
    type: string,
    url: string,
    queries: string[],
  ) => ({
    identifier: `urn:air:airrates.net:${name}`,
    displayName,
    type,
    url: `${SITE_ORIGIN}${url}`,
    representativeQueries: queries,
  });
  return {
    specVersion: "1.0",
    host: { displayName: "airrates", identifier: "did:web:airrates.net" },
    entries: [
      entry(
        "server:airrates",
        "airrates MCP server",
        "application/mcp-server-card+json",
        "/.well-known/mcp/server-card.json",
        [
          "which perpetual futures have the widest funding rate spread",
          "what is the funding rate for BTC on each exchange",
          "is the airrates data fresh",
        ],
      ),
      entry(
        "agent:airrates",
        "airrates A2A agent",
        "application/json",
        "/.well-known/agent-card.json",
        [
          "what are the best funding rate arbitrage pairs right now",
          "funding rates for ETH across exchanges",
        ],
      ),
      entry(
        "api:catalog",
        "airrates API catalog",
        "application/linkset+json",
        "/.well-known/api-catalog",
        [
          "funding rate API for perpetual futures exchanges",
          "api for cross-exchange funding spreads and liquidations",
        ],
      ),
      entry("api:openapi", "airrates OpenAPI description", "application/json", "/v1/openapi.json", [
        "openapi spec for a funding rate api",
        "how do I query funding rates by exchange",
      ]),
      entry("skill:airrates-api", "airrates API skill", "text/markdown", SKILL_PATH, [
        "how to read funding rates from airrates",
        "use the airrates api",
      ]),
    ],
  };
}

/**
 * RFC 9728 metadata for airrates.net itself. The resource is the public API: it takes no bearer
 * token, so no method is listed and no authorization server is named. The protected resource is the
 * member area, which publishes its own document on its own origin.
 */
export function protectedResource(): Record<string, unknown> {
  return {
    resource: SITE_ORIGIN,
    resource_name: "airrates",
    resource_documentation: `${SITE_ORIGIN}/docs`,
    scopes_supported: [],
    bearer_methods_supported: [],
  };
}
