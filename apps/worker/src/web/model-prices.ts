import type { ModelPrice, ModelPricesRead } from "../app/model-prices";
import { ONLPRICE_INDEX_URL, OPENROUTER_MODELS_PAGE } from "../app/model-prices";
import { chartSkeleton } from "./chart-skeleton";
import { esc } from "./format";
import { helpButton, helpPanel } from "./help";
import { tr } from "./i18n";
import { timeTag } from "./localtime";

/**
 * The homepage's AI model token price chart: input and output list prices per million tokens from
 * OpenRouter's public models list (app/model-prices.ts), one bar pair per popular model on a log
 * scale so a $0.10 model and a $40 model are both readable. Loaded after the page like the
 * prediction-market section: a failed read leaves the rest of the homepage as it is.
 */

export const MODEL_PRICES_PATH = "/data/model-prices";

const outLink = (href: string, inner: string) =>
  `<a href="${esc(href)}" target="_blank" rel="noopener">${inner}</a>`;

export function modelPricesSection(): string {
  return `<section class="mp">
<div class="section-head"><h2 class="has-help">${tr("AI model token prices")}${helpButton("mp")}</h2><span class="mp-sources">${outLink(OPENROUTER_MODELS_PAGE, "OpenRouter ↗")} · ${outLink(ONLPRICE_INDEX_URL, "ONLPRICE INDEX ↗")}</span></div>
${helpPanel(
  "mp",
  `<p>${tr("Prices are OpenRouter's listed USD rates per million tokens for the newest model in each popular line from the major labs: Anthropic, OpenAI, Google, DeepSeek, xAI, Qwen, Moonshot, Meta, Mistral, Z.ai, MiniMax, Amazon, Cohere and NVIDIA. Batch, TEE, cached, free, image and audio variants are left out. Bars use a log scale, so each step to the left is ten times cheaper.")}</p>`,
)}
<div class="mp-box" data-mp-src="${MODEL_PRICES_PATH}" aria-busy="true">${chartSkeleton(
    `<span class="lazy-msg">${tr("Loading…")}</span><noscript><a href="${MODEL_PRICES_PATH}">${tr("AI model token prices")}</a></noscript>`,
    {
      className: "lazy-wait",
      attrs: ` data-fail="${esc(tr("AI model token prices could not be read just now."))}" data-retry="${esc(tr("Try again"))}"`,
    },
  )}</div>
</section>`;
}

/** A per-million-token price in USD, short enough for a bar label. */
function priceText(v: number): string {
  if (v >= 100) return `$${v.toFixed(v >= 1000 ? 0 : 1)}`;
  if (v >= 10) return `$${Number(v.toFixed(2))}`;
  if (v >= 1) return `$${Number(v.toFixed(3))}`;
  if (v >= 0.01) return `$${Number(v.toFixed(4))}`;
  return `$${v.toPrecision(2)}`;
}

function axisTick(v: number): string {
  return `$${Number(v.toPrecision(4))}`;
}

interface LogDomain {
  lo: number;
  hi: number;
  ticks: number[];
}

/** Whole powers of ten spanning every price on the chart. */
function logDomain(models: readonly ModelPrice[]): LogDomain {
  const prices = models.flatMap((m) => [m.input, m.output]);
  const lo = Math.floor(Math.log10(Math.min(...prices)));
  const hi = Math.max(lo + 1, Math.ceil(Math.log10(Math.max(...prices))));
  const ticks: number[] = [];
  for (let exp = lo; exp <= hi; exp++) ticks.push(10 ** exp);
  return { lo, hi, ticks };
}

const logPct = (v: number, d: LogDomain) => ((Math.log10(v) - d.lo) / (d.hi - d.lo)) * 100;
/** Bars get a sliver even at the domain floor, so a bar is never invisible. */
const barPct = (v: number, d: LogDomain) => Math.max(1, logPct(v, d));

const gridLines = (d: LogDomain) =>
  d.ticks.map((t) => `<i class="mp-gl" style="left:${logPct(t, d).toFixed(2)}%"></i>`).join("");

const axisRow = (d: LogDomain) => {
  const ticks = d.ticks
    .map((t, i) => {
      const cls = i === 0 ? " mp-tick-first" : i === d.ticks.length - 1 ? " mp-tick-last" : "";
      return `<span class="mp-tick${cls}" style="left:${logPct(t, d).toFixed(2)}%">${axisTick(t)}</span>`;
    })
    .join("");
  return `<div class="mp-axisrow"><span></span><div class="mp-ticks">${ticks}</div><span></span></div>`;
};

function modelRow(m: ModelPrice, d: LogDomain): string {
  const bar = (cls: string, v: number) =>
    `<div class="mp-bar ${cls}" style="width:${barPct(v, d).toFixed(2)}%"><span class="mp-val">${priceText(v)}</span></div>`;
  return `<div class="mp-row"><p class="mp-model" title="${esc(m.id)}">${esc(m.name)}</p><div class="mp-plot">${gridLines(d)}${bar("mp-bar-in", m.input)}${bar("mp-bar-out", m.output)}</div><span></span></div>`;
}

/** The chart itself: two balanced columns on wide screens, one on phones. */
export function modelPricesChart(models: readonly ModelPrice[]): string {
  const d = logDomain(models);
  const half = Math.ceil(models.length / 2);
  const columns = [models.slice(0, half), models.slice(half)].filter((c) => c.length > 0);
  const aria = esc(
    tr("Input and output prices per 1M tokens for {n} popular models, log scale.", {
      n: models.length,
    }),
  );
  return `<div class="mp-charts" role="img" aria-label="${aria}">${columns
    .map(
      (col) => `<div class="mp-col">${axisRow(d)}${col.map((m) => modelRow(m, d)).join("")}</div>`,
    )
    .join("")}</div>`;
}

/** What MODEL_PRICES_PATH answers: the legend, the chart and the read time. */
export function modelPricesFragment(read: ModelPricesRead): string {
  if (read.models.length === 0)
    return `<p class="empty">${tr("AI model token prices could not be read just now.")}</p>`;
  const models = [...read.models].sort(
    (a, b) => b.output - a.output || b.input - a.input || a.name.localeCompare(b.name),
  );
  const legend = `<div class="mp-meta"><span class="mp-key"><i class="mp-sw mp-sw-in"></i>${tr("Input")}</span><span class="mp-key"><i class="mp-sw mp-sw-out"></i>${tr("Output")}</span><span class="dim">${tr("Per 1M tokens · OpenRouter, read {time}.", { time: timeTag(read.readAt, "hm") })}</span></div>`;
  return `${legend}${modelPricesChart(models)}<p class="notes">${outLink(OPENROUTER_MODELS_PAGE, "OpenRouter ↗")} · ${outLink(ONLPRICE_INDEX_URL, "ONLPRICE INDEX ↗")}</p>`;
}

/** MODEL_PRICES_PATH's response: kept five minutes at the edge, as the read behind it is. */
export function modelPricesResponse(html: string | null): Response {
  if (html === null)
    return new Response("", {
      status: 503,
      headers: { "cache-control": "no-store", "x-robots-tag": "noindex, nofollow" },
    });
  return new Response(html, {
    headers: {
      "content-type": "text/html; charset=utf-8",
      "cache-control": "public, max-age=300",
      "x-robots-tag": "noindex, nofollow",
    },
  });
}

export const MODEL_PRICES_CSS = `.mp{margin-bottom:16px}
.mp .section-head{flex-wrap:wrap;gap:4px 16px}
.mp-sources{color:var(--dim)}
.mp-box{min-height:120px}
.mp-meta{display:flex;flex-wrap:wrap;align-items:center;gap:4px 14px;margin:0 0 8px;color:var(--muted);font-size:12px}
.mp-key{display:inline-flex;align-items:center;gap:5px}
.mp-sw{display:inline-block;width:10px;height:10px;border-radius:2px}
.mp-sw-in{background:var(--accent)}
.mp-sw-out{background:var(--orange)}
.mp-charts{display:grid;grid-template-columns:minmax(0,1fr);gap:0 28px}
@media (min-width:1100px){.mp-charts{grid-template-columns:repeat(2,minmax(0,1fr))}}
.mp-col{--mp-lab:150px;--mp-val:58px;min-width:0}
.mp-row,.mp-axisrow{display:grid;grid-template-columns:var(--mp-lab) minmax(0,1fr) var(--mp-val);column-gap:10px;align-items:center}
.mp-axisrow{height:18px;color:var(--dim);font:11px/1 var(--mono)}
.mp-ticks{position:relative;height:100%}
.mp-tick{position:absolute;top:1px;transform:translateX(-50%);white-space:nowrap}
.mp-tick-first{transform:none}
.mp-tick-last{transform:translateX(-100%)}
.mp-row{padding:4px 0;border-top:1px solid var(--rule);min-width:0}
.mp-axisrow + .mp-row{border-top:0}
.mp-model{margin:0;font-size:12px;line-height:1.25;color:var(--ink);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.mp-plot{position:relative;display:flex;flex-direction:column;gap:2px;min-width:0}
.mp-gl{position:absolute;top:-4px;bottom:-4px;width:1px;background:var(--rule);opacity:.65;pointer-events:none}
.mp-bar{position:relative;height:7px;min-width:2px;border-radius:0 2px 2px 0}
.mp-bar-in{background:var(--accent)}
.mp-bar-out{background:var(--orange)}
.mp-val{position:absolute;left:100%;top:50%;transform:translateY(-50%);margin-left:5px;font:10px/1 var(--mono);color:var(--muted);white-space:nowrap}
@media (max-width:640px){.mp-col{--mp-lab:112px;--mp-val:46px}.mp-row,.mp-axisrow{column-gap:6px}.mp-model{font-size:11px}.mp-val{font-size:9px;margin-left:4px}}`;

/**
 * Loads the section once it is near the screen, then reads it again every five minutes while the
 * tab is visible so an open homepage follows OpenRouter's prices. A failed first read says so and
 * offers a retry; a failed refresh keeps the chart already shown.
 */
export const MODEL_PRICES_SCRIPT = `(() => {
  const box = document.querySelector("[data-mp-src]");
  if (!box) return;
  const src = box.getAttribute("data-mp-src");
  const load = (refresh) => {
    fetch(src, { credentials: "same-origin" })
      .then((res) => {
        if (!res.ok) throw new Error("HTTP " + res.status);
        return res.text();
      })
      .then((html) => {
        box.innerHTML = html;
        box.removeAttribute("aria-busy");
      })
      .catch(() => {
        if (refresh) return;
        box.removeAttribute("aria-busy");
        const wait = box.querySelector(".lazy-wait");
        if (!wait || wait.querySelector(".lazy-retry")) return;
        wait.classList.add("lazy-failed");
        const msg = wait.querySelector(".lazy-msg");
        if (msg) msg.textContent = wait.getAttribute("data-fail") || "";
        const retry = document.createElement("button");
        retry.type = "button";
        retry.className = "lazy-retry";
        retry.textContent = wait.getAttribute("data-retry") || "Retry";
        retry.addEventListener("click", () => {
          wait.classList.remove("lazy-failed");
          retry.remove();
          box.setAttribute("aria-busy", "true");
          load(false);
        });
        (wait.querySelector(".chart-skel-msg") || wait).appendChild(retry);
      });
  };
  const start = () => {
    load(false);
    setInterval(() => {
      if (document.visibilityState === "visible") load(true);
    }, 300000);
  };
  if (!("IntersectionObserver" in window)) return start();
  const io = new IntersectionObserver((entries) => {
    if (!entries.some((e) => e.isIntersecting)) return;
    io.disconnect();
    start();
  }, { rootMargin: "400px 0px" });
  io.observe(box);
})();`;
