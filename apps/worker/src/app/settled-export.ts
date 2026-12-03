// HKLab copies one closed time range at a time. Aggregation happens off the origin.
import postgres from "postgres";
import markets from "../../../../py/settled/markets.json";

const cap = 4096;
const busy = () => new Response("deferred", { status: 503, headers: { "Retry-After": "60" } });

export async function settledExport(
  request: Request,
  env: Env & { SETTLED_EXPORT_TOKEN?: string },
  underPressure: () => Promise<boolean>,
): Promise<Response> {
  if (
    !env.SETTLED_EXPORT_TOKEN ||
    request.headers.get("authorization") !== `Bearer ${env.SETTLED_EXPORT_TOKEN}`
  ) {
    return new Response(null, { status: 404 });
  }
  if (request.method !== "POST") return new Response(null, { status: 405 });
  const q = new URL(request.url).searchParams;
  const market = markets.find((m) => m.venue === q.get("venue") && m.symbol === q.get("symbol"));
  const start = Number(q.get("start")),
    end = Number(q.get("end"));
  const maxWait = Math.min(500, Number(q.get("wait_ms") ?? 500));
  if (
    !Number.isFinite(maxWait) ||
    maxWait < 0 ||
    !market ||
    !Number.isSafeInteger(start) ||
    !Number.isSafeInteger(end) ||
    start <= 0 ||
    end <= start ||
    end - start > 3600 ||
    end > Math.floor(Date.now() / 3600000) * 3600
  )
    return new Response("invalid closed range", { status: 400 });
  if (await underPressure()) return busy();
  const db = postgres(env.HYPERDRIVE.connectionString, {
    max: 1,
    connect_timeout: 2,
    fetch_types: false,
    prepare: false,
  });
  const began = Date.now();
  const checkoutDeadline = setTimeout(() => {
    void db.end({ timeout: 0 }).catch(() => {});
  }, maxWait);
  try {
    let acquiredAt = began;
    const response = await db.begin("read only", async (tx) => {
      clearTimeout(checkoutDeadline);
      acquiredAt = Date.now();
      if (acquiredAt - began > maxWait) return busy();
      await tx`SET LOCAL statement_timeout = '1500ms'`;
      await tx`SET LOCAL lock_timeout = '200ms'`;
      // A transaction-scoped lock covers simultaneous clients across Cloudflare isolates.
      const [lease] = await tx`SELECT pg_try_advisory_xact_lock(186596513, 1) AS acquired`;
      if (!lease?.acquired || Date.now() - began > 500) return busy();
      const rows = await tx`
        SELECT * FROM (
          (SELECT 'funding' AS kind, (extract(epoch from settled_at)*1000000)::bigint::text AS us,
                  rate AS value, basis_hours AS hours, NULL::int AS settlements
           FROM funding_events WHERE venue_id=${market.venue} AND venue_symbol=${market.symbol}
             AND settled_at>=to_timestamp(${start}) AND settled_at<to_timestamp(${end})
           LIMIT ${cap + 1})
          UNION ALL
          (SELECT side AS kind, (extract(epoch from liquidated_at)*1000000)::bigint::text AS us,
                  notional_usd AS value, NULL::float8 AS hours, NULL::int AS settlements
           FROM liquidations WHERE venue_id=${market.venue} AND venue_symbol=${market.symbol}
             AND liquidated_at>=to_timestamp(${start}) AND liquidated_at<to_timestamp(${end})
           LIMIT ${cap + 1})
          UNION ALL
          (SELECT 'daily' AS kind, ((${end}::bigint)*1000000-1)::text AS us,
                  rate_sum AS value, basis_hours_sum AS hours, settlements
           FROM market_funding_daily WHERE ${end}::bigint % 86400 = 0
             AND venue_id=${market.venue} AND venue_symbol=${market.symbol}
             AND day=(to_timestamp(${end}) AT TIME ZONE 'UTC')::date-1)
        ) raw LIMIT ${cap + 1}`;
      if (rows.length > cap) return new Response("split time range", { status: 413 });
      return Response.json(
        { version: 1, venue: market.venue, symbol: market.symbol, start, end, rows },
        { headers: { "Cache-Control": "no-store" } },
      );
    });
    response.headers.set(
      "Server-Timing",
      `checkout;dur=${acquiredAt - began}, copy;dur=${Date.now() - acquiredAt}`,
    );
    return response;
  } catch (error) {
    const code = (error as { code?: string })?.code;
    if (code === "42501" || code === "42P01" || code === "42703") {
      console.error("settled export schema or grant unavailable", code);
      return new Response("export configuration unavailable", { status: 500 });
    }
    return busy();
  } finally {
    clearTimeout(checkoutDeadline);
    await db.end({ timeout: 1 });
  }
}
