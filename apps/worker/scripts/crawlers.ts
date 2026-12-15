/**
 * Crawler and AI-fetcher telemetry, from the `airrates_crawlers` Analytics Engine dataset written
 * by app/crawler-telemetry.ts.
 *
 *   CLOUDFLARE_ACCOUNT_ID=… CLOUDFLARE_API_TOKEN=… bun apps/worker/scripts/crawlers.ts [days]
 *
 * The token needs Account Analytics Read. Counts are weighted by _sample_interval. Blobs:
 * 1 crawler, 2 endpoint, 3 method, 4 status, 5 cache state, 6 content kind, 7 colo, 8 plan.
 * Doubles: 1 hits, 2 elapsed milliseconds.
 */
const days = Math.min(Math.max(Math.round(Number(process.argv[2] ?? 7)) || 7, 1), 90);
const account = process.env.CLOUDFLARE_ACCOUNT_ID;
const token = process.env.CLOUDFLARE_API_TOKEN;
if (!account || !token) {
  console.error("Set CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN (Account Analytics Read).");
  process.exit(1);
}

async function query(sql: string): Promise<Record<string, string | number>[]> {
  const res = await fetch(
    `https://api.cloudflare.com/client/v4/accounts/${account}/analytics_engine/sql`,
    { method: "POST", headers: { authorization: `Bearer ${token}` }, body: sql },
  );
  if (!res.ok) throw new Error(`Analytics Engine ${res.status}: ${await res.text()}`);
  return ((await res.json()) as { data: Record<string, string | number>[] }).data;
}

const window = `timestamp > NOW() - INTERVAL '${days}' DAY`;
const table = "airrates_crawlers";

console.log(`Crawler requests, last ${days} days, by crawler, status and cache`);
console.table(
  await query(`SELECT blob1 AS crawler, blob4 AS status, blob5 AS cache_state, blob6 AS kind,
      SUM(_sample_interval) AS hits, SUM(double2 * _sample_interval) / SUM(_sample_interval) AS avg_ms
    FROM ${table} WHERE ${window}
    GROUP BY crawler, status, cache_state, kind
    ORDER BY hits DESC LIMIT 100`),
);

console.log("Top endpoints by crawler");
console.table(
  await query(`SELECT blob1 AS crawler, blob2 AS endpoint, blob3 AS method, blob4 AS status,
      SUM(_sample_interval) AS hits
    FROM ${table} WHERE ${window}
    GROUP BY crawler, endpoint, method, status
    ORDER BY hits DESC LIMIT 100`),
);

console.log("Crawler hits by colo");
console.table(
  await query(`SELECT blob1 AS crawler, blob7 AS colo, SUM(_sample_interval) AS hits
    FROM ${table} WHERE ${window}
    GROUP BY crawler, colo
    ORDER BY hits DESC LIMIT 50`),
);
