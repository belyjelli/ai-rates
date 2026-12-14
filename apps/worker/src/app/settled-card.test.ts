import { describe, expect, test } from "bun:test";
import { createHash } from "node:crypto";
import type { VerifiedPair } from "./data";
import {
  buildSettledCard,
  CARD_MAX_AGE_DAYS,
  liquidationContext,
  runAgeDays,
  runDayKey,
  sha256HexSync,
} from "./settled-card";
import { cardsCsv } from "./settled-card-api";

const NOW = Date.parse("2026-12-14T12:00:00Z");

const row = (over: Partial<VerifiedPair> = {}): VerifiedPair => ({
  run_day: new Date("2026-12-14T00:00:00Z"),
  asset: "BTC",
  asset_class: "crypto",
  long_venue_id: "bybit",
  long_symbol: "BTCUSDT",
  short_venue_id: "gate",
  short_symbol: "BTC_USDT",
  size_usd: 10_000,
  days: 30,
  net_funding_usd: 412.77,
  net_funding_apr_percent: 50.2,
  win_rate_days: 0.897,
  avg_daily_usd: 13.76,
  long_settlements: 90,
  short_settlements: 88,
  missed_settlements: 0,
  thinner_leg_oi_usd: 41_900_000,
  worst_leg_abs_apr: 61.2,
  pair_stability: 0.81,
  long_charge_days: 30,
  short_charge_days: 29,
  ...over,
});

describe("the card's digest", () => {
  test("matches Node's SHA-256 on short, padded and multi-block inputs", () => {
    const cases = ["", "abc", "a".repeat(55), "b".repeat(56), "c".repeat(64), "d".repeat(200)];
    for (const input of cases) {
      expect(sha256HexSync(input)).toBe(createHash("sha256").update(input).digest("hex"));
    }
  });
});

describe("the card CSV", () => {
  test("neutralizes a spreadsheet formula in an exchange-provided string field", () => {
    const card = buildSettledCard({
      row: row({ long_symbol: '=HYPERLINK("https://evil.example")' }),
      now: NOW,
    });
    const csv = cardsCsv([card]);
    expect(csv).toContain('"\'=HYPERLINK(""https://evil.example"")"');
  });
});

describe("a settled card", () => {
  test("fees are subtracted here, because the stored figure is gross", () => {
    const card = buildSettledCard({ row: row(), now: NOW });
    // bybit 5.5 bps + gate 5 bps, four fills: 10,000 x 10.5 x 2 / 10000.
    expect(card.print.fees_usd).toBe(21);
    expect(card.print.funding_gross_usd).toBe(412.77);
    expect(card.print.funding_net_usd).toBe(391.77);
    // The annualised figure inherits the same subtraction rather than the stored gross APR.
    expect(card.print.apr_gross_percent).toBe(50.2);
    expect(card.print.apr_net_percent).toBeLessThan(card.print.apr_gross_percent);
    expect(card.print.apr_net_percent).toBeCloseTo(47.6654, 3);
  });

  test("each leg names the rate it was charged and whether that rate was verified", () => {
    const card = buildSettledCard({ row: row(), now: NOW });
    expect(card.print.fee_model).toMatchObject({
      fills: 4,
      long_taker_bps: 5.5,
      short_taker_bps: 5,
      long_bps_verified: true,
      short_bps_verified: true,
    });
    const assumed = buildSettledCard({
      row: row({ long_venue_id: "a-venue-the-catalog-does-not-know", long_symbol: "BTC" }),
      now: NOW,
    });
    expect(assumed.print.fee_model.long_taker_bps).toBe(5);
    expect(assumed.print.fee_model.long_bps_verified).toBe(false);
  });

  test("win-rate days are published on their own definition, never multiplied back", () => {
    const card = buildSettledCard({ row: row(), now: NOW });
    expect(card.evidence.win_rate_days).toBe(0.897);
    expect(card.evidence.days_window).toBe(30);
    // The stored row has neither count; inventing 26/29 from 0.897 x 30 would be a different claim.
    expect(card.evidence.days_won).toBeNull();
    expect(card.evidence.days_with_settlement).toBeNull();
    expect(card.evidence.win_rate_definition).toContain("any settlement");
  });

  test("a run that records the counts and risk fills them in", () => {
    const rich = buildSettledCard({
      row: row({
        days_won: 26,
        days_with_settlement: 29,
        long_open_interest_usd: 182_400_000,
        short_open_interest_usd: 41_900_000,
        max_drawdown_usd: 88.4,
        payback_days: 12,
      }),
      now: NOW,
    });
    expect(rich.evidence).toMatchObject({
      days_won: 26,
      days_with_settlement: 29,
      legs_oi_usd: { long: 182_400_000, short: 41_900_000 },
      risk: { max_drawdown_usd: 88.4, payback_days: 12, available: true },
    });
    // The ID's preimage is frozen at v1: these are evidence added later, and a card already cited
    // must keep the ID it was cited by.
    expect(rich.card_id).toBe(buildSettledCard({ row: row(), now: NOW }).card_id);
  });

  test("a ticker that is not ASCII still yields an ID the verifier can parse", () => {
    const card = buildSettledCard({ row: row({ asset: "币安人生" }), now: NOW });
    expect(card.card_id).toMatch(/^sc_2026-12-14_x[0-9a-f]{8}_[0-9a-f]{12}$/);
    // The placeholder is the asset's own hash, so two non-ASCII tickers do not share an ID prefix.
    const other = buildSettledCard({ row: row({ asset: "币安人生2" }), now: NOW });
    expect(other.card_id.slice(0, 20)).not.toBe(card.card_id.slice(0, 20));
  });

  test("every check passing is a pass, and one unknown is a fail", () => {
    expect(buildSettledCard({ row: row(), now: NOW }).kill.verdict).toBe("pass");
    const unscored = buildSettledCard({ row: row({ pair_stability: null }), now: NOW });
    expect(unscored.kill.verdict).toBe("fail");
    expect(unscored.kill.checks.find((c) => c.id === "pair_stability")?.status).toBe("unknown");
    const shallow = buildSettledCard({ row: row({ thinner_leg_oi_usd: 500_000 }), now: NOW });
    expect(shallow.kill.verdict).toBe("fail");
    expect(shallow.kill.checks.find((c) => c.id === "thinner_leg_oi")?.status).toBe("fail");
  });

  test("capacity falls to zero, not null, when there is no depth to size against", () => {
    const card = buildSettledCard({ row: row({ thinner_leg_oi_usd: null }), now: NOW });
    expect(card.capacity.deployable_usd).toBe(0);
    expect(card.capacity.expected_weekly_usd).toBe(0);
  });

  test("the ID is an address of the figures: stable, and sensitive to one of them", () => {
    const first = buildSettledCard({ row: row(), now: NOW });
    const again = buildSettledCard({ row: row(), now: NOW });
    expect(first.card_id).toBe(again.card_id);
    expect(first.card_id).toMatch(/^sc_2026-12-14_BTC_[0-9a-f]{12}$/);
    const moved = buildSettledCard({ row: row({ net_funding_usd: 412.78 }), now: NOW });
    expect(moved.card_id).not.toBe(first.card_id);
    // A change below what the card shows is not a different card: the ID addresses the figures as
    // presented, not the row's float precision.
    const dust = buildSettledCard({ row: row({ net_funding_usd: 412.7701 }), now: NOW });
    expect(dust.card_id).toBe(first.card_id);
  });

  test("a rebuilt card keeps the ID even though the liquidation block and links are extra", () => {
    const bare = buildSettledCard({ row: row(), now: NOW });
    const withContext = buildSettledCard({
      row: row(),
      now: NOW,
      liquidation: {
        rows: [
          {
            venue_id: "gate",
            venue_symbol: "BTC_USDT",
            notional_usd: 1_930_000,
            longs_usd: 1_410_000,
            shorts_usd: 520_000,
            events: 812,
          },
        ],
        feeds: ["gate", "okx"],
      },
    });
    expect(withContext.card_id).toBe(bare.card_id);
    expect(withContext.liquidation_context?.coverage).toBe("partial");
  });

  test("freshness is measured in whole run days, and says so", () => {
    expect(runDayKey(new Date("2026-12-14T23:00:00Z"))).toBe("2026-12-14");
    expect(runAgeDays("2026-12-14", NOW)).toBe(0);
    expect(runAgeDays("2026-12-14", Date.parse("2026-12-15T23:59:00Z"))).toBe(1);
    expect(runAgeDays("2026-12-14", Date.parse("2026-12-16T00:01:00Z"))).toBe(2);

    const current = buildSettledCard({ row: row(), now: Date.parse("2026-12-15T23:00:00Z") });
    expect(current.freshness).toBe("current");
    expect(current.stale_after_days).toBe(CARD_MAX_AGE_DAYS);
    const stale = buildSettledCard({ row: row(), now: Date.parse("2026-12-16T00:01:00Z") });
    expect(stale.freshness).toBe("stale");
  });

  test("the card says what would prove it wrong", () => {
    const card = buildSettledCard({ row: row(), now: NOW });
    expect(card.falsifier).toContain("reproduce funding_gross_usd to the cent");
    expect(card.falsifier).toContain("report it");
  });

  test("links verify the card at its own ID", () => {
    const card = buildSettledCard({ row: row(), now: NOW });
    expect(card.links.verify).toBe(`https://airrates.net/v1/settled-card/${card.card_id}`);
    expect(card.links.markdown).toBe("https://airrates.net/card/BTC.md");
  });

  test("a card with no liquidation read says null, not 'none'", () => {
    expect(buildSettledCard({ row: row(), now: NOW }).liquidation_context).toBeNull();
  });
});

describe("liquidation coverage", () => {
  const legs = [
    { leg: "long" as const, venue: "bybit" },
    { leg: "short" as const, venue: "gate" },
  ];
  const cell = (venue_id: string, venue_symbol: string) => ({
    venue_id,
    venue_symbol,
    notional_usd: 100,
    longs_usd: 60,
    shorts_usd: 40,
    events: 3,
  });

  test("one covered leg is partial, and names the leg it could not see", () => {
    const context = liquidationContext({
      base: "BTC",
      legs,
      rows: [cell("gate", "BTC_USDT")],
      feeds: ["gate", "okx"],
    });
    expect(context.coverage).toBe("partial");
    expect(context.covered_legs).toEqual(["short"]);
    expect(context.uncovered_legs).toEqual([{ leg: "long", venue: "bybit", reason: "no_feed" }]);
    expect(context.cells).toHaveLength(1);
  });

  test("both legs covered is full; neither is none with both legs named", () => {
    const both = liquidationContext({
      base: "BTC",
      legs: [
        { leg: "long", venue: "gate" },
        { leg: "short", venue: "okx" },
      ],
      rows: [cell("gate", "BTC_USDT"), cell("okx", "BTC-USDT-SWAP")],
      feeds: ["gate", "okx"],
    });
    expect(both.coverage).toBe("full");
    const neither = liquidationContext({
      base: "BTC",
      legs: [
        { leg: "long", venue: "binance" },
        { leg: "short", venue: "bybit" },
      ],
      rows: [],
      feeds: ["gate", "okx"],
    });
    expect(neither.coverage).toBe("none");
    expect(neither.cells).toEqual([]);
    expect(neither.uncovered_legs).toHaveLength(2);
  });

  test("a covered venue with no forced closes is full coverage with a zero, not no coverage", () => {
    const quiet = liquidationContext({
      base: "BTC",
      legs: [
        { leg: "long", venue: "gate" },
        { leg: "short", venue: "okx" },
      ],
      rows: [],
      feeds: ["gate", "okx"],
    });
    expect(quiet.coverage).toBe("full");
    expect(quiet.cells.map((c) => c.notional_usd)).toEqual([0, 0]);
  });
});

describe("card ids", () => {
  test("hashes the run day, the legs and the figures, not the presentation", () => {
    const card = buildSettledCard({ row: row(), now: NOW });
    const { card_id, links, ...figures } = card;
    expect(card_id).toBe(
      "sc_2026-12-14_BTC_" +
        sha256HexSync(
          [
            "2026-12-14",
            "crypto",
            "BTC",
            "bybit",
            "BTCUSDT",
            "gate",
            "BTC_USDT",
            "10000.000000",
            "30.000000",
            "412.770000",
            "21.000000",
            "0.897000",
            "41900000.000000",
            "0.810000",
            "0.000000",
            "v1",
          ].join("|"),
        ).slice(0, 12),
    );
    expect(links.page).toBe("https://airrates.net/card/BTC");
    expect(Object.keys(figures)).not.toContain("collateral");
  });
});
