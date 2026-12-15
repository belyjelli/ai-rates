import { describe, expect, test } from "bun:test";
import { crawlerName, crawlerPoint } from "./crawler-telemetry";

const ua = (name: string) => ({
  "user-agent": `Mozilla/5.0 AppleWebKit/537.36; compatible; ${name}; +https://example.com/bot`,
});
const req = (path: string, headers: Record<string, string> = {}) =>
  new Request(`https://airrates.net${path}`, { headers });

describe("crawler telemetry", () => {
  test("names answer engines, training crawlers and generic bots, and ignores browsers", () => {
    expect(crawlerName(req("/chart/BTC", ua("Claude-SearchBot/1.0")))).toBe("claude-searchbot");
    expect(crawlerName(req("/chart/BTC", ua("Claude-User/1.0")))).toBe("claude-user");
    expect(crawlerName(req("/chart/BTC", ua("OAI-SearchBot/1.0")))).toBe("oai-searchbot");
    expect(crawlerName(req("/chart/BTC", ua("GPTBot/1.2")))).toBe("gptbot");
    expect(crawlerName(req("/chart/BTC", ua("CCBot/2.0")))).toBe("ccbot");
    expect(crawlerName(req("/chart/BTC", { "user-agent": "example crawler/1.0" }))).toBe(
      "other-crawler",
    );
    expect(
      crawlerName(
        req("/chart/BTC", {
          "user-agent":
            "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Version/18.1 Safari/605.1.15",
        }),
      ),
    ).toBeNull();
  });

  test("records status, cache state, content kind, endpoint and elapsed time", () => {
    const request = req("/chart/BTC.md", ua("Claude-SearchBot/1.0"));
    const response = new Response("# chart", {
      headers: {
        "content-type": "text/markdown; charset=utf-8",
        "x-airrates-cache": "hit",
        "x-airrates-plan": "anonymous",
      },
    });
    const point = crawlerPoint(request, response, 123);
    expect(point).not.toBeNull();
    expect(point?.indexes).toEqual(["claude-searchbot"]);
    expect(point?.blobs).toEqual([
      "claude-searchbot",
      "/chart/BTC.md",
      "GET",
      "200",
      "hit",
      "markdown",
      "",
      "anonymous",
    ]);
    expect(point?.doubles).toEqual([1, 123]);
  });

  test("maps an API card call to the endpoint template and a plain 503 correctly", () => {
    const point = crawlerPoint(
      req("/v1/settled-card/sc_2026-12-15_BTC_0123456789ab", ua("PerplexityBot/1.0")),
      new Response("no", { status: 503, headers: { "content-type": "application/json" } }),
      500,
    );
    expect(point?.blobs.slice(0, 6)).toEqual([
      "perplexitybot",
      "/v1/settled-card/{card_id}",
      "GET",
      "503",
      "none",
      "json",
    ]);
  });

  test("ignores a browser response", () => {
    expect(crawlerPoint(req("/"), new Response("ok"), 1)).toBeNull();
  });
});
