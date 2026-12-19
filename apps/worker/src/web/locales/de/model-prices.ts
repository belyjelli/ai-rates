import type { Catalog } from "../../i18n";

/** The homepage's AI model token price chart (web/model-prices.ts). */
export const modelPrices: Catalog = {
  "AI model token prices": "Token-Preise von KI-Modellen",
  Input: "Eingabe",
  Output: "Ausgabe",
  "Per 1M tokens · OpenRouter, read {time}.": "Pro 1 Mio. Tokens · OpenRouter, gelesen {time}.",
  "Prices are OpenRouter's listed USD rates per million tokens for the newest model in each popular line from the major labs: Anthropic, OpenAI, Google, DeepSeek, xAI, Qwen, Moonshot, Meta, Mistral, Z.ai, MiniMax, Amazon, Cohere and NVIDIA. Batch, TEE, cached, free, image and audio variants are left out. Bars use a log scale, so each step to the left is ten times cheaper.":
    "Preise sind die von OpenRouter gelisteten USD-Sätze pro Million Tokens für das neueste Modell jeder populären Reihe der großen Labore: Anthropic, OpenAI, Google, DeepSeek, xAI, Qwen, Moonshot, Meta, Mistral, Z.ai, MiniMax, Amazon, Cohere und NVIDIA. Batch-, TEE-, Cache-, kostenlose sowie Bild- und Audiovarianten sind ausgenommen. Die Balken nutzen eine logarithmische Skala, jeder Schritt nach links ist zehnmal günstiger.",
  "Input and output prices per 1M tokens for {n} popular models, log scale.":
    "Eingabe- und Ausgabepreise pro 1 Mio. Tokens für {n} populäre Modelle, logarithmische Skala.",
  "AI model token prices could not be read just now.":
    "Die Token-Preise der KI-Modelle konnten gerade nicht gelesen werden.",
};
