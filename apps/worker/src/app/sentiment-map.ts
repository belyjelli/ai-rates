import postgres from "postgres";
import { sentimentMapFragment } from "../web/sentiment";
import type { SentimentDay } from "./data";
import { LIVE_PASS_HEADER, sha256Hex } from "./live-pass";

/**
 * `/data/sentiment-map?window=90d`: the private 90-day map fragment, fetched by the sentiment page
 * only after it has a member pass. The public page and the edge cache keep the 30-day map; this
 * fragment is `private, no-store` and carries no member identity.
 *
 * The entitlement check is one SQL function (`members.entitlements_for_pass`) in the membership
 * database. No Go call, no page cache, no 90-day rows in the public HTML.
 */
export const SENTIMENT_MAP_PATH = "/data/sentiment-map";

export interface SentimentMapDeps {
  /** Whether the pass is a current member pass, checked where live passes are kept. */
  signedIn: (pass: string) => Promise<boolean>;
  /** Whether the hash belongs to an active trial or paid plan. */
  access: (hashHex: string) => Promise<boolean>;
  /** The folded days, from the market read model. */
  daily: () => Promise<SentimentDay[]>;
  now: () => number;
}

const HEADERS = {
  "Content-Type": "text/html; charset=utf-8",
  "Cache-Control": "private, no-store",
  Vary: LIVE_PASS_HEADER,
  "X-Content-Type-Options": "nosniff",
  "X-Robots-Tag": "noindex, nofollow",
};

function json(status: number, error: string): Response {
  return new Response(JSON.stringify({ error }), {
    status,
    headers: { ...HEADERS, "Content-Type": "application/json; charset=utf-8" },
  });
}

export async function readSentimentDaily(
  connection: string,
  hours: number,
  waitUntil: (promise: Promise<unknown>) => void,
) {
  const sql = postgres(connection, {
    max: 1,
    connect_timeout: 10,
    fetch_types: false,
    prepare: true,
  });
  try {
    try {
      const rows = await sql<SentimentDay[]>`
        SELECT to_char(day, 'YYYY-MM-DD') AS day,
               score::float8,
               funding_component::float8,
               oi_component::float8,
               liquidation_component::float8,
               taker_flow_component::float8,
               readings
        FROM market_sentiment_daily
        WHERE day > (now() AT TIME ZONE 'UTC')::date - (${hours} / 24)::int
        ORDER BY day`;
      if (rows.length > 0) return [...rows];
    } catch (error) {
      if ((error as { code?: string }).code !== "42P01") throw error;
    }
    const rows = await sql<SentimentDay[]>`
      SELECT to_char(date_trunc('day', computed_at AT TIME ZONE 'UTC'), 'YYYY-MM-DD') AS day,
             avg(score)::float8 AS score,
             avg(funding_component)::float8 AS funding_component,
             avg(oi_component)::float8 AS oi_component,
             avg(liquidation_component)::float8 AS liquidation_component,
             avg(taker_flow_component)::float8 AS taker_flow_component,
             count(*)::int AS readings
      FROM market_sentiment
      WHERE computed_at > now() - (${hours} || ' hours')::interval
      GROUP BY 1
      ORDER BY 1`;
    return [...rows];
  } finally {
    waitUntil(sql.end({ timeout: 5 }));
  }
}

export async function readSentimentAccess(
  connection: string,
  hashHex: string,
  waitUntil: (promise: Promise<unknown>) => void,
): Promise<boolean> {
  const sql = postgres(connection, {
    max: 1,
    connect_timeout: 10,
    fetch_types: false,
    prepare: true,
  });
  try {
    const rows = await sql<{ can_sentiment: boolean }[]>`
      SELECT can_sentiment
      FROM members.entitlements_for_pass(decode(${hashHex}, 'hex'))`;
    return rows[0]?.can_sentiment === true;
  } catch {
    // A membership database without migration 025 (or without the split-insights pass table)
    // grants nothing rather than failing open.
    return false;
  } finally {
    waitUntil(sql.end({ timeout: 5 }));
  }
}

export async function handleSentimentMap(
  request: Request,
  deps: SentimentMapDeps,
): Promise<Response | null> {
  const url = new URL(request.url);
  if (url.pathname.replace(/\/+$/, "") !== SENTIMENT_MAP_PATH) return null;
  if (request.method !== "GET") {
    return new Response(null, { status: 405, headers: { ...HEADERS, Allow: "GET" } });
  }
  if (url.searchParams.get("window") !== "90d") {
    return json(400, "window must be 90d");
  }
  const pass = request.headers.get(LIVE_PASS_HEADER);
  if (!pass) return json(401, "A member pass is required");
  if (!(await deps.signedIn(pass))) return json(401, "The member pass is expired or invalid");
  const hash = await sha256Hex(pass);
  if (!(await deps.access(hash))) return json(402, "trial_required");
  const rows = await deps.daily();
  return new Response(sentimentMapFragment(rows, deps.now()), { headers: HEADERS });
}
