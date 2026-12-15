/**
 * The reads behind `/v1/settled-card` and the `get_settled_card` tool, shared so REST and MCP
 * cannot disagree about a card.
 *
 * Ordering of responsibilities:
 *   - `settled-card.ts` is the pure builder (arithmetic, ID, kill conditions).
 *   - this module is the one place that touches the database and the feed list.
 *   - `app.ts` and `mcp.ts` are transports.
 *
 * A liquidation read failure is NOT fatal: the card is still true without it, so the field goes
 * null rather than the request failing. A run read failure is different: no row, no card.
 */
import { ASSET_CLASSES, type AssetClass } from "@ai-rates/core";
import { LIVE_LIQUIDATION_VENUES } from "../web/liquidation-feeds";
import type { DataSource, VerifiedPair } from "./data";
import { buildSettledCard, liquidationContext, type SettledCard } from "./settled-card";

const ASSET = /^[A-Z0-9._-]{1,24}$/;
const CARD_ID = /^sc_(\d{4}-\d{2}-\d{2})_([A-Za-z0-9]+)_([0-9a-f]{12})$/;
const LIQUIDATION_WINDOW_HOURS = 24 * 7;
/** One asset may hold a row per class; a card is one pair, so a handful is plenty to choose from. */
const CLASS_CANDIDATES = 8;
/** Rows read for the list, before keeping one card per asset. */
const LIST_SCAN = 60;
/** A placeholder ID cannot name its asset, so that lookup compares a whole night's rows. */
const RUN_SCAN_MAX = 1_000;

export type CardMiss =
  | { error: "no_settled_card"; reason: "no_run" | "asset_not_in_run"; run_day: string | null }
  | { error: "pair_not_in_run"; asset: string; long: string; short: string; run_day: string | null }
  | { error: "bad_asset" }
  | { error: "bad_class" }
  | { error: "bad_card_id" }
  | { error: "card_not_found" }
  | { error: "card_mismatch" };

export function parseCardAsset(value: string | null): string | null {
  const asset = (value ?? "").trim().toUpperCase();
  return ASSET.test(asset) ? asset : null;
}

export function parseCardClass(value: string | null): AssetClass | null | undefined {
  if (value === null || value === "") return null; // unpinned
  const found = ASSET_CLASSES.find((candidate) => candidate === value.toLowerCase());
  return found ?? undefined; // undefined means the caller named a class we do not have
}

/** The liquidation block for a card, or null when the read itself failed. */
async function liquidationFor(
  data: DataSource,
  row: VerifiedPair,
): Promise<SettledCard["liquidation_context"]> {
  try {
    const legs = [
      { leg: "long" as const, venue: row.long_venue_id, symbol: row.long_symbol },
      { leg: "short" as const, venue: row.short_venue_id, symbol: row.short_symbol },
    ];
    const rows = await data.cardLiquidations(
      legs.map(({ venue, symbol }) => ({ venueId: venue, symbol })),
      LIQUIDATION_WINDOW_HOURS,
    );
    // Match the exact pair, not just the venue: a venue may force-close a different symbol of the
    // same asset, and counting it as this leg's would overstate the block.
    const wanted = new Set(legs.map((leg) => `${leg.venue}\u0000${leg.symbol}`));
    const matched = rows.filter((cell) => wanted.has(`${cell.venue_id}\u0000${cell.venue_symbol}`));
    return liquidationContext({
      base: row.asset,
      legs: legs.map(({ leg, venue }) => ({ leg, venue })),
      rows: matched,
      feeds: LIVE_LIQUIDATION_VENUES,
    });
  } catch {
    return null;
  }
}

export function cardFor(
  row: VerifiedPair,
  now: number,
  liquidation?: SettledCard["liquidation_context"],
): SettledCard {
  const card = buildSettledCard({ row, now });
  return liquidation ? { ...card, liquidation_context: liquidation } : card;
}

/** Rows read for the settled card. A database that has not applied the run's migration answers as
 * an empty run rather than a fault: "nothing settled" is a state the card can state honestly. */
async function readCardRows(
  data: DataSource,
  options: Parameters<DataSource["settledCards"]>[0],
): Promise<VerifiedPair[]> {
  try {
    return await data.settledCards(options);
  } catch (error) {
    if ((error as { code?: string }).code === "42P01") return [];
    throw error;
  }
}

export async function cardsList(
  data: DataSource,
  limit: number,
  now: number,
): Promise<{ run_day: string | null; cards: SettledCard[] }> {
  // The bar is applied in SQL so the limit picks from the passing pairs first; fetching by net and
  // sorting afterwards would still only ever see the top ten, which is the set the bar rejects.
  // The run stores several pairs per asset; the list is a list of assets, so the scan is wider than
  // the answer and the best card per asset survives the dedupe.
  const rows = await readCardRows(data, { limit: LIST_SCAN, verifiedFirst: true });
  const cards = rows.map((row) => buildSettledCard({ row, now }));
  // Usable evidence first. The SQL order is by net funding, which is the right ranking for
  // /v1/verified but the wrong lead here: an agent that reads only the first card would meet a
  // failed one while eleven pairs passed. The sort is stable, so net funding still orders within
  // each verdict, and every card states its own verdict either way.
  cards.sort((a, b) =>
    a.kill.verdict === b.kill.verdict ? 0 : a.kill.verdict === "pass" ? -1 : 1,
  );
  const seen = new Set<string>();
  const unique = cards.filter((card) => {
    const key = `${card.pair.asset_class}\u0000${card.pair.asset}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  return {
    run_day: rows[0] ? new Date(rows[0].run_day).toISOString().slice(0, 10) : null,
    cards: unique.slice(0, limit),
  };
}

/**
 * One asset's card: the newest run, one class unless the caller pinned it, and one pair when the caller
 * names both venues. The run stores several pairs per asset, so naming a pair selects its card rather
 * than the asset's best.
 */
export async function cardForAsset(
  data: DataSource,
  asset: string,
  assetClass: AssetClass | null,
  now: number,
  pair?: { long: string; short: string },
): Promise<SettledCard | CardMiss> {
  const rows = await readCardRows(data, {
    asset,
    assetClass,
    ...(pair ? { long: pair.long, short: pair.short } : {}),
    limit: CLASS_CANDIDATES,
  });
  const [row] = rows;
  if (!row) {
    // Distinguish "no run has ever landed" from "this asset is not in the newest run" from "the pair
    // the caller named is not one the run replayed": three different answers for three different fixes.
    const any = await readCardRows(data, { limit: 1 });
    const runDay = any[0] ? new Date(any[0].run_day).toISOString().slice(0, 10) : null;
    if (any.length === 0) {
      return { error: "no_settled_card", reason: "no_run", run_day: null };
    }
    if (pair) {
      const forAsset = await readCardRows(data, { asset, assetClass, limit: 1 });
      if (forAsset.length > 0) {
        return {
          error: "pair_not_in_run",
          asset,
          long: pair.long,
          short: pair.short,
          run_day: runDay,
        };
      }
    }
    return { error: "no_settled_card", reason: "asset_not_in_run", run_day: runDay };
  }
  return cardFor(row, now, await liquidationFor(data, row));
}

/**
 * Verify a card by ID. The ID names the run day and the asset, so this is a PK read, a rebuild and
 * a hash comparison: no storage, no index, and the answer is genuinely "does this still stand".
 */
export async function cardById(
  data: DataSource,
  id: string,
  now: number,
): Promise<SettledCard | CardMiss> {
  const match = CARD_ID.exec(id);
  if (!match) return { error: "bad_card_id" };
  const runDay = match[1] ?? "";
  const asset = (match[2] ?? "").toUpperCase();
  // `x` + 8 hex is the placeholder for a ticker that is not ASCII, so the name cannot be recovered
  // from the ID. Compare against that night's rows instead; it is one small read and only this path.
  const placeholder = /^X[0-9A-F]{8}$/.test(asset);
  const rows = placeholder
    ? await readCardRows(data, { runDay, limit: RUN_SCAN_MAX })
    : await readCardRows(data, { runDay, asset, limit: CLASS_CANDIDATES });
  if (rows.length === 0) {
    // An ID older than the retention horizon resolves to nothing; it is expired, not forged.
    return { error: "card_not_found" };
  }
  for (const row of rows) {
    const card = cardFor(row, now, await liquidationFor(data, row));
    if (card.card_id === id) return card;
  }
  return { error: "card_mismatch" };
}

/** Whether a card is current enough to act on. Kept here so REST, MCP and the page agree. */
export function cardIsFresh(card: SettledCard): boolean {
  return card.freshness === "current" && card.kill.verdict === "pass";
}

/** The paid history read: at most this many cards in one answer. */
export const CARD_HISTORY_MAX = 200;
/** A history read with no dates is the last 30 run days. */
export const CARD_HISTORY_DEFAULT_DAYS = 30;

const DAY = /^\d{4}-\d{2}-\d{2}$/;

/**
 * The window of a history read. Absent bounds default to the last 30 run days; a malformed date or
 * a reversed range is refused rather than silently widened, because a caller asking for "from
 * December to January" should be told, not handed a year.
 */
export function cardHistoryRange(
  from: string | null,
  to: string | null,
  now: number,
): { from: string; to: string } | null {
  const until = (to ?? new Date(now).toISOString().slice(0, 10)).trim();
  const since = (
    from ??
    new Date(Date.parse(`${until}T00:00:00Z`) - (CARD_HISTORY_DEFAULT_DAYS - 1) * 86_400_000)
      .toISOString()
      .slice(0, 10)
  ).trim();
  if (!DAY.test(since) || !DAY.test(until)) return null;
  const a = Date.parse(`${since}T00:00:00Z`);
  const b = Date.parse(`${until}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b) || a > b) return null;
  return { from: since, to: until };
}

/** Every card in a window, newest run first. Paid: the free tier sees only the current one. */
export async function cardHistory(
  data: DataSource,
  options: {
    asset?: string;
    assetClass?: AssetClass | null;
    from: string;
    to: string;
    limit?: number;
  },
  now: number,
): Promise<SettledCard[]> {
  const rows = await readCardRows(data, {
    ...options,
    limit: Math.min(options.limit ?? CARD_HISTORY_MAX, CARD_HISTORY_MAX),
  });
  return rows.map((row) => buildSettledCard({ row, now }));
}

const CSV_COLUMNS = [
  "run_day",
  "asset",
  "asset_class",
  "long_venue",
  "long_symbol",
  "short_venue",
  "short_symbol",
  "days",
  "size_usd_per_leg",
  "funding_gross_usd",
  "fees_usd",
  "funding_net_usd",
  "apr_gross_percent",
  "apr_net_percent",
  "win_rate_days",
  "pair_stability",
  "worst_leg_abs_apr",
  "thinner_leg_oi_usd",
  "missed_settlements",
  "verdict",
  "freshness",
  "card_id",
] as const;

/** The history as CSV: one row per card-run, the same figures the JSON carries. */
export function cardsCsv(cards: readonly SettledCard[]): string {
  const rows = cards.map((card) => [
    card.run_day,
    card.pair.asset,
    card.pair.asset_class,
    card.pair.long.venue,
    card.pair.long.symbol,
    card.pair.short.venue,
    card.pair.short.symbol,
    card.settled_window.days,
    card.settled_window.size_usd_per_leg,
    card.print.funding_gross_usd,
    card.print.fees_usd,
    card.print.funding_net_usd,
    card.print.apr_gross_percent,
    card.print.apr_net_percent,
    card.evidence.win_rate_days,
    card.evidence.pair_stability,
    card.evidence.worst_leg_abs_apr,
    card.evidence.thinner_leg_oi_usd,
    card.evidence.missed_settlements,
    card.kill.verdict,
    card.freshness,
    card.card_id,
  ]);
  const cell = (value: unknown) => {
    if (typeof value !== "string") return value ?? "";
    // Spreadsheet formula injection: a quoted CSV field starting with =, +, -, @, tab or CR can
    // still be evaluated when opened in Excel/Sheets. Prefix it with an apostrophe.
    const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
    return `"${safe.replaceAll('"', '""')}"`;
  };
  return `${[CSV_COLUMNS, ...rows].map((row) => row.map(cell).join(",")).join("\r\n")}\r\n`;
}

/** The one plain sentence an MCP caller gets for a miss: it must say whether to trade. */
export function cardMissMessage(miss: CardMiss): string {
  if (miss.error === "no_settled_card") {
    return miss.reason === "no_run"
      ? "No settled run has been published yet, so there is no card. Do not propose a carry trade."
      : `No settled card for that asset in the ${miss.run_day ?? "latest"} run. Do not propose a carry trade on it.`;
  }
  if (miss.error === "card_not_found") {
    return "No card with that ID: it is older than the settled history kept, or it never existed.";
  }
  if (miss.error === "card_mismatch") {
    return "That ID does not describe the figures replayed now, so the card was altered or is not a card. Fetch a current one.";
  }
  if (miss.error === "pair_not_in_run") {
    return `${miss.asset} was replayed on ${miss.run_day ?? "the latest run"}, but not as ${miss.long} long / ${miss.short} short. Do not propose that pair on this card.`;
  }
  if (miss.error === "bad_asset") return "asset must be a ticker such as BTC";
  if (miss.error === "bad_class") return "class must be crypto, equity, commodity, index or fx";
  return "card_id must look like sc_YYYY-MM-DD_ASSET_xxxxxxxxxxxx";
}
