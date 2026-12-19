import { describe, expect, test } from "bun:test";
import {
  eligibleModels,
  forgetModelPrices,
  MODEL_PRICES_FRESH_MS,
  modelPricesSource,
  OPENROUTER_MODELS_URL,
  selectPopularModels,
} from "./model-prices";

const NOW = Date.parse("2026-12-19T09:00:00Z");

/** One OpenRouter model entry, with prices given per million tokens for readability. */
function entry(
  id: string,
  name: string,
  created: number,
  inputPerM: number,
  outputPerM: number,
  extra: Record<string, unknown> = {},
) {
  return {
    id,
    name,
    created,
    pricing: {
      prompt: String(inputPerM / 1_000_000),
      completion: String(outputPerM / 1_000_000),
    },
    architecture: { modality: "text->text", output_modalities: ["text"] },
    ...extra,
  };
}

const PAYLOAD = {
  data: [
    entry("anthropic/claude-opus-4.8", "Anthropic: Claude Opus 4.8", 100, 5, 25),
    entry("anthropic/claude-opus-5.5", "Anthropic: Claude Opus 5.5", 200, 4, 20),
    entry("anthropic/claude-opus-5.6:batch", "Anthropic: Claude Opus 5.6 (batch)", 300, 2, 10),
    entry("anthropic/claude-sonnet-5.5", "Anthropic: Claude Sonnet 5.5", 190, 2, 10),
    entry("anthropic/claude-haiku-5.5", "Anthropic: Claude Haiku 5.5", 180, 0.1, 0.5),
    entry("anthropic/claude-sonnet-free", "Anthropic: Claude Sonnet Free", 500, 0, 0),
    entry("openai/gpt-6.3-astra", "OpenAI: GPT-6.3 Astra", 400, 8, 40),
    entry("openai/gpt-6.2-sol", "OpenAI: GPT-6.2 Sol", 390, 2, 10),
    entry("openai/gpt-6.2-sol-pro", "OpenAI: GPT-6.2 Sol Pro", 395, 4, 20),
    entry("openai/gpt-5.4-mini", "OpenAI: GPT-5.4 Mini", 300, 0.75, 4.5),
    entry("openai/gpt-5.3-codex", "OpenAI: GPT-5.3-Codex", 310, 1.75, 14),
    entry("google/gemini-3.1-pro-preview", "Google: Gemini 3.1 Pro Preview", 250, 2, 12),
    entry("google/gemini-3.8-flash", "Google: Gemini 3.8 Flash", 350, 0.825, 4.125),
    entry("google/gemini-3.5-flash-lite", "Google: Gemini 3.5 Flash Lite", 260, 0.3, 2.5),
    entry("google/gemini-helium", "Google: Gemini Helium", 450, 1.5, 7.5),
    entry("google/gemini-image-x", "Google: Gemini Image X", 900, 1, 1, {
      architecture: { modality: "text->text+image", output_modalities: ["text", "image"] },
    }),
    entry(
      "deepseek/deepseek-v4.1-flash-1214",
      "DeepSeek: DeepSeek V4.1 Flash 1214",
      420,
      0.15,
      0.6,
    ),
    entry("deepseek/deepseek-v4-pro-0813", "DeepSeek: DeepSeek V4 Pro 0813", 380, 0.66, 1.98),
    entry("x-ai/grok-4.7", "SpaceXSI: Grok 4.7", 370, 2, 6),
    entry("x-ai/grok-4.7:batch", "SpaceXSI: Grok 4.7 (batch)", 999, 1, 3),
    entry("qwen/qwen4-max", "Qwen: Qwen4 Max", 430, 1.425, 4.275),
    entry("qwen/qwen3.8-flash", "Qwen: Qwen3.8 Flash", 360, 0.15, 0.47),
    entry("moonshotai/kimi-k3.1-pro", "MoonshotAI: Kimi K3.1 Pro", 410, 0.207, 8.1),
    entry("moonshotai/kimi-k3", "MoonshotAI: Kimi K3", 340, 0.192, 15.9),
    entry("meta/muse-glimmer-1.5", "Meta: Muse Glimmer 1.5", 440, 0.3, 1.2),
    entry("meta-llama/llama-4-maverick", "Meta: Llama 4 Maverick", 200, 0.35, 1),
    entry("meta-llama/llama-guard-4-12b", "Meta: Llama Guard 4 12B", 700, 0.18, 0.18),
    entry("mistralai/mistral-large-4-0", "Mistral: Mistral Large 4", 320, 0.7, 2.1),
    entry("mistralai/mistral-5-flash", "Mistral: Mistral 5 Flash", 460, 0.084, 0.24),
    entry("z-ai/glm-5.4", "Z.ai: GLM 5.4", 470, 1.4, 4.4),
    entry("minimax/minimax-m4", "MiniMax: MiniMax M4", 330, 0.8, 3.1),
    entry("amazon/ergo-1.0", "Amazon Ergo", 480, 0.78, 2.34),
    entry("cohere/command-a-plus", "Cohere: Command A+", 280, 0.3, 1.5),
    entry("nvidia/nemotron-3.5-super-vl", "NVIDIA: Nemotron 3.5 Super VL", 490, 0.15, 0.47),
  ],
};

describe("OpenRouter model prices", () => {
  test("keeps text models with a positive price and drops variant copies", () => {
    const ids = eligibleModels(PAYLOAD).map((m) => m.id);
    expect(ids).not.toContain("anthropic/claude-opus-5.6:batch");
    expect(ids).not.toContain("anthropic/claude-sonnet-free");
    expect(ids).not.toContain("google/gemini-image-x");
    expect(ids).not.toContain("x-ai/grok-4.7:batch");
  });

  test("takes the newest model in each popular line, in USD per million tokens", () => {
    const models = selectPopularModels(PAYLOAD);
    const byId = new Map(models.map((m) => [m.id, m]));

    expect(byId.get("anthropic/claude-opus-5.5")).toEqual({
      id: "anthropic/claude-opus-5.5",
      name: "Claude Opus 5.5",
      vendor: "anthropic",
      input: 4,
      output: 20,
    });
    expect(byId.has("anthropic/claude-opus-4.8")).toBe(false);
    // Variant :batch and the free copy do not displace a priced model.
    expect(byId.get("anthropic/claude-sonnet-5.5")?.output).toBe(10);
    // The flagship and the named lines of OpenAI stay distinct, and Pro stays out of the flagship.
    expect(byId.get("openai/gpt-6.3-astra")?.input).toBe(8);
    expect(byId.get("openai/gpt-6.2-sol")?.output).toBe(10);
    expect(byId.has("openai/gpt-6.2-sol-pro")).toBe(false);
    expect(byId.get("openai/gpt-5.3-codex")?.output).toBe(14);
    // Google: pro, flash, flash-lite and the newest named Gemini.
    expect(byId.get("google/gemini-3.1-pro-preview")?.output).toBe(12);
    expect(byId.get("google/gemini-3.8-flash")?.output).toBe(4.125);
    expect(byId.get("google/gemini-helium")?.output).toBe(7.5);
    // A moderation classifier is not a chat model.
    expect(byId.has("meta-llama/llama-guard-4-12b")).toBe(false);
    expect(byId.get("meta-llama/llama-4-maverick")?.output).toBe(1);
    expect(byId.get("mistralai/mistral-5-flash")?.output).toBe(0.24);
    expect(models).toHaveLength(27);
  });

  test("sorts the most expensive output first", () => {
    const outputs = selectPopularModels(PAYLOAD).map((m) => m.output);
    expect(outputs).toEqual([...outputs].sort((a, b) => b - a));
    expect(outputs[0]).toBe(40);
  });

  test("keeps a fresh read, refreshes stale in the background, and falls back when the next read fails", async () => {
    forgetModelPrices();
    let now = NOW;
    let calls = 0;
    let fail = false;
    const queued: Promise<unknown>[] = [];
    const source = modelPricesSource({
      fetch: (async () => {
        calls++;
        if (fail) throw new Error("down");
        return new Response(JSON.stringify(PAYLOAD), {
          headers: { "content-type": "application/json" },
        });
      }) as unknown as typeof fetch,
      now: () => now,
      waitUntil: (p) => queued.push(p),
    });

    const first = await source.prices();
    expect(calls).toBe(1);
    expect(first?.models.length).toBe(27);
    expect(first?.total).toBe(PAYLOAD.data.length);

    now += MODEL_PRICES_FRESH_MS - 1;
    await source.prices();
    expect(calls).toBe(1);

    // Stale: served at once, a new read queued behind it.
    now += 2;
    const stale = await source.prices();
    expect(stale).toBe(first);
    expect(calls).toBe(2);
    await Promise.all(queued);

    fail = true;
    now += MODEL_PRICES_FRESH_MS + 1;
    await Promise.all(queued);
    const kept = await source.prices();
    expect(kept?.models.length).toBe(27);

    forgetModelPrices();
    const down = modelPricesSource({
      fetch: (async () => {
        throw new Error("down");
      }) as unknown as typeof fetch,
      now: () => now,
    });
    expect(await down.prices()).toBeNull();
  });

  test("requests OpenRouter's models endpoint", async () => {
    forgetModelPrices();
    let asked = "";
    const source = modelPricesSource({
      fetch: (async (input: RequestInfo | URL) => {
        asked = String(input);
        return new Response(JSON.stringify(PAYLOAD), {
          headers: { "content-type": "application/json" },
        });
      }) as unknown as typeof fetch,
      now: () => NOW,
    });
    await source.prices();
    expect(asked).toBe(OPENROUTER_MODELS_URL);
    forgetModelPrices();
  });
});
