import { describe, expect, test } from "bun:test";
import type { SentimentDay } from "./data";
import { handleSentimentMap, SENTIMENT_MAP_PATH } from "./sentiment-map";

const PASS = "a".repeat(43);
const NOW = Date.parse("2026-12-14T12:00:00Z");

const day: SentimentDay = {
  day: "2026-12-14",
  score: 62,
  funding_component: 64,
  oi_component: 57,
  liquidation_component: 43,
  taker_flow_component: 33,
  readings: 48,
};

function ask(
  over: Partial<Parameters<typeof handleSentimentMap>[1]> = {},
  init: { url?: string; method?: string; pass?: string | null } = {},
): Promise<Response | null> {
  const url = new URL(`https://airrates.net${init.url ?? `${SENTIMENT_MAP_PATH}?window=90d`}`);
  const headers = new Headers();
  if (init.pass !== null) headers.set("x-live-pass", init.pass ?? PASS);
  const request = new Request(url, { method: init.method ?? "GET", headers });
  return handleSentimentMap(request, {
    signedIn: async () => true,
    access: async () => true,
    daily: async () => [day],
    now: () => NOW,
    ...over,
  });
}

describe("the 90-day sentiment fragment", () => {
  test("a trial or paid pass gets the private 90-day map, never cached", async () => {
    const res = await ask();
    expect(res?.status).toBe(200);
    expect(res?.headers.get("cache-control")).toBe("private, no-store");
    expect(res?.headers.get("vary")).toBe("x-live-pass");
    const html = await res?.text();
    expect(html).toContain("90-day sentiment map");
    expect(html).not.toContain("data-sent-90");
  });

  test("a missing or expired pass is refused before the map is read", async () => {
    let read = false;
    const noPass = await ask(
      {
        daily: async () => {
          read = true;
          return [day];
        },
      },
      { pass: null },
    );
    expect(noPass?.status).toBe(401);
    const expired = await ask({ signedIn: async () => false });
    expect(expired?.status).toBe(401);
    expect(read).toBe(false);
  });

  test("a signed-in free reader gets 402, not the data", async () => {
    let read = false;
    const res = await ask({
      access: async () => false,
      daily: async () => {
        read = true;
        return [day];
      },
    });
    expect(res?.status).toBe(402);
    expect(await res?.text()).toContain("trial_required");
    expect(read).toBe(false);
  });

  test("only the 90d window, GET, and this address", async () => {
    expect(await ask({}, { url: "/sentiment?window=90d" })).toBeNull();
    expect((await ask({}, { url: `${SENTIMENT_MAP_PATH}?window=30d` }))?.status).toBe(400);
    expect((await ask({}, { method: "POST" }))?.status).toBe(405);
  });
});
