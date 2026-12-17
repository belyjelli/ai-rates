import type { MonthlyReturns } from "../app/data";
import type { LiquidationLevel, Outlook, OutlookTrendPoint, TheoryReading } from "../app/outlook";
import { esc, formatApr, formatPrice, formatUsd } from "./format";
import { helpButton, helpPanel } from "./help";
import { tr } from "./i18n";
import { timeTag } from "./localtime";

/** The Odds trend chart's few extra rules; theme variables only (themes.ts). */
export const ODDS_CSS = `.lq-odds-chart .fchart-plot{height:230px}
.lq-odds-level{stroke:var(--warn);stroke-width:1;stroke-dasharray:5 4;vector-effect:non-scaling-stroke}
.lq-monthly td{min-width:58px}.lq-monthly tr.on th.asset{color:var(--accent)}`;

/**
 * The "Odds" tab: how far an asset can plausibly get in 4 hours, 6 hours, a day and a week, and
 * which liquidation theories are reading what.
 *
 * WHAT THE NUMBERS ARE. Every percentage in the first table is arithmetic on the asset's measured
 * volatility: the chance a driftless walk touches a level inside the horizon. The row that would be
 * a direction call, "closes higher", reads 50% because no theory has passed its test
 * and the weights that would let one move it are all zero (app/outlook.ts). The page says that where
 * the reader looks, rather than leaving a round number to be taken for a forecast.
 *
 * THE LEVELS ARE WHERE FORCED CLOSES HAPPENED. Those positions are gone: the collector keeps no open
 * interest by price, so the resting map the magnet theory needs does not exist, and its row says so.
 */

const MINUS = "−";

/** "<0.1%", "3.4%", "27%", ">99%": small odds keep a decimal, large ones do not pretend to one. */
export function oddsText(probability: number | null): string {
  if (probability === null || !Number.isFinite(probability)) return "–";
  if (probability < 0.001) return "<0.1%";
  if (probability > 0.995) return ">99%";
  const percent = probability * 100;
  return percent < 10 ? `${percent.toFixed(1)}%` : `${Math.round(percent)}%`;
}

const percentText = (fraction: number, digits = 1) => `${(fraction * 100).toFixed(digits)}%`;

const signedPercent = (fraction: number, digits = 1) =>
  `${fraction < 0 ? MINUS : "+"}${(Math.abs(fraction) * 100).toFixed(digits)}%`;

function horizonName(id: string): string {
  switch (id) {
    case "4h":
      return tr("4 hours");
    case "6h":
      return tr("6 hours");
    case "1d":
      return tr("1 day");
    default:
      return tr("1 week");
  }
}

function levelLabel(level: LiquidationLevel): string {
  const where = `${level.side === "below" ? MINUS : "+"}${percentText(level.distance)}`;
  const price = `${level.open ? "≥ " : ""}${formatPrice(level.price)}`;
  return tr("{price} ({where}) · {usd} closed, {share} of the window", {
    price,
    where,
    usd: formatUsd(level.usd),
    share: percentText(level.share, 0),
  });
}

function readingName(id: TheoryReading["id"]): string {
  switch (id) {
    case "burst":
      return tr("Forced-close burst fades");
    case "crowding":
      return tr("Funding crowding fades");
    case "stretch":
      return tr("Stretch from the 50-hour average fades");
    case "absorption":
      return tr("Initiative vs absorption");
    case "sentiment":
      return tr("Fear and greed");
    default:
      return tr("Liquidation magnet");
  }
}

function readingText(reading: TheoryReading): string {
  const { id, value, detail } = reading;
  if (id === "magnet") {
    return tr(
      "Needs open positions by price level. The collector keeps closed ones only, so this cannot be read yet.",
    );
  }
  if (value === null) {
    return id === "burst"
      ? tr("Fewer than 5 forced closes in the last 4 hours: too thin to call a burst.")
      : tr("Not enough data.");
  }
  switch (id) {
    case "burst": {
      const longs = (value + 1) / 2;
      return tr("{longs} of the last 4 hours' forced closes were longs ({usd} in all)", {
        longs: percentText(longs, 0),
        usd: formatUsd(detail),
      });
    }
    case "crowding":
      return tr("{apr} a year funding, weighted by open interest", { apr: formatApr(value) });
    case "stretch":
      return value >= 0
        ? tr("{sigma} bar-sigmas above its 50-hour average", { sigma: value.toFixed(1) })
        : tr("{sigma} bar-sigmas below its 50-hour average", {
            sigma: Math.abs(value).toFixed(1),
          });
    case "absorption": {
      const flow =
        value >= 0
          ? tr("takers net buying {pct} of volume", { pct: percentText(value, 0) })
          : tr("takers net selling {pct} of volume", { pct: percentText(-value, 0) });
      return detail === null
        ? flow
        : tr("{flow}, price {change} over 4 hours", { flow, change: signedPercent(detail, 2) });
    }
    default:
      return tr("{score} out of 100", { score: Math.round(value) });
  }
}

function leanText(reading: TheoryReading): string {
  if (reading.score === null) return "–";
  if (Math.abs(reading.score) < 0.1) return tr("flat");
  return reading.score > 0 ? `↑ ${tr("up")}` : `↓ ${tr("down")}`;
}

function statusText(reading: TheoryReading): string {
  switch (reading.status) {
    case "unvalidated":
      return tr("No. Not yet tested, so it carries no weight.");
    case "context":
      return tr("No. Context only: its claim never leans.");
    default:
      return tr("No. Cannot be computed.");
  }
}

/**
 * The at-a-glance trend chart for the Odds tab: the last week's closes, their 50-hour EMA (the
 * stretch reading's reference), and the heaviest forced-close levels when they sit near the price
 * range. Inline SVG, same .fchart classes as the other charts, so no chart library ships.
 */
function trendChart(label: string, outlook: Outlook): string {
  const points: readonly OutlookTrendPoint[] = outlook.trend;
  if (points.length < 2) return "";
  const first = points[0] as OutlookTrendPoint;
  const last = points[points.length - 1] as OutlookTrendPoint;
  const mark = outlook.mark;
  const levels = [outlook.levels.above, outlook.levels.below].filter(
    (level): level is LiquidationLevel => level !== null,
  );
  // Only draw levels near the price range: an outer catch-all level far away would squash the
  // trend into a flat line. The full levels still sit in the odds table below.
  const visibleLevels = levels.filter(
    (level) => level.price > mark * 0.7 && level.price < mark * 1.3,
  );
  let lo = Math.min(
    ...points.map((p) => p.price),
    ...points.map((p) => p.ema),
    ...visibleLevels.map((level) => level.price),
  );
  let hi = Math.max(
    ...points.map((p) => p.price),
    ...points.map((p) => p.ema),
    ...visibleLevels.map((level) => level.price),
  );
  const pad = (hi - lo) * 0.06 || hi * 0.01 || 1;
  lo -= pad;
  hi += pad;
  const t0 = first.t;
  const t1 = last.t;
  const x = (t: number) => ((t - t0) / (t1 - t0 || 1)) * 1000;
  const y = (v: number) => 1000 - ((v - lo) / (hi - lo || 1)) * 1000;
  const path = (pick: (p: OutlookTrendPoint) => number) =>
    points
      .map((p, i) => `${i === 0 ? "M" : "L"}${x(p.t).toFixed(1)} ${y(pick(p)).toFixed(1)}`)
      .join("");
  const grid = [0, 0.25, 0.5, 0.75, 1]
    .map((f) => {
      const v = lo + (hi - lo) * f;
      return `<line class="fchart-grid" x1="0" x2="1000" y1="${y(v).toFixed(1)}" y2="${y(v).toFixed(1)}"></line>`;
    })
    .join("");
  const yLabels = [0, 0.5, 1]
    .map((f) => {
      const v = lo + (hi - lo) * f;
      return `<span class="fchart-y" style="top:${(y(v) / 10).toFixed(2)}%">${formatPrice(v)}</span>`;
    })
    .join("");
  const xLabels = [t0, t0 + (t1 - t0) / 2, t1]
    .map(
      (t) =>
        `<span class="fchart-x" style="left:${(x(t) / 10).toFixed(2)}%">${timeTag(t, "md")}</span>`,
    )
    .join("");
  const levelLines = visibleLevels
    .map(
      (level) =>
        `<line class="lq-odds-level" x1="0" x2="1000" y1="${y(level.price).toFixed(1)}" y2="${y(level.price).toFixed(1)}"></line>`,
    )
    .join("");
  const change = last.price / first.price - 1;
  const dash = `border-top:1px dashed var(--ink);height:0;background:none`;
  const warnDash = `border-top:1px dashed var(--warn);height:0;background:none`;
  const keys = [
    `<span class="fchart-key"><i style="background:var(--long)"></i>${tr("Price")}</span>`,
    `<span class="fchart-key"><i style="${dash}"></i>${tr("50h average")}</span>`,
    outlook.levels.above
      ? `<span class="fchart-key"><i style="${warnDash}"></i>${tr("Heaviest level above")}</span>`
      : "",
    outlook.levels.below
      ? `<span class="fchart-key"><i style="${warnDash}"></i>${tr("Heaviest level below")}</span>`
      : "",
  ].join("");
  return `<figure class="fchart lq-odds-chart">
<div class="fchart-head"><p class="fchart-title">${esc(label)} · ${tr("last 7 days")} · <b class="${change >= 0 ? "cvd-up" : "cvd-down"}">${signedPercent(change)}</b> · ${tr("50h average")} ${formatPrice(last.ema)}</p><div class="fchart-keys">${keys}</div></div>
<div class="fchart-plot"><svg viewBox="0 0 1000 1000" preserveAspectRatio="none" role="img" aria-label="${esc(tr("{asset} price and 50-hour average over the last 7 days", { asset: label }))}">${grid}${levelLines}<path class="fchart-line spread" d="${path((p) => p.ema)}"></path><path class="fchart-line long" d="${path((p) => p.price)}"></path></svg>${yLabels}${xLabels}</div>
<p class="notes">${tr("Price is the busiest polled market's closes over the week; the dashed average is the 50-hour EMA the stretch reading uses, and the orange lines are the heaviest forced-close levels from the table below.")}</p>
</figure>`;
}

/**
 * The monthly cross-asset heatmap for the Odds tab: rows are the top assets by open interest (plus
 * the page's asset), columns the last six calendar months, and each cell is that month's price
 * return on the asset's deepest market. Blue is a gain and red a loss, matching the site's
 * long/short colours; a blank cell means the collector has no hourly price for that month yet.
 */
function monthlyHeatmap(monthly: MonthlyReturns | null | undefined, asset: string | null): string {
  const heading = `<h3>${tr("Monthly cross-asset returns")}</h3>`;
  if (monthly === undefined) return "";
  if (monthly === null) {
    return `${heading}<p class="empty">${tr("The monthly cross-asset returns could not be read right now.")}</p>`;
  }
  if (monthly.months.length === 0 || monthly.assets.length === 0) {
    return `${heading}<p class="empty">${tr("No monthly price history is collected yet.")}</p>`;
  }
  const level = (abs: number) => {
    if (abs >= 0.5) return 6;
    if (abs >= 0.35) return 5;
    if (abs >= 0.2) return 4;
    if (abs >= 0.1) return 3;
    if (abs >= 0.05) return 2;
    if (abs >= 0.02) return 1;
    return 0;
  };
  const cell = (value: number | null) => {
    if (value === null || !Number.isFinite(value)) {
      return `<td class="none">–</td>`;
    }
    const lvl = level(Math.abs(value));
    const cls = lvl === 0 ? "hm-z" : value >= 0 ? `lq-l${lvl}` : `lq-s${lvl}`;
    const text = `${value >= 0 ? "+" : MINUS}${(Math.abs(value) * 100).toFixed(1)}%`;
    return `<td class="${cls}">${text}</td>`;
  };
  const head = monthly.months
    .map((month) => `<th class="num" scope="col">${esc(month)}</th>`)
    .join("");
  const rows = monthly.assets
    .map((row) => {
      const on = asset !== null && row.base.toUpperCase() === asset.toUpperCase();
      const name = on ? `<b>${esc(row.base)}</b>` : esc(row.base);
      return `<tr${on ? ' class="on"' : ""}><th class="asset" scope="row">${name}</th>${row.returns.map(cell).join("")}</tr>`;
    })
    .join("\n");
  return `${heading}
<p class="notes">${tr(
    "Monthly price change on each asset's deepest market over the last six months; the current month is month-to-date. Blue is a gain and red a loss.",
  )}</p>
<div class="heat-wrap lq-box"><table class="heat lq lq-monthly">
<thead><tr><th class="asset" scope="col">${tr("Asset")}</th>${head}</tr></thead>
<tbody>${rows}</tbody>
</table></div>`;
}

export function outlookPanel(data: {
  label: string;
  asset?: string | null;
  outlook: Outlook | null;
  monthly?: MonthlyReturns | null;
  window: string;
  picker: string;
}): string {
  const { label, asset = null, outlook, monthly, window, picker } = data;
  const shown = esc(label);
  if (outlook === null) {
    return `<div class="lq-controls">${picker}</div>
<p class="empty">${tr(
      "There is not yet enough price history for {asset} to size its moves, or no live market is publishing a mark. The odds need at least 12 hours of closes.",
      { asset: shown },
    )}</p>`;
  }

  const { horizons, levels, readings, volatility, minLevelDistance } = outlook;
  const heading = horizons
    .map((horizon) => `<th class="num" scope="col">${horizonName(horizon.id)}</th>`)
    .join("");
  const row = (name: string, cells: string[], className = "") =>
    `<tr${className ? ` class="${className}"` : ""}><th class="asset" scope="row">${name}</th>${cells
      .map((cell) => `<td class="num">${cell}</td>`)
      .join("")}</tr>`;
  const section = (name: string) =>
    `<tr class="lq-grp"><th class="asset" scope="colgroup" colspan="${horizons.length + 1}"><span class="lq-gt">${name}</span></th></tr>`;

  const rows: string[] = [];
  rows.push(
    row(
      tr("Typical move (1 sigma)"),
      horizons.map((horizon) => `±${percentText(horizon.sigma, horizon.sigma < 0.1 ? 1 : 0)}`),
    ),
  );
  rows.push(
    row(
      tr("Closes higher than now"),
      horizons.map((horizon) => oddsText(horizon.up)),
      "lq-mark",
    ),
  );

  if (levels.below || levels.above) {
    rows.push(section(tr("Reaches the heaviest forced-close level")));
    if (levels.above) {
      rows.push(
        row(
          `↑ ${levelLabel(levels.above)}`,
          horizons.map((horizon) => oddsText(horizon.touchAbove)),
        ),
      );
    }
    if (levels.below) {
      rows.push(
        row(
          `↓ ${levelLabel(levels.below)}`,
          horizons.map((horizon) => oddsText(horizon.touchBelow)),
        ),
      );
    }
  }
  if (!levels.above && !levels.below) {
    rows.push(section(tr("No forced-close level lies beyond the 4-hour typical move")));
  }
  if (levels.above && levels.below) {
    rows.push(section(tr("Whichever of those two it reaches first")));
    rows.push(
      row(
        tr("The upper one first"),
        horizons.map((horizon) => oddsText(horizon.first?.above ?? null)),
      ),
    );
    rows.push(
      row(
        tr("The lower one first"),
        horizons.map((horizon) => oddsText(horizon.first?.below ?? null)),
      ),
    );
    rows.push(
      row(
        tr("Neither"),
        horizons.map((horizon) => oddsText(horizon.first?.neither ?? null)),
      ),
    );
  }
  rows.push(section(tr("Reaches a move of")));
  const moves = horizons[0]?.moves ?? [];
  moves.forEach((move, index) => {
    rows.push(
      row(
        `±${move.pct}%`,
        horizons.map((horizon) => {
          const at = horizon.moves[index];
          return at
            ? `<span class="lq-mv">↑ ${oddsText(at.above)}</span><span class="lq-sep"> · </span><span class="lq-mv">↓ ${oddsText(at.below)}</span>`
            : "–";
        }),
      ),
    );
  });

  const table = `<div class="heat-wrap lq-box lq-read"><table class="heat lq lq-odds">
<thead><tr><th class="asset" scope="col">${tr("Within")}</th>${heading}</tr></thead>
<tbody>${rows.join("\n")}</tbody>
</table></div>`;

  const theories = readings
    .map(
      (reading) =>
        `<tr><th class="asset" scope="row">${readingName(reading.id)}</th><td>${readingText(
          reading,
        )}</td><td class="num">${leanText(reading)}</td><td>${statusText(reading)}</td></tr>`,
    )
    .join("\n");
  const theoryTable = `<div class="heat-wrap lq-box lq-read"><table class="heat lq lq-theories">
<thead><tr><th class="asset" scope="col">${tr("Theory")}</th><th scope="col">${tr("Reading now")}</th><th class="num" scope="col">${tr("Leans")}</th><th scope="col">${tr("Moves the odds?")}</th></tr></thead>
<tbody>${theories}</tbody>
</table></div>`;

  const hours = Math.round(volatility.spanHours);
  return `<div class="lq-controls">${picker}${helpButton("liq-odds")}</div>
${helpPanel(
  "liq-odds",
  `<p>${tr(
    "These are the odds that <b>{asset}</b> reaches a price within each horizon, worked out from how far it has actually been moving: about {hourly} an hour over the last {hours} hours. They are not a forecast of direction.",
    { asset: shown, hourly: percentText(volatility.perSqrtHour, 2), hours },
  )}</p><p>${tr(
    "The levels are where the most dollars were force-closed in the last {window}. Those positions are gone, so a heavy level is somewhere price has been, not fuel waiting for it. The collector does not keep open positions by price, so the resting map a liquidation magnet needs cannot be built yet.",
    { window: esc(window) },
  )} ${tr(
    "Levels closer than the 4-hour typical move ({pct}) are left out, because price is already standing in them.",
    { pct: percentText(minLevelDistance, 2) },
  )}</p><p>${tr(
    "Real prices have fatter tails than this model assumes, so the far levels are reached more often than shown. Volatility is measured over the recent past and held constant.",
  )}</p>`,
)}
<p class="notes">${tr(
    "Odds of reaching a level, from {asset}'s own volatility. They say how far it can go, not which way. The chance of closing higher stays at 50% until a theory below passes a test set in advance, after costs.",
    { asset: shown },
  )}</p>
${trendChart(label, outlook)}
${table}
${monthlyHeatmap(monthly, asset)}
<h3>${tr("What the liquidation theories read now")}</h3>
${theoryTable}
<p class="notes">${tr(
    "A reading that leans one way is a hypothesis, not a signal: none of these has been shown to beat the base rate. The first three are measured against a fade, the way their test was written down in advance, and a flat reading leans nowhere.",
  )}</p>`;
}
