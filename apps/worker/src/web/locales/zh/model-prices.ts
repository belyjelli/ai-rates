import type { Catalog } from "../../i18n";

/** The homepage's AI model token price chart (web/model-prices.ts). */
export const modelPrices: Catalog = {
  "AI model token prices": "AI 模型 Token 价格",
  Input: "输入",
  Output: "输出",
  "Per 1M tokens · OpenRouter, read {time}.": "每百万 Token · OpenRouter，{time}读取。",
  "Prices are OpenRouter's listed USD rates per million tokens for the newest model in each popular line from the major labs: Anthropic, OpenAI, Google, DeepSeek, xAI, Qwen, Moonshot, Meta, Mistral, Z.ai, MiniMax, Amazon, Cohere and NVIDIA. Batch, TEE, cached, free, image and audio variants are left out. Bars use a log scale, so each step to the left is ten times cheaper.":
    "价格为 OpenRouter 列出的每百万 Token 美元费率，取自各大实验室热门产品线中的最新模型：Anthropic、OpenAI、Google、DeepSeek、xAI、Qwen、Moonshot、Meta、Mistral、Z.ai、MiniMax、Amazon、Cohere 和 NVIDIA。已排除 Batch、TEE、缓存、免费、图像和音频变体。柱形采用对数刻度，向左每一档代表价格便宜十倍。",
  "Input and output prices per 1M tokens for {n} popular models, log scale.":
    "热门模型每百万 Token 的输入与输出价格（共 {n} 个），对数刻度。",
  "AI model token prices could not be read just now.": "AI 模型 Token 价格暂时无法读取。",
};
