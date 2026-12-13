import postgres from "postgres";
import { type Locale, withLocale } from "../web/i18n";
import { comparison, insightsPage } from "../web/settled-insights";
import { sha256Hex } from "./live-pass";

export interface StudyRow {
  asset: string;
  long: [string, string];
  short: [string, string];
  observed_on: [string, string];
  liquidated_side: "long" | "short";
  forward_hours: number;
  observed_hours: number;
  threshold_usd: number | null;
  fees_usd: number;
  high_hours: number;
  other_hours: number;
  high_median_net_usd: number | null;
  other_median_net_usd: number | null;
}

export interface Study {
  version: 1;
  snapshot: string;
  from_epoch: number;
  until_epoch: number;
  quantile: number;
  size_usd_per_leg: number;
  fee_bps_per_fill: Record<string, number>;
  observation: "hour";
  rows: StudyRow[];
}

export async function readPublicStudy(sql: postgres.Sql): Promise<Study | null> {
  const [row] = await sql<{ body: Study }[]>`
    SELECT body FROM settled_insights.public_snapshot WHERE singleton = true`;
  const study = row?.body;
  return study?.version === 1 && Array.isArray(study.rows) && study.rows.length <= 1 ? study : null;
}

export async function readPaidStudy(
  connection: string,
  hash: string,
  api: boolean,
  ctx: { waitUntil(promise: Promise<unknown>): void },
): Promise<Study | null> {
  const db = postgres(connection, { max: 1, fetch_types: false, connect_timeout: 3 });
  try {
    const [row] = await db<{ body: Study | null }[]>`
      SELECT settled_insights.read_private(decode(${hash}, 'hex'), ${api}) AS body, now()`;
    return row?.body ?? null;
  } finally {
    ctx.waitUntil(db.end({ timeout: 3 }));
  }
}

function csv(study: Study) {
  const columns = [
    "snapshot",
    "from_epoch",
    "until_epoch",
    "quantile",
    "size_usd_per_leg",
    "asset",
    "long_venue",
    "long_symbol",
    "short_venue",
    "short_symbol",
    "observed_venue",
    "observed_symbol",
    "liquidated_side",
    "forward_hours",
    "observed_hours",
    "threshold_usd",
    "long_fee_bps_per_fill",
    "short_fee_bps_per_fill",
    "fees_usd",
    "high_hours",
    "other_hours",
    "high_median_net_usd",
    "other_median_net_usd",
  ];
  const records = study.rows.map((r) => [
    study.snapshot,
    study.from_epoch,
    study.until_epoch,
    study.quantile,
    study.size_usd_per_leg,
    r.asset,
    ...r.long,
    ...r.short,
    ...r.observed_on,
    r.liquidated_side,
    r.forward_hours,
    r.observed_hours,
    r.threshold_usd,
    study.fee_bps_per_fill[r.long[0]],
    study.fee_bps_per_fill[r.short[0]],
    r.fees_usd,
    r.high_hours,
    r.other_hours,
    r.high_median_net_usd,
    r.other_median_net_usd,
  ]);
  return `${[columns, ...records]
    .map((row) =>
      row
        .map((v) => (typeof v === "string" ? `"${v.replaceAll('"', '""')}"` : (v ?? "")))
        .join(","),
    )
    .join("\r\n")}\r\n`;
}

interface AccessDeps {
  locale: Locale;
  read: (hash: string, api: boolean) => Promise<Study | null>;
  limit: () => Promise<boolean>;
}

export async function handleInsights(request: Request, deps: AccessDeps) {
  const url = new URL(request.url);
  const path = url.pathname.replace(/\/+$/, "");
  const api = path === "/v1/insights";
  if (!api && path !== "/insights") return null;
  const headers = { "cache-control": "private, no-store", vary: "Authorization, X-Live-Pass" };
  const error = (status: number, message: string) =>
    Response.json({ error: message }, { status, headers });
  const html = (render: () => string) =>
    new Response(withLocale(deps.locale, render), {
      headers: { ...headers, "content-type": "text/html; charset=utf-8" },
    });
  if (request.method !== "GET")
    return new Response(null, { status: 405, headers: { ...headers, allow: "GET" } });
  if (!api && !request.headers.has("x-live-pass")) return html(insightsPage);
  const key = api
    ? /^Bearer (plk_(?:live|test)_[A-Za-z0-9_-]{43})$/.exec(
        request.headers.get("authorization") ?? "",
      )?.[1]
    : request.headers.get("x-live-pass");
  if (!key || (!api && !/^[A-Za-z0-9_-]{43}$/.test(key))) return error(401, "Credential required");
  try {
    if (!(await deps.limit())) return error(429, "Request limit reached");
    const study = await deps.read(await sha256Hex(key), api);
    if (!study) return error(403, "Active data access or a published snapshot is required");
    if (!api) return html(() => comparison(study, url.searchParams));
    const exportHeaders = {
      ...headers,
      "x-settled-fee-model":
        "Settled funding minus two fills per leg at the snapshot fee rates. Excludes basis changes and slippage.",
    };
    const format = url.searchParams.get("format") ?? "json";
    if (format === "csv")
      return new Response(csv(study), {
        headers: {
          ...exportHeaders,
          "content-type": "text/csv; charset=utf-8",
          "content-disposition": `attachment; filename="settled-${study.snapshot}.csv"`,
        },
      });
    if (format === "json") return Response.json(study, { headers: exportHeaders });
    return error(400, "Supported formats are json and csv");
  } catch {
    return error(503, "Insights temporarily unavailable");
  }
}
