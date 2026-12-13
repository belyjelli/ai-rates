import { describe, expect, test } from "bun:test";
import type { Overview } from "../app/data";
import { CHANGELOG, press } from "./press";
import { TIMELINE_CSS } from "./timeline";

const NOW = Date.parse("2026-09-14T12:00:00Z");
const overview: Overview = {
  markets: 5402,
  venues: 14,
  assets: 1200,
  open_interest_usd: 1e10,
  updated_at: new Date(NOW - 10_000),
  sentiment_score: null,
  sentiment_label: null,
};

describe("press", () => {
  test("a stamped build names its commit as plain text, and escapes the subject", () => {
    const html = press({
      overview,
      now: NOW,
      build: {
        commit: "59c71fe0123456789abcdef0123456789abcdef0",
        subject: "Pair page: <b>range</b> & a link",
        committedAt: "2026-09-14T00:40:00+07:00",
        builtAt: "2026-09-13T17:43:10.000Z",
      },
    });

    expect(html).toContain("commit <b>59c71fe</b>");
    expect(html).not.toContain("/commit/");
    expect(html).toContain("Pair page: &lt;b&gt;range&lt;/b&gt; &amp; a link");
    // Times are shown in UTC, whatever offset the commit carried.
    expect(html).toContain("committed <b>Sep 13, 2026 17:40 UTC</b>");
    expect(html).toContain("deployed <b>Sep 13, 2026 17:43 UTC</b>");
  });

  test("an unstamped build says so rather than naming a commit it cannot know", () => {
    const html = press({
      overview,
      now: NOW,
      build: { commit: null, subject: null, committedAt: null, builtAt: null },
    });
    expect(html).toContain("commit <b>not recorded</b>");
    expect(html).not.toContain("/commit/");
  });

  test("the changelog is newest first, every entry has a date and at least one change", () => {
    const dates = CHANGELOG.map((release) => release.date);
    expect(dates).toEqual([...dates].sort().reverse());
    for (const release of CHANGELOG) {
      expect(release.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(release.changes.length).toBeGreaterThan(0);
    }
    const html = press({ overview, now: NOW });
    expect(html).toContain('<h1 class="has-help">Press releases<');
    expect(html).toContain("Recent changes");
    // The history is the activity-log timeline: date on the left, a dot and line, the entry right.
    expect(html).toContain('<ol class="press-log agent-activity-log-timeline"');
    // The rail's structure is the mentions panel's, shared from web/timeline.ts and not repeated
    // here: a page that sized its own time column broke the line between a one-digit day and a
    // two-digit one.
    expect(html).toContain(TIMELINE_CSS);
    expect(html).toContain("grid-template-columns:subgrid");
    expect(html).toContain(
      '<time class="agent-activity-log-time" datetime="2026-09-13">Sep 13, 2026</time>',
    );
    expect(html).toContain("agent-activity-log-dot--latest");
    expect(html.match(/class="agent-activity-log-item press-entry"/g)).toHaveLength(
      CHANGELOG.length,
    );
    expect(html).toContain("Binance, and a price check on every market");
  });
});
