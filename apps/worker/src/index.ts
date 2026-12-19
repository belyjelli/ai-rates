import postgres from "postgres";
import {
  gatedSurface,
  keyFrom,
  keyPrompt,
  LIMITS,
  type Plan,
  plainRateLimit,
  type Resolution,
} from "./app/agent-access";
import { apiEndpoint, clientName, reportApiCall, rpcOf } from "./app/api-analytics";
import { handleApp, unavailableResponse } from "./app/app";
import { betsSource } from "./app/bets";
import { wwwRedirect } from "./app/canonical-host";
import { crawlerPoint } from "./app/crawler-telemetry";
import { createDataSource, readEtfFlows } from "./app/data";
import { EDGE_CACHE_DEFAULTS, EdgeCache } from "./app/edge-cache";
import { GateDO, gate } from "./app/gate-do";
import { geoCacheBucket, requestGeo } from "./app/geo";
import { hyperliquidSource } from "./app/hyperliquid";
import {
  databaseLookup,
  isLiveRequest,
  isMemberPanelRequest,
  LIVE_MAX_AGE,
  LIVE_PASS_HEADER,
  livePassValid,
  memberCopy,
  sha256Hex,
} from "./app/live-pass";
import {
  DATACENTER_ASNS,
  isCrawler,
  isLiquidationAssetPage,
  isSheddable,
  Pressure,
  retrievalAgent,
  SHED_REFUSAL,
  staleDesktopChrome,
} from "./app/load-shed";
import {
  handleMentions,
  mentionTickerCandidates,
  readMentionAccess,
  readMentions,
} from "./app/mentions";
import { handleMentionIngest, writeMentions } from "./app/mentions-ingest";
import { modelPricesSource } from "./app/model-prices";
import { withOldCopyNotice } from "./app/old-copy";
import { readPaidAccess } from "./app/paid-access";
import { canonicalLiquidationQuery, MENTIONS_DAYS } from "./app/params";
import { PinStoreDO, pinStore } from "./app/pin-store-do";
import { PredictFunDO } from "./app/predict-fun-do";
import { PREDICTION_STATS_PATH } from "./app/prediction-stats";
import { withSecurityHeaders } from "./app/security-headers";
import { handleSentimentMap, readSentimentAccess, readSentimentDaily } from "./app/sentiment-map";
import { handleInsights, readPaidStudy, readPublicStudy } from "./app/settled-insights";
import { sharedDataReads } from "./app/shared-data-cache";
import { withoutReservedParams, withoutTracking } from "./app/tracking-params";
import { visitPoint } from "./app/visits";
import { ProbeDO } from "./probe/probe-do";
import { handleProbe } from "./probe/routes";
import { handleAdmin } from "./referrals/admin";
import { adminCredentials } from "./referrals/auth";
import { forgetReferrals, loadReferrals } from "./referrals/load";
import { ReferralStoreDO, referralStore } from "./referrals/store-do";
import { DEFAULT_LOCALE, languageSwitch, requestLocale } from "./web/i18n";
import { localizeHtml, localizeSwitch, routeLocale } from "./web/locale-path";
import { htmlToMarkdown, markdownAddress, wantsMarkdown } from "./web/markdown";

export { GateDO, PinStoreDO, PredictFunDO, ProbeDO, ReferralStoreDO };

// Module scope, so the renders in flight and the cooldowns are shared by every request this isolate
// serves. That sharing is the point: it is what stops N readers of one cold page becoming N renders.
const edge = new EdgeCache();
// The members' live refresh of the whale table (app/live-pass.ts): copies fresh for 5 s, and a copy
// older than that is rendered again before it is served, so a member never waits a poll for the data.
// Kept the hour, not the page cache's day of last resort: a whale table hours old is no live table.
const liveEdge = new EdgeCache({
  ...EDGE_CACHE_DEFAULTS,
  swrMs: LIVE_MAX_AGE * 1000,
  lastResortMs: EDGE_CACHE_DEFAULTS.maxStaleMs,
});
// Whether this location's database path is too weak to spend on the API and on cloud networks
// (app/load-shed.ts). Per isolate, and shared with the location's other isolates through its cache.
const pressure = new Pressure();
// One asset's liquidation page draws on a shared cold-render budget per location (load-shed.ts
// isLiquidationAssetPage), and on this cache's smaller flight cap: a crawler walking one address
// after another makes every URL a flight, and two at a time per isolate is enough to keep the
// database's page cache useful. The extra flights would only fight each other for the same CPU.
const assetEdge = new EdgeCache({ ...EDGE_CACHE_DEFAULTS, maxFlights: 2 });
// A member tab on the market-wide overview (Top traders) waits on Hyperliquid's 39 MB leaderboard on
// the first request at a location, so the ordinary 8 s no-copy budget would answer the busy page
// instead. Member renders are few and exempt from load shedding and pressure counts (index.ts).
const memberEdge = new EdgeCache({ ...EDGE_CACHE_DEFAULTS, budgetMs: 15_000 });

/**
 * The gate's plan lookup, kept per isolate for a minute. A polling agent then costs one membership
 * query a minute, not one per request; a revoked key stops working within that minute. The cache is
 * keyed by the key's SHA-256, never by the key itself.
 */
const planCache = new Map<string, { plan: Resolution; at: number }>();
const PLAN_TTL_MS = 60_000;
const PLAN_CACHE_MAX = 5_000;

async function readApiPlan(
  connection: string,
  hash: string,
  ctx: { waitUntil(promise: Promise<unknown>): void },
): Promise<Resolution> {
  const db = postgres(connection, { max: 1, fetch_types: false, connect_timeout: 3 });
  try {
    const [row] = await db<{ plan: string | null }[]>`
      SELECT settled_insights.api_access(decode(${hash}, 'hex')) AS plan`;
    return row?.plan === "api" ? "api" : row?.plan === "free" ? "free" : "invalid";
  } finally {
    ctx.waitUntil(db.end({ timeout: 3 }));
  }
}

async function planFor(
  key: string,
  env: Env,
  ctx: { waitUntil(promise: Promise<unknown>): void },
): Promise<Resolution> {
  const hash = await sha256Hex(key);
  const now = Date.now();
  const hit = planCache.get(hash);
  if (hit && now - hit.at < PLAN_TTL_MS) return hit.plan;
  const membership = (env as Env & { MEMBERSHIP_HYPERDRIVE?: Hyperdrive }).MEMBERSHIP_HYPERDRIVE;
  if (!membership) return "unavailable";
  let plan: Resolution;
  try {
    plan = await readApiPlan(membership.connectionString, hash, ctx);
  } catch (error) {
    // The membership function has not been applied yet, or the membership database is down. Cache
    // the answer briefly so a keyed poll loop does not query a broken database on every request,
    // and limit as anonymous rather than letting an unchecked key through.
    console.error(
      `api plan not checked: ${error instanceof Error ? error.message : String(error)}`,
    );
    if (planCache.size >= PLAN_CACHE_MAX) planCache.clear();
    planCache.set(hash, { plan: "unavailable", at: now });
    return "unavailable";
  }
  if (planCache.size >= PLAN_CACHE_MAX) planCache.clear();
  planCache.set(hash, { plan, at: now });
  return plan;
}

export default {
  // Every response leaves through withSecurityHeaders (app/security-headers.ts). Rendered pages carry
  // their CSP already -- it is computed in `render` so the cached copy stores it -- so for them this
  // only adds what is missing; the probe, admin and language-switch responses, the unavailable page,
  // and copies cached before the headers existed get theirs here.
  async fetch(request, env, ctx): Promise<Response> {
    // A call to the API, counted in Google Analytics once it is answered (app/api-analytics.ts). The
    // JSON-RPC body is read from a copy before the handler takes the original.
    const endpoint = env.GA_API_SECRET ? apiEndpoint(new URL(request.url)) : null;
    const rpcBody =
      endpoint !== null && request.method === "POST" && !endpoint.startsWith("/v1/")
        ? request
            .clone()
            .text()
            .catch(() => "")
        : null;
    const began = Date.now();
    let response: Response | undefined;
    try {
      response = await withSecurityHeaders(await handle(request, env, ctx));
    } finally {
      // Separate from visits: include APIs, cache hits, crawlers and failed requests.
      // Telemetry errors must never interfere with the public response.
      try {
        const cacheState = response?.headers.get("x-airrates-cache");
        const degraded =
          cacheState === "stale-slow" || cacheState === "stale-error" || cacheState === "limited";
        env.SERVICE_LOAD?.writeDataPoint({
          indexes: ["public"],
          doubles: [
            Date.now() - began,
            degraded || !response || response.status === 429 || response.status >= 500 ? 1 : 0,
          ],
        });
        const crawlerDataset = (env as Env & { CRAWLER?: AnalyticsEngineDataset }).CRAWLER;
        const point = crawlerPoint(request, response, Date.now() - began);
        if (crawlerDataset && point) crawlerDataset.writeDataPoint(point);
      } catch {}
    }
    if (endpoint !== null && env.GA_API_SECRET) {
      const secret = env.GA_API_SECRET;
      const client = clientName(request.headers.get("user-agent"));
      ctx.waitUntil(
        (async () => {
          const rpc = rpcBody ? rpcOf((await rpcBody).slice(0, 65_536)) : {};
          const planHeader = response?.headers.get("x-airrates-plan");
          const plan: "anonymous" | "free" | "api" =
            planHeader === "api" || planHeader === "free" ? planHeader : "anonymous";
          const call = { endpoint, method: request.method, client, plan, ...rpc };
          await reportApiCall({ secret, call, status: response.status, fetch });
        })(),
      );
    }
    return response;
  },
} satisfies ExportedHandler<Env>;

async function handle(
  rawIncoming: Request<unknown, IncomingRequestCfProperties>,
  env: Env,
  ctx: ExecutionContext,
): Promise<Response> {
  // Internal cache-key parameters are never accepted from a client (app/tracking-params.ts). A URL
  // carrying one is the key a paid, live or member copy would be stored under; strip it before
  // routing, entitlement checks and cache lookup. Built from the original so `cf` comes along.
  const cleanUrl = withoutReservedParams(new URL(rawIncoming.url));
  const incoming = (
    cleanUrl ? new Request(cleanUrl.toString(), rawIncoming) : rawIncoming
  ) as Request<unknown, IncomingRequestCfProperties>;

  // One host: www is sent to the bare address before anything is read or counted (app/canonical-host.ts).
  const www = wwwRedirect(incoming);
  if (www) return www;

  // `/ru/liquidations` is /liquidations in Russian (web/locale-path.ts): the prefix is taken off here,
  // so everything below reads the bare page, and put back on its links on the way out. /en/... and
  // untranslated pages under a prefix are sent to the bare address.
  const localeRoute = routeLocale(incoming);
  if (localeRoute?.kind === "redirect") return localeRoute.response;
  const unprefixed = (
    localeRoute?.kind === "localized" ? localeRoute.request : incoming
  ) as Request<unknown, IncomingRequestCfProperties>;
  const pathLocale = localeRoute?.kind === "localized" ? localeRoute.locale : null;

  // `/liquidations.md` is /liquidations as Markdown (web/markdown.ts): from here on it is that page,
  // asked for with `Accept: text/markdown`, so it shares its cache copy and is converted on the way out.
  const request = (markdownAddress(unprefixed) ?? unprefixed) as Request<
    unknown,
    IncomingRequestCfProperties
  >;

  // Direct mention ingestion (app/mentions-ingest.ts): a trusted agent posts sanitized rows straight
  // into `mentions`, replacing the collector's old Google Sheet download. Authenticated by a Worker
  // secret and written through the dedicated write role, before the read-only site routes.
  const mentionIngest = await handleMentionIngest(request, {
    token: env.MENTIONS_INGEST_TOKEN,
    now: Date.now,
    clientKey: request.headers.get("cf-connecting-ip") ?? "unknown",
    limit: async (key) => (await env.MENTIONS_INGEST_LIMITER.limit({ key })).success,
    write: (posts) =>
      writeMentions(env.MENTIONS_HYPERDRIVE.connectionString, posts, (promise) =>
        ctx.waitUntil(promise),
      ),
    log: console.error,
  });
  if (mentionIngest) return mentionIngest;

  // The mentions of a charted asset (app/mentions.ts): a signed-in member's own request, answered
  // here ahead of the edge cache and never stored. The spot ETF flows are open to every member; the
  // accounts' posts are read only for a pass with an active paid grant, which is answered where the
  // grants are, the membership database, as the insights page's is.
  const membership = (env as Env & { MEMBERSHIP_HYPERDRIVE?: Hyperdrive }).MEMBERSHIP_HYPERDRIVE;
  const memberConnection = (membership ?? env.HYPERDRIVE).connectionString;
  const insights = await handleInsights(request, {
    locale: pathLocale ?? requestLocale(request),
    read: (hash, api) => readPaidStudy(memberConnection, hash, api, ctx),
    limit: async () =>
      (
        await env.BACKTEST_LIMITER.limit({
          key: `insights:${request.headers.get("cf-connecting-ip") ?? "unknown"}`,
        })
      ).success,
  });
  if (insights) return localizeHtml(insights, pathLocale);

  const mentions = await handleMentions(request, {
    locale: pathLocale ?? requestLocale(request),
    allowed: (hash) => readMentionAccess(memberConnection, hash, ctx),
    signedIn: (pass) =>
      livePassValid(
        pass,
        databaseLookup(memberConnection, (promise) => ctx.waitUntil(promise), !!membership),
        Date.now,
        !membership,
      ),
    limit: async () =>
      (
        await env.BACKTEST_LIMITER.limit({
          key: `mentions:${request.headers.get("cf-connecting-ip") ?? "unknown"}`,
        })
      ).success,
    events: (asset) =>
      readMentions(
        env.HYPERDRIVE.connectionString,
        MENTIONS_DAYS * 24,
        ctx,
        mentionTickerCandidates(asset),
      ),
    etf: (asset) => readEtfFlows(env.HYPERDRIVE.connectionString, asset, ctx),
    now: Date.now,
  });
  if (mentions) return mentions;

  // The private 90-day sentiment map (app/sentiment-map.ts): only a member with an active trial or
  // paid plan. It is answered ahead of the edge cache and never stored.
  const sentimentMap = await handleSentimentMap(request, {
    signedIn: (pass) =>
      livePassValid(
        pass,
        databaseLookup(memberConnection, (promise) => ctx.waitUntil(promise), !!membership),
        Date.now,
        !membership,
      ),
    access: (hash) =>
      readSentimentAccess(memberConnection, hash, (promise) => ctx.waitUntil(promise)),
    daily: () =>
      readSentimentDaily(env.HYPERDRIVE.connectionString, 90 * 24, (promise) =>
        ctx.waitUntil(promise),
      ),
    now: Date.now,
  });
  if (sentimentMap) return sentimentMap;

  const probe = await handleProbe(request, env);
  if (probe) return probe;

  // Before the page cache and the visit count: the admin form is private, never cached, never counted.
  const admin = await handleAdmin(request, {
    store: referralStore(env),
    credentials: adminCredentials(env.ADMIN_USER, env.ADMIN_PASSWORD),
    // The same per-location limiter the backtest uses, under its own key: a password on a public
    // URL needs guessing to be slow, and 20 attempts a minute per colo is not a guessing rate.
    rateLimit: async (key: string) => (await env.BACKTEST_LIMITER.limit({ key })).success,
    clientKey: request.headers.get("cf-connecting-ip") ?? "anonymous",
    onSaved: forgetReferrals,
  });
  if (admin) return admin;

  // The footer's language switch sets a cookie and goes back: never cached, and not a page view.
  const switched = languageSwitch(request);
  if (switched) return localizeSwitch(switched, request);

  // Count a navigation at the address the reader opened, prefix included. Record its outcome after
  // the edge cache answers so human traffic can be separated into fast hits and failed/slow misses.
  const visitRequest = pathLocale ? incoming : request;
  const visitStartedAt = Date.now();
  const recordVisit = (status: number, cache: string) => {
    const visit = visitPoint(
      visitRequest,
      request.cf?.country,
      {
        status,
        cache,
        colo: request.cf?.colo ?? "",
        durationMs: Date.now() - visitStartedAt,
      },
      request.cf?.asn,
    );
    if (visit) env.ANAL.writeDataPoint(visit);
  };

  // Entered at /admin/referrals and kept in ReferralStoreDO. Affiliate IDs are configuration, never
  // code; with none saved, no page renders a referral CTA.
  const referrals = await loadReferrals(referralStore(env), Date.now(), console.error);

  // Keyed by the visitor's CTA bucket as well as the URL once referral links exist, or a page
  // rendered with a CTA for one country would be served from cache to a visitor where it is barred.
  // While none is configured the bucket is constant and the key stays the bare URL.
  //
  // Keyed by language for the same reason: a page rendered in Chinese must never reach a reader who
  // chose English. English keeps the bare URL, so its existing copies stay valid across this change.
  const cache = caches.default;
  const bucket = geoCacheBucket(requestGeo(request), Object.keys(referrals).length > 0);
  // A language in the address wins over the cookie and the browser's languages.
  const locale = pathLocale ?? requestLocale(request);

  // A member's live refresh: a pass that is not current is told so, never served the ordinary copy,
  // so the page asks the member site for a new one. Kept in copies of its own (`__live`), never the
  // ones every reader gets.
  // A member tab asked for with a pass (app/live-pass.ts MEMBER_PANELS): the same check, and on a
  // good pass the tab's member copy, kept apart from the locked one everybody else is served.
  const live = isLiveRequest(request);
  const member = isMemberPanelRequest(request);
  if (live || member) {
    const membership = (env as Env & { MEMBERSHIP_HYPERDRIVE?: Hyperdrive }).MEMBERSHIP_HYPERDRIVE;
    const valid = await livePassValid(
      request.headers.get(LIVE_PASS_HEADER),
      databaseLookup(
        (membership ?? env.HYPERDRIVE).connectionString,
        (promise) => ctx.waitUntil(promise),
        !!membership,
      ),
      Date.now,
      !membership,
    ).catch((error) => {
      console.error(
        `live pass not checked: ${error instanceof Error ? error.message : String(error)}`,
      );
      return null;
    });
    if (valid !== true) {
      // 401: ask for a new pass; 503: the check itself failed, keep the pass and the ordinary refresh.
      const rejected = new Response(null, {
        status: valid === false ? 401 : 503,
        headers: { "cache-control": "no-store" },
      });
      recordVisit(rejected.status, "bypass");
      return rejected;
    }
    if (member) {
      // The member tabs (and the DeFi yields inside them) are Insights-plan ($95/month) features:
      // a free account or an active trial has a valid member pass but no paid grant. Fail closed
      // with 402 so MEMBER_TAB_SCRIPT leaves the locked copy and upsell in place.
      const pass = request.headers.get(LIVE_PASS_HEADER) ?? "";
      const paid = await readPaidAccess(
        (membership ?? env.HYPERDRIVE).connectionString,
        await sha256Hex(pass),
        { waitUntil: (promise) => ctx.waitUntil(promise) },
      );
      if (!paid) {
        const locked = new Response(JSON.stringify({ error: "insights_required" }), {
          status: 402,
          headers: { "content-type": "application/json", "cache-control": "no-store" },
        });
        recordVisit(locked.status, "bypass");
        return locked;
      }
    }
  }

  // The agent gate (app/agent-access.ts): the surfaces the crawler flood actually uses answer a
  // structured prompt instead of a bare 429 or a generic busy page. A valid paid key never enters
  // the shed path; a free key gets twice the anonymous allowance; an unknown key is told so.
  const surface = gatedSurface(new URL(request.url).pathname);
  let agentPlan: Plan = "anonymous";
  let agentPriority = false;
  if (
    surface &&
    !live &&
    !member &&
    (request.method === "GET" || request.method === "HEAD") &&
    !(surface === "page" && retrievalAgent(request, request.cf?.asn) !== null)
  ) {
    const key = keyFrom(request);
    let hash: string | null = null;
    let resolution: Resolution = "anonymous";
    if (key) {
      hash = await sha256Hex(key);
      resolution = await planFor(key, env, ctx);
    }
    if (resolution === "invalid") {
      const prompt = keyPrompt(surface, "invalid", new URL(request.url).pathname);
      recordVisit(prompt.status, "limited");
      return prompt;
    }
    // "unavailable" is the membership database declining to answer: limit as anonymous rather than
    // letting an unchecked key bypass the gate, but do not sell a key we could not verify.
    const effective: Plan = resolution === "unavailable" ? "anonymous" : resolution;
    agentPlan = effective;
    agentPriority = effective === "api";
    // The membership lookup is unavailable and a key was presented to the API: a paying agent must
    // not be throttled before its key can be checked. Pages still fall back to the anonymous gate,
    // which is where the flood is.
    if (!(resolution === "unavailable" && surface === "api" && key !== null)) {
      const limit = LIMITS[effective];
      const scope =
        effective === "anonymous"
          ? `ip:${request.headers.get("cf-connecting-ip") ?? "anonymous"}`
          : `key:${hash}`;
      const allowed = await gate(env)
        .check(scope, limit.requests, limit.windowSeconds * 1000)
        .catch(() => true);
      if (!allowed) {
        const prompt =
          resolution === "unavailable"
            ? plainRateLimit(surface)
            : keyPrompt(surface, resolution, new URL(request.url).pathname);
        recordVisit(prompt.status, "limited");
        return prompt;
      }
    }
  }

  // A campaign tag or a click id names no page (app/tracking-params.ts): the copy without it is served.
  // Liquidation pages also fold parameter order, defaults and unknown keys onto the one canonical
  // query (`canonicalLiquidationQuery`): the crawler floods distinct spellings of the same view.
  const requestUrl = new URL(request.url);
  const paidCardRead =
    requestUrl.pathname.replace(/\/+$/, "") === "/v1/settled-card" &&
    (requestUrl.searchParams.has("format") ||
      requestUrl.searchParams.has("from") ||
      requestUrl.searchParams.has("to"));
  const liquidationPath =
    requestUrl.pathname === "/liquidations" || requestUrl.pathname.startsWith("/liquidations/");
  let plain: URL | null = null;
  if (liquidationPath) {
    const canonical = canonicalLiquidationQuery(requestUrl.searchParams);
    const canonicalSearch = canonical ? `?${canonical}` : "";
    if (canonicalSearch !== requestUrl.search) {
      plain = new URL(requestUrl);
      plain.search = canonicalSearch;
    }
  } else {
    plain = withoutTracking(requestUrl);
  }
  let cacheKey: Request = plain ? new Request(plain.toString(), request) : request;
  if (
    bucket !== "any" ||
    locale !== DEFAULT_LOCALE ||
    live ||
    member ||
    paidCardRead ||
    pathLocale !== null
  ) {
    const keyed = new URL(cacheKey.url);
    if (bucket !== "any") keyed.searchParams.set("__cta", bucket);
    if (locale !== DEFAULT_LOCALE) keyed.searchParams.set("__lang", locale);
    // A prefixed page carries its own canonical and prefixed links; keep it apart from the copy for
    // the same language chosen by cookie/Accept-Language.
    if (pathLocale !== null) keyed.searchParams.set("__prefix", pathLocale);
    if (live) keyed.searchParams.set("__live", "1");
    if (member) keyed.searchParams.set("__member", "1");
    // Version the plan-gated read's cache key so copies stored before this release are not matched;
    // its responses are now also no-store, so nothing new is stored.
    if (paidCardRead) keyed.searchParams.set("__paid", "2");
    cacheKey = new Request(keyed.toString(), request);
  }
  // What the page needs from the database is rendered at most once per URL at a time, served stale
  // while it refreshes, and replaced by the last good copy if it fails (app/edge-cache.ts).
  // `refuseDatabase` is the render for a caller being shed: every query fails at once, before a
  // connection is asked for, so the routes that read nothing still answer and the rest say busy.
  const render = async (refuseDatabase = false): Promise<Response> => {
    // One connection per render, opened only if a route needs data; Hyperdrive pools the real ones.
    let sql: postgres.Sql | null = null;
    let membershipSql: postgres.Sql | null = null;
    const getSql = () => {
      if (refuseDatabase) throw new Error(SHED_REFUSAL);
      sql ??= postgres(env.HYPERDRIVE.connectionString, {
        // ONE connection per render. A page runs three to five queries at once, and with `max: 5`
        // each took a pooled connection of its own. The Hyperdrive config allows only
        // `origin_connection_limit` of them -- 5 when this was written, the minimum; the plan allows
        // about 20 -- so one page load could take the whole pool, and the next waited 15 s for a
        // connection and answered "data center busy". Measured 2026-10-04 with five concurrent
        // requests and no slow query in sight. Over one connection the queries are pipelined and
        // run back to back (each is tens of milliseconds now), a failing one still leaves the
        // others alone (the homepage's fail-soft sections rely on that), and a render costs one
        // slot of the pool instead of five.
        max: 1,
        // Under Hyperdrive's own 15 s: a pool that cannot hand out a connection fails here.
        connect_timeout: 10,
        fetch_types: false,
        prepare: true,
      });
      return sql;
    };
    const getMembershipSql = () => {
      if (refuseDatabase) throw new Error(SHED_REFUSAL);
      const binding = (env as Env & { MEMBERSHIP_HYPERDRIVE?: Hyperdrive }).MEMBERSHIP_HYPERDRIVE;
      if (!binding) return getSql();
      membershipSql ??= postgres(binding.connectionString, {
        max: 1,
        connect_timeout: 10,
        fetch_types: false,
        prepare: true,
      });
      return membershipSql;
    };
    const data = sharedDataReads(createDataSource(getSql, getMembershipSql), caches.default);
    try {
      const predict = env.PREDICT_FUN_API_KEY ? env.PREDICT_FUN.getByName("mainnet") : undefined;
      // The policy is hashed from this render's own inline scripts and cached with it. The
      // localization rewrites (hreflang is already in the layout; only a language prefix's canonical
      // and links change) happen here too, once per stored copy rather than on every response.
      const rendered = localizeHtml(
        await withSecurityHeaders(
          await handleApp(request, {
            data,
            publicStudy: () => readPublicStudy(getMembershipSql()),
            agentPlan,
            now: Date.now,
            // A shed render's refusals are the plan working, one per shed request: in a scraper's
            // burst they would bury the lines worth reading.
            log: (line: string) => {
              if (!line.includes(SHED_REFUSAL)) console.error(line);
            },
            // Per-colo, so a blunt filter against one client hammering one location. Backtests read
            // the collector's daily rollup, so nothing behind it is expensive enough to need more.
            rateLimit: async (key: string) => (await env.BACKTEST_LIMITER.limit({ key })).success,
            referrals,
            locale,
            member,
            predict,
            // Only the homepage's prediction-market section asks it anything (app/bets.ts).
            bets: betsSource({
              autoPins: pinStore(env),
              predictFun: predict ? () => predict.marketLeader() : undefined,
              fetch: (input, init) => fetch(input, init),
              cache: caches.default,
              waitUntil: (promise) => ctx.waitUntil(promise),
              now: Date.now,
              log: console.error,
            }),
            // Only the homepage's model token price chart asks it anything (app/model-prices.ts).
            modelPrices: modelPricesSource({
              fetch: (input, init) => fetch(input, init),
              cache: caches.default,
              waitUntil: (promise) => ctx.waitUntil(promise),
              now: Date.now,
              log: console.error,
            }),
            // Only a member's Top traders tab asks it anything (app/hyperliquid.ts).
            hyperliquid: member
              ? hyperliquidSource({
                  fetch: (input, init) => fetch(input, init),
                  cache: caches.default,
                  waitUntil: (promise) => ctx.waitUntil(promise),
                  now: Date.now,
                  log: console.error,
                })
              : undefined,
          }),
        ),
        pathLocale,
      );
      // Member tabs are private content: never let the shared edge cache store them. The browser
      // still gets `memberCopy`'s private, short cache below.
      if (member && rendered.status === 200) {
        const privateCopy = new Response(rendered.body, rendered);
        privateCopy.headers.set("cache-control", "private, no-store");
        return privateCopy;
      }
      return rendered;
    } finally {
      const open = sql as postgres.Sql | null;
      // A render that outlived its readers can leave a query running: give it five seconds to
      // finish and then cut the connections, rather than wait on it for as long as it takes.
      if (open) ctx.waitUntil(open.end({ timeout: 5 }));
      const openMembership = membershipSql as postgres.Sql | null;
      if (openMembership) ctx.waitUntil(openMembership.end({ timeout: 5 }));
    }
  };

  // Whether this location's database path is known to be weak right now (app/load-shed.ts). Read at
  // most every few seconds per isolate; the cache then serves its copy of last resort sooner.
  const hurry = await pressure.underPressure(cache);
  const asn = request.cf?.asn;
  // Limit likely scraper cold renders even before pressure builds. During pressure, cap other cold
  // renders too. Cache hits and stale-while-revalidate copies remain free; each citation crawler gets
  // its own cold-render budget so a Bing or Google burst cannot starve OpenAI or Perplexity.
  //
  // ONE ASSET'S LIQUIDATION PAGE IS THE COSTLIEST RENDER (app/load-shed.ts isLiquidationAssetPage):
  // a crawler walking them sends one request per address, so the per-address keys below never fill,
  // and it draws on one shared budget per location instead. Its own copy still answers while the
  // budget is spent; only an address the cache has never seen is turned away.
  const liquidationAsset = isLiquidationAssetPage(requestUrl.pathname);
  const limitRender = async (): Promise<Response | null> => {
    // A paid key has already been checked and is the traffic the plan exists to protect.
    if (agentPriority) return null;
    const crawler = retrievalAgent(request, asn);
    const automation =
      crawler === null &&
      (isCrawler(request) ||
        staleDesktopChrome(request.headers.get("user-agent") ?? "", Date.now()) ||
        (asn !== undefined && DATACENTER_ASNS.has(asn)));
    if (!(request.method === "GET" || request.method === "HEAD")) return null;
    if (!automation && crawler === null && !hurry && !liquidationAsset) return null;
    const ip = request.headers.get("cf-connecting-ip") ?? "anonymous";
    const key =
      crawler !== null
        ? `crawler:${crawler}:${asn !== undefined ? `asn:${asn}` : `ip:${ip}`}`
        : liquidationAsset
          ? "liquidations:cold"
          : automation
            ? asn !== undefined && DATACENTER_ASNS.has(asn)
              ? `automation:asn:${asn}`
              : `automation:ip:${ip}`
            : `pressure:ip:${ip}`;
    let limited = false;
    try {
      // A verified citation crawler keeps its own budget even on an asset page: search is where the
      // readers come from, and its key is per crawler rather than the shared liquidation one.
      const limiter =
        liquidationAsset && crawler === null
          ? env.LIQUIDATION_COLD_LIMITER
          : env.COLD_RENDER_LIMITER;
      limited = !(await limiter.limit({ key })).success;
    } catch {
      // Do not make an ordinary reader's page fail because the limiter itself is unavailable.
      // Suspected automation and citation crawlers stay off cold renders when allowance
      // cannot be verified; cached copies remain available without consulting this path.
      if (!automation && crawler === null) return null;
      limited = true;
      console.error("cold-render rate limiter unavailable; refusing crawler cold render");
    }
    if (limited) {
      // A reader turned away from an asset page the cache never held gets the busy page, not a bare
      // 429: the pages either side still work, and it is the plan's face, not an error page.
      if (liquidationAsset && !automation && crawler === null) {
        return unavailableResponse(new URL(request.url).pathname, Date.now(), locale);
      }
      return new Response("Traffic temporarily limited. Retry shortly.", {
        status: 429,
        headers: {
          "cache-control": "no-store",
          "retry-after": "60",
          "x-airrates-cache": "limited",
          ...(automation ? { "x-robots-tag": "noindex" } : {}),
        },
      });
    }
    return null;
  };
  const serving = {
    cache,
    key: cacheKey,
    hurry,
    request,
    waitUntil: (promise: Promise<unknown>) => ctx.waitUntil(promise),
    limitRender,
    render: () => render().then((response) => (live ? liveCopy(response) : response)),
    unavailable: () => unavailableResponse(new URL(request.url).pathname, Date.now(), locale),
    log: console.error,
    observe: (outcome: { ms: number; ok: boolean }) => {
      // A member tab's render can wait on Hyperliquid (the Top traders tab), which says nothing
      // about the database path the shedding protects. The same applies to Predict.fun reads.
      if (member || new URL(request.url).pathname.replace(/\/+$/, "") === PREDICTION_STATS_PATH)
        return;
      const pressed = pressure.observe(outcome, cache);
      if (!pressed) return;
      ctx.waitUntil(pressed.share);
      if (pressed.tipped) {
        console.error(
          `load shedding on: ${outcome.ok ? `a ${outcome.ms} ms render` : "a failed render"} after another; the API and cloud networks get the cache for a minute`,
        );
      }
    },
  };
  // The API and the machines are cut first when the database path is weak; readers of the pages
  // keep it (app/load-shed.ts).
  const shed = hurry && isSheddable(request, asn) && !agentPriority;
  const pageEdge = live ? liveEdge : liquidationAsset ? assetEdge : member ? memberEdge : edge;
  const served = shed
    ? await edge.serveShed({ ...serving, render: () => render(true) })
    : await pageEdge.serve(serving);
  // An old copy says so at the top of the page (app/old-copy.ts).
  const response = withOldCopyNotice(served, Date.now(), locale);
  // The stored copy was already localized in `render` (web/locale-path.ts).
  const output = varyByLanguage(
    await asMarkdown(request, member ? memberCopy(response) : response),
  );
  // The wrapper's Measurement Protocol event reads this; it is not stored with the page.
  try {
    output.headers.set("x-airrates-plan", agentPlan);
  } catch {
    // A cached response's headers can be immutable; the event then counts it as anonymous.
  }
  recordVisit(output.status, output.headers.get("x-airrates-cache") ?? "unknown");
  return output;
}

/** A member's live copy: fresh for LIVE_MAX_AGE rather than a page's 30 s (app/live-pass.ts). */
function liveCopy(response: Response): Response {
  if (response.status !== 200) return response;
  const out = new Response(response.body, response);
  out.headers.set("cache-control", `public, max-age=${LIVE_MAX_AGE}`);
  return out;
}

/**
 * Tells the BROWSER that a page depends on the language cookie and Accept-Language. A page may sit in
 * the browser's cache for its max-age; without this, switching language and landing back on the same
 * address could show the copy from before the switch. Added here, after the edge cache, so the copies
 * that cache stores never carry it -- that cache is keyed by language explicitly (above). Pages only:
 * the JSON API reads the same in every language.
 */
function varyByLanguage(response: Response): Response {
  const type = response.headers.get("content-type") ?? "";
  if (!type.startsWith("text/html") && !type.startsWith("text/markdown")) return response;
  const out = new Response(response.body, response);
  out.headers.append("vary", "Cookie, Accept-Language, Accept");
  return out;
}

/**
 * The page as Markdown for a caller that asked for it (`Accept: text/markdown`). Done after the edge
 * cache, so the cache keeps one HTML copy per URL and the conversion is cheap string work on it.
 * Anything that is not a 200 page with a <main> goes out unchanged.
 */
async function asMarkdown(request: Request, response: Response): Promise<Response> {
  if (
    request.method !== "GET" ||
    response.status !== 200 ||
    !wantsMarkdown(request.headers.get("accept")) ||
    !response.headers.get("content-type")?.startsWith("text/html")
  ) {
    return response;
  }
  const markdown = htmlToMarkdown(await response.clone().text(), request.url);
  if (markdown === null) return response;
  const out = new Response(markdown, response);
  out.headers.set("content-type", "text/markdown; charset=utf-8");
  out.headers.delete("content-length");
  out.headers.set("x-markdown-tokens", String(Math.ceil(markdown.length / 4)));
  return out;
}
