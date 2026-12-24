import { describe, expect, test } from "bun:test";
import {
  AGENT_AUTH_URL,
  AGENT_SIGNUP_URL,
  createKeyUrl,
  gatedSurface,
  keyFrom,
  keyPrompt,
  LIMITS,
  upgradeUrl,
} from "./agent-access";

describe("agent access gate", () => {
  test("a key is a plk_ bearer token, never a URL parameter", () => {
    const key = `plk_live_${"a".repeat(43)}`;
    expect(keyFrom(new Request("https://airrates.net/v1/rates"))).toBeNull();
    expect(
      keyFrom(
        new Request("https://airrates.net/v1/rates", {
          headers: { authorization: `Bearer ${key}` },
        }),
      ),
    ).toBe(key);
    expect(
      keyFrom(
        new Request("https://airrates.net/v1/rates", {
          headers: { authorization: "Bearer plk_live_short" },
        }),
      ),
    ).toBeNull();
    expect(keyFrom(new Request(`https://airrates.net/v1/rates?key=${key}`))).toBeNull();
  });

  test("only the high-volume surfaces are gated", () => {
    expect(gatedSurface("/v1/liquidations")).toBe("api");
    expect(gatedSurface("/v1/rates/")).toBe("api");
    expect(gatedSurface("/v1/cvd")).toBe("api");
    expect(gatedSurface("/v1/arbitrage")).toBe("api");
    expect(gatedSurface("/v1/settled-card")).toBe("api");
    expect(gatedSurface("/v1/settled-card/sc_2026-09-12_BTC_0123456789ab")).toBe("api");
    expect(gatedSurface("/mcp")).toBe("api");
    expect(gatedSurface("/liquidations")).toBe("page");
    expect(gatedSurface("/liquidations/ETH")).toBe("page");
    expect(gatedSurface("/v1/health")).toBeNull();
    expect(gatedSurface("/v1/openapi.json")).toBeNull();
    expect(gatedSurface("/rates")).toBeNull();
    expect(gatedSurface("/chart/BTC")).toBeNull();
  });

  test("an anonymous over-limit call is told how to create a key, with its endpoint", async () => {
    const prompt = keyPrompt("api", "anonymous", "/v1/liquidations");
    expect(prompt.status).toBe(429);
    expect(prompt.headers.get("cache-control")).toBe("no-store");
    expect(prompt.headers.get("x-airrates-plan")).toBe("anonymous");
    expect(prompt.headers.get("retry-after")).toBe("60");
    const body = (await prompt.json()) as Record<string, unknown>;
    expect(body.error).toBe("key_required");
    expect(body.endpoint).toBe("/v1/liquidations");
    expect(body.limit).toEqual(LIMITS.anonymous);
    expect(body.create_key).toBe(createKeyUrl("/v1/liquidations"));
    expect(String(body.create_key)).toContain("endpoint=%2Fv1%2Fliquidations");
    expect(body.upgrade).toBe(upgradeUrl());
    expect(body.agent_signup).toEqual({ start: AGENT_SIGNUP_URL, auth: AGENT_AUTH_URL });
    expect(AGENT_SIGNUP_URL).toBe("https://member.airrates.net/api/agent/signup");
  });

  test("a free key over its allowance is sold the upgrade, not a signup", async () => {
    const body = (await keyPrompt("api", "free", "/v1/rates").json()) as Record<string, unknown>;
    expect(body.error).toBe("upgrade_required");
    expect(body.plan).toBe("free");
    expect(body.limit).toEqual(LIMITS.free);
    expect(body.upgrade).toBe(upgradeUrl());
  });

  test("an unknown or revoked key is a 401 that names the fix", async () => {
    const prompt = keyPrompt("api", "invalid", "/v1/cvd");
    expect(prompt.status).toBe(401);
    expect(prompt.headers.get("x-airrates-plan")).toBe("anonymous");
    expect(((await prompt.json()) as Record<string, unknown>).error).toBe("key_invalid");
  });

  test("a liquidation page gets the same offer as a page, not raw JSON", async () => {
    const prompt = keyPrompt("page", "anonymous", "/liquidations/ETH");
    expect(prompt.status).toBe(429);
    expect(prompt.headers.get("content-type")).toContain("text/html");
    expect(prompt.headers.get("x-robots-tag")).toContain("noindex");
    const body = await prompt.text();
    expect(body).toContain("Bulk access needs a key");
    expect(body).toContain("endpoint=%2Fliquidations%2FETH");
    expect(body).toContain("member/signup");
    expect(body).toContain(AGENT_SIGNUP_URL);
    expect(body).toContain(AGENT_AUTH_URL);
  });

  test("the plans are ordered the way they are sold", () => {
    expect(LIMITS.anonymous.requests).toBeLessThan(LIMITS.free.requests);
    expect(LIMITS.free.requests).toBeLessThan(LIMITS.api.requests);
    expect(LIMITS.api.requests).toBe(600);
  });
});
