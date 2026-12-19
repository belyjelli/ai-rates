import type { Catalog } from "../../i18n";

/** The homepage's AI model token price chart (web/model-prices.ts). */
export const modelPrices: Catalog = {
  "AI model token prices": "AI モデルのトークン価格",
  Input: "入力",
  Output: "出力",
  "Per 1M tokens · OpenRouter, read {time}.": "100 万トークンあたり · OpenRouter、{time}読み込み。",
  "Prices are OpenRouter's listed USD rates per million tokens for the newest model in each popular line from the major labs: Anthropic, OpenAI, Google, DeepSeek, xAI, Qwen, Moonshot, Meta, Mistral, Z.ai, MiniMax, Amazon, Cohere and NVIDIA. Batch, TEE, cached, free, image and audio variants are left out. Bars use a log scale, so each step to the left is ten times cheaper.":
    "価格は OpenRouter が掲載する 100 万トークンあたりの米ドル料金で、主要ラボの人気ラインごとに最新モデルを選んでいます：Anthropic、OpenAI、Google、DeepSeek、xAI、Qwen、Moonshot、Meta、Mistral、Z.ai、MiniMax、Amazon、Cohere、NVIDIA。Batch、TEE、キャッシュ、無料、画像、音声のバリアントは除いています。棒は対数スケールなので、左へ 1 段で 10 分の 1 の価格になります。",
  "Input and output prices per 1M tokens for {n} popular models, log scale.":
    "人気モデル {n} 件の 100 万トークンあたり入力・出力価格（対数スケール）。",
  "AI model token prices could not be read just now.":
    "AI モデルのトークン価格を現在読み込めません。",
};
