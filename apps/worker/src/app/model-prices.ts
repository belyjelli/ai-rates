import { getJson } from "./bet-types";

/**
 * The homepage's AI model token price chart (web/model-prices.ts), read from OpenRouter's public
 * models list: https://openrouter.ai/api/v1/models. Each entry carries the list price per token for
 * input (prompt) and output (completion) as decimal strings in US dollars.
 *
 * The chart shows one model per popular line from the major labs, picking the newest in each line so
 * the list follows new releases without hand edits. Batch, TEE, cached, free and non-text variants
 * are left out; a price that is missing or not positive is skipped, and the line falls back to its
 * next newest model. The result is a few dozen rows kept MODEL_PRICES_FRESH_MS in this isolate and
 * in the colo's cache, with a stale copy served while a new one is read behind it.
 */

export const OPENROUTER_MODELS_URL = "https://openrouter.ai/api/v1/models";
export const OPENROUTER_MODELS_PAGE = "https://openrouter.ai/models";
export const ONLPRICE_INDEX_URL = "https://onlonl.onl/prices";

/** One model's list price in USD per million tokens. */
export interface ModelPrice {
  id: string;
  /** The display name without the vendor prefix ("Claude Opus 5.5", "GPT-6.3 Astra"). */
  name: string;
  vendor: string;
  input: number;
  output: number;
}

export interface ModelPricesRead {
  readAt: number;
  models: ModelPrice[];
  /** Models OpenRouter listed in total before the popular filter. */
  total: number;
}

/** A read younger than this is served as it is. */
export const MODEL_PRICES_FRESH_MS = 5 * 60_000;
/** An older one is still served, and read again behind it, up to this age. */
export const MODEL_PRICES_KEEP_MS = 2 * 3_600_000;
const MODEL_PRICES_TIMEOUT_MS = 10_000;
const MODEL_PRICES_CACHE_KEY = "https://airrates.internal/model-prices/openrouter?v=1";

/**
 * The popular lines, one model picked from each: the newest match by `created`. Patterns are not
 * anchored to a version number so a new release joins its line on its own.
 */
interface LineSpec {
  match: RegExp;
  exclude?: RegExp;
}

export const POPULAR_LINES: readonly LineSpec[] = [
  // Anthropic
  { match: /^anthropic\/claude-opus(?:-|$)/ },
  { match: /^anthropic\/claude-sonnet(?:-|$)/ },
  { match: /^anthropic\/claude-haiku(?:-|$)/ },
  { match: /^anthropic\/claude-fable(?:-|$)/ },
  { match: /^anthropic\/claude-mythos(?:-|$)/ },
  // OpenAI
  {
    match: /^openai\/gpt-[\d.]+(?:-[a-z]+)?$/,
    exclude: /(?:mini|nano|codex|pro|image|audio|chat|oss|search|cyber|instant|sol|terra|luna)$/,
  },
  { match: /^openai\/gpt-[\d.]+-sol$/ },
  { match: /^openai\/gpt-[\d.]+-terra$/ },
  { match: /^openai\/gpt-[\d.]+-luna$/ },
  { match: /^openai\/gpt-[\d.]+-mini$/ },
  { match: /^openai\/gpt-[\d.]+-codex$/ },
  // Google
  { match: /^google\/gemini-[\d.]+-pro(?:-preview)?$/ },
  { match: /^google\/gemini-[\d.]+-flash$/ },
  { match: /^google\/gemini-[\d.]+-flash-lite$/ },
  {
    match: /^google\/gemini-(?![\d.]+-(?:pro|flash|flash-lite))[a-z0-9.-]+$/,
    exclude: /(?:image|audio|video|tts|embed|live|native|omni|banana)/,
  },
  // DeepSeek
  { match: /^deepseek\/deepseek-.*flash/, exclude: /(?:vision|exp|plus|latest)/ },
  { match: /^deepseek\/deepseek-.*pro/, exclude: /(?:vision|exp|latest)/ },
  // xAI
  { match: /^x-ai\/grok-[\d.]+$/ },
  // Qwen
  { match: /^qwen\/qwen[\d.]+-max(?:-|$)/ },
  { match: /^qwen\/qwen[\d.]+-(?:flash|plus)$/ },
  // Moonshot
  { match: /^moonshotai\/kimi-.*pro$/ },
  { match: /^moonshotai\/kimi-k[\d.]+$/ },
  // Meta
  { match: /^meta\/muse-/ },
  { match: /^(?:meta|meta-llama)\/llama-/, exclude: /guard/ },
  // Mistral
  { match: /^mistralai\/mistral-large/ },
  {
    match: /^mistralai\/mistral-[\w.-]+$/,
    exclude: /(?:voxtral|codestral|pixtral|ministral|embed|ocr|moderation|devstral|large)/,
  },
  // Z.ai, MiniMax, Amazon, Cohere, NVIDIA
  { match: /^z-ai\/glm-/ },
  { match: /^minimax\/minimax-m[\d.]+$/ },
  { match: /^amazon\/(?:nova|ergo)/ },
  { match: /^cohere\/command-/ },
  { match: /^nvidia\/nemotron-/ },
];

interface RawModel {
  id: string;
  name: string;
  created: number;
  input: number;
  output: number;
}

function finitePrice(value: unknown): number | null {
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) && n > 0 ? n : null;
}

/** The text-output models with a positive per-token price, without variant copies. */
export function eligibleModels(payload: unknown): RawModel[] {
  const list =
    payload !== null &&
    typeof payload === "object" &&
    Array.isArray((payload as { data?: unknown }).data)
      ? (payload as { data: unknown[] }).data
      : [];
  const out: RawModel[] = [];
  for (const raw of list) {
    if (raw === null || typeof raw !== "object") continue;
    const entry = raw as Record<string, unknown>;
    const id = typeof entry.id === "string" ? entry.id : "";
    if (!id || id.startsWith("~") || id.includes(":")) continue;
    const vendor = id.split("/")[0] ?? "";
    if (!vendor) continue;
    const architecture = (entry.architecture ?? {}) as Record<string, unknown>;
    const outputs = Array.isArray(architecture.output_modalities)
      ? (architecture.output_modalities as unknown[])
      : null;
    if (outputs) {
      if (!outputs.includes("text") || outputs.some((m) => m !== "text")) continue;
    } else if (!String(architecture.modality ?? "").endsWith("->text")) {
      continue;
    }
    const pricing = (entry.pricing ?? {}) as Record<string, unknown>;
    const prompt = finitePrice(pricing.prompt);
    const completion = finitePrice(pricing.completion);
    if (prompt === null || completion === null) continue;
    const name = typeof entry.name === "string" && entry.name.trim() ? entry.name.trim() : id;
    const created =
      typeof entry.created === "number" && Number.isFinite(entry.created) ? entry.created : 0;
    out.push({
      id,
      name,
      created,
      input: prompt * 1_000_000,
      output: completion * 1_000_000,
    });
  }
  return out;
}

/** One model per popular line: the newest eligible match, deduplicated, most expensive output first. */
export function selectPopularModels(payload: unknown): ModelPrice[] {
  const eligible = eligibleModels(payload);
  const chosen: ModelPrice[] = [];
  const seen = new Set<string>();
  for (const spec of POPULAR_LINES) {
    let best: RawModel | null = null;
    for (const model of eligible) {
      if (!spec.match.test(model.id)) continue;
      if (spec.exclude?.test(model.id)) continue;
      if (
        best === null ||
        model.created > best.created ||
        (model.created === best.created && model.id < best.id)
      ) {
        best = model;
      }
    }
    if (best === null || seen.has(best.id)) continue;
    seen.add(best.id);
    chosen.push({
      id: best.id,
      name: best.name.replace(/^[^:]+:\s*/, ""),
      vendor: best.id.split("/")[0] ?? "",
      input: best.input,
      output: best.output,
    });
  }
  return chosen.sort(
    (a, b) => b.output - a.output || b.input - a.input || a.name.localeCompare(b.name),
  );
}

export interface ModelPricesSource {
  /** The chart's read, or null when it could not be read and no copy is kept. */
  prices(): Promise<ModelPricesRead | null>;
}

export interface ModelPricesOptions {
  fetch: typeof fetch;
  /** The colo's cache (caches.default); null in tests and local dev. */
  cache?: Cache | null;
  waitUntil?: (promise: Promise<unknown>) => void;
  now: () => number;
  log?: (line: string) => void;
}

let memo: ModelPricesRead | null = null;
let refreshedAt = 0;

/** Tests start from no kept read. */
export function forgetModelPrices(): void {
  memo = null;
  refreshedAt = 0;
}

export function modelPricesSource(options: ModelPricesOptions): ModelPricesSource {
  const { fetch: get, cache = null, waitUntil, now, log } = options;

  const read = async (): Promise<ModelPricesRead> => {
    const at = now();
    const payload = await getJson(get, OPENROUTER_MODELS_URL, MODEL_PRICES_TIMEOUT_MS);
    const total =
      payload !== null &&
      typeof payload === "object" &&
      Array.isArray((payload as { data?: unknown }).data)
        ? (payload as { data: unknown[] }).data.length
        : 0;
    const models = selectPopularModels(payload);
    if (models.length === 0) throw new Error("openrouter returned no priced models");
    const result: ModelPricesRead = { readAt: at, models, total };
    memo = result;
    if (cache) {
      await cache
        .put(
          MODEL_PRICES_CACHE_KEY,
          new Response(JSON.stringify(result), {
            headers: {
              "content-type": "application/json",
              "cache-control": `max-age=${Math.round(MODEL_PRICES_KEEP_MS / 1000)}`,
            },
          }),
        )
        .catch(() => {});
    }
    return result;
  };

  const prices = async (): Promise<ModelPricesRead | null> => {
    const at = now();
    let held = memo;
    if (!held && cache) {
      const hit = await cache.match(MODEL_PRICES_CACHE_KEY).catch(() => undefined);
      if (hit) {
        try {
          held = (await hit.json()) as ModelPricesRead;
          memo = held;
        } catch {
          held = null;
        }
      }
    }
    if (held && at - held.readAt < MODEL_PRICES_FRESH_MS) return held;
    if (held && at - held.readAt < MODEL_PRICES_KEEP_MS && waitUntil) {
      // Stale: served as it is, read again behind it, once a minute at most from this isolate.
      if (at - refreshedAt > 60_000) {
        refreshedAt = at;
        waitUntil(read().catch((err) => log?.(`model prices not read: ${String(err)}`)));
      }
      return held;
    }
    try {
      return await read();
    } catch (err) {
      log?.(`model prices not read: ${String(err)}`);
      return held && at - held.readAt < MODEL_PRICES_KEEP_MS ? held : null;
    }
  };

  return { prices };
}
