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
 * THE POSTS' SOURCE is a published sheet of posts, read as CSV through its published link. That
 * link is the Worker secret MENTIONS_CSV_URL: a private link is a credential, so it is kept nowhere
 * in this repository and reaches the Worker as a secret, like ADMIN_PASSWORD. Unset, the panel says
 * it is unavailable. Only a paid member's request reads it.
 *
 * READ WHEN A MEMBER OPENS THE PANEL, not on a schedule (2026-12-13). Each isolate reads the sheet
 * at most once every MENTIONS_TTL_MS and keeps that copy for every member it serves meanwhile. That
 * needs no cron, no Durable Object and no table, in a repository whose database roles only read.
 * The first member an isolate serves after the interval waits for the sheet. A failed read keeps
 * the last good copy: the sheet being briefly unreachable should not read as "no mentions".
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
  /** The account that posted, as the sheet writes it: "@WatcherGuru". */
  handler: string;
  /** The post's text, HTML entities decoded. */
  content: string;
  /** The post on X, when the sheet's link is one; null for any other address. */
  url: string | null;
  /** The tickers the sheet filed the post under, as written: "BTC", "GOLD". */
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

/** How long an isolate keeps its copy of the sheet before reading it again. */
export const MENTIONS_TTL_MS = 5 * 60_000;
/** The most rows parsed and the most text read, so a sheet that outgrows its welcome cannot make a request parse it all. */
const MAX_ROWS = 10_000;
const MAX_TEXT = 4_000_000;
/** A post's text is shown whole in the panel, and no post is as long as this. */
const MAX_CONTENT = 2_000;
/** randomToken(32) on the member site: 43 base64url characters. */
const PASS = /^[A-Za-z0-9_-]{43}$/;

/**
 * A CSV table as rows of cells, which is what a published sheet is. A cell in quotes may hold
 * commas, line breaks and doubled quotes, as the posts' text does. Stops at `maxRows` rows.
 */
export function parseCsv(text: string, maxRows = MAX_ROWS): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  // Where the run of ordinary characters being scanned began.
  let start = 0;
  let quoted = false;
  let i = 0;
  const flush = () => {
    cell += text.slice(start, i);
    start = i;
  };
  while (i < text.length && rows.length < maxRows) {
    if (quoted) {
      const close = text.indexOf('"', start);
      if (close < 0) {
        cell += text.slice(start);
        start = text.length;
        break;
      }
      cell += text.slice(start, close);
      if (text[close + 1] === '"') {
        cell += '"';
        start = close + 2;
        continue;
      }
      // The closing quote. A comma or a line break is what comes next, outside the quotes.
      quoted = false;
      start = i = close + 1;
      continue;
    }
    const ch = text[i];
    if (ch === '"') {
      flush();
      quoted = true;
      start = ++i;
    } else if (ch === "," || ch === "\n") {
      flush();
      row.push(cell);
      cell = "";
      if (ch === "\n") {
        rows.push(row);
        row = [];
      }
      start = ++i;
    } else if (ch === "\r") {
      // Outside quotes it is the half of a Windows line ending, and ends nothing.
      flush();
      start = ++i;
    } else i++;
  }
  // The last row, when the text did not end on its line break. Stopped at the row limit, the rest
  // of the text is not a row; an unclosed quote has already been taken whole.
  const stopped = rows.length >= maxRows && !quoted;
  if (!stopped && (cell !== "" || row.length > 0 || start < text.length)) {
    rows.push([...row, cell + text.slice(start)]);
  }
  return rows;
}

/** The sheet's clock, which its own notes name: Singapore time, eight hours ahead of UTC all year. */
const SGT_MS = 8 * 3_600_000;
/** The note the sheet appends to each post: "(Posted 2026-12-11 17:30 SGT; airrates key moment: …)". */
const POSTED = /\(Posted (\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2}) SGT/;
/** A cell's clock time on its own: "5:30:00 PM". */
const CLOCK = /^(\d{1,2}):(\d{2}):(\d{2})\s*(AM|PM)$/i;
/** The sheet's stamp on a row, when the row was written: "12/11/2026 17:32:50". */
const STAMP = /^(\d{1,2})\/(\d{1,2})\/(\d{4}) (\d{1,2}):(\d{2}):(\d{2})/;
/** A post on X, which is the only address in the sheet's link column that is shown as one. */
const POST = /^https:\/\/(?:x|twitter)\.com\/[A-Za-z0-9_]{1,15}\/status\/(\d{1,25})$/;
const HANDLER = /^@?[A-Za-z0-9_]{1,15}$/;
/** The entities a sheet's text carries; it is escaped again where it is shown. */
const ENTITY: Readonly<Record<string, string>> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  "#39": "'",
  "#x27": "'",
};

/** A wall-clock time in the sheet's zone, as epoch ms in UTC; null for a date no calendar has. */
function singaporeTime(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
): number | null {
  if (month < 1 || month > 12 || hour > 23 || minute > 59) return null;
  const days = new Date(Date.UTC(year, month, 0)).getUTCDate();
  if (day < 1 || day > days) return null;
  return Date.UTC(year, month - 1, day, hour, minute) - SGT_MS;
}

/**
 * When a post was published, in the sheet's zone, as epoch ms in UTC; null when the row gives no
 * time that can be read.
 *
 * THE POST'S OWN TIME IS THE NOTE IN ITS TEXT, when the sheet writes one: a date and a time to the
 * minute. Without it, the row's clock time stands in on the day of the row's stamp. A post is older
 * than the row that holds it, so a clock time later in the day than the stamp's belongs to the day
 * before: a post at 12:53 AM is filed under a stamp of 17:33, the previous afternoon.
 */
export function mentionTime(stamp: string, posted: string, content: string): number | null {
  const note = POSTED.exec(content);
  if (note) {
    return singaporeTime(
      Number(note[1]),
      Number(note[2]),
      Number(note[3]),
      Number(note[4]),
      Number(note[5]),
    );
  }
  const date = STAMP.exec(stamp);
  const clock = CLOCK.exec(posted);
  if (!date || !clock) return null;
  const hour = (Number(clock[1]) % 12) + (clock[4]?.toUpperCase() === "PM" ? 12 : 0);
  const minute = Number(clock[2]);
  const later = hour * 60 + minute > Number(date[4]) * 60 + Number(date[5]);
  return singaporeTime(
    Number(date[3]),
    Number(date[1]),
    Number(date[2]) - (later ? 1 : 0),
    hour,
    minute,
  );
}

/** One row of the sheet, by its column. */
export interface MentionRow {
  /** The row's stamp. */
  stamp: string;
  handler: string;
  content: string;
  /** The post's clock time, when the sheet gives one apart from its text. */
  posted: string;
  url: string;
  /** The tickers as one cell: "GOLD, XAU". */
  tickers: string;
}

/**
 * One row as an event, or null for a row that cannot be placed: no time, no account, or nothing
 * said. Everything is cut to a length here, and is escaped again where it is shown.
 */
export function mentionFromRow(row: MentionRow, now: number): MentionEvent | null {
  const handler = row.handler.trim();
  const content = row.content
    .trim()
    .replace(
      /&(amp|lt|gt|quot|apos|#39|#x27);/g,
      (whole: string, name: string) => ENTITY[name] ?? whole,
    )
    .slice(0, MAX_CONTENT);
  if (!HANDLER.test(handler) || content === "") return null;
  const at = mentionTime(row.stamp, row.posted, row.content);
  const oldest = now - MENTIONS_DAYS * 86_400_000;
  if (at === null || at < oldest || at > now) return null;
  const post = POST.exec(row.url.trim());
  return {
    id: post?.[1] ?? `${at}:${handler}`,
    at,
    handler,
    content,
    url: post?.[0] ?? null,
    tickers: row.tickers
      .split(",")
      .map((ticker) => ticker.trim())
      .filter((ticker) => ticker !== "")
      .slice(0, 12),
  };
}

/** The sheet's columns, by the names in its header row. */
const COLUMNS = {
  stamp: "timestamp",
  handler: "handler",
  content: "content",
  posted: "posted-time",
  url: "url content",
  tickers: "tickers",
} as const;

/**
 * The sheet's text as its events, newest first. Rows that cannot be placed are left out, and so is
 * everything a chart could no longer reach. A sheet without a timestamp or a content column is not
 * the sheet this reads, and yields nothing.
 */
export function parseMentions(text: string, now: number): MentionEvent[] {
  const [head, ...body] = parseCsv(text);
  if (!head) return [];
  const names = head.map((name) => name.trim().toLowerCase());
  const cell = (column: keyof typeof COLUMNS) => names.indexOf(COLUMNS[column]);
  if (cell("stamp") < 0 || cell("content") < 0) return [];
  const events: MentionEvent[] = [];
  for (const cells of body) {
    const event = mentionFromRow(
      {
        stamp: cells[cell("stamp")] ?? "",
        handler: cells[cell("handler")] ?? "",
        content: cells[cell("content")] ?? "",
        posted: cells[cell("posted")] ?? "",
        url: cells[cell("url")] ?? "",
        tickers: cells[cell("tickers")] ?? "",
      },
      now,
    );
    if (event) events.push(event);
  }
  return events.sort((a, b) => b.at - a.at);
}

/**
 * Names the sheet uses for an asset that this site charts under another symbol. A ticker is matched
 * as it is written, with the "$" a post puts in front of it dropped; these are the ones that would
 * otherwise miss the chart.
 */
const ALIASES: Readonly<Record<string, string>> = { SP500: "SPX", GOLD: "XAU", WTI: "CL" };

/** The asset a ticker names, in the form the chart's address uses, or null for no ticker. */
export function mentionAsset(ticker: string): string | null {
  const bare = ticker.trim().toUpperCase().replace(/^[$#]/, "");
  if (!/^[A-Z0-9._-]{1,12}$/.test(bare)) return null;
  return ALIASES[bare] ?? bare;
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

let kept: { url: string | undefined; at: number; events: MentionEvent[] } | null = null;

/** Forgets the copy; for tests. */
export function forgetMentions(): void {
  kept = null;
}

async function download(
  url: string | undefined,
  fetcher: typeof globalThis.fetch,
): Promise<string> {
  if (!url) throw new Error("MENTIONS_CSV_URL is not set");
  const res = await fetcher(url, {
    headers: { accept: "text/csv" },
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const text = await res.text();
  if (text.length > MAX_TEXT) throw new Error("the sheet is larger than this reads");
  return text;
}

/**
 * The sheet's events for one isolate: its copy while fresh, else a new read. A read that fails
 * leaves the copy of the same link in place and is logged, as the homepage's sections fail soft.
 */
export async function readMentions(
  url: string | undefined,
  deps: { fetch: typeof globalThis.fetch; now: () => number; log?: (line: string) => void },
): Promise<MentionEvent[]> {
  const now = deps.now();
  if (kept && kept.url === url && now - kept.at < MENTIONS_TTL_MS) return kept.events;
  try {
    const events = parseMentions(await download(url, deps.fetch), now);
    kept = { url, at: now, events };
    return events;
  } catch (error) {
    deps.log?.(`mentions not read: ${error instanceof Error ? error.message : String(error)}`);
    if (kept && kept.url === url) return kept.events;
    throw error;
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
  /** The sheet's events as the isolate holds them. */
  events: () => Promise<MentionEvent[]>;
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
    // The sheet is the paid tier's alone: a free member's request never reads it.
    const events = paid ? mentionsFor(await deps.events(), asked.asset) : [];
    // The ETF tables are the collector's, not the sheet's: a failed read leaves the posts alone.
    const etf =
      asked.assetClass === "crypto"
        ? etfMentions(await deps.etf(asked.asset).catch(() => null), asked.asset, deps.now())
        : [];
    const entries = timelineEntries(events, etf);
    return new Response(
      withLocale(deps.locale, () => mentionsFragment(asked.asset, entries, paid ? "paid" : "free")),
      { headers: { ...headers, "content-type": "text/html; charset=utf-8" } },
    );
  } catch {
    return error(503, "Mentions temporarily unavailable");
  }
}
