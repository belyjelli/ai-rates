/**
 * Load shedding: when the road to the database is weak, the database is kept for the people reading
 * the pages, and everything else is answered from the page cache or turned away.
 *
 * WHY. On 2026-10-11 the site served "data center busy" twice, 08:00-09:25 and the night before
 * 23:00-01:00 UTC, with the database idle. The path to it had slowed after two crashes of the
 * collector's box -- Hyperdrive measured 1.4 to 6.5 s a query and up to 3.4 s to open a connection,
 * where 25 ms and 0 are normal -- and at that speed its 20 connections were all held at once and
 * every render waited 10 s for one. Three quarters of what held them was one scraper on Alibaba Cloud
 * in Singapore, walking the liquidation pages in a burst at the top of every hour. Readers lost the
 * site to a bot. The owner's order (2026-10-11): when the network is weak, cut the API and the
 * machines first; the pages that show the data are what must keep working.
 *
 * WHAT IS SHED, only while this location is degraded (`Pressure` below):
 *   - the API (`/v1/*`), the MCP and A2A endpoints, and pages asked for as Markdown: callers are
 *     programs, which retry;
 *   - any request from a cloud provider's network (DATACENTER_ASNS): where scrapers run, and where a
 *     person browsing almost never is -- except a search engine's own crawler (`isSearchCrawler`);
 *   - a desktop Chrome months out of date (`staleDesktopChrome`): a scraper on rented home
 *     connections, which the network rule cannot see.
 * They get the page cache's copy if it has one, however stale (up to its keep-for hour), or the
 * render with the database refused, which answers 503 with a Retry-After without touching it. Routes
 * that read nothing still answer. Nothing a shed request renders is stored.
 *
 * WHAT IS NOT: everyone else's pages, which render as always, with the cache's own fallbacks
 * (app/edge-cache.ts). Shedding frees the database for them; it does not ration them.
 */

import { wantsMarkdown } from "../web/markdown";
import { A2A_PATH } from "./a2a";
import type { CacheLike } from "./edge-cache";
import { MCP_PATH } from "./mcp";

/**
 * Cloud and hosting networks, by autonomous system number. A request from one is a program until
 * proven otherwise; under pressure it is answered from the cache. Cloudflare's own (13335) is left
 * out on purpose: WARP puts real readers there.
 */
export const DATACENTER_ASNS: ReadonlySet<number> = new Set([
  45102, // Alibaba Cloud, international: the 2026-10 scraper (47.79.x.x, Singapore)
  37963, // Alibaba Cloud, China
  132203, // Tencent Cloud
  45090, // Tencent Cloud
  136907, // Huawei Cloud
  16509, // Amazon AWS
  14618, // Amazon AWS
  396982, // Google Cloud
  15169, // Google
  8075, // Microsoft Azure
  14061, // DigitalOcean
  24940, // Hetzner
  16276, // OVH
  63949, // Akamai Linode
  20473, // Vultr
  31898, // Oracle Cloud
  51167, // Contabo
  12876, // Scaleway
]);

/**
 * Search engines' crawlers, known by their user agent AND the network it arrives from: the agent
 * alone is a header anyone can send, and the network alone is also every script its customers run.
 * Both at once is Googlebot from Google, or Bingbot from Microsoft.
 *
 * WHY (2026-11-14). Google's network is in DATACENTER_ASNS, so while a location was under pressure
 * Googlebot was shed with the scrapers, and got the busy 503 for every page the cache did not hold:
 * 9,544 of about 22,000 of its fetches in one day, 1,500 an hour for six hours. A search engine that
 * keeps meeting 503s crawls less and drops pages, and search is where the site's readers come from.
 *
 * WHY the assistants (2026-11-20). ChatGPT is now among the places new readers come from, and an
 * assistant cites a page only if its search crawler could index it or its fetcher could open it
 * while someone asked. Both arrive from cloud networks, so under pressure they met the busy 503 with
 * the scrapers. Each network below is the one every prefix of the owner's published list sits in,
 * checked 2026-11-20: openai.com/searchbot.json and chatgpt-user.json all in AS8075 (Microsoft
 * Azure), perplexity.ai/perplexitybot.json and perplexity-user.json all in AS14618 (Amazon). Their
 * training crawlers (GPTBot and the like) are not here: robots.txt turns those away. Anthropic's
 * Claude-User and Claude-SearchBot are handled by `retrievalAgent` below from their user agent:
 * Anthropic publishes no ranges for them ("service provider public IPs"), so there is no network to
 * pair the name with. They still pass the cold-render budget and never bypass the API gate.
 */
const SEARCH_CRAWLERS: readonly { asn: number; agent: RegExp }[] = [
  { asn: 15169, agent: /\b(?:Googlebot|Google-InspectionTool|GoogleOther|Storebot-Google)\b/ },
  { asn: 8075, agent: /\bbingbot\b/i },
  { asn: 8075, agent: /\b(?:OAI-SearchBot|ChatGPT-User)\b/ },
  { asn: 14618, agent: /\b(?:PerplexityBot|Perplexity-User)\b/ },
];

/** Whether the request is a search engine's crawler from that engine's own network. */
export function isSearchCrawler(request: Request, asn: number | undefined): boolean {
  if (asn === undefined) return false;
  const agent = request.headers.get("user-agent") ?? "";
  return SEARCH_CRAWLERS.some((crawler) => crawler.asn === asn && crawler.agent.test(agent));
}

/** A stable key for one AI/search citation crawler, or null when the caller is not one. */
export function retrievalAgent(request: Request, asn: number | undefined): string | null {
  const agent = request.headers.get("user-agent") ?? "";
  const name = /\b(Claude-SearchBot)\b/.test(agent)
    ? "claude-searchbot"
    : /\b(Claude-User)\b/.test(agent)
      ? "claude-user"
      : /\b(OAI-SearchBot)\b/.test(agent)
        ? "oai-searchbot"
        : /\b(ChatGPT-User)\b/.test(agent)
          ? "chatgpt-user"
          : /\b(Perplexity-User)\b/.test(agent)
            ? "perplexity-user"
            : /\b(PerplexityBot)\b/.test(agent)
              ? "perplexitybot"
              : /\b(Google-InspectionTool)\b/.test(agent)
                ? "google-inspection"
                : /\b(GoogleOther)\b/.test(agent)
                  ? "google-other"
                  : /\b(Storebot-Google)\b/.test(agent)
                    ? "storebot-google"
                    : /\bGooglebot\b/.test(agent)
                      ? "googlebot"
                      : /\bbingbot\b/i.test(agent)
                        ? "bingbot"
                        : null;
  if (name === null) return null;
  // Google, Bing, OpenAI and Perplexity publish their ranges, so require the matching network.
  if (isSearchCrawler(request, asn)) return name;
  // Anthropic does not publish ranges for these two answer-time agents; their user agent is the only
  // signal available. Page reads stay behind the cold-render budget, so this cannot become a free
  // render loop.
  return name === "claude-searchbot" || name === "claude-user" ? name : null;
}

/** A crawler or automated page fetcher, including ones that do not publish stable IP ranges. */
export function isCrawler(request: Request): boolean {
  return /\b(?:bot|crawler|spider|slurp|scraper|fetcher)\b/i.test(
    request.headers.get("user-agent") ?? "",
  );
}

/**
 * Chrome's version on a given day, estimated from one known release and Chrome's pace: a new major
 * every four weeks, about thirty days apart once the skipped holiday weeks are counted. It runs a
 * version or two behind the real one, which only makes `staleDesktopChrome` more lenient.
 */
const CHROME_KNOWN = { major: 140, at: Date.UTC(2025, 8, 2) }; // Chrome 140 stable, 2025-09-02
const CHROME_PACE_MS = 30 * 24 * 3600 * 1000;
/** How many majors behind a desktop Chrome must be to count as a script: about eight months. */
const STALE_MAJORS = 8;

/**
 * Whether the agent claims a desktop Chrome months older than any that still updates itself.
 *
 * WHY (2026-11-20). From 16:00 to 18:15 UTC a scraper walked /liquidations/<asset> at six times the
 * site's usual traffic -- up to 64,000 requests in fifteen minutes -- and took every page down: each
 * asset page is one the cache does not hold, so each request went to the database. It came from home
 * connections in many countries (rented residential proxies, so DATACENTER_ASNS never saw it) and
 * named itself "Macintosh; Intel Mac OS X 10_15_7 ... Chrome/123" up to Chrome/146: eight months to
 * over two years old on that day. Desktop Chrome updates itself, so a reader that far behind is
 * rare; a scraper's list of agents is not. Phones are left out: Samsung Internet and in-app
 * browsers carry an older Chrome on purpose.
 */
export function staleDesktopChrome(agent: string, now: number): boolean {
  if (!/\b(?:Macintosh|Windows NT|X11)\b/.test(agent) || /\bMobile\b/.test(agent)) return false;
  const version = /\bChrome\/(\d+)\./.exec(agent);
  if (!version) return false;
  const current = CHROME_KNOWN.major + Math.floor((now - CHROME_KNOWN.at) / CHROME_PACE_MS);
  return Number(version[1]) <= current - STALE_MAJORS;
}

/** Whether a request is one to answer from the cache while the database is under pressure. */
export function isSheddable(
  request: Request,
  asn: number | undefined,
  now: number = Date.now(),
): boolean {
  const path = new URL(request.url).pathname;
  if (path === "/v1" || path.startsWith("/v1/") || path === MCP_PATH || path === A2A_PATH) {
    return true;
  }
  const crawler = retrievalAgent(request, asn);
  // Known citation crawlers keep HTML and Markdown pages under pressure; the cold-render budget
  // still limits what they can make the database render. Everything else follows the old rules.
  if (wantsMarkdown(request.headers.get("accept")) && crawler === null) return true;
  if (asn !== undefined && DATACENTER_ASNS.has(asn) && crawler === null) return true;
  return staleDesktopChrome(request.headers.get("user-agent") ?? "", now);
}

/**
 * One asset's liquidation page: `/liquidations/BTC`, `/liquidations/equity/BB`. The index `/liquidations`
 * is not one, nor is the market-wide `/liquidations/overview` page (including its `?panel=` tabs),
 * and neither is a trailing slash on them.
 *
 * WHY (2026-12-17). A crawler on rented residential proxies walked these pages with 1,668 distinct
 * addresses in 40 seconds -- one request each, 1,312 distinct URLs, 42 a second. Every URL was one the
 * cache had never seen, so every request was a full render, and a render of one asset's page is the
 * most expensive read the site makes: the whole market's liquidation map over the window, about 350 MB
 * of buffers. The per-address budgets below cannot see it (one request per address), and the pressure
 * detector cannot either (a render contends to 1.5 s, under its 8 s threshold, while the database runs
 * at 1,400% CPU). These pages therefore draw on one shared budget per Cloudflare location.
 */
export function isLiquidationAssetPage(pathname: string): boolean {
  const path = pathname.replace(/\/+$/, "");
  return (
    path.startsWith("/liquidations/") &&
    path.length > "/liquidations/".length &&
    path !== "/liquidations/overview"
  );
}

/** The error a shed render's database refuses with. */
export const SHED_REFUSAL = "load shedding: the database is reserved for page readers";

export interface PressureOptions {
  /** A render at least this slow counts against the database path, as a failed one does. */
  slowMs: number;
  /** This many such renders inside `windowMs` put the location under pressure... */
  strikes: number;
  windowMs: number;
  /** ...until this long after the last of them. */
  holdMs: number;
  /** How often an isolate rereads the location's shared verdict. */
  shareEveryMs: number;
  now: () => number;
}

export const PRESSURE_DEFAULTS: PressureOptions = {
  // Eight seconds is a sick path, not a heavy page. A healthy uncached page is many quick queries
  // made one after another, and from a location far from the database that adds up: measured
  // 2026-10-11 through the tunnel (10 ms a query at Hyperdrive, nothing slow in Postgres),
  // /liquidations/BTC took 2.9 to 4.4 s from Bangkok, and a 4 s threshold cut the API in normal
  // traffic. The outage it is for looked nothing like that: 16 to 18 s renders, 10 s connection
  // timeouts and failures.
  slowMs: 8_000,
  // Two, so one unlucky render does not cut the API for a minute.
  strikes: 2,
  windowMs: 60_000,
  holdMs: 60_000,
  shareEveryMs: 5_000,
  now: Date.now,
};

/**
 * The location's shared verdict, kept in its page cache: every isolate in a Cloudflare location
 * reads the same `caches.default`, so one that sees the database struggle tells the rest. It expires
 * by itself, and its header says until when.
 */
const MARKER = "https://airrates.net/__pressure";
const UNTIL = "x-airrates-pressure-until";

/**
 * Whether the database path is too weak to spend on sheddable callers, judged from this location's
 * own renders: failed ones, and ones slower than `slowMs`. Recovers by itself once renders are quick
 * again for `holdMs`.
 */
export class Pressure {
  private readonly options: PressureOptions;
  private strikesAt: number[] = [];
  private until = 0;
  private checkedAt = Number.NEGATIVE_INFINITY;

  constructor(options: Partial<PressureOptions> = {}) {
    this.options = { ...PRESSURE_DEFAULTS, ...options };
  }

  /** Whether this location is under pressure now. Reads the shared verdict at most every few seconds. */
  async underPressure(cache: CacheLike): Promise<boolean> {
    const now = this.options.now();
    if (now - this.checkedAt >= this.options.shareEveryMs) {
      this.checkedAt = now;
      const marker = await cache.match(new Request(MARKER)).catch(() => undefined);
      const shared = Number(marker?.headers.get(UNTIL));
      if (Number.isFinite(shared)) this.until = Math.max(this.until, shared);
    }
    return now < this.until;
  }

  /**
   * One render's outcome. When it puts (or keeps) the location under pressure, returns the write
   * that tells the location's other isolates, for the caller to hand to waitUntil, and whether this
   * render is the one that tipped it, for a single log line. Otherwise null.
   */
  observe(
    outcome: { ms: number; ok: boolean },
    cache: CacheLike,
  ): { share: Promise<void>; tipped: boolean } | null {
    const o = this.options;
    if (outcome.ok && outcome.ms < o.slowMs) return null;
    const now = o.now();
    this.strikesAt = this.strikesAt.filter((at) => now - at < o.windowMs);
    this.strikesAt.push(now);
    if (this.strikesAt.length < o.strikes) return null;
    const tipped = now >= this.until;
    this.until = now + o.holdMs;
    const marker = new Response("", {
      headers: {
        "cache-control": `public, max-age=${Math.ceil(o.holdMs / 1000)}`,
        [UNTIL]: String(this.until),
      },
    });
    return { share: cache.put(new Request(MARKER), marker).catch(() => undefined), tipped };
  }
}
