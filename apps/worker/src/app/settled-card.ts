/**
 * The settled card: one pair, one run day, one verdict.
 *
 * WHY THIS EXISTS. Funding spreads and liquidation totals are commodities; a dozen services ship
 * them and an agent can get them anywhere. What none of them ship is the settled print framed as
 * evidence an agent must hold before it proposes a carry trade: the fee-inclusive result of a
 * replay that already happened, with the names of both legs, the window, the fee model, the kill
 * conditions it was graded against, and a content-addressed ID a wallet can check.
 *
 * WHAT THIS MODULE IS. Pure arithmetic over one `market_pair_backtests` row plus an optional
 * liquidation read. It does no I/O, reads no clock but the one passed in, and is deterministic, so
 * the ID can be recomputed by a client and the falsifier can be tested rather than asserted.
 *
 * TWO CORRECTIONS THE STORED ROW FORCES, and both are why the payload cannot reuse the column
 * names:
 *
 *   1. `net_funding_usd` / `net_funding_apr_percent` are GROSS of fees. The replay engine computes
 *      them as the sum of both legs' settled funding and returns costs separately
 *      (packages/core/src/backtest.ts:331, :353); migration 011 stores none of the cost columns.
 *      So the fee-inclusive figure is arithmetic here, and the fields say `gross` or `net`
 *      explicitly rather than inheriting a misleading prefix.
 *
 *   2. `win_rate_days` is positive days as a share of days that had ANY settlement, not of the
 *      window's length (backtest.ts:90). The stored row has neither the numerator nor the
 *      denominator, so `days_won` and `days_with_settlement` stay null until a run writes them,
 *      and `win_rate_days` is published on its own definition instead of being multiplied back
 *      into a count that would be wrong.
 */
import { DEFAULT_PARTICIPATION, deployableUsd, expectedWeeklyUsd } from "@ai-rates/core";
import { HEADLINE_BAR, type VerifiedPair } from "./data";
import { retailRate } from "./retail-fees";

/** Days a card stays current after its run day. A card older than one missed run is not a card. */
export const CARD_MAX_AGE_DAYS = 1;

/** The coverage sentence. Which venues have feeds lives in web/liquidation-feeds.ts, not here. */
export const LIQUIDATION_COVERAGE_NOTE =
  "Forced closes are counted only for the venues whose feeds airrates ingests. A leg outside that set has no liquidation evidence here, and absence of a feed is not absence of liquidations.";

export type KillStatus = "pass" | "fail" | "unknown";
export type CardVerdict = "pass" | "fail";
export type CardFreshness = "current" | "stale";
export type Coverage = "none" | "partial" | "full";

export interface KillCheck {
  id: string;
  threshold: string;
  actual: number | null;
  status: KillStatus;
}

export interface CardLiquidationRow {
  venue_id: string;
  /** Present on the database row; the builder only needs the venue total. */
  venue_symbol?: string;
  notional_usd: number;
  longs_usd: number;
  shorts_usd: number;
  events: number;
}

export interface LiquidationContext {
  coverage: Coverage;
  covered_legs: ("long" | "short")[];
  uncovered_legs: { leg: "long" | "short"; venue: string; reason: "no_feed" }[];
  window: string;
  cells: {
    leg: "long" | "short";
    venue: string;
    asset: string;
    notional_usd: number;
    longs_usd: number;
    shorts_usd: number;
    events: number;
  }[];
  note: string;
}

export interface SettledCard {
  version: 1;
  card_id: string;
  run_day: string;
  issued_at: string;
  freshness: CardFreshness;
  stale_after_days: number;
  pair: {
    asset: string;
    asset_class: string;
    long: { venue: string; symbol: string; settlements: number; charge_days: number };
    short: { venue: string; symbol: string; settlements: number; charge_days: number };
  };
  settled_window: { days: number; size_usd_per_leg: number };
  print: {
    funding_gross_usd: number;
    fees_usd: number;
    funding_net_usd: number;
    apr_gross_percent: number;
    apr_net_percent: number;
    avg_daily_usd: number;
    fee_model: {
      fills: 4;
      long_taker_bps: number;
      short_taker_bps: number;
      long_bps_verified: boolean;
      short_bps_verified: boolean;
      wording: string;
    };
  };
  evidence: {
    win_rate_days: number;
    win_rate_definition: string;
    days_window: number;
    days_won: number | null;
    days_with_settlement: number | null;
    pair_stability: number | null;
    worst_leg_abs_apr: number | null;
    missed_settlements: number;
    thinner_leg_oi_usd: number | null;
    oi_source: "settled_run";
    legs_oi_usd: { long: number | null; short: number | null };
    risk: { max_drawdown_usd: number | null; payback_days: number | null; available: boolean };
  };
  capacity: {
    participation: number;
    deployable_usd: number;
    expected_weekly_usd: number;
    shrunk: false;
  };
  liquidation_context: LiquidationContext | null;
  kill: {
    verdict: CardVerdict;
    rule: string;
    checks: KillCheck[];
  };
  falsifier: string;
  links: { page: string; markdown: string; verify: string };
}

const SITE = "https://airrates.net";

const round = (value: number, digits: number): number => {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
};

const finite = (value: number | null | undefined): number | null =>
  typeof value === "number" && Number.isFinite(value) ? value : null;

/** A count is a whole number or absent; a fractional one would be a different kind of claim. */
const count = (value: number | null | undefined): number | null =>
  typeof value === "number" && Number.isFinite(value) ? Math.trunc(value) : null;

/** A run day as `YYYY-MM-DD` UTC: the card's date, and the prefix of its ID. */
export function runDayKey(runDay: Date | string): string {
  const date = runDay instanceof Date ? runDay : new Date(`${String(runDay)}T00:00:00Z`);
  return date.toISOString().slice(0, 10);
}

/** Whole UTC days between the run day and now: the age the freshness rule is measured in. */
export function runAgeDays(runDay: Date | string, now: number): number {
  const key = runDayKey(runDay);
  const started = Date.parse(`${key}T00:00:00Z`);
  const today = Date.parse(`${new Date(now).toISOString().slice(0, 10)}T00:00:00Z`);
  return Math.max(0, Math.round((today - started) / 86_400_000));
}

/**
 * The card's identity: a hash of the figures a reader would check, in a fixed order.
 *
 * It is a content address rather than a row locator, so `/v1/settled-card/{id}` can recompute it
 * from a fresh read and answer "does this card still say what it said, and has anyone edited it?"
 * without storing anything. Every float is formatted at six decimals and every null is the empty
 * string, so the same figures always hash the same on every runtime.
 */
export function cardId(card: Omit<SettledCard, "card_id" | "links">): string {
  const n = (value: number | null | undefined) =>
    value === null || value === undefined ? "" : value.toFixed(6);
  const preimage = [
    card.run_day,
    card.pair.asset_class,
    card.pair.asset,
    card.pair.long.venue,
    card.pair.long.symbol,
    card.pair.short.venue,
    card.pair.short.symbol,
    n(card.settled_window.size_usd_per_leg),
    n(card.settled_window.days),
    n(card.print.funding_gross_usd),
    n(card.print.fees_usd),
    n(card.evidence.win_rate_days),
    n(card.evidence.thinner_leg_oi_usd),
    n(card.evidence.pair_stability),
    n(card.evidence.missed_settlements),
    "v1",
  ].join("|");
  const digest = sha256HexSync(preimage).slice(0, 12);
  // A ticker is not always ASCII (`币安人生` is live today). Stripping to nothing would leave an
  // empty segment that the verifier cannot parse back, so a non-ASCII asset carries a stable
  // `x` + 8 hex placeholder instead. `cardById` resolves that form by scanning the run day.
  const tag =
    card.pair.asset.replace(/[^A-Za-z0-9]/g, "") ||
    `x${sha256HexSync(card.pair.asset).slice(0, 8)}`;
  return `sc_${card.run_day}_${tag}_${digest}`;
}

/**
 * A compact SHA-256 for the card ID. The Worker has WebCrypto (`crypto.subtle`) but that is async
 * and this builder is synchronous on purpose; a small synchronous implementation keeps one code path
 * that the browser, the Worker and the tests can all run. It is not used for anything secret — a
 * card ID is a content address, not a signature — and `settled-card.test.ts` checks it against
 * Node's `crypto` on multi-block inputs.
 */
export function sha256HexSync(input: string): string {
  const bytes = new TextEncoder().encode(input);
  const k = SHA256_K;
  const h: number[] = [...SHA256_H0];
  const padded = new Uint8Array(((bytes.length + 9 + 63) >> 6) << 6);
  padded.set(bytes);
  padded[bytes.length] = 0x80;
  const view = new DataView(padded.buffer);
  const bitLength = bytes.length * 8;
  view.setUint32(padded.length - 4, bitLength >>> 0, false);
  view.setUint32(padded.length - 8, Math.floor(bitLength / 2 ** 32), false);
  const w = new Uint32Array(64);
  for (let offset = 0; offset < padded.length; offset += 64) {
    for (let i = 0; i < 16; i++) w[i] = view.getUint32(offset + i * 4, false);
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }
    let [a, b, c, d, e, f, g, hh] = h;
    for (let i = 0; i < 64; i++) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const t1 = (hh + S1 + ch + k[i] + w[i]) >>> 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const t2 = (S0 + maj) >>> 0;
      hh = g;
      g = f;
      f = e;
      e = (d + t1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (t1 + t2) >>> 0;
    }
    h[0] = (h[0] + a) >>> 0;
    h[1] = (h[1] + b) >>> 0;
    h[2] = (h[2] + c) >>> 0;
    h[3] = (h[3] + d) >>> 0;
    h[4] = (h[4] + e) >>> 0;
    h[5] = (h[5] + f) >>> 0;
    h[6] = (h[6] + g) >>> 0;
    h[7] = (h[7] + hh) >>> 0;
  }
  return h.map((word) => word.toString(16).padStart(8, "0")).join("");
}

const rotr = (value: number, bits: number): number => (value >>> bits) | (value << (32 - bits));

const SHA256_H0 = [
  0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
] as const;

const SHA256_K = [
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
] as const;

/** The five published kill conditions, graded exactly as `bestVerifiedPair` grades the hero. */
export function killChecks(input: {
  thinnerLegOiUsd: number | null;
  worstLegAbsApr: number | null;
  pairStability: number | null;
  missedSettlements: number;
  fundingNetUsd: number;
}): KillCheck[] {
  const grade = (ok: boolean | null): KillStatus =>
    ok === null ? "unknown" : ok ? "pass" : "fail";
  return [
    {
      id: "thinner_leg_oi",
      threshold: `>=${HEADLINE_BAR.minThinnerLegOiUsd}`,
      actual: input.thinnerLegOiUsd,
      status: grade(
        input.thinnerLegOiUsd === null
          ? null
          : input.thinnerLegOiUsd >= HEADLINE_BAR.minThinnerLegOiUsd,
      ),
    },
    {
      id: "worst_leg_abs_apr",
      threshold: `<${HEADLINE_BAR.maxWorstLegAbsApr}`,
      actual: input.worstLegAbsApr,
      status: grade(
        input.worstLegAbsApr === null
          ? null
          : input.worstLegAbsApr < HEADLINE_BAR.maxWorstLegAbsApr,
      ),
    },
    {
      id: "pair_stability",
      threshold: `>=${HEADLINE_BAR.minPairStability}`,
      actual: input.pairStability,
      status: grade(
        input.pairStability === null ? null : input.pairStability >= HEADLINE_BAR.minPairStability,
      ),
    },
    {
      id: "missed_settlements",
      threshold: "=0",
      actual: input.missedSettlements,
      status: input.missedSettlements === 0 ? "pass" : "fail",
    },
    {
      id: "pays_round_trip",
      threshold: ">0 after four fills",
      actual: input.fundingNetUsd,
      status: input.fundingNetUsd > 0 ? "pass" : "fail",
    },
  ];
}

/**
 * Coverage is a fact about the feeds, not about the numbers: a covered venue with no liquidations
 * this week is `full`, coverage with a zero total, which is different from having no feed at all.
 */
export function liquidationContext(input: {
  base: string;
  legs: { leg: "long" | "short"; venue: string }[];
  rows: readonly CardLiquidationRow[];
  feeds: readonly string[];
  window?: string;
}): LiquidationContext {
  const fed = new Set(input.feeds);
  const covered = input.legs.filter((leg) => fed.has(leg.venue));
  const uncovered = input.legs
    .filter((leg) => !fed.has(leg.venue))
    .map((leg) => ({ leg: leg.leg, venue: leg.venue, reason: "no_feed" as const }));
  const coverage: Coverage =
    covered.length === 0 ? "none" : covered.length === input.legs.length ? "full" : "partial";
  const byVenue = new Map(input.rows.map((row) => [row.venue_id, row]));
  return {
    coverage,
    covered_legs: covered.map((leg) => leg.leg),
    uncovered_legs: uncovered,
    window: input.window ?? "7d",
    cells: covered.map((leg) => {
      const row = byVenue.get(leg.venue);
      return {
        leg: leg.leg,
        venue: leg.venue,
        asset: input.base,
        notional_usd: round(row?.notional_usd ?? 0, 2),
        longs_usd: round(row?.longs_usd ?? 0, 2),
        shorts_usd: round(row?.shorts_usd ?? 0, 2),
        events: row?.events ?? 0,
      };
    }),
    note: LIQUIDATION_COVERAGE_NOTE,
  };
}

const FALSIFIER =
  "Replaying this window's settled funding for these two symbols at the stated bps must reproduce funding_gross_usd to the cent, and fees_usd from four fills at those rates. If it does not, this card is wrong: report it.";

/**
 * Build the card. `liquidation` is omitted for list reads, where one extra read per row would be
 * ten round trips for a table nobody acts on; the field is then null, never a false "none".
 */
export function buildSettledCard(input: {
  row: VerifiedPair;
  now: number;
  liquidation?: { rows: readonly CardLiquidationRow[]; feeds: readonly string[]; window?: string };
  maxAgeDays?: number;
}): SettledCard {
  const { row, now } = input;
  const maxAgeDays = input.maxAgeDays ?? CARD_MAX_AGE_DAYS;
  const runDay = runDayKey(row.run_day);
  const size = finite(row.size_usd) ?? 0;
  const days = finite(row.days) ?? 0;

  const longFee = retailRate(row.long_venue_id);
  const shortFee = retailRate(row.short_venue_id);
  const fees = round((size * (longFee.takerBps + shortFee.takerBps) * 2) / 10_000, 2);
  const fundingGross = round(finite(row.net_funding_usd) ?? 0, 2);
  const fundingNet = round(fundingGross - fees, 2);
  const aprGross = round(finite(row.net_funding_apr_percent) ?? 0, 4);
  const aprNet = round(size > 0 && days > 0 ? (fundingNet / size / days) * 365 * 100 : 0, 4);
  const thinnerOi = finite(row.thinner_leg_oi_usd);
  const deployable =
    thinnerOi === null ? 0 : round(deployableUsd(thinnerOi, DEFAULT_PARTICIPATION), 2);
  const checks = killChecks({
    thinnerLegOiUsd: thinnerOi,
    worstLegAbsApr: finite(row.worst_leg_abs_apr),
    pairStability: finite(row.pair_stability),
    missedSettlements: row.missed_settlements,
    fundingNetUsd: fundingNet,
  });
  const verdict: CardVerdict = checks.every((check) => check.status === "pass") ? "pass" : "fail";
  const age = runAgeDays(row.run_day, now);

  const partial: Omit<SettledCard, "card_id" | "links"> = {
    version: 1,
    run_day: runDay,
    // The table carries no write timestamp, so the run day's start is the only honest instant.
    issued_at: `${runDay}T00:00:00Z`,
    freshness: age > maxAgeDays ? "stale" : "current",
    stale_after_days: maxAgeDays,
    pair: {
      asset: row.asset,
      asset_class: row.asset_class,
      long: {
        venue: row.long_venue_id,
        symbol: row.long_symbol,
        settlements: row.long_settlements,
        charge_days: row.long_charge_days,
      },
      short: {
        venue: row.short_venue_id,
        symbol: row.short_symbol,
        settlements: row.short_settlements,
        charge_days: row.short_charge_days,
      },
    },
    settled_window: { days, size_usd_per_leg: size },
    print: {
      funding_gross_usd: fundingGross,
      fees_usd: fees,
      funding_net_usd: fundingNet,
      apr_gross_percent: aprGross,
      apr_net_percent: aprNet,
      avg_daily_usd: round(finite(row.avg_daily_usd) ?? 0, 2),
      fee_model: {
        fills: 4,
        long_taker_bps: longFee.takerBps,
        short_taker_bps: shortFee.takerBps,
        long_bps_verified: longFee.verified,
        short_bps_verified: shortFee.verified,
        wording:
          "Retail taker fees on four fills, both legs. Not a member's rate. Excludes basis, funding-interval drift, slippage and withdrawal costs.",
      },
    },
    evidence: {
      win_rate_days: finite(row.win_rate_days) ?? 0,
      win_rate_definition:
        "Share of days that had any settlement on which net funding was positive, not of the window's length.",
      days_window: days,
      days_won: count(row.days_won),
      days_with_settlement: count(row.days_with_settlement),
      pair_stability: finite(row.pair_stability),
      worst_leg_abs_apr: finite(row.worst_leg_abs_apr),
      missed_settlements: row.missed_settlements,
      thinner_leg_oi_usd: thinnerOi,
      oi_source: "settled_run",
      legs_oi_usd: {
        long: finite(row.long_open_interest_usd),
        short: finite(row.short_open_interest_usd),
      },
      risk: {
        max_drawdown_usd: finite(row.max_drawdown_usd),
        payback_days: finite(row.payback_days),
        // "Available" means the run recorded the replay's risk figures at all. A card built from an
        // older row says so rather than implying a calm pair.
        available: finite(row.max_drawdown_usd) !== null || finite(row.payback_days) !== null,
      },
    },
    capacity: {
      participation: DEFAULT_PARTICIPATION,
      deployable_usd: deployable,
      expected_weekly_usd: round(expectedWeeklyUsd(aprNet / 100 / 52, deployable), 2),
      shrunk: false,
    },
    liquidation_context: input.liquidation
      ? liquidationContext({
          base: row.asset,
          legs: [
            { leg: "long", venue: row.long_venue_id },
            { leg: "short", venue: row.short_venue_id },
          ],
          rows: input.liquidation.rows,
          feeds: input.liquidation.feeds,
          window: input.liquidation.window,
        })
      : null,
    kill: {
      verdict,
      rule: "Every check must pass. A null column is unknown, and unknown fails.",
      checks,
    },
    falsifier: FALSIFIER,
  };
  const id = cardId(partial);
  return {
    ...partial,
    card_id: id,
    links: {
      page: `${SITE}/card/${row.asset}`,
      markdown: `${SITE}/card/${row.asset}.md`,
      verify: `${SITE}/v1/settled-card/${id}`,
    },
  };
}
