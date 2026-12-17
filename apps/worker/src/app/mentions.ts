import postgres from "postgres";
import { type Locale, withLocale } from "../web/i18n";
import { mentionsFragment } from "../web/mentions";
import type { EtfFlows } from "./data";
import { sha256Hex } from "./live-pass";
import { MENTIONS_DAYS, MENTIONS_PATH, parseFundFlowParams } from "./params";

/**
 * Mentions on the Chart page (web/mentions.ts): market accounts' posts about an asset, marked on
 * its price line and listed by time, together with the spot ETFs' daily flows.
 *
 * WHO READS WHAT. A signed-in member sees the spot ETF flows, whether or not they pay. A member with
 * an active paid grant sees those and the posts of the market accounts (the KOL mentions). A reader
 * who is signed out sees the way in and nothing else. The pass proves the sign-in; the grant is
 * answered where the grants are, the membership database
 * (settled_insights.can_read_mentions, profitlock-member payment-service/deploy/mentions-access.sql).
 * Until that function is applied there, every paid request fails shut and the panel keeps its upsell.
 *
 * THE POSTS' SOURCE is the collector's `mentions` table (migration 067). The collector's "mentions"
 * job reads the published sheet, takes each post's real date from the sheet's `post date` column
 * (not its row `Timestamp`), and stores the rows; this Worker answers from one indexed query. The
 * sheet's link is a credential and lives only in the collector's environment, never in this
 * repository and never in the browser.
 *
 * THE WORKER DOES NO CSV WORK. It used to download and parse the sheet on Cloudflare's CPU when a
 * paid member opened the panel; that moved to the collector on 2026-12-14. The request now reads
 * the table the collector keeps, and a failed query leaves the paid half unavailable rather than
 * spending the request budget on a retry.
 *
 * THE PASS is the member site's live pass with scope "member" (profitlock-member src/live-pass.ts),
 * the credential the member tabs of /liquidations and the paid insights page send. That it is
 * current is checked where passes are kept, as those tabs' passes are.
 */

/** One post about at least one asset, as the panel and the chart's markers are given it. */
export interface MentionEvent {
  /** X's own id for the post, which stands as long as the post does. */
  id: string;
  /** When the post was published, epoch ms in UTC. */
  at: number;
  /** The account that posted, as the collector stores it: "@WatcherGuru". */
  handler: string;
  /** The post's text, HTML entities decoded. */
  content: string;
  /** The post on X, when the row's link is one; null for any other address. */
  url: string | null;
  /** The tickers the collector filed the post under, as written: "BTC", "GOLD". */
  tickers: string[];
}

/** One trade date's spot ETF flow, as the mentions timeline is given it. */
export interface EtfMentionEvent {
  /** Stable for the trade date: "etf:BTC:2026-12-12". */
  id: string;
  /** 4 pm New York on the trade date, epoch ms: when the flows are priced. */
  at: number;
  /** The trade date as New York has it, YYYY-MM-DD. */
  tradeDate: string;
  /** The day's net flow, every fund read summed. */
  totalUsd: number;
  /** Each fund's flow, largest first. */
  funds: { fund: string; usd: number }[];
  /** Funds that have yet to report this date. */
  pending: string[];
}

/** One row of the panel's timeline: a market account's post, or a spot ETF flow day. */
export type TimelineEntry =
  | { kind: "mention"; mention: MentionEvent }
  | { kind: "etf"; etf: EtfMentionEvent };

/** randomToken(32) on the member site: 43 base64url characters. */
const PASS = /^[A-Za-z0-9_-]{43}$/;

/** The row's link is shown only when it is an https URL on X/Twitter; anything else is no link. */
export function safeMentionUrl(value: string | null): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    if (url.protocol !== "https:") return null;
    const host = url.hostname.toLowerCase();
    return host === "x.com" ||
      host.endsWith(".x.com") ||
      host === "twitter.com" ||
      host.endsWith(".twitter.com")
      ? value
      : null;
  } catch {
    return null;
  }
}

/**
 * Names the collector's source sheet uses for an asset that this site charts under another symbol.
 * A ticker is matched as it is written, with the "$" a post puts in front of it dropped; these are
 * the ones that would otherwise miss the chart.
 */
const ALIASES: Readonly<Record<string, string>> = { SP500: "SPX", GOLD: "XAU", WTI: "CL" };

/** The asset a ticker names, in the form the chart's address uses, or null for no ticker. */
export function mentionAsset(ticker: string): string | null {
  const bare = ticker.trim().toUpperCase().replace(/^[$#]/, "");
  if (!/^[A-Z0-9._-]{1,12}$/.test(bare)) return null;
  return ALIASES[bare] ?? bare;
}

/**
 * Every ticker spelling a stored row could carry for one charted asset: the asset itself, the sheet's
 * aliases that map to it, and the $/# prefixed forms older rows may have. Used to filter in SQL with
 * the GIN tickers index when the table holds hundreds of thousands of rows.
 */
export function mentionTickerCandidates(asset: string): string[] {
  const wanted = asset.trim().toUpperCase().replace(/^[$#]/, "");
  if (!wanted) return [];
  const aliases = Object.entries(ALIASES)
    .filter(([, target]) => target === wanted)
    .map(([alias]) => alias);
  const out = new Set<string>();
  for (const ticker of [wanted, ...aliases]) {
    out.add(ticker);
    out.add(`$${ticker}`);
    out.add(`#${ticker}`);
  }
  return [...out];
}

/** The events whose post names an asset, in the order given. */
export function mentionsFor(events: readonly MentionEvent[], asset: string): MentionEvent[] {
  return events.filter((event) => event.tickers.some((ticker) => mentionAsset(ticker) === asset));
}

/** The asset's ETF flow days as timeline entries, newest first, as far back as the chart reaches. */
export function etfMentions(flows: EtfFlows | null, asset: string, now: number): EtfMentionEvent[] {
  if (!flows) return [];
  const oldest = now - MENTIONS_DAYS * 86_400_000;
  return flows.days
    .filter((day) => day.at >= oldest && day.at <= now)
    .map((day) => ({
      id: `etf:${asset}:${day.trade_date}`,
      at: day.at,
      tradeDate: day.trade_date,
      totalUsd: day.total_usd,
      funds: day.funds,
      pending: day.pending,
    }));
}

/** The timeline's rows, newest first: the posts and the ETF flows together. */
export function timelineEntries(
  mentions: readonly MentionEvent[],
  etf: readonly EtfMentionEvent[],
): TimelineEntry[] {
  return [
    ...mentions.map((mention) => ({ kind: "mention" as const, mention })),
    ...etf.map((flow) => ({ kind: "etf" as const, etf: flow })),
  ].sort((a, b) => entryTime(b) - entryTime(a));
}

function entryTime(entry: TimelineEntry): number {
  return entry.kind === "mention" ? entry.mention.at : entry.etf.at;
}

/**
 * The collector's posts (migration 067), newest first, as far back as the chart reaches. One query;
 * the asset filter and its aliases stay here, where the chart's own symbols are known.
 *
 * THE TICKERS COME AS TEXT, not as an array. Hyperdrive needs `fetch_types: false` (data.ts says why),
 * and with type introspection off postgres.js hands back a text[] as its bare literal "{BTC,GOLD}".
 * The panel then called `.some` on that string and every paid read answered 503 (2026-12-14). The
 * column is joined in SQL and split here, as the other array columns on this client are.
 */
export async function readMentions(
  connection: string,
  hours: number,
  ctx: { waitUntil(promise: Promise<unknown>): void },
  tickers: readonly string[] = [],
): Promise<MentionEvent[]> {
  const db = postgres(connection, { max: 1, fetch_types: false, connect_timeout: 3 });
  try {
    const tickerList = [...new Set(tickers.filter(Boolean))].join(",");
    const rows = await db<
      {
        id: string;
        at: number;
        handler: string;
        content: string;
        url: string | null;
        tickers: string | null;
      }[]
    >`
      SELECT id, (extract(epoch FROM posted_at) * 1000)::float8 AS at,
             handler, content, url, coalesce(array_to_string(tickers, ','), '') AS tickers
      FROM mentions
      WHERE posted_at > now() - (${hours} || ' hours')::interval
        AND (${tickerList} = '' OR tickers && string_to_array(${tickerList}, ',')::text[])
      ORDER BY posted_at DESC`;
    return rows.map((row) => ({
      id: row.id,
      at: row.at,
      handler: row.handler,
      content: row.content,
      url: safeMentionUrl(row.url),
      tickers: row.tickers ? row.tickers.split(",") : [],
    }));
  } finally {
    ctx.waitUntil(db.end({ timeout: 3 }));
  }
}

/** The database half: whether a member pass has an active paid grant, on the membership database. */
export async function readMentionAccess(
  connection: string,
  hash: string,
  ctx: { waitUntil(promise: Promise<unknown>): void },
): Promise<boolean> {
  const db = postgres(connection, { max: 1, fetch_types: false, connect_timeout: 3 });
  try {
    const [row] = await db<{ allowed: boolean }[]>`
      SELECT settled_insights.can_read_mentions(decode(${hash}, 'hex')) AS allowed`;
    return row?.allowed === true;
  } finally {
    ctx.waitUntil(db.end({ timeout: 3 }));
  }
}

interface MentionAccessDeps {
  locale: Locale;
  /** Whether the pass with this SHA-256, as hex, has an active paid grant. */
  allowed: (hash: string) => Promise<boolean>;
  /** Whether the pass itself is a current member pass, signed in even without a grant. */
  signedIn: (pass: string) => Promise<boolean>;
  /** The posts about one asset, as far back as the chart reaches. */
  events: (asset: string) => Promise<MentionEvent[]>;
  /** The asset's spot ETF flows, which every signed-in member may see. */
  etf: (asset: string) => Promise<EtfFlows | null>;
  /** The clock, so a test can place the ETF days. */
  now: () => number;
  limit: () => Promise<boolean>;
}

/**
 * `/data/mentions`: the timeline of one charted asset as an HTML fragment in the reader's language,
 * for a signed-in member's own request. The spot ETF flows are open to every member; the market
 * accounts' posts need an active paid grant. Answered before the edge cache, like the paid insights:
 * nothing here is ever stored, for this reader or any other.
 */
export async function handleMentions(
  request: Request,
  deps: MentionAccessDeps,
): Promise<Response | null> {
  const url = new URL(request.url);
  if (url.pathname.replace(/\/+$/, "") !== MENTIONS_PATH) return null;
  const headers = {
    "cache-control": "private, no-store",
    vary: "X-Live-Pass",
    "x-robots-tag": "noindex, nofollow",
  };
  const error = (status: number, message: string) =>
    Response.json({ error: message }, { status, headers });
  if (request.method !== "GET") {
    return new Response(null, { status: 405, headers: { ...headers, allow: "GET" } });
  }
  const asked = parseFundFlowParams(url.searchParams);
  if (!asked) return error(400, "bad_request");
  const key = request.headers.get("x-live-pass");
  if (!key || !PASS.test(key)) return error(401, "Credential required");
  try {
    if (!(await deps.limit())) return error(429, "Request limit reached");
    const hash = await sha256Hex(key);
    // The pass is checked first, so a grant never outlives the sign-in it was issued under. A
    // current member pass opens the ETF flows; the grant then decides whether the posts join them.
    if (!(await deps.signedIn(key))) {
      return error(401, "A current member pass is required");
    }
    const paid = await deps.allowed(hash);
    // The collector's posts are the paid tier's alone: a free member's request never reads them.
    const events = paid ? mentionsFor(await deps.events(asked.asset), asked.asset) : [];
    // The ETF tables are the collector's too: a failed read leaves the posts alone.
    const etf =
      asked.assetClass === "crypto"
        ? etfMentions(await deps.etf(asked.asset).catch(() => null), asked.asset, deps.now())
        : [];
    const entries = timelineEntries(events, etf);
    return new Response(
      withLocale(deps.locale, () => mentionsFragment(asked.asset, entries, paid ? "paid" : "free")),
      { headers: { ...headers, "content-type": "text/html; charset=utf-8" } },
    );
  } catch (cause) {
    console.error("mentions request failed", cause);
    return error(503, "Mentions temporarily unavailable");
  }
}
