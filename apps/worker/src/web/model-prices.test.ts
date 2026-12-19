import { describe, expect, test } from "bun:test";
import type { ModelPricesRead } from "../app/model-prices";
import { withLocale } from "./i18n";
import {
  MODEL_PRICES_PATH,
  modelPricesFragment,
  modelPricesResponse,
  modelPricesSection,
} from "./model-prices";

const NOW = Date.parse("2026-12-19T09:00:00Z");

const READ: ModelPricesRead = {
  readAt: NOW,
  total: 479,
  models: [
    {
      id: "anthropic/claude-opus-5.5",
      name: "Claude Opus 5.5",
      vendor: "anthropic",
      input: 4,
      output: 20,
    },
    { id: "openai/gpt-6.3-astra", name: "GPT-6.3 Astra", vendor: "openai", input: 8, output: 40 },
    {
      id: "deepseek/deepseek-v4.1-flash-1214",
      name: "DeepSeek <V4.1>",
      vendor: "deepseek",
      input: 0.15,
      output: 0.6,
    },
    {
      id: "mistralai/mistral-5-flash",
      name: "Mistral 5 Flash",
      vendor: "mistralai",
      input: 0.084,
      output: 0.24,
    },
  ],
};

describe("homepage model token prices", () => {
  test("the section is a placeholder that loads MODEL_PRICES_PATH, with both sources linked", () => {
    const html = withLocale("en", () => modelPricesSection());
    expect(html).toContain(`data-mp-src="${MODEL_PRICES_PATH}"`);
    expect(html).toContain("AI model token prices");
    expect(html).toContain("chart-skel");
    expect(html).toContain("https://openrouter.ai/models");
    expect(html).toContain("https://onlonl.onl/prices");
  });

  test("the chart draws input and output bars on a log scale with readable values", () => {
    const html = withLocale("en", () => modelPricesFragment(READ));
    expect(html).toContain("Input");
    expect(html).toContain("Output");
    expect(html).toContain("Per 1M tokens · OpenRouter, read");
    expect(html).toContain(`data-t="${NOW}"`);
    expect(html).toContain("Claude Opus 5.5");
    expect(html).toContain("GPT-6.3 Astra");
    expect(html).toContain("DeepSeek &lt;V4.1&gt;");
    expect(html).not.toContain("DeepSeek <V4.1>");
    expect(html).toContain("$40");
    expect(html).toContain("$0.24");
    expect(html).toContain(
      'aria-label="Input and output prices per 1M tokens for 4 popular models, log scale."',
    );
    expect(html).toContain('class="mp-bar mp-bar-in"');
    expect(html).toContain('class="mp-bar mp-bar-out"');
    // Whole powers of ten from the cheapest to the dearest price.
    expect(html).toContain("$0.01");
    expect(html).toContain("$100");
    // The most expensive output comes first.
    expect(html.indexOf("GPT-6.3 Astra")).toBeLessThan(html.indexOf("Claude Opus 5.5"));
    expect(html.charAt(html.indexOf("Claude Opus 5.5"))).toBe("C");
  });

  test("an empty read says so instead of drawing an empty chart", () => {
    const html = withLocale("en", () => modelPricesFragment({ ...READ, models: [] }));
    expect(html).toContain("AI model token prices could not be read just now.");
    expect(html).not.toContain("mp-charts");
  });

  test("the fragment is kept five minutes and a failed read is a 503 not kept", () => {
    const ok = modelPricesResponse("<p>x</p>");
    expect(ok.status).toBe(200);
    expect(ok.headers.get("cache-control")).toBe("public, max-age=300");
    const bad = modelPricesResponse(null);
    expect(bad.status).toBe(503);
    expect(bad.headers.get("cache-control")).toBe("no-store");
  });
});
