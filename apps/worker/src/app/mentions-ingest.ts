import postgres from "postgres";
import { sha256Hex } from "./live-pass";

/**
 * Direct ingestion for market-account posts (the Chart page's Mentions panel).
 *
 * WHY THIS EXISTS. The collector used to download a published Google Sheet as CSV every five minutes
 * and parse it. That sheet is now ~18 MB, over the collector's download cap, and even when it worked
 * it made every agent/editor go through a shared spreadsheet. This endpoint lets a trusted agent post
 * normalized rows straight into `mentions` (migration 067) in batches.
 *
 * SECURITY. The endpoint is public HTTPS (airrates.net) and bearer-token authenticated with
 * `MENTIONS_INGEST_TOKEN`, a Worker Secret. Tokens are never accepted in a URL, compare in constant
 * time over SHA-256 digests, and the route refuses everyone when the secret is absent or short. It is
 * rate limited per client address and caps body size and batch count. All writes go through a
 * dedicated Postgres role (`airates_mentions`) that can only touch `mentions`.
 *
 * SANITIZATION. Content arrives from untrusted third parties, so it is decoded and stripped of
 * markup/script/style/comments, unsafe control and bidi characters, normalized, and capped. The
 * storage and render layers still escape it: this is defense in depth, not the only defense.
 *
 * SCALE. 400k+ rows are expected. A request writes up to 1,000 rows in one bulk upsert
 * (`jsonb_to_recordset`), not one query per post, and deduplicates by post ID inside the batch.
 */

export const MENTIONS_INGEST_PATH = "/v1/mentions";
export const MENTIONS_INGEST_MAX_BODY_BYTES = 4_000_000;
export const MENTIONS_INGEST_MAX_POSTS = 1_000;
export const MENTIONS_MAX_CONTENT_CHARS = 2_000;
export const MENTIONS_MAX_TICKERS = 12;
export const MENTIONS_MIN_TOKEN_LENGTH = 32;
/** A little forward clock skew is tolerated; future posts beyond this are refused. */
export const MENTIONS_FUTURE_SKEW_MS = 5 * 60_000;
/** Earliest plausible X/Twitter post date; older rows are almost certainly malformed timestamps. */
export const MENTIONS_EARLIEST_MS = Date.parse("2006-01-01T00:00:00Z");

const BEARER = /^Bearer\s+([^\s]+)$/i;
const HANDLER = /^@?[A-Za-z0-9_]{1,15}$/;
const TICKER = /^[A-Z0-9._-]{1,12}$/;
const RFC3339 = /^\d{4}-\d{2}-\d{2}[Tt]\d{2}:\d{2}:\d{2}(?:\.\d{1,9})?(?:[Zz]|[+-]\d{2}:\d{2})$/;

const JSON_HEADERS = {
  "content-type": "application/json; charset=utf-8",
  "cache-control": "no-store",
  "x-robots-tag": "noindex, nofollow",
} as const;

export interface MentionPost {
  id: string;
  postedAt: Date;
  handler: string;
  content: string;
  url: string | null;
  tickers: string[];
}

export interface MentionIssue {
  index?: number;
  field: string;
  message: string;
}

export interface ParsedMentions {
  posts: MentionPost[];
  issues: MentionIssue[];
}

export interface MentionIngestDeps {
  /** MENTIONS_INGEST_TOKEN. Unset or short refuses every request. */
  token?: string;
  now: () => number;
  /** Per-caller limiter; false answers 429. */
  limit: (key: string) => Promise<boolean>;
  /** Caller key for the limiter (Cloudflare connecting IP). */
  clientKey: string;
  /** Writes sanitized rows; returns how many unique rows were stored. */
  write: (posts: readonly MentionPost[]) => Promise<{ stored: number }>;
  log?: (message: string) => void;
}

class BodyTooLarge extends Error {}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function decodeEntities(value: string): string {
  return value.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos|nbsp);/gi, (whole, code: string) => {
    switch (code.toLowerCase()) {
      case "amp":
        return "&";
      case "lt":
        return "<";
      case "gt":
        return ">";
      case "quot":
        return '"';
      case "apos":
        return "'";
      case "nbsp":
        return " ";
      default:
        break;
    }
    const point =
      code[1]?.toLowerCase() === "x"
        ? Number.parseInt(code.slice(2), 16)
        : Number.parseInt(code.slice(1), 10);
    if (!Number.isFinite(point) || point <= 0 || point > 0x10ffff) return whole;
    if (point >= 0xd800 && point <= 0xdfff) return whole;
    try {
      return String.fromCodePoint(point);
    } catch {
      return whole;
    }
  });
}

function truncateRunes(value: string, max: number): string {
  const chars = Array.from(value);
  return chars.length <= max ? value : chars.slice(0, max).join("");
}

/**
 * Plain text suitable for storage, from arbitrary markup an agent may have scraped. Removes script
 * and style blocks, comments and tags, decodes entities, drops control/bidi characters, normalizes
 * line breaks and whitespace, and caps at MENTIONS_MAX_CONTENT_CHARS.
 */
export function sanitizeMentionContent(input: string): string {
  let text = input.replace(/\r\n?/g, "\n");
  for (let pass = 0; pass < 2; pass++) {
    text = decodeEntities(text);
    text = text.replace(/<\s*(script|style)\b[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi, " ");
    text = text.replace(/<!--[\s\S]*?-->/g, " ");
    text = text.replace(/<\/?[A-Za-z][^>]*>/g, " ");
  }
  let out = "";
  for (const char of text) {
    const code = char.codePointAt(0) ?? 0;
    if (code === 0x0a) {
      out += "\n";
      continue;
    }
    if (code === 0x09) {
      out += " ";
      continue;
    }
    if (code < 0x20 || code === 0x7f || (code >= 0x80 && code <= 0x9f)) continue;
    if (
      (code >= 0x202a && code <= 0x202e) ||
      (code >= 0x2066 && code <= 0x2069) ||
      code === 0xfeff
    ) {
      continue;
    }
    out += char;
  }
  out = out
    .replace(/[ \u00a0]+/g, " ")
    .replace(/ *\n */g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  return truncateRunes(out, MENTIONS_MAX_CONTENT_CHARS);
}

/**
 * Trims an X account, or null when it is not a valid handle. Keeps the leading @ when the caller
 * supplied one (the sheet's non-X sources have none, and existing ids built from `<time>:<handler>`
 * must stay stable).
 */
export function normalizeMentionHandler(value: string): string | null {
  const trimmed = value.trim();
  return HANDLER.test(trimmed) ? trimmed : null;
}

/** Canonicalizes an X/Twitter status URL and returns its status id; null means invalid/not X. */
export function normalizeMentionUrl(
  value: string,
): { url: string; statusId: string } | { malformed: true } | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { malformed: true };
  }
  if (
    parsed.protocol !== "https:" ||
    parsed.username ||
    parsed.password ||
    parsed.search ||
    parsed.hash
  ) {
    return { malformed: true };
  }
  const host = parsed.hostname.toLowerCase();
  if (
    host !== "x.com" &&
    host !== "www.x.com" &&
    host !== "twitter.com" &&
    host !== "www.twitter.com"
  ) {
    return { malformed: true };
  }
  const match = /^\/([A-Za-z0-9_]{1,15})\/status\/(\d{1,25})\/?$/.exec(parsed.pathname);
  if (!match) return { malformed: true };
  return {
    url: `https://x.com/${match[1]}/status/${match[2]}`,
    statusId: match[2],
  };
}

/** Splits/normalizes tickers, upper-cased, deduped, without a leading $/#, capped at 12. */
export function normalizeMentionTickers(value: unknown): { tickers: string[] } | { error: string } {
  let raw: unknown[];
  if (Array.isArray(value)) raw = value;
  else if (typeof value === "string") raw = value.split(",");
  else if (value === undefined || value === null) return { error: "tickers is required" };
  else return { error: "tickers must be an array of strings" };

  const out: string[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (typeof item !== "string") return { error: "tickers must contain only strings" };
    const ticker = item
      .trim()
      .replace(/^[$#]+/, "")
      .toUpperCase();
    if (!ticker) continue;
    if (!TICKER.test(ticker)) {
      return { error: `invalid ticker "${item.trim().slice(0, 24)}"` };
    }
    if (seen.has(ticker)) continue;
    seen.add(ticker);
    out.push(ticker);
  }
  if (out.length === 0) return { error: "tickers must include at least one symbol" };
  if (out.length > MENTIONS_MAX_TICKERS) {
    return { error: `at most ${MENTIONS_MAX_TICKERS} tickers per post` };
  }
  return { tickers: out };
}

function parsePostedAt(value: unknown, now: number): { at: Date } | { error: string } {
  let ms: number;
  if (typeof value === "number") {
    if (!Number.isFinite(value) || !Number.isInteger(value)) {
      return { error: "posted_at must be an RFC3339 timestamp or epoch milliseconds" };
    }
    ms = value;
  } else if (typeof value === "string") {
    const trimmed = value.trim();
    if (!RFC3339.test(trimmed)) {
      return { error: "posted_at must be an RFC3339 timestamp or epoch milliseconds" };
    }
    ms = Date.parse(trimmed);
  } else {
    return { error: "posted_at is required (RFC3339 timestamp or epoch milliseconds)" };
  }
  if (!Number.isFinite(ms)) return { error: "posted_at is not a valid date" };
  if (ms > now + MENTIONS_FUTURE_SKEW_MS) return { error: "posted_at is in the future" };
  if (ms < MENTIONS_EARLIEST_MS) return { error: "posted_at is too far in the past" };
  return { at: new Date(ms) };
}

/**
 * Validates and sanitizes one JSON payload. Accepts `{posts:[...]}`, a bare array, or one post
 * object. Any invalid item rejects the whole batch (reported with its index and field).
 */
export function parseMentionPayload(raw: unknown, now: number): ParsedMentions {
  const issues: MentionIssue[] = [];
  const payload = isRecord(raw) ? raw : null;
  let items: unknown[];
  if (Array.isArray(raw)) {
    items = raw;
  } else if (payload && Array.isArray(payload.posts)) {
    items = payload.posts;
  } else if (payload && ("handler" in payload || "content" in payload || "posted_at" in payload)) {
    items = [payload];
  } else if (payload && "posts" in payload) {
    return { posts: [], issues: [{ field: "posts", message: "posts must be an array" }] };
  } else {
    return {
      posts: [],
      issues: [{ field: "body", message: "expected { posts: [...] } or one post object" }],
    };
  }
  if (items.length === 0) {
    return { posts: [], issues: [{ field: "posts", message: "at least one post is required" }] };
  }
  if (items.length > MENTIONS_INGEST_MAX_POSTS) {
    return {
      posts: [],
      issues: [
        {
          field: "posts",
          message: `at most ${MENTIONS_INGEST_MAX_POSTS} posts per request`,
        },
      ],
    };
  }

  const parsed: MentionPost[] = [];
  items.forEach((item, index) => {
    if (!isRecord(item)) {
      issues.push({ index, field: "post", message: "must be an object" });
      return;
    }
    const before = issues.length;
    let handler: string | null = null;
    if (typeof item.handler !== "string") {
      issues.push({ index, field: "handler", message: "handler is required" });
    } else {
      handler = normalizeMentionHandler(item.handler);
      if (!handler) {
        issues.push({
          index,
          field: "handler",
          message: "handler must be an X account such as @WatcherGuru",
        });
      }
    }

    let content = "";
    if (typeof item.content !== "string") {
      issues.push({ index, field: "content", message: "content is required" });
    } else {
      content = sanitizeMentionContent(item.content);
      if (!content) {
        issues.push({
          index,
          field: "content",
          message: "content is empty after removing markup and control characters",
        });
      }
    }

    let at: Date | null = null;
    const time = parsePostedAt(item.posted_at, now);
    if ("error" in time) {
      issues.push({ index, field: "posted_at", message: time.error });
    } else {
      at = time.at;
    }

    let url: string | null = null;
    let statusId: string | null = null;
    if (item.url !== undefined && item.url !== null && item.url !== "") {
      if (typeof item.url !== "string") {
        issues.push({ index, field: "url", message: "url must be a string" });
      } else {
        const normalized = normalizeMentionUrl(item.url);
        if (normalized === null) {
          url = null;
        } else if ("malformed" in normalized) {
          issues.push({
            index,
            field: "url",
            message: "url must be an https://x.com/<account>/status/<id> link",
          });
        } else {
          url = normalized.url;
          statusId = normalized.statusId;
        }
      }
    }

    let tickers: string[] = [];
    const normalizedTickers = normalizeMentionTickers(item.tickers);
    if ("error" in normalizedTickers) {
      issues.push({ index, field: "tickers", message: normalizedTickers.error });
    } else {
      tickers = normalizedTickers.tickers;
    }

    if (issues.length > before || !handler || !at) return;
    parsed.push({
      id: statusId ?? `${at.getTime()}:${handler}`,
      postedAt: at,
      handler,
      content,
      url,
      tickers,
    });
  });

  if (issues.length > 0) return { posts: [], issues };

  // Same id twice in one batch would make ON CONFLICT touch a row twice; the later post wins, as
  // the old CSV parser did.
  const byId = new Map<string, MentionPost>();
  for (const post of parsed) {
    const existing = byId.get(post.id);
    if (!existing || post.postedAt.getTime() > existing.postedAt.getTime()) {
      byId.set(post.id, post);
    }
  }
  const posts = [...byId.values()].sort((a, b) => b.postedAt.getTime() - a.postedAt.getTime());
  return { posts, issues: [] };
}

/** Writes rows in one bulk upsert through the dedicated mentions write role. */
export async function writeMentions(
  connectionString: string,
  posts: readonly MentionPost[],
  waitUntil: (promise: Promise<unknown>) => void,
): Promise<{ stored: number }> {
  if (posts.length === 0) return { stored: 0 };
  const db = postgres(connectionString, {
    max: 1,
    connect_timeout: 10,
    fetch_types: false,
    prepare: true,
  });
  try {
    const records = posts.map((post) => ({
      id: post.id,
      posted_at: post.postedAt.toISOString(),
      handler: post.handler,
      content: post.content,
      url: post.url,
      tickers: post.tickers.join(","),
    }));
    const payload = db.json(records);
    const result = await db`
      INSERT INTO mentions (id, posted_at, handler, content, url, tickers, updated_at)
      SELECT r.id, r.posted_at, r.handler, r.content, r.url,
             COALESCE(string_to_array(NULLIF(r.tickers, ''), ','), '{}'::text[]),
             now()
      FROM jsonb_to_recordset(${payload})
        AS r(id text, posted_at timestamptz, handler text, content text, url text, tickers text)
      ON CONFLICT (id) DO UPDATE SET
        posted_at = EXCLUDED.posted_at,
        handler = EXCLUDED.handler,
        content = EXCLUDED.content,
        url = EXCLUDED.url,
        tickers = EXCLUDED.tickers,
        updated_at = now()
    `;
    return { stored: result.count ?? posts.length };
  } finally {
    waitUntil(db.end({ timeout: 3 }));
  }
}

async function readBodyLimited(request: Request, max: number): Promise<string> {
  const declared = Number(request.headers.get("content-length") ?? "");
  if (Number.isFinite(declared) && declared > max) throw new BodyTooLarge();
  if (!request.body) return "";
  const reader = request.body.getReader();
  const decoder = new TextDecoder();
  let size = 0;
  let out = "";
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > max) {
        await reader.cancel().catch(() => {});
        throw new BodyTooLarge();
      }
      out += decoder.decode(value, { stream: true });
    }
    out += decoder.decode();
    return out;
  } finally {
    reader.releaseLock();
  }
}

async function equalSecret(given: string, expected: string): Promise<boolean> {
  const [a, b] = await Promise.all([sha256Hex(given), sha256Hex(expected)]);
  let difference = 0;
  for (let i = 0; i < a.length; i++) {
    difference |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return difference === 0;
}

function jsonResponse(body: unknown, status: number, extra?: Record<string, string>): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...JSON_HEADERS, ...extra },
  });
}

/**
 * Handles `POST /v1/mentions`; returns null for any other path/method so the read-only site router
 * keeps ownership of everything else.
 */
export async function handleMentionIngest(
  request: Request,
  deps: MentionIngestDeps,
): Promise<Response | null> {
  const url = new URL(request.url);
  if (url.pathname.replace(/\/+$/, "") !== MENTIONS_INGEST_PATH) return null;
  if (request.method !== "POST") {
    return jsonResponse({ error: "method_not_allowed" }, 405, { allow: "POST" });
  }

  const expected = (deps.token ?? "").trim();
  if (expected.length < MENTIONS_MIN_TOKEN_LENGTH) {
    return jsonResponse({ error: "mentions_ingestion_not_configured" }, 503);
  }

  const header = request.headers.get("authorization") ?? "";
  const presented = BEARER.exec(header.trim())?.[1] ?? "";

  let allowed = false;
  try {
    allowed = await deps.limit(`mentions-ingest:${deps.clientKey || "unknown"}`);
  } catch (cause) {
    deps.log?.(
      `mentions ingest limiter failed: ${cause instanceof Error ? cause.message : String(cause)}`,
    );
    return jsonResponse({ error: "rate_limit_unavailable" }, 503);
  }
  if (!allowed) {
    return jsonResponse({ error: "rate_limited" }, 429, { "retry-after": "60" });
  }

  if (!presented || !(await equalSecret(presented, expected))) {
    return jsonResponse({ error: "unauthorized" }, 401, {
      "www-authenticate": 'Bearer realm="airrates mentions ingest"',
    });
  }

  const contentType = (request.headers.get("content-type") ?? "")
    .split(";")[0]
    ?.trim()
    .toLowerCase();
  if (contentType !== "application/json") {
    return jsonResponse({ error: "unsupported_media_type" }, 415);
  }

  let rawText: string;
  try {
    rawText = await readBodyLimited(request, MENTIONS_INGEST_MAX_BODY_BYTES);
  } catch (cause) {
    if (cause instanceof BodyTooLarge) {
      return jsonResponse({ error: "payload_too_large" }, 413);
    }
    deps.log?.(
      `mentions ingest body read failed: ${cause instanceof Error ? cause.message : String(cause)}`,
    );
    return jsonResponse({ error: "bad_request" }, 400);
  }

  let body: unknown;
  try {
    body = JSON.parse(rawText);
  } catch {
    return jsonResponse({ error: "invalid_json" }, 400);
  }

  const now = deps.now();
  const parsed = parseMentionPayload(body, now);
  if (parsed.issues.length > 0) {
    return jsonResponse({ error: "invalid_posts", details: parsed.issues.slice(0, 100) }, 422);
  }

  try {
    const result = await deps.write(parsed.posts);
    return jsonResponse({ ok: true, accepted: parsed.posts.length, stored: result.stored }, 200);
  } catch (cause) {
    deps.log?.(
      `mentions ingest write failed: ${cause instanceof Error ? cause.message : String(cause)}`,
    );
    return jsonResponse({ error: "storage_unavailable" }, 503, { "retry-after": "5" });
  }
}
