import { beforeEach, describe, expect, test } from "bun:test";
import type { EtfFlows } from "./data";
import { sha256Hex } from "./live-pass";
import {
  etfMentions,
  forgetMentions,
  handleMentions,
  MENTIONS_TTL_MS,
  type MentionEvent,
  type MentionRow,
  mentionAsset,
  mentionFromRow,
  mentionsFor,
  mentionTime,
  parseCsv,
  parseMentions,
  readMentions,
  timelineEntries,
} from "./mentions";
import { MENTIONS_DAYS, MENTIONS_PATH } from "./params";

/** One row as the sheet writes it: a cell with a comma, a quote or a line break in it is quoted. */
const sheet = (...cells: string[]) =>
  cells.map((cell) => (/[",\n]/.test(cell) ? `"${cell.replaceAll('"', '""')}"` : cell)).join(",");
const HEADER = "Timestamp,handler,content,posted-time,url content,tickers";
const POST = (id: string) => `https://x.com/WatcherGuru/status/${id}`;
const STAMPED = Date.parse("2026-12-11T09:30:00Z");

const NOW = Date.parse("2026-12-13T12:00:00Z");
const DAY = 86_400_000;

describe("the CSV reader", () => {
  test("keeps a quoted cell whole across commas, doubled quotes and line breaks", () => {
    const text = 'a,"b, c",,"d""e\n\nf"\r\n,"x,y",\r\nplain,cell';
    expect(parseCsv(text)).toEqual([
      ["a", "b, c", "", 'd"e\n\nf'],
      ["", "x,y", ""],
      ["plain", "cell"],
    ]);
  });

  test("reads a text with no closing newline, and stops at the row limit", () => {
    expect(parseCsv("a,b")).toEqual([["a", "b"]]);
    expect(parseCsv("a,b\n")).toEqual([["a", "b"]]);
    // What lies past the limit is left whole, not read as one more row.
    expect(parseCsv("1\n2\n3\n4", 2)).toEqual([["1"], ["2"]]);
    // A quote never closed holds the rest of the text.
    expect(parseCsv('a,"never closed')).toEqual([["a", "never closed"]]);
  });
});

describe("when a post was published", () => {
  test("is the note in its text, a Singapore wall clock time in UTC", () => {
    expect(mentionTime("", "", "News\n(Posted 2026-12-11 17:30 SGT; key moment)")).toBe(STAMPED);
    // A date no calendar has is not placed.
    expect(mentionTime("", "", "(Posted 2026-13-40 17:30 SGT)")).toBeNull();
  });

  test("falls back to the row's clock time on the day of the row's stamp", () => {
    // 12:53 AM is earlier in the day than the 17:33 stamp, so it is that same day.
    expect(mentionTime("12/11/2026 17:33:03", "12:53:00 AM", "")).toBe(
      Date.parse("2026-12-10T16:53:00Z"),
    );
    // 11:22 PM is later than the stamp: a post is older than its row, so the day before.
    expect(mentionTime("12/11/2026 17:33:03", "11:22:00 PM", "")).toBe(
      Date.parse("2026-12-10T15:22:00Z"),
    );
    expect(mentionTime("12/11/2026 17:33:03", "", "")).toBeNull();
  });
});

describe("a row of the sheet", () => {
  const row = (over: Partial<MentionRow> = {}): MentionRow => ({
    stamp: "12/11/2026 17:32:50",
    handler: "@WatcherGuru",
    content: "JUST IN: S&amp;P 500\n\n(Posted 2026-12-11 17:30 SGT; airrates key moment)",
    posted: "5:30:00 PM",
    url: POST("2131320699151065441"),
    tickers: "GOLD, XAU",
    ...over,
  });
  // A row stamped and posted at `ms`, which has no note in its text.
  const atTime = (ms: number): MentionRow => {
    const singapore = new Date(ms + 8 * 3_600_000);
    const clock = `${singapore.getUTCHours() % 12 || 12}:${String(singapore.getUTCMinutes()).padStart(2, "0")}:00 ${singapore.getUTCHours() < 12 ? "AM" : "PM"}`;
    return row({
      content: "x",
      posted: clock,
      stamp: `${singapore.getUTCMonth() + 1}/${singapore.getUTCDate()}/${singapore.getUTCFullYear()} ${singapore.getUTCHours()}:${String(singapore.getUTCMinutes()).padStart(2, "0")}:00`,
    });
  };

  test("is an event, its text decoded and its link the post on X", () => {
    expect(mentionFromRow(row(), NOW)).toEqual({
      id: "2131320699151065441",
      at: STAMPED,
      handler: "@WatcherGuru",
      content: "JUST IN: S&P 500\n\n(Posted 2026-12-11 17:30 SGT; airrates key moment)",
      url: POST("2131320699151065441"),
      tickers: ["GOLD", "XAU"],
    });
  });

  test("links to no address that is not a post on X, and names itself by its time instead", () => {
    const event = mentionFromRow(row({ url: "javascript:alert(1)" }), NOW);
    expect(event?.url).toBeNull();
    expect(event?.id).toBe(`${STAMPED}:@WatcherGuru`);
  });

  test("is left out when it has no account or nothing to say", () => {
    expect(mentionFromRow(row({ handler: "<script>" }), NOW)).toBeNull();
    expect(mentionFromRow(row({ content: "  " }), NOW)).toBeNull();
  });

  test("is kept as far back as a chart can reach, and no further", () => {
    expect(mentionFromRow(atTime(NOW - (MENTIONS_DAYS - 1) * DAY), NOW)?.at).toBe(
      NOW - (MENTIONS_DAYS - 1) * DAY,
    );
    expect(mentionFromRow(atTime(NOW - (MENTIONS_DAYS + 1) * DAY), NOW)).toBeNull();
    // A post from the future is a misread row, not a mention.
    expect(mentionFromRow(atTime(NOW + DAY), NOW)).toBeNull();
  });
});

describe("the sheet", () => {
  const text = [
    HEADER,
    sheet(
      "12/11/2026 17:32:50",
      "@WatcherGuru",
      "BTC is at support.\n\n(Posted 2026-12-11 17:30 SGT; moment)",
      "5:30:00 PM",
      POST("1"),
      "BTC",
    ),
    sheet(
      "12/11/2026 17:33:09",
      "@TedPillows",
      "Selloff.\n\n(Posted 2026-12-11 19:46 SGT; moment)",
      "7:46:00 PM",
      POST("2"),
      "BTC",
    ),
    sheet(
      "12/11/2026 17:33:11",
      "@coinbureau",
      "Oil.\n\n(Posted 2026-12-11 18:54 SGT; moment)",
      "6:54:00 PM",
      POST("3"),
      "$CL, WTI",
    ),
  ].join("\n");

  test("is read by its header's column names, newest first", () => {
    const events = parseMentions(text, NOW);
    expect(events.map((event) => event.id)).toEqual(["2", "3", "1"]);
    expect(events[0]?.handler).toBe("@TedPillows");
  });

  test("is not the sheet this reads without a timestamp or a content column", () => {
    expect(parseMentions("handler,content\n@a,x", NOW)).toEqual([]);
  });

  test("yields the mentions of one asset, by the name a post puts on it", () => {
    const events = parseMentions(text, NOW);
    expect(mentionsFor(events, "BTC").map((event) => event.id)).toEqual(["2", "1"]);
    // GOLD and WTI are the sheet's names for XAU and CL.
    expect(mentionsFor(events, "CL").map((event) => event.id)).toEqual(["3"]);
    expect(mentionsFor(events, "ETH")).toEqual([]);
    expect(mentionAsset("$btc")).toBe("BTC");
    expect(mentionAsset("SP500")).toBe("SPX");
    expect(mentionAsset("not a ticker!")).toBeNull();
  });
});

describe("reading the sheet", () => {
  const URL = "https://sheet.example/pub?output=csv";
  let reads = 0;
  let text = "Timestamp,handler,content,posted-time,url content,tickers";
  let failing = false;
  const fetcher = (async () => {
    reads++;
    if (failing) throw new Error("sheet unreachable");
    return new Response(text);
  }) as unknown as typeof globalThis.fetch;
  let clock = NOW;
  const deps = { fetch: fetcher, now: () => clock };

  beforeEach(() => {
    forgetMentions();
    reads = 0;
    failing = false;
    clock = NOW;
  });

  const one = () =>
    [
      HEADER,
      sheet(
        "12/12/2026 9:00:00",
        "@a",
        "hi\n\n(Posted 2026-12-12 09:00 SGT)",
        "",
        POST("9"),
        "BTC",
      ),
    ].join("\n");

  test("reads once per interval and serves every reader in it from the copy", async () => {
    text = one();
    expect(await readMentions(URL, deps)).toHaveLength(1);
    expect(await readMentions(URL, deps)).toHaveLength(1);
    expect(reads).toBe(1);
    // Another link to the sheet is another read, not this copy.
    expect(await readMentions(`${URL}&gid=2`, deps)).toHaveLength(1);
    clock += MENTIONS_TTL_MS;
    await readMentions(URL, deps);
    expect(reads).toBe(3);
  });

  test("keeps the last good copy when a read fails", async () => {
    text = one();
    await readMentions(URL, deps);
    clock += MENTIONS_TTL_MS;
    failing = true;
    const lines: string[] = [];
    expect(await readMentions(URL, { ...deps, log: (line) => lines.push(line) })).toHaveLength(1);
    expect(lines).toEqual(["mentions not read: sheet unreachable"]);
  });

  test("fails when it has no copy to keep", async () => {
    failing = true;
    expect(readMentions(URL, deps)).rejects.toThrow("sheet unreachable");
    // The link is a secret; without it there is nothing to read.
    expect(readMentions(undefined, deps)).rejects.toThrow("MENTIONS_CSV_URL is not set");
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

  test("a free member's request never reads the sheet, and a failed ETF read leaves it standing", async () => {
    // The sheet is failing, but a free member's answer needs only the ETF tables.
    expect((await ask({ signedIn: true, failing: true }))?.status).toBe(200);
    const res = await ask({ paid: true, etfFailing: true });
    expect(res?.status).toBe(200);
    expect(await res?.text()).toContain('data-mention="2"');
  });

  test("says it is unavailable when a paid member's sheet cannot be read", async () => {
    expect((await ask({ paid: true, failing: true }))?.status).toBe(503);
  });
});
