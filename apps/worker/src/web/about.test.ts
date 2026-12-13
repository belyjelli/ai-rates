import { describe, expect, test } from "bun:test";
import type { Overview } from "../app/data";
import { about } from "./about";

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

describe("about", () => {
  test("states the mission and the vision, and no longer carries the release history", () => {
    const html = about({ overview, now: NOW });

    expect(html).toContain('<h1 class="has-help">About airrates<');
    expect(html).toContain("Mission");
    expect(html).toContain("airrates is a funding-rate screener for perpetual futures.");
    expect(html).toContain("Vision");
    expect(html).toContain("compare venues on what actually settled");
    // The changelog moved to /press-releases, so About is only the mission and vision now.
    expect(html).not.toContain("Recent changes");
    expect(html).not.toContain('class="about-log"');
  });

  // The header's fear/greed badge is layout.ts's, exercised here since about() is a plain call into
  // it with no page-specific header logic of its own.
  test("the header shows the fear/greed badge when the overview has a reading, and omits it otherwise", () => {
    const withReading = about({
      overview: { ...overview, sentiment_score: 71, sentiment_label: "greed" },
      now: NOW,
    });
    expect(withReading).toContain('<a class="sent-badge sent-long" href="/sentiment"');
    expect(withReading).toContain("71 greed</a>");

    // The fixture overview() carries no reading (sentiment_score: null); the badge must not appear
    // as a broken or empty link rather than not appearing at all.
    const withoutReading = about({ overview, now: NOW });
    expect(withoutReading).not.toContain('class="sent-badge');
  });
});
