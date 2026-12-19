import type { Catalog } from "../../i18n";

/** The homepage's AI model token price chart (web/model-prices.ts). */
export const modelPrices: Catalog = {
  "AI model token prices": "Preços de tokens de modelos de IA",
  Input: "Entrada",
  Output: "Saída",
  "Per 1M tokens · OpenRouter, read {time}.": "Por 1M de tokens · OpenRouter, lido {time}.",
  "Prices are OpenRouter's listed USD rates per million tokens for the newest model in each popular line from the major labs: Anthropic, OpenAI, Google, DeepSeek, xAI, Qwen, Moonshot, Meta, Mistral, Z.ai, MiniMax, Amazon, Cohere and NVIDIA. Batch, TEE, cached, free, image and audio variants are left out. Bars use a log scale, so each step to the left is ten times cheaper.":
    "São as tarifas em dólares por milhão de tokens listadas pela OpenRouter para o modelo mais recente de cada linha popular dos principais laboratórios: Anthropic, OpenAI, Google, DeepSeek, xAI, Qwen, Moonshot, Meta, Mistral, Z.ai, MiniMax, Amazon, Cohere e NVIDIA. Variantes Batch, TEE, em cache, gratuitas, de imagem e de áudio ficam de fora. As barras usam escala logarítmica, então cada passo à esquerda é dez vezes mais barato.",
  "Input and output prices per 1M tokens for {n} popular models, log scale.":
    "Preços de entrada e saída por 1M de tokens para {n} modelos populares, escala logarítmica.",
  "AI model token prices could not be read just now.":
    "Não foi possível ler os preços de tokens de modelos de IA agora.",
};
