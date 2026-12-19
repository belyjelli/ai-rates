import type { Catalog } from "../../i18n";

/** The homepage's AI model token price chart (web/model-prices.ts). */
export const modelPrices: Catalog = {
  "AI model token prices": "AI 모델 토큰 가격",
  Input: "입력",
  Output: "출력",
  "Per 1M tokens · OpenRouter, read {time}.": "100만 토큰당 · OpenRouter, {time} 읽음.",
  "Prices are OpenRouter's listed USD rates per million tokens for the newest model in each popular line from the major labs: Anthropic, OpenAI, Google, DeepSeek, xAI, Qwen, Moonshot, Meta, Mistral, Z.ai, MiniMax, Amazon, Cohere and NVIDIA. Batch, TEE, cached, free, image and audio variants are left out. Bars use a log scale, so each step to the left is ten times cheaper.":
    "가격은 OpenRouter가 표시한 100만 토큰당 미국 달러 요금이며, 주요 연구소의 인기 라인마다 최신 모델을 고릅니다: Anthropic, OpenAI, Google, DeepSeek, xAI, Qwen, Moonshot, Meta, Mistral, Z.ai, MiniMax, Amazon, Cohere, NVIDIA. Batch, TEE, 캐시, 무료, 이미지, 오디오 변형은 제외했습니다. 막대는 로그 스케일이라 왼쪽으로 한 칸마다 가격이 10분의 1이 됩니다.",
  "Input and output prices per 1M tokens for {n} popular models, log scale.":
    "인기 모델 {n}개의 100만 토큰당 입력·출력 가격(로그 스케일).",
  "AI model token prices could not be read just now.": "AI 모델 토큰 가격을 지금 읽을 수 없습니다.",
};
