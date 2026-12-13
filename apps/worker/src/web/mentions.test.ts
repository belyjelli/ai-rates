import { describe, expect, test } from "bun:test";
import type { EtfMentionEvent, MentionEvent, TimelineEntry } from "../app/mentions";
import { MENTIONS_DAYS, MENTIONS_PATH } from "../app/params";
import { withLocale } from "./i18n";
import {
  MENTIONS_CSS,
  MENTIONS_SCRIPT,
  mentionPreview,
  mentionsFragment,
  mentionsPanel,
} from "./mentions";

const AT = Date.parse("2026-12-11T09:30:00Z");
const NOTE = "(Posted 2026-12-11 17:30 SGT; airrates key moment)";
const event = (over: Partial<MentionEvent> = {}): TimelineEntry => ({
  kind: "mention",
  mention: {
    id: "1",
    at: AT,
    handler: "@WatcherGuru",
    content: `JUST IN\n\n${NOTE}`,
    url: "https://x.com/WatcherGuru/status/1",
    tickers: ["BTC"],
    ...over,
  },
});
const flow = (over: Partial<EtfMentionEvent> = {}): TimelineEntry => ({
  kind: "etf",
  etf: {
    id: "etf:BTC:2026-12-11",
    at: AT,
    tradeDate: "2026-12-11",
    totalUsd: 123_000_000,
    funds: [
      { fund: "IBIT", usd: 100_000_000 },
      { fund: "FBTC", usd: 23_000_000 },
    ],
    pending: [],
    ...over,
  },
});

describe("the mentions panel", () => {
  test("names the charted asset, and holds every state it can show", () => {
    const html = mentionsPanel("BTC", "crypto");
    expect(html).toContain(`data-mentions="${MENTIONS_PATH}?asset=BTC&amp;class=crypto"`);
    expect(html).toContain('data-state="loading"');
    for (const state of ["login", "failed", "empty"]) {
      expect(html).toContain(`data-state="${state}" hidden`);
    }
    // A page read by anyone carries no event: those are read when a member opens it.
    expect(html).not.toContain("agent-activity-log-item");
    // The ways in are the member site's; the way up is the timeline's own upsell.
    expect(html).toContain('href="https://member.airrates.net/member/login"');
    expect(html).toContain(`in the last ${MENTIONS_DAYS} days`);
    expect(html).toContain("spot ETF flows");
  });

  test("is written in the page's language", () => {
    expect(withLocale("zh", () => mentionsPanel("BTC", "crypto"))).toContain("<b>提及");
  });
});

describe("the mentions timeline", () => {
  const entries = [event({ id: "2", at: AT + 60_000 }), event()];

  test("is the activity log's layout, newest first: time, track, badge and text", () => {
    const html = mentionsFragment("BTC", entries, "paid");
    expect(html).toContain('<ol class="agent-activity-log-timeline" aria-label="Mentions of BTC">');
    const newest = html.slice(html.indexOf("<li"), html.indexOf("</li>"));
    // The time is the site's own element, and the column's class is on it.
    expect(newest).toContain(
      `<time class="agent-activity-log-time" datetime="${new Date(AT + 60_000).toISOString()}"`,
    );
    expect(newest).toContain("agent-activity-log-dot agent-activity-log-dot--latest");
    // The line runs on from every entry but the oldest.
    expect(html.match(/agent-activity-log-track-line/g)).toHaveLength(1);
    expect(html).toContain(
      '<button type="button" class="agent-activity-log-badge agent-activity-log-badge--brand"',
    );
    expect(html.indexOf('data-mention="2"')).toBeLessThan(html.indexOf('data-mention="1"'));
  });

  test("draws the shared rail, not a grid of its own per entry", () => {
    // web/timeline.ts holds the columns and the line; the panel adds only its padding and the
    // entry a chart icon jumped to. Two sets of structure were how the rail broke in one place.
    expect(MENTIONS_CSS).toContain(
      ".cvd-mentions-view .agent-activity-log-timeline{--tl-pad:10px}",
    );
    expect(MENTIONS_CSS).not.toContain("agent-activity-log-item{display:grid");
    expect(MENTIONS_CSS).not.toContain("agent-activity-log-track-line");
  });

  test("shows a post escaped, the sheet's note apart from it, and its tickers as written", () => {
    const html = mentionsFragment(
      "BTC",
      [
        event({
          content: `<b>Bold</b> & more\n${NOTE}`,
          url: null,
          tickers: ["$BTC", "GOLD"],
        }),
      ],
      "paid",
    );
    expect(html).not.toContain("<b>Bold</b>");
    expect(html).toContain("&lt;b&gt;Bold&lt;/b&gt; &amp; more");
    expect(html).toContain(`<span class="agent-activity-log-note">${NOTE}</span>`);
    expect(html).toContain('<span class="agent-activity-log-symbol">$BTC</span>');
    // A row whose link is no post on X has none.
    expect(html).not.toContain("View post");
  });

  test("draws a spot ETF flow as its own entry, with the day's funds", () => {
    const html = mentionsFragment("BTC", [flow()], "paid");
    expect(html).toContain('data-mention="etf:BTC:2026-12-11"');
    expect(html).toContain("agent-activity-log-badge--etf is-in");
    expect(html).toContain("Spot ETF net inflow +$123M");
    expect(html).toContain("IBIT");
    expect(html).toContain("+$100M");
    expect(html).toContain("+$23.0M");
    // A flow is not a post: no marker is handed over for it.
    const data = /<script type="application\/json" class="kc-mentions-data">(.*?)<\/script>/.exec(
      html,
    )?.[1];
    expect(JSON.parse(data ?? "[]")).toEqual([]);
  });

  test("marks an outflow and names the funds that have yet to report", () => {
    const html = mentionsFragment(
      "BTC",
      [flow({ totalUsd: -50_000_000, funds: [], pending: ["IBIT", "FBTC"] })],
      "paid",
    );
    expect(html).toContain("agent-activity-log-badge--etf is-out");
    expect(html).toContain("Spot ETF net outflow so far −$50.0M");
    expect(html).toContain("Not reported yet: IBIT, FBTC");
  });

  test("hands the chart its marks in a data block, for the posts only", () => {
    const html = mentionsFragment("BTC", [...entries, flow()], "paid");
    const data = /<script type="application\/json" class="kc-mentions-data">(.*?)<\/script>/.exec(
      html,
    )?.[1];
    expect(JSON.parse(data ?? "[]")).toEqual([
      [AT + 60_000, "2", "@WatcherGuru", "JUST IN"],
      [AT, "1", "@WatcherGuru", "JUST IN"],
    ]);
  });

  test("keeps a chart hover box's post to 200 characters, without the sheet's note", () => {
    const preview = mentionPreview(`x${"y".repeat(300)}\n\n${NOTE}`);
    expect(preview).toHaveLength(200);
    expect(preview.endsWith("…")).toBe(true);
    expect(preview).not.toContain("Posted");
    expect(mentionPreview(`short\n\n${NOTE}`)).toBe("short");
  });

  test("a free member sees the flows, the count and the way up, and no marker switch", () => {
    const html = mentionsFragment("BTC", [flow()], "free");
    expect(html).toContain('data-tier="free"');
    expect(html).toContain("Spot ETF flows: 1, newest first");
    expect(html).toContain("Mentions need an active paid plan.");
    expect(html).toContain("Membership upgrades");
    expect(html).not.toContain("data-mentions-toggle");
  });

  test("a paid member gets the marker switch and the posts' count", () => {
    const html = mentionsFragment("BTC", entries, "paid");
    expect(html).toContain('data-tier="paid"');
    expect(html).toContain("data-mentions-toggle");
    expect(html).toContain("Mentions: 2, newest first");
    expect(html).not.toContain("Membership upgrades");
  });

  test("the browser half parses", () => {
    expect(() => new Function(MENTIONS_SCRIPT)).not.toThrow();
  });
});
