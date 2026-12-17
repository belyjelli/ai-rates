import { describe, expect, test } from "bun:test";
import type { EtfFlows } from "./data";
import { sha256Hex } from "./live-pass";
import {
  etfMentions,
  handleMentions,
  type MentionEvent,
  mentionAsset,
  mentionsFor,
  mentionTickerCandidates,
  safeMentionUrl,
  timelineEntries,
} from "./mentions";
import { MENTIONS_DAYS, MENTIONS_PATH } from "./params";

const POST = (id: string) => `https://x.com/WatcherGuru/status/${id}`;
const STAMPED = Date.parse("2026-12-11T09:30:00Z");
const NOW = Date.parse("2026-12-13T12:00:00Z");
const DAY = 86_400_000;

describe("the asset aliases", () => {
  test("map the names the sheet uses onto the chart's symbols", () => {
    expect(mentionAsset("$btc")).toBe("BTC");
    expect(mentionAsset("SP500")).toBe("SPX");
    expect(mentionAsset("GOLD")).toBe("XAU");
    expect(mentionAsset("WTI")).toBe("CL");
    expect(mentionAsset("not a ticker!")).toBeNull();
  });

  test("filter the collector's posts by the asset they name", () => {
    const event = (id: string, tickers: string[]): MentionEvent => ({
      id,
      at: STAMPED,
      handler: "@a",
      content: "x",
      url: null,
      tickers,
    });
    const events = [event("1", ["BTC"]), event("2", ["$CL", "WTI"]), event("3", ["ETH"])];
    expect(mentionsFor(events, "BTC").map((e) => e.id)).toEqual(["1"]);
    expect(mentionsFor(events, "CL").map((e) => e.id)).toEqual(["2"]);
    expect(mentionsFor(events, "XAU")).toEqual([]);
  });

  test("name every stored ticker spelling the SQL filter should match", () => {
    expect(mentionTickerCandidates("xau").sort()).toEqual(
      ["#GOLD", "#XAU", "$GOLD", "$XAU", "GOLD", "XAU"].sort(),
    );
    expect(mentionTickerCandidates("SPX")).toContain("SP500");
    expect(mentionTickerCandidates("")).toEqual([]);
  });
});

describe("the post URL", () => {
  test("only an https X/Twitter link is kept; dangerous schemes and other hosts are dropped", () => {
    expect(safeMentionUrl("https://x.com/WatcherGuru/status/1")).toBe(
      "https://x.com/WatcherGuru/status/1",
    );
    expect(safeMentionUrl("https://twitter.com/WatcherGuru/status/1")).toBe(
      "https://twitter.com/WatcherGuru/status/1",
    );
    for (const url of [
      "javascript:alert(1)",
      "data:text/html,<script>alert(1)</script>",
      "http://x.com/WatcherGuru/status/1",
      "https://evil.example/WatcherGuru/status/1",
      "not a url",
      "",
      null,
    ]) {
      expect(safeMentionUrl(url)).toBeNull();
    }
  });
});

describe("the spot ETF flows", () => {
  const flows: EtfFlows = {
    funds: ["IBIT", "FBTC"],
    days: [
      {
        trade_date: "2026-12-11",
        at: STAMPED,
        total_usd: 123_000_000,
        funds: [
          { fund: "IBIT", usd: 100_000_000 },
          { fund: "FBTC", usd: 23_000_000 },
        ],
        pending: [],
      },
      {
        trade_date: "2026-09-01",
        at: NOW - (MENTIONS_DAYS + 1) * DAY,
        total_usd: -50_000_000,
        funds: [{ fund: "IBIT", usd: -50_000_000 }],
        pending: [],
      },
    ],
  };

  test("are timeline entries as far back as the chart reaches, and no further", () => {
    const entries = etfMentions(flows, "BTC", NOW);
    expect(entries).toHaveLength(1);
    expect(entries[0]).toEqual({
      id: "etf:BTC:2026-12-11",
      at: STAMPED,
      tradeDate: "2026-12-11",
      totalUsd: 123_000_000,
      funds: [
        { fund: "IBIT", usd: 100_000_000 },
        { fund: "FBTC", usd: 23_000_000 },
      ],
      pending: [],
    });
    expect(etfMentions(null, "BTC", NOW)).toEqual([]);
  });

  test("are merged with the posts, newest first", () => {
    const post: MentionEvent = {
      id: "1",
      at: STAMPED + DAY,
      handler: "@WatcherGuru",
      content: "Post",
      url: null,
      tickers: ["BTC"],
    };
    const entries = timelineEntries([post], etfMentions(flows, "BTC", NOW));
    expect(entries.map((entry) => entry.kind)).toEqual(["mention", "etf"]);
  });
});

describe("/data/mentions", () => {
  // randomToken(32) on the member site: 43 base64url characters.
  const PASS = "a".repeat(43);
  const HASH = sha256Hex(PASS);
  const event = (id: string, tickers: string[]): MentionEvent => ({
    id,
    at: STAMPED,
    handler: "@WatcherGuru",
    content: `Post ${id}\n\n(Posted 2026-12-11 17:30 SGT; moment)`,
    url: POST(id),
    tickers,
  });
  const events = [event("1", ["ETH"]), event("2", ["BTC", "ETH"])];
  const flows: EtfFlows = {
    funds: ["IBIT"],
    days: [
      {
        trade_date: "2026-12-11",
        at: STAMPED,
        total_usd: 123_000_000,
        funds: [{ fund: "IBIT", usd: 123_000_000 }],
        pending: [],
      },
    ],
  };
  const ask = (
    options: {
      path?: string;
      method?: string;
      pass?: string | null;
      paid?: boolean;
      signedIn?: boolean;
      limited?: boolean;
      failing?: boolean;
      etfFailing?: boolean;
    } = {},
  ) =>
    handleMentions(
      new Request(
        `https://airrates.test${options.path ?? `${MENTIONS_PATH}?asset=btc&class=crypto`}`,
        {
          method: options.method ?? "GET",
          headers: options.pass === null ? {} : { "x-live-pass": options.pass ?? PASS },
        },
      ),
      {
        locale: "en",
        allowed: async (hash) => (await HASH) === hash && options.paid === true,
        signedIn: async (pass) => options.signedIn !== false && pass === PASS,
        events: async () => {
          if (options.failing) throw new Error("no source");
          return events;
        },
        etf: async () => {
          if (options.etfFailing) throw new Error("no etf");
          return flows;
        },
        now: () => NOW,
        limit: async () => !options.limited,
      },
    );

  test("answers nothing for another address", async () => {
    expect(await ask({ path: "/data/fund-flow?asset=BTC&class=crypto" })).toBeNull();
  });

  test("is read with a GET and a chartable asset", async () => {
    expect((await ask({ method: "POST" }))?.status).toBe(405);
    expect((await ask({ path: `${MENTIONS_PATH}?asset=BTC&class=nope` }))?.status).toBe(400);
  });

  test("refuses no pass, a throttled caller and a pass nobody holds", async () => {
    expect((await ask({ pass: null }))?.status).toBe(401);
    expect((await ask({ pass: "too short" }))?.status).toBe(401);
    expect((await ask({ limited: true }))?.status).toBe(429);
    const refused = await ask({ signedIn: false });
    expect(refused?.status).toBe(401);
    expect(refused?.headers.get("cache-control")).toBe("private, no-store");
    // A grant does not outlive the pass it was issued under.
    expect((await ask({ paid: true, signedIn: false }))?.status).toBe(401);
  });

  test("gives a signed-in member the ETF flows, and no post", async () => {
    const res = await ask({ signedIn: true });
    expect(res?.status).toBe(200);
    expect(res?.headers.get("content-type")).toBe("text/html; charset=utf-8");
    expect(res?.headers.get("cache-control")).toBe("private, no-store");
    expect(res?.headers.get("vary")).toBe("X-Live-Pass");
    const html = await res?.text();
    expect(html).toContain('data-tier="free"');
    expect(html).toContain('data-mention="etf:BTC:2026-12-11"');
    expect(html).toContain("Spot ETF net inflow");
    expect(html).toContain("Membership upgrades");
    expect(html).not.toContain('data-mention="2"');
  });

  test("gives a paid member the posts and the ETF flows, and stores nothing", async () => {
    const res = await ask({ paid: true });
    expect(res?.status).toBe(200);
    const html = await res?.text();
    expect(html).toContain('data-tier="paid"');
    expect(html).toContain('data-mention="2"');
    expect(html).toContain('data-mention="etf:BTC:2026-12-11"');
    expect(html).not.toContain('data-mention="1"');
  });

  test("a free member's request never reads the posts, and a failed ETF read leaves them standing", async () => {
    // The posts are failing, but a free member's answer needs only the ETF tables.
    expect((await ask({ signedIn: true, failing: true }))?.status).toBe(200);
    const res = await ask({ paid: true, etfFailing: true });
    expect(res?.status).toBe(200);
    expect(await res?.text()).toContain('data-mention="2"');
  });

  test("says it is unavailable when a paid member's posts cannot be read", async () => {
    expect((await ask({ paid: true, failing: true }))?.status).toBe(503);
  });
});
