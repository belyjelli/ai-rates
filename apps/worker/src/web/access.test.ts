import { describe, expect, test } from "bun:test";
import type { Overview } from "../app/data";
import { ACCESS_PATH, access } from "./access";

const overview: Overview = {
  markets: 1200,
  venues: 20,
  assets: 500,
  open_interest_usd: 1,
  updated_at: new Date(),
  sentiment_score: null,
  sentiment_label: null,
};

describe("the access rules page", () => {
  test("it is the address the gate and the footer point at", () => {
    expect(ACCESS_PATH).toBe("/access");
    const html = access({ overview, now: Date.now() });
    expect(html).toContain('href="/access"');
  });

  test("it states the three limits the gate enforces", () => {
    const html = access({ overview, now: Date.now() });
    expect(html).toContain("60 requests / minute / address");
    expect(html).toContain("120 requests / minute / key");
    expect(html).toContain("600 requests / minute / key");
    expect(html).toContain("two keys");
  });

  test("it names every gated route and both next steps", () => {
    const html = access({ overview, now: Date.now() });
    for (const path of [
      "/v1/liquidations",
      "/v1/rates",
      "/v1/cvd",
      "/v1/arbitrage",
      "/liquidations/&lt;asset&gt;",
    ])
      expect(html).toContain(path);
    expect(html).toContain("key_required");
    expect(html).toContain("upgrade_required");
    expect(html).toContain("member.airrates.net/member/workers");
    expect(html).toContain("member.airrates.net/member/membership");
  });

  test("it points at the machine-readable companions", () => {
    const html = access({ overview, now: Date.now() });
    expect(html).toContain('href="/auth.md"');
    expect(html).toContain('href="/v1/openapi.json"');
    expect(html).toContain('href="/agents"');
  });

  test("it names the free account, the trial and the paid plans", () => {
    const html = access({ overview, now: Date.now() });
    expect(html).toContain("14-day trial");
    expect(html).toContain("$95/month");
    expect(html).toContain("$199/month");
    expect(html).toContain("USDT or USDC on BNB Smart Chain or Base");
  });
});
