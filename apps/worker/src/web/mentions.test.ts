import { describe, expect, test } from "bun:test";
import type { MentionEvent } from "../app/mentions";
import { MENTIONS_DAYS, MENTIONS_PATH } from "../app/params";
import { withLocale } from "./i18n";
import { MENTIONS_SCRIPT, mentionsFragment, mentionsPanel } from "./mentions";

const AT = Date.parse("2026-12-11T09:30:00Z");
const NOTE = "(Posted 2026-12-11 17:30 SGT; airrates key moment)";
const event = (over: Partial<MentionEvent> = {}): MentionEvent => ({
  id: "1",
  at: AT,
  handler: "@WatcherGuru",
  content: `JUST IN\n\n${NOTE}`,
  url: "https://x.com/WatcherGuru/status/1",
  tickers: ["BTC"],
  ...over,
});

describe("the mentions panel", () => {
  test("names the charted asset, and holds every state it can show", () => {
    const html = mentionsPanel("BTC", "crypto");
    expect(html).toContain(`data-mentions="${MENTIONS_PATH}?asset=BTC&amp;class=crypto"`);
    expect(html).toContain('data-state="loading"');
    for (const state of ["login", "locked", "failed", "empty"]) {
      expect(html).toContain(`data-state="${state}" hidden`);
    }
    // A page read by anyone carries no event: those are read when a member opens it.
    expect(html).not.toContain("agent-activity-log-item");
    // The ways in and up are the member site's.
    expect(html).toContain('href="https://member.airrates.net/member/login"');
    expect(html).toContain('href="https://member.airrates.net/member/membership"');
    expect(html).toContain(`in the last ${MENTIONS_DAYS} days`);
  });

  test("is written in the page's language", () => {
    expect(withLocale("zh", () => mentionsPanel("BTC", "crypto"))).toContain("<b>提及");
  });
});

describe("the mentions timeline", () => {
  const events = [event({ id: "2", at: AT + 60_000 }), event()];

  test("is the activity log's layout, newest first: time, track, badge and text", () => {
    const html = mentionsFragment("BTC", events);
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

  test("shows a post escaped, the sheet's note apart from it, and its tickers as written", () => {
    const html = mentionsFragment("BTC", [
      event({ content: `<b>Bold</b> & more\n${NOTE}`, url: null, tickers: ["$BTC", "GOLD"] }),
    ]);
    expect(html).not.toContain("<b>Bold</b>");
    expect(html).toContain("&lt;b&gt;Bold&lt;/b&gt; &amp; more");
    expect(html).toContain(`<span class="agent-activity-log-note">${NOTE}</span>`);
    expect(html).toContain('<span class="agent-activity-log-symbol">$BTC</span>');
    // A row whose link is no post on X has none.
    expect(html).not.toContain("View post");
  });

  test("hands the chart its marks in a data block", () => {
    const html = mentionsFragment("BTC", events);
    const data = /<script type="application\/json" class="kc-mentions-data">(.*?)<\/script>/.exec(
      html,
    )?.[1];
    expect(JSON.parse(data ?? "[]")).toEqual([
      [AT + 60_000, "2"],
      [AT, "1"],
    ]);
  });

  test("the browser half parses", () => {
    expect(() => new Function(MENTIONS_SCRIPT)).not.toThrow();
  });
});
