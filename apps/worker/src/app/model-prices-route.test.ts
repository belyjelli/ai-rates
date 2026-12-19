import { describe, expect, test } from "bun:test";
import { handleApp } from "./app";
import type { DataSource } from "./data";
import type { ModelPricesRead, ModelPricesSource } from "./model-prices";

const NOW = Date.parse("2026-12-19T09:00:00Z");

/** A data source that fails every read: the route must not touch the database. */
const noDatabase = new Proxy({} as DataSource, {
  get: () => async () => {
    throw new Error("the model prices route read the database");
  },
});

const READ: ModelPricesRead = {
  readAt: NOW,
  total: 479,
  models: [
    { id: "openai/gpt-6.3-astra", name: "GPT-6.3 Astra", vendor: "openai", input: 8, output: 40 },
    {
      id: "anthropic/claude-opus-5.5",
      name: "Claude Opus 5.5",
      vendor: "anthropic",
      input: 4,
      output: 20,
    },
  ],
};

const call = (modelPrices: ModelPricesSource | undefined) =>
  handleApp(new Request("https://airrates.net/data/model-prices"), {
    data: noDatabase,
    now: () => NOW,
    modelPrices,
  });

describe("/data/model-prices", () => {
  test("answers the section's contents from OpenRouter, kept five minutes", async () => {
    const res = await call({ prices: async () => READ });
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("public, max-age=300");
    const html = await res.text();
    expect(html).toContain("GPT-6.3 Astra");
    expect(html).toContain("Claude Opus 5.5");
  });

  test("a failed read is a 503 the edge cache does not keep", async () => {
    for (const source of [
      undefined,
      { prices: async () => null },
      { prices: () => Promise.reject(new Error("x")) },
    ]) {
      const res = await call(source);
      expect(res.status).toBe(503);
      expect(res.headers.get("cache-control")).toBe("no-store");
    }
  });
});
