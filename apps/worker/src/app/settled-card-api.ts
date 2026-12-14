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

export type CardMiss =
  | { error: "no_settled_card"; reason: "no_run" | "asset_not_in_run"; run_day: string | null }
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
  const rows = await readCardRows(data, { limit });
  return {
    run_day: rows[0] ? new Date(rows[0].run_day).toISOString().slice(0, 10) : null,
    cards: rows.map((row) => buildSettledCard({ row, now })),
  };
}

/** One asset's card: the newest run, one class unless the caller pinned it. */
export async function cardForAsset(
  data: DataSource,
  asset: string,
  assetClass: AssetClass | null,
  now: number,
): Promise<SettledCard | CardMiss> {
  const rows = await readCardRows(data, {
    asset,
    assetClass,
    limit: CLASS_CANDIDATES,
  });
  const [row] = rows;
  if (!row) {
    // Distinguish "no run has ever landed" from "this asset is not in the newest run": the first
    // tells an agent the pipeline is down, the second is a verdict about one pair.
    const any = await readCardRows(data, { limit: 1 });
    return {
      error: "no_settled_card",
      reason: any.length === 0 ? "no_run" : "asset_not_in_run",
      run_day: any[0] ? new Date(any[0].run_day).toISOString().slice(0, 10) : null,
    };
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
  const rows = await readCardRows(data, { runDay, asset, limit: CLASS_CANDIDATES });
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
  if (miss.error === "bad_asset") return "asset must be a ticker such as BTC";
  if (miss.error === "bad_class") return "class must be crypto, equity, commodity, index or fx";
  return "card_id must look like sc_YYYY-MM-DD_ASSET_xxxxxxxxxxxx";
}
