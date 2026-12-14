import type { Overview, SentimentDay, SentimentPoint } from "../app/data";
import { SENTIMENT_WINDOW_KEYS, type SentimentParams, sentimentToQuery } from "../app/params";
import { ageText, esc, formatApr, sentimentLabel, sentimentTone, since } from "./format";
import { helpButton, helpPanel } from "./help";
import { tr, trLabel, trMsg } from "./i18n";
import { layout } from "./layout";
import { MONTHS } from "./slot-chart";

/**
 * The score line, 0-100, banded. Rendered server-side like the backtest's equity curve
 * (pages.ts's equityCurve): the site has no chart library and the Free plan allows 10ms of CPU.
 */
function sentimentChart(points: readonly SentimentPoint[], now: number): string {
  if (points.length === 0) {
    return `<p class="muted">${tr("No readings yet in this window.")}</p>`;
  }
  const width = 720;
  const height = 160;
  const pad = 8;
  const x = (i: number) =>
    points.length === 1 ? width / 2 : pad + (i / (points.length - 1)) * (width - 2 * pad);
  const y = (score: number) => height - pad - (score / 100) * (height - 2 * pad);

  const line = points.map((p, i) => `${x(i).toFixed(1)},${y(p.score).toFixed(1)}`).join(" ");
  const zero = y(0).toFixed(1);
  const area = `${x(0).toFixed(1)},${zero} ${line} ${x(points.length - 1).toFixed(1)},${zero}`;
  const latest = points[points.length - 1] as SentimentPoint;
  const tone = sentimentTone(latest.score);

  // Band reference lines at the same 25/45/55/75 cuts the label itself changes on, dashed and dim
  // so they read as guides rather than data.
  const guides = [25, 45, 55, 75]
    .map(
      (score) =>
        `<line class="sent-guide" x1="${pad}" x2="${width - pad}" y1="${y(score)}" y2="${y(score)}"></line>`,
    )
    .join("");

  const first = points[0] as SentimentPoint;
  // What the masthead's chart button draws onto its card (share.ts): a title that names the reading, since
  // the caption is only a count, and the score axis, at the heights the band lines sit at in the plot.
  // The label is translated without escaping first, since the whole title is escaped below.
  const shareTitle = tr("Fear & greed: {score}, {label}", {
    score: latest.score.toFixed(0),
    label: sentimentLabel(latest.label),
  });
  const shareY = [100, 75, 55, 45, 25, 0]
    .map((score) => `${(y(score) / height).toFixed(4)}:${score}`)
    .join("|");
  return `<figure class="curve ${tone === "long" ? "up" : tone === "short" ? "down" : ""}" data-share-title="${esc(shareTitle)}" data-share-y="${shareY}">
<svg viewBox="0 0 ${width} ${height}" preserveAspectRatio="none" role="img" aria-label="${tr("Fear and greed score reaches {score} ({label})", { score: latest.score.toFixed(0), label: sentimentLabel(latest.label) })}">
${guides}
<polygon class="curve-area" points="${area}"></polygon>
<polyline class="curve-line" points="${line}"></polyline>
</svg>
<figcaption>${tr("{n} readings, every 30 minutes · {age} to now", { n: points.length, age: esc(ageText(first.computed_at, now)) })}</figcaption>
</figure>`;
}

const DAY_MS = 86_400_000;

function dayBand(score: number): "ef" | "f" | "n" | "g" | "eg" {
  return score < 25 ? "ef" : score < 45 ? "f" : score < 55 ? "n" : score < 75 ? "g" : "eg";
}

function dayLabel(score: number): string {
  return score < 25
    ? "extreme fear"
    : score < 45
      ? "fear"
      : score < 55
        ? "neutral"
        : score < 75
          ? "greed"
          : "extreme greed";
}

function dayText(day: string): string {
  // Not `toLocaleDateString`: ICU data differs between runtimes, and en-GB's short September is
  // "Sept" on some and "Sep" on others, which made this label a CI-only failure. MONTHS is the
  // site's own list, translated in one place.
  const date = new Date(`${day}T00:00:00Z`);
  return `${String(date.getUTCDate()).padStart(2, "0")} ${trMsg(MONTHS[date.getUTCMonth()] ?? "")}`;
}

/**
 * The map is a calendar of UTC days: one tile per day, coloured by the same 25/45/55/75 bands the
 * score and the header use. It reads at most 90 rows from `sentimentDaily`, never the raw 30-minute
 * series, and it is server-rendered so a reader without JavaScript still sees the 30-day map.
 */
function sentimentMapSection(
  daily: readonly SentimentDay[],
  days: 30 | 90,
  now: number,
  trialButton: boolean,
): string {
  const byDay = new Map(daily.map((point) => [point.day, point]));
  const endKey = new Date(now).toISOString().slice(0, 10);
  const endMs = Date.parse(`${endKey}T00:00:00Z`);
  const startMs = endMs - (days - 1) * DAY_MS;
  const startKey = new Date(startMs).toISOString().slice(0, 10);
  const offset = (new Date(startMs).getUTCDay() + 6) % 7;
  const gridStart = startMs - offset * DAY_MS;
  const columns = Math.ceil((offset + days) / 7);

  const cells: string[] = [];
  for (let col = 0; col < columns; col++) {
    for (let row = 0; row < 7; row++) {
      const day = new Date(gridStart + (col * 7 + row) * DAY_MS).toISOString().slice(0, 10);
      if (day < startKey || day > endKey) {
        cells.push('<span class="sent-tile sent-blank" aria-hidden="true"></span>');
        continue;
      }
      const point = byDay.get(day);
      if (!point) {
        cells.push(
          `<span class="sent-tile sent-blank" title="${esc(dayText(day))} · no reading" aria-hidden="true"></span>`,
        );
        continue;
      }
      const score = Math.round(point.score);
      cells.push(
        `<span class="sent-tile sent-t-${dayBand(score)}" role="img" title="${esc(dayText(day))} · ${score} ${dayLabel(score)}" aria-label="${esc(dayText(day))}, ${score} ${dayLabel(score)}"></span>`,
      );
    }
  }

  const months: string[] = [];
  let lastMonth = -1;
  for (let col = 0; col < columns; col++) {
    const date = new Date(gridStart + col * 7 * DAY_MS);
    const month = date.getUTCMonth();
    if (month !== lastMonth) {
      months.push(`<span style="left:${col * 19}px">${trMsg(MONTHS[month] ?? "")}</span>`);
      lastMonth = month;
    }
  }

  const visible = [...byDay.values()].filter(
    (point) => point.day >= startKey && point.day <= endKey,
  );
  const counts = { ef: 0, f: 0, n: 0, g: 0, eg: 0 };
  for (const point of visible) counts[dayBand(point.score)]++;
  const total = Math.max(1, visible.length);
  const mix = [
    ["ef", "Extreme fear", "rgba(255,95,95,.95)"],
    ["f", "Fear", "rgba(255,95,95,.42)"],
    ["n", "Neutral", "rgba(216,216,216,.14)"],
    ["g", "Greed", "rgba(95,135,255,.42)"],
    ["eg", "Extreme greed", "rgba(95,135,255,.95)"],
  ] as const;
  const mixBar = mix
    .map(
      ([band, name, color]) =>
        `<span title="${name}: ${Math.round((counts[band] / total) * 100)}%" style="width:${(counts[band] / total) * 100}%;background:${color}"></span>`,
    )
    .join("");
  const mixLine = mix
    .filter(([band]) => counts[band] > 0)
    .map(([band, name]) => `${Math.round((counts[band] / total) * 100)}% ${name.toLowerCase()}`)
    .join(" · ");

  const button = trialButton
    ? `<button type="button" class="sent-90" data-sent-90>90 days · trial</button>`
    : "";
  const lock = trialButton
    ? `<div class="sent-lock" data-sent-lock hidden>
<p class="eyebrow">Trial</p>
<h3>The 90-day map is part of the 14-day trial.</h3>
<p>See every UTC day since September and the components behind each tile. The line chart and the 30-day map stay free.</p>
<p class="sent-lock-ways"><a class="btn" href="https://member.airrates.net/member/signup">Start 14-day trial</a> <a class="btn alt" href="https://member.airrates.net/member/membership">Compare plans</a> <a href="https://member.airrates.net/member/login">Log in</a></p>
</div>`
    : "";

  return `<section class="sent-map" data-sent-map>
<div class="sent-map-head"><div><h2>${days}-day sentiment map</h2><p>one tile = one UTC day's mean of the 30-minute readings</p></div>${button}</div>
<div class="sent-cal-wrap"><div class="sent-months">${months.join("")}</div><div class="sent-cal-main"><div class="sent-wd"><span>M</span><span></span><span>W</span><span></span><span>F</span><span></span><span>S</span></div><div class="sent-cal-grid">${cells.join("")}</div></div></div>
<div class="sent-legend"><span><i class="sent-sw sent-t-ef"></i>extreme fear 0–24</span><span><i class="sent-sw sent-t-f"></i>fear 25–44</span><span><i class="sent-sw sent-t-n"></i>neutral 45–54</span><span><i class="sent-sw sent-t-g"></i>greed 55–74</span><span><i class="sent-sw sent-t-eg"></i>extreme greed 75–100</span></div>
<div class="sent-mix"><div class="sent-mix-bar">${mixBar}</div><p>${days}-day mix · ${mixLine || "no readings"}</p></div>
${lock}
</section>`;
}

/** The 90-day fragment fetched with a member pass. No trial button: the reader either has access or gets a 402. */
export function sentimentMapFragment(daily: readonly SentimentDay[], now: number): string {
  return sentimentMapSection(daily, 90, now, false);
}

function componentRow(
  label: string,
  raw: number | null,
  component: number | null,
  rawFmt: (value: number) => string,
): string {
  if (raw === null || component === null) {
    return `<tr><td>${esc(label)}</td><td class="muted">${tr("No data in window")}</td><td class="muted">–</td></tr>`;
  }
  return `<tr><td>${esc(label)}</td><td>${esc(rawFmt(raw))}</td><td>${component.toFixed(0)}<span class="muted">/100</span></td></tr>`;
}

export function sentiment(data: {
  overview: Overview;
  history: readonly SentimentPoint[];
  daily?: readonly SentimentDay[];
  params: SentimentParams;
  now: number;
}): string {
  const { overview, history, daily = [], params, now } = data;
  const latest = history.length > 0 ? history[history.length - 1] : null;

  const links = SENTIMENT_WINDOW_KEYS.map((key) => {
    const href = `/sentiment${sentimentToQuery({ window: key })}`;
    return key === params.window
      ? `<a class="on" href="${esc(href)}" aria-current="page">${esc(key)}</a>`
      : `<a href="${esc(href)}">${esc(key)}</a>`;
  }).join("");

  const head = latest
    ? `<div class="hero-head"><div><p class="eyebrow has-help">${tr("Fear &amp; greed · updated {ago}", { ago: since(latest.computed_at, now) })}${helpButton("sentiment")}</p>
<div class="hero-asset sent-${sentimentTone(latest.score)}">${latest.score.toFixed(0)} <span class="sent-label">${sentimentLabel(latest.label)}</span></div></div></div>`
    : `<div class="hero-head"><div><p class="eyebrow has-help">${tr("Fear &amp; greed")}${helpButton("sentiment")}</p><div class="hero-asset">–</div></div></div>`;

  const table = latest
    ? `<table class="sent-table"><thead><tr><th>${trLabel("component")}</th><th>${trLabel("reading")}</th><th>${trLabel("percentile (30d, greed direction)")}</th></tr></thead><tbody>
${componentRow(tr("funding (OI-weighted APR)"), latest.funding_raw, latest.funding_component, formatApr)}
${componentRow(trLabel("open interest"), latest.oi_raw, latest.oi_component, (v) => `$${(v / 1e9).toFixed(2)}B`)}
${componentRow(tr("liquidation skew (24h)"), latest.liquidation_raw, latest.liquidation_component, (v) => tr("{pct} long-heavy", { pct: formatApr(v) }))}
${componentRow(tr("taker flow (24h)"), latest.taker_flow_raw, latest.taker_flow_component, (v) => tr("{pct} net buy", { pct: formatApr(v) }))}
</tbody></table>`
    : "";

  // How the score is built, behind the "?" beside the eyebrow: the figures stay on the page.
  const body = `<div class="hero">
${head}
${helpPanel("sentiment", `<p>${tr("Score is the mean of four components, each a percentile rank against this book's own trailing 30-day history — not a fixed scale, so the same raw number reads differently in a quiet stretch than a volatile one. <b>Funding</b> and <b>open interest</b> run high-is-greedy (crowded, levered longs paying to hold). <b>Liquidation skew</b> is inverted before averaging: a book where longs are being forced out is fear, however unusual that reading looks against its own history. <b>Taker flow</b> is net aggressive buying over aggressive selling, last 24h. Computed every 30 minutes by the collector (belyjelli/profitlock-worker, <code>collector rank-eval</code>'s sibling <code>market sentiment</code> job); coverage for liquidations and taker flow is not venue-complete, so this is a proxy, not a market-wide guarantee.")}</p>`)}
<nav class="tf" aria-label="${tr("Window")}">${links}</nav>
${sentimentChart(history, now)}
${sentimentMapSection(daily, 30, now, true)}
</div>
${table}`;

  return layout({
    title: tr("Crypto fear and greed index from funding and liquidations"),
    description: tr(
      "A funding-market fear and greed score: OI-weighted funding, open interest, liquidation skew and taker flow, each ranked against its own 30-day history.",
    ),
    path: "/sentiment",
    body,
    overview,
    now,
  });
}
