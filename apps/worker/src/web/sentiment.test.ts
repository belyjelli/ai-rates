import { describe, expect, test } from "bun:test";
import type { Overview, SentimentDay, SentimentPoint } from "../app/data";
import type { SentimentParams } from "../app/params";
import { sentiment, sentimentMapFragment } from "./sentiment";

const NOW = Date.parse("2026-09-24T14:30:00Z");
const overview: Overview = {
  markets: 5402,
  venues: 14,
  assets: 1200,
  open_interest_usd: 1e10,
  updated_at: new Date(NOW - 10_000),
  sentiment_score: 62,
  sentiment_label: "greed",
};

const day = (over: Partial<SentimentDay> = {}): SentimentDay => ({
  day: "2026-09-24",
  score: 62,
  funding_component: 64,
  oi_component: 57,
  liquidation_component: 43,
  taker_flow_component: 33,
  readings: 48,
  ...over,
});

const point = (over: Partial<SentimentPoint>): SentimentPoint => ({
  computed_at: new Date(NOW - 60 * 60_000),
  score: 50,
  label: "neutral",
  funding_raw: 5.03,
  funding_component: 64.3,
  oi_raw: 1.2e11,
  oi_component: 57.1,
  liquidation_raw: 35.86,
  liquidation_component: 43.3,
  taker_flow_raw: -1.18,
  taker_flow_component: 33.3,
  ...over,
});

describe("sentiment", () => {
  test("the headline reads the newest point's score and label, toned by band", () => {
    const html = sentiment({
      overview,
      history: [point({ score: 62, label: "greed" })],
      params: { window: "7d" },
      now: NOW,
    });
    expect(html).toContain('<div class="hero-asset sent-long">62');
    expect(html).toContain('<span class="sent-label">greed</span>');
  });

  test("extreme fear and fear both tone as short, neutral as ink, greed and extreme greed as long", () => {
    const cases: [number, string, string][] = [
      [10, "extreme fear", "sent-short"],
      [40, "fear", "sent-short"],
      [50, "neutral", "sent-ink"],
      [60, "greed", "sent-long"],
      [90, "extreme greed", "sent-long"],
    ];
    for (const [score, label, tone] of cases) {
      const html = sentiment({
        overview,
        history: [point({ score, label })],
        params: { window: "7d" },
        now: NOW,
      });
      expect(html).toContain(`<div class="hero-asset ${tone}">${score}`);
    }
  });

  test("with no history the page says so and shows no headline number", () => {
    const html = sentiment({ overview, history: [], params: { window: "7d" }, now: NOW });
    expect(html).toContain("No readings yet in this window");
    expect(html).toContain('<div class="hero-asset">–</div>');
    expect(html).not.toContain("<table");
  });

  test("a component with no data in the window is shown as absent, not a fabricated reading", () => {
    const html = sentiment({
      overview,
      history: [point({ liquidation_raw: null, liquidation_component: null })],
      params: { window: "7d" },
      now: NOW,
    });
    expect(html).toContain(
      '<td>liquidation skew (24h)</td><td class="muted">No data in window</td>',
    );
  });

  test("the window strip marks the active window and links the others by query string", () => {
    const params: SentimentParams = { window: "30d" };
    const html = sentiment({ overview, history: [point({})], params, now: NOW });
    expect(html).toContain(
      '<a class="on" href="/sentiment?window=30d" aria-current="page">30d</a>',
    );
    expect(html).toContain('<a href="/sentiment">7d</a>');
    expect(html).toContain('<a href="/sentiment?window=24h">24h</a>');
    expect(html).toContain('<a href="/sentiment?window=90d">90d</a>');
  });

  test("raw values are formatted per component, not printed bare", () => {
    const html = sentiment({
      overview,
      history: [
        point({
          funding_raw: 5.032,
          oi_raw: 125_864_382_922.61,
          liquidation_raw: 35.86,
          taker_flow_raw: -1.18,
        }),
      ],
      params: { window: "7d" },
      now: NOW,
    });
    expect(html).toContain("+5.03%");
    expect(html).toContain("$125.86B");
    expect(html).toContain("+35.9% long-heavy");
    // The site's minus is U+2212, not a hyphen, everywhere a number can go negative (format.ts).
    expect(html).toContain("−1.18% net buy");
  });

  test("the chart hands the share card its own title and score axis, at the heights the band lines sit at", () => {
    const html = sentiment({
      overview,
      history: [point({ score: 27, label: "fear" }), point({ score: 30, label: "fear" })],
      params: { window: "7d" },
      now: NOW,
    });
    // The caption is only a count of readings; the card is titled by the reading itself.
    expect(html).toContain('data-share-title="Fear &amp; greed: 30, fear"');
    // 160-high plot, 8 padding: 100 sits at 8/160, 0 at 152/160, and the guides between.
    expect(html).toContain(
      'data-share-y="0.0500:100|0.2750:75|0.4550:55|0.5450:45|0.7250:25|0.9500:0"',
    );
    // Each labelled height is where the matching dashed guide is drawn.
    for (const score of [25, 45, 55, 75]) {
      const y = 160 - 8 - (score / 100) * (160 - 16);
      expect(html).toContain(`y1="${y}"`);
    }
  });

  test("the free map is 30 UTC days and carries the trial button, never the 90-day fragment", () => {
    const html = sentiment({
      overview,
      history: [point({})],
      daily: [day({ score: 62 })],
      params: { window: "7d" },
      now: NOW,
    });
    expect(html).toContain("30-day sentiment map");
    expect(html).toContain("data-sent-90");
    expect(html).toContain("data-sent-lock hidden");
    expect(html).toContain('title="24 Sep · 62 greed"');
    expect(html).toContain("30-day mix · 100% greed");
    expect(html).not.toContain("90-day sentiment map");
  });

  test("the 90-day fragment is the member copy, with no trial button", () => {
    const html = sentimentMapFragment([day({ score: 20 })], NOW);
    expect(html).toContain("90-day sentiment map");
    expect(html).toContain("90-day mix · 100% extreme fear");
    expect(html).not.toContain("data-sent-90");
    expect(html).not.toContain("data-sent-lock");
  });
});
