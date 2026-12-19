import type { Catalog } from "../../i18n";

/** The homepage's AI model token price chart (web/model-prices.ts). */
export const modelPrices: Catalog = {
  "AI model token prices": "ราคา Token ของโมเดล AI",
  Input: "อินพุต",
  Output: "เอาต์พุต",
  "Per 1M tokens · OpenRouter, read {time}.": "ต่อ 1M Token · OpenRouter อ่านเมื่อ {time}",
  "Prices are OpenRouter's listed USD rates per million tokens for the newest model in each popular line from the major labs: Anthropic, OpenAI, Google, DeepSeek, xAI, Qwen, Moonshot, Meta, Mistral, Z.ai, MiniMax, Amazon, Cohere and NVIDIA. Batch, TEE, cached, free, image and audio variants are left out. Bars use a log scale, so each step to the left is ten times cheaper.":
    "ราคาคืออัตรา USD ต่อล้าน Token ที่ OpenRouter ระบุ สำหรับโมเดลล่าสุดในแต่ละสายยอดนิยมจากห้องวิจัยหลัก: Anthropic, OpenAI, Google, DeepSeek, xAI, Qwen, Moonshot, Meta, Mistral, Z.ai, MiniMax, Amazon, Cohere และ NVIDIA ไม่รวมรุ่น Batch, TEE, แคช, ฟรี, รูปภาพ และเสียง แท่งใช้สเกลลอการิทึม แต่ละขั้นไปทางซ้ายถูกกว่า 10 เท่า",
  "Input and output prices per 1M tokens for {n} popular models, log scale.":
    "ราคาอินพุตและเอาต์พุตต่อ 1M Token ของ {n} โมเดลยอดนิยม สเกลลอการิทึม",
  "AI model token prices could not be read just now.": "ตอนนี้ไม่สามารถอ่านราคา Token ของโมเดล AI ได้",
};
