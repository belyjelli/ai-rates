import { describe, expect, test } from "bun:test";
import {
  handleMentionIngest,
  MENTIONS_INGEST_PATH,
  type MentionPost,
  normalizeMentionHandler,
  normalizeMentionTickers,
  normalizeMentionUrl,
  parseMentionPayload,
  sanitizeMentionContent,
} from "./mentions-ingest";

const NOW = Date.parse("2026-12-17T12:00:00Z");
const TOKEN = "t".repeat(40);
const POSTED_AT = "2026-12-17T10:30:00Z";

const post = (overrides: Record<string, unknown> = {}) => ({
  handler: "@WatcherGuru",
  content: "BTC is holding support.",
  posted_at: POSTED_AT,
  url: "https://x.com/WatcherGuru/status/123456789",
  tickers: ["BTC"],
  ...overrides,
});

function ask(
  options: {
    method?: string;
    path?: string;
    token?: string | null;
    body?: unknown;
    rawBody?: string;
    headers?: Record<string, string>;
    tokenConfigured?: string;
    limited?: boolean;
    writeError?: boolean;
  } = {},
) {
  const writes: MentionPost[][] = [];
  const limitKeys: string[] = [];
  const headers: Record<string, string> = {
    "content-type": "application/json",
    ...(options.headers ?? {}),
  };
  if (options.token !== null) {
    headers.authorization = `Bearer ${options.token ?? TOKEN}`;
  }
  const raw =
    options.rawBody ??
    (options.body === undefined
      ? JSON.stringify({ posts: [post()] })
      : JSON.stringify(options.body));
  const request = new Request(`https://airrates.test${options.path ?? MENTIONS_INGEST_PATH}`, {
    method: options.method ?? "POST",
    headers,
    body: (options.method ?? "POST") === "POST" ? raw : undefined,
  });
  const pending = handleMentionIngest(request, {
    token: options.tokenConfigured ?? TOKEN,
    now: () => NOW,
    clientKey: "203.0.113.7",
    limit: async (key) => {
      limitKeys.push(key);
      return !options.limited;
    },
    write: async (posts) => {
      if (options.writeError) throw new Error("database down");
      writes.push([...posts]);
      return { stored: posts.length };
    },
    log: () => {},
  });
  return { pending, writes, limitKeys };
}

describe("POST /v1/mentions", () => {
  test("owned only by its exact path and POST method", async () => {
    expect(await ask({ path: "/v1/other" }).pending).toBeNull();
    const res = await ask({ method: "GET" }).pending;
    expect(res?.status).toBe(405);
    expect(res?.headers.get("allow")).toBe("POST");
  });

  test("refuses everyone when the token is unset or too short", async () => {
    for (const configured of ["", "short-token"]) {
      const res = await ask({ tokenConfigured: configured }).pending;
      expect(res?.status).toBe(503);
      expect(await res?.json()).toEqual({ error: "mentions_ingestion_not_configured" });
    }
  });

  test("requires the bearer token and never accepts it in the URL", async () => {
    expect((await ask({ token: null }).pending)?.status).toBe(401);
    expect((await ask({ token: "wrong-token" }).pending)?.status).toBe(401);
    const inUrl = await ask({ token: null, path: `${MENTIONS_INGEST_PATH}?token=${TOKEN}` })
      .pending;
    expect(inUrl?.status).toBe(401);
    const ok = await ask().pending;
    expect(ok?.status).toBe(200);
    expect(ok?.headers.get("cache-control")).toBe("no-store");
  });

  test("rate limits by client key", async () => {
    const { pending, limitKeys } = ask({ limited: true });
    expect((await pending)?.status).toBe(429);
    expect(limitKeys).toEqual(["mentions-ingest:203.0.113.7"]);
  });

  test("requires JSON and caps the body", async () => {
    expect((await ask({ headers: { "content-type": "text/plain" } }).pending)?.status).toBe(415);
    const big = await ask({
      headers: {
        "content-type": "application/json",
        "content-length": "4000001",
      },
    }).pending;
    expect(big?.status).toBe(413);
    expect((await ask({ rawBody: "{not json" }).pending)?.status).toBe(400);
  });

  test("stores sanitized, normalized rows and reports the count", async () => {
    const { pending, writes } = ask({
      body: {
        posts: [
          post({
            handler: "WatcherGuru",
            content: `<script>alert(1)</script>JUST IN: S&amp;P 500 &lt;b&gt;up&lt;/b&gt; \u0000\n\n\n\nnext`,
            url: "https://twitter.com/WatcherGuru/status/987654321?utm=x",
            tickers: ["$btc", "eth", "BTC"],
          }),
        ],
      },
    });
    // A URL with a query is refused by the strict X-link validator.
    const rejected = await pending;
    expect(rejected?.status).toBe(422);
    expect(writes).toHaveLength(0);

    const good = ask({
      body: {
        posts: [
          post({
            handler: "WatcherGuru",
            content: `<script>alert(1)</script>JUST IN: S&amp;P 500 &lt;b&gt;up&lt;/b&gt; \u0000\n\n\n\nnext`,
            url: "https://twitter.com/WatcherGuru/status/987654321",
            tickers: ["$btc", "eth", "BTC"],
          }),
        ],
      },
    });
    const res = await good.pending;
    expect(res?.status).toBe(200);
    expect(await res?.json()).toEqual({ ok: true, accepted: 1, stored: 1 });
    expect(good.writes).toHaveLength(1);
    const stored = good.writes[0]?.[0];
    expect(stored).toMatchObject({
      id: "987654321",
      handler: "WatcherGuru",
      content: "JUST IN: S&P 500 up\n\nnext",
      url: "https://x.com/WatcherGuru/status/987654321",
      tickers: ["BTC", "ETH"],
    });
    expect(stored?.postedAt.toISOString()).toBe("2026-12-17T10:30:00.000Z");
  });

  test("accepts a single post, a bare array, epoch milliseconds and derives ids", async () => {
    const single = ask({
      body: post({ url: "", handler: "@a", posted_at: NOW - 60_000, tickers: "btc, eth" }),
    });
    const res = await single.pending;
    expect(res?.status).toBe(200);
    const stored = single.writes[0]?.[0];
    expect(stored?.id).toBe(`${NOW - 60_000}:@a`);
    expect(stored?.url).toBeNull();
    expect(stored?.tickers).toEqual(["BTC", "ETH"]);

    const array = ask({ body: [post()] });
    expect((await array.pending)?.status).toBe(200);
  });

  test("deduplicates by id within one batch, keeping the later post", async () => {
    const { pending, writes } = ask({
      body: {
        posts: [
          post({ content: "first", posted_at: "2026-12-16T10:00:00Z" }),
          post({ content: "second", posted_at: "2026-12-17T10:00:00Z" }),
        ],
      },
    });
    expect((await pending)?.status).toBe(200);
    expect(writes[0]).toHaveLength(1);
    expect(writes[0]?.[0]?.content).toBe("second");
  });

  test("rejects malformed or dangerous rows with indexed field details", async () => {
    const { pending, writes } = ask({
      body: {
        posts: [
          post(),
          post({
            handler: "not a handle",
            content: "<script></script>",
            posted_at: "2026-12-17T11:59:00Z",
            url: "javascript:alert(1)",
            tickers: ["bad ticker", ""],
          }),
        ],
      },
    });
    const res = await pending;
    expect(res?.status).toBe(422);
    expect(writes).toHaveLength(0);
    const body = (await res?.json()) as {
      error: string;
      details: { index?: number; field: string }[];
    };
    expect(body.error).toBe("invalid_posts");
    const fields = new Set(body.details.map((d) => d.field));
    expect(fields).toContain("handler");
    expect(fields).toContain("content");
    expect(fields).toContain("url");
    expect(fields).toContain("tickers");
  });

  test("bounds batch count and timestamp window", async () => {
    const tooMany = Array.from({ length: 1001 }, (_, i) =>
      post({ url: `https://x.com/a/status/${i}` }),
    );
    expect((await ask({ body: { posts: tooMany } }).pending)?.status).toBe(422);
    expect((await ask({ body: post({ posted_at: "2026-12-17T13:00:00Z" }) }).pending)?.status).toBe(
      422,
    );
    expect((await ask({ body: post({ posted_at: "2005-12-31T00:00:00Z" }) }).pending)?.status).toBe(
      422,
    );
  });

  test("reports storage failure without leaking internals", async () => {
    const res = await ask({ writeError: true }).pending;
    expect(res?.status).toBe(503);
    expect(await res?.json()).toEqual({ error: "storage_unavailable" });
  });
});

describe("mention sanitizers", () => {
  test("strips markup, entities, controls, bidi characters and excess length", () => {
    expect(
      sanitizeMentionContent(
        "<style>x</style><img src=x onerror=alert(1)>Hi &quot;there&quot;&#39;s&#39; \u202eBTC\u2066\u0007",
      ),
    ).toBe("Hi \"there\"'s' BTC");
    const long = sanitizeMentionContent("a".repeat(2100));
    expect(Array.from(long)).toHaveLength(2000);
  });

  test("normalizes handlers, URLs and tickers", () => {
    expect(normalizeMentionHandler(" @WatcherGuru ")).toBe("@WatcherGuru");
    expect(normalizeMentionHandler("substackfundaai")).toBe("substackfundaai");
    expect(normalizeMentionHandler("not a handle")).toBeNull();
    expect(normalizeMentionUrl("https://www.x.com/a/status/1")).toEqual({
      url: "https://x.com/a/status/1",
      statusId: "1",
    });
    expect(normalizeMentionUrl("http://x.com/a/status/1")).toEqual({ malformed: true });
    expect(normalizeMentionUrl("https://example.com/a/status/1")).toEqual({ malformed: true });
    expect(normalizeMentionUrl("")).toBeNull();
    expect(normalizeMentionTickers(["$btc", "BTC", "gold"])).toEqual({
      tickers: ["BTC", "GOLD"],
    });
  });

  test("parseMentionPayload reports root errors", () => {
    expect(parseMentionPayload(null, NOW).issues[0]?.field).toBe("body");
    expect(parseMentionPayload({ posts: "nope" }, NOW).issues[0]?.field).toBe("posts");
    expect(parseMentionPayload({ posts: [] }, NOW).issues[0]?.field).toBe("posts");
  });
});
