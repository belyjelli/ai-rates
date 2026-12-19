import type { Catalog } from "../../i18n";

/** The homepage's AI model token price chart (web/model-prices.ts). */
export const modelPrices: Catalog = {
  "AI model token prices": "Цены токенов AI-моделей",
  Input: "Вход",
  Output: "Выход",
  "Per 1M tokens · OpenRouter, read {time}.": "За 1 млн токенов · OpenRouter, чтение {time}.",
  "Prices are OpenRouter's listed USD rates per million tokens for the newest model in each popular line from the major labs: Anthropic, OpenAI, Google, DeepSeek, xAI, Qwen, Moonshot, Meta, Mistral, Z.ai, MiniMax, Amazon, Cohere and NVIDIA. Batch, TEE, cached, free, image and audio variants are left out. Bars use a log scale, so each step to the left is ten times cheaper.":
    "Цены — это ставки OpenRouter в долларах США за миллион токенов для самой новой модели в каждой популярной линейке крупных лабораторий: Anthropic, OpenAI, Google, DeepSeek, xAI, Qwen, Moonshot, Meta, Mistral, Z.ai, MiniMax, Amazon, Cohere и NVIDIA. Варианты Batch, TEE, кэшируемые, бесплатные, графические и аудио исключены. Полосы идут по логарифмической шкале: каждый шаг влево означает цену в десять раз меньше.",
  "Input and output prices per 1M tokens for {n} popular models, log scale.":
    "Цены входа и выхода за 1 млн токенов для {n} популярных моделей, логарифмическая шкала.",
  "AI model token prices could not be read just now.":
    "Цены токенов AI-моделей сейчас не удалось прочитать.",
};
