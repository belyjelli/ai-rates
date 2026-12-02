import type { LiquidationFeedRow, VenueStatus } from "../app/data";
import { ageText, esc, formatUsd, since } from "./format";
import { venueName } from "./venues";

/**
 * Which venues publish forced closes, which were proven not to, and what each feed has actually
 * stored today.
 *
 * WHY A TABLE OF NEGATIVES, and not only of what works. "gate and okx" was the whole liquidation
 * story for five days because nobody had written down which other venues had been tried; the same
 * sentence then had to be corrected in three places when the fleet grew. A venue that publishes
 * nothing is a finding, it cost a 20-minute probe to establish, and it is the first thing a reader
 * asks when a venue they trade on is missing from /liquidations.
 *
 * EVERY VERDICT CARRIES ITS EVIDENCE AND ITS DATE, for the same reason the rest of the site quotes
 * measurements rather than adjectives: "no feed" that cannot be re-run is an opinion. Each negative
 * below was measured with a CONTROL channel on the same socket -- a channel known to push -- so a
 * quiet market and a host that sends us nothing are distinguishable, which is exactly the mistake
 * the htx bug made on 2026-09-18 (connected, subscribed, delivering nothing, reported healthy).
 */

export type FeedVerdict = "live" | "none" | "unresolved" | "partial" | "blocked";

export interface FeedEntry {
  venueId: string;
  verdict: FeedVerdict;
  /** How it is read, for a venue we ingest. Empty for one we do not. */
  transport: string;
  /** The measurement, in one line. Shown in the table, so it stays short and concrete. */
  evidence: string;
}

/** Measured 2026-09-18 from hklab and from a development machine; see commit 727d489 and 154faf1. */
export const FEEDS: readonly FeedEntry[] = [
  {
    venueId: "bitfinex",
    verdict: "live",
    transport: "REST",
    evidence:
      "USDt perpetuals. Each forced fill is matched to a public trade for its executed size and price. Ambiguous fills are omitted.",
  },
  {
    venueId: "okx",
    verdict: "live",
    transport: "socket + REST",
    evidence: "liquidation-orders, one topic for every swap; 4.5 events/min measured",
  },
  {
    // Read from 2026-09-18 to 2026-09-23 off fstream.binancefuture.com, which is the TESTNET: play
    // money, with single $85M "liquidations" on KERNEL. Migration 024 deleted every row it wrote.
    // Production resumed 2026-09-24 on the /market/ route; the legacy /ws/ path sends nothing.
    venueId: "binance",
    verdict: "live",
    transport: "socket",
    evidence:
      "!forceOrder@arr on the /market/ route; 15 in 40s measured. Rows before 2026-09-24 came from its testnet and were deleted",
  },
  {
    venueId: "bybit",
    verdict: "live",
    transport: "socket",
    evidence: "allLiquidation per symbol, 805 topics over 5 frames; 2.2/min",
  },
  {
    venueId: "gate",
    verdict: "live",
    transport: "REST",
    evidence:
      "Its socket works too, but the two shapes differ in time precision, so one is read to avoid storing a close twice",
  },
  {
    venueId: "htx",
    verdict: "live",
    transport: "socket",
    evidence: "public.*.liquidation_orders, wildcard, unauthenticated; 0.23/min",
  },
  {
    venueId: "aster",
    verdict: "live",
    transport: "socket",
    evidence: "binance-shaped forced-order stream on its own host; 0.08/min",
  },
  {
    venueId: "dydx",
    verdict: "live",
    transport: "REST",
    evidence:
      "Public trades carry type LIQUIDATED, with months of history: a cold sweep read back to April",
  },
  {
    // Added 2026-09-24. The sign of position_qty names the position; the docs are silent, so it was
    // checked against the price move before 268 rows (257 agreed).
    venueId: "orderly",
    verdict: "live",
    transport: "REST",
    evidence:
      "/liquidated_positions lists every forced close on the shared book, about 100 a day, ten days back",
  },
  {
    // Added 2026-09-24. `side` is the closing order (LONG closed a short); 146 of 150 agreed with the
    // price move before them.
    venueId: "bluefin",
    verdict: "live",
    transport: "REST",
    evidence:
      "Trades filtered to tradeType=LIQUIDATION, which the default ORDER filter hides; full history since launch",
  },
  {
    venueId: "mexc",
    verdict: "none",
    transport: "",
    evidence:
      "No liquidation channel answers at all; only the trade stream acked, 1,624 control messages. REST is 403 from our region",
  },
  {
    venueId: "bingx",
    verdict: "none",
    transport: "",
    evidence:
      "12 liquidation channel spellings rejected with 'dataType not support' while its trade channel was accepted; REST says the endpoint does not exist",
  },
  {
    venueId: "kucoin",
    verdict: "none",
    transport: "",
    evidence:
      "Every liquidation topic answers '404 topic does not exist'; its execution feed works",
  },
  {
    // Added 2026-10-08. Hyperliquid itself still publishes no forced close (the 2026-09-18 probe: no
    // liquidations subscription, no marker on 550 trades), so this reads 0xArchive, an indexer of the
    // node's fills. Both sides were checked against Hyperliquid's own userFillsByTime. A free key
    // covers the 20 deepest markets; see profitlock-worker collector/internal/adapters/hyperliquid.
    venueId: "hyperliquid",
    verdict: "live",
    // The source is not named on the page (the owner's call, 2026-10-09); the comment above is the record.
    transport: "REST",
    evidence:
      "It publishes none itself, so they come from an index of its node's fills: the 20 deepest markets, each close folded from its fills (7,606 BTC fills were 4,361 closes in a day)",
  },
  {
    // Re-probed 2026-10-10. September subscribed to bare `liquidation`, which is still "Invalid
    // stream"; the documented `liquidation.<symbol>` is accepted for every perp (a made-up symbol is
    // refused, so the stream is real). Nothing arrived in 30 quiet minutes, and the docs do not say
    // whose side `S` is, so the collector reads it as the order's side until the first events can
    // be checked against the tape. See profitlock-worker collector/internal/stream/liqbackpack.go.
    venueId: "backpack",
    verdict: "live",
    transport: "socket",
    evidence:
      "A liquidation stream per perp, documented and accepted for all of them; none seen yet in a quiet market, so its side reading waits on the first events",
  },
  {
    venueId: "pacifica",
    verdict: "none",
    transport: "",
    evidence: "648 trades delivered, with no type, cause or event field on any of them",
  },
  {
    // Resolved 2026-09-24: LIQUIDATION trades are real, just rare (~one per market every two hours).
    venueId: "paradex",
    verdict: "live",
    transport: "REST",
    evidence:
      "Trades marked LIQUIDATION, rare enough that 24 minutes of the socket missed them; the REST history holds hundreds per market",
  },
  {
    // Resolved 2026-09-24: the liquidated account is always the taker, checked on 7 long and 8 short.
    venueId: "lighter",
    verdict: "live",
    transport: "socket",
    evidence:
      "Every trade channel carries a liquidation_trades array; the taker is the liquidated account, on 15 of 15 both ways",
  },
  {
    // Added 2026-09-24: Lighter's Robinhood Chain deployment, same API and side rule, its own ids.
    venueId: "lighter-rh",
    verdict: "live",
    transport: "socket",
    evidence:
      "The Robinhood Chain deployment of Lighter: the same liquidation_trades array, read against its own markets",
  },
  {
    // Added 2026-09-24. Side confirmed against the Solana program log on three transactions.
    venueId: "phoenix",
    verdict: "live",
    transport: "REST",
    evidence:
      "Fills marked LiquidateViaMarketOrder; a close that hits several makers is folded into one by transaction",
  },
  {
    // Added 2026-09-24. Side confirmed on the liquidated user's own fill.
    venueId: "risex",
    verdict: "live",
    transport: "socket",
    evidence:
      "All-markets trades; a liquidation carries the 1% liquidation fee, and the liquidated account is the taker",
  },
  {
    // Added 2026-09-24. Drift's liquidation records under the Velocity name.
    venueId: "velocity",
    verdict: "live",
    transport: "REST",
    evidence:
      "/stats/liquidations lists every perp liquidation with 31 days behind it; a quiet venue, about one every two days",
  },
  {
    // Added 2026-09-24. Needs permessage-deflate: the handshake is 403 without it.
    venueId: "nado",
    verdict: "live",
    transport: "socket",
    evidence:
      "A public liquidation stream for every product; amount's sign names the position, 50 of 50 against the archive",
  },
];

const VERDICT_TITLE: Record<FeedVerdict, string> = {
  live: "Ingested: forced closes from this venue land in the table",
  none: "Probed with a control channel on the same socket, and it publishes nothing",
  unresolved: "The venue documents a liquidation marker that never occurred while we watched",
  partial: "Enough is published to see liquidations, but not enough to map them safely",
  blocked: "The venue publishes forced closes, but no source we can trust reaches our collector",
};

const UNREAD_TITLE =
  "The collector's database could not be read, so this feed's state is not known right now";

/** Feeds first, and within them the busiest, then the venues that publish nothing. */
const VERDICT_ORDER: FeedVerdict[] = ["live", "blocked", "partial", "unresolved", "none"];

/**
 * How a live feed is doing right now.
 *
 * SILENCE IS NOT A FAULT HERE, which is the opposite of the collector table's rule. Measured rates
 * run from 4.5 events a minute (okx) to one every twelve minutes (aster), so an hour with nothing
 * is an ordinary hour on the thin feeds. What IS a fault is the feed's own run health: a socket that
 * connects, is dropped and reconnects forever reports through the venue row the feed writes under
 * `<venue>:liq`, and that is what colours this column.
 */
export function feedState(
  entry: FeedEntry,
  row: LiquidationFeedRow | undefined,
  health: VenueStatus | undefined,
  now: number,
): { state: string; title: string } {
  if (entry.verdict !== "live") {
    return { state: entry.verdict, title: VERDICT_TITLE[entry.verdict] };
  }
  if (health?.last_error) {
    return { state: "failing", title: health.last_error };
  }
  if (!row || row.events_24h === 0) {
    return {
      state: "silent",
      title: "Connected, but nothing has been stored in 24 hours — check this one",
    };
  }
  const age = row.last_at ? now - row.last_at.getTime() : Number.POSITIVE_INFINITY;
  // Six hours: longer than any gap the thinnest measured feed (one event every 12 minutes) should
  // produce, and short enough that a feed the venue has stopped serving surfaces the same day.
  if (age > 6 * 3_600_000) {
    return { state: "quiet", title: `Last forced close ${ageText(row.last_at, now)}` };
  }
  return { state: "live", title: VERDICT_TITLE.live };
}

export function liquidationFeedTable(data: {
  feeds: LiquidationFeedRow[] | null;
  /** Null when the collector's database could not be read at all: an ingested feed reads `unknown`. */
  venues: VenueStatus[] | null;
  now: number;
}): string {
  const { feeds, now } = data;
  const unread = data.venues === null;
  const byVenue = new Map((feeds ?? []).map((row) => [row.venue_id, row]));
  const byHealth = new Map((data.venues ?? []).map((venue) => [venue.venue_id, venue]));

  const ranked = [...FEEDS].sort(
    (a, b) =>
      VERDICT_ORDER.indexOf(a.verdict) - VERDICT_ORDER.indexOf(b.verdict) ||
      (byVenue.get(b.venueId)?.events_24h ?? 0) - (byVenue.get(a.venueId)?.events_24h ?? 0) ||
      venueName(a.venueId).localeCompare(venueName(b.venueId)),
  );

  const body = ranked
    .map((entry) => {
      const row = byVenue.get(entry.venueId);
      const health = byHealth.get(`${entry.venueId}:liq`);
      // With nothing read, `feedState` would call every ingested feed `silent` and ask for each to be
      // checked. A venue that publishes nothing keeps its verdict: that was measured, not read.
      const { state, title } =
        unread && entry.verdict === "live"
          ? { state: "unknown", title: UNREAD_TITLE }
          : feedState(entry, row, health, now);
      const longs =
        row && row.events_24h > 0
          ? `${Math.round((row.longs_24h / row.events_24h) * 100)}%`
          : '<span class="dim">–</span>';
      return `<tr data-k="${esc(entry.venueId)}">
<td><div class="leg"><a class="venue" href="/markets/${esc(entry.venueId)}">${esc(venueName(entry.venueId))}</a><span class="meta">${esc(entry.transport || "no public feed")}</span></div></td>
<td><span class="st st-${state}" title="${esc(title)}">${state}</span></td>
<td class="num">${row ? row.events_24h.toLocaleString("en-US") : '<span class="dim">–</span>'}</td>
<td class="num dim">${row ? row.events_1h.toLocaleString("en-US") : ""}</td>
<td class="num">${row ? formatUsd(row.notional_24h) : '<span class="dim">–</span>'}</td>
<td class="num dim">${row ? row.markets_24h.toLocaleString("en-US") : ""}</td>
<td class="num">${longs}</td>
<td class="dim">${row?.last_at ? since(row.last_at, now) : unread ? "–" : "never"}</td>
<td class="feed-why">${esc(entry.evidence)}</td>
</tr>`;
    })
    .join("");

  const live = FEEDS.filter((feed) => feed.verdict === "live").length;
  const none = FEEDS.filter((feed) => feed.verdict === "none").length;
  const events = (feeds ?? []).reduce((sum, row) => sum + row.events_24h, 0);

  return `<h2>Liquidation feeds</h2>
<p class="lede">Which exchanges publish forced closes, and which were tested and publish none. Every venue here was probed with a <b>control channel on the same connection</b> — a channel known to be pushing — so a quiet market and a venue that sends us nothing are different findings. Silence in the count below is not a fault by itself: the measured rates run from 4.5 a minute to one every twelve minutes. A feed that connects and is repeatedly dropped is a fault, and reports as one.</p>
<p class="facts" data-live="liqfeed-facts"><span><b>${live}</b> feeds ingested</span><span><b>${none}</b> publish nothing</span><span><b>${events.toLocaleString("en-US")}</b> forced closes in 24h</span></p>
${
  unread
    ? '<p class="notes">The collector\'s database could not be read, so the state and counts of every ingested feed below are unknown rather than zero.</p>'
    : feeds === null
      ? '<p class="notes">The liquidation table could not be read, so the counts below are missing rather than zero.</p>'
      : ""
}
<div class="sheet-wrap"><table class="sheet">
<thead><tr><th>Exchange</th><th>Feed</th><th class="num">24h</th><th class="num" title="Forced closes stored in the last hour">1h</th><th class="num" title="Notional of the last 24 hours, where the venue's size could be converted to dollars">Money</th><th class="num" title="Distinct markets that liquidated in the last 24 hours">Markets</th><th class="num" title="Share of the last 24 hours that closed a long position">Longs</th><th>Last close</th><th>Evidence</th></tr></thead>
<tbody data-live="liqfeeds">${body}</tbody>
</table></div>
<p class="notes">Rates were measured on 2026-09-18 over 20–24 minutes per venue. A venue publishing nothing today may publish tomorrow; these verdicts are dated, not permanent.</p>`;
}
