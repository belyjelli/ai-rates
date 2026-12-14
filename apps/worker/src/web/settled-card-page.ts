import type { Overview } from "../app/data";
import type { SettledCard } from "../app/settled-card";
import type { CardMiss } from "../app/settled-card-api";
import { esc, formatUsd } from "./format";
import { layout, SITE_ORIGIN } from "./layout";
import { englishOnly } from "./legal";

/** The human copy of a card. English only, like /access: it restates the API's own contract. */
export const CARD_PATH = "/card";

const DAYS = (n: number) => (n === 1 ? "1 day" : `${n} days`);
const pct = (n: number) => `${n.toFixed(2)}%`;
const bps = (n: number) => `${n} bps`;

const CSS = `
.sc{max-width:900px}
.sc h1{font-size:27px;margin:0 0 6px}
.sc .lede{color:var(--muted);margin:0 0 22px;max-width:700px}
.sc h2{font-size:18px;margin:30px 0 10px}
.sc table{border-collapse:collapse;width:100%;font-size:14px;margin:0 0 14px}
.sc th,.sc td{text-align:left;padding:8px 10px;border-bottom:1px solid var(--rule);vertical-align:top}
.sc th{color:var(--muted);font-weight:600;white-space:nowrap}
.sc td.num{font-variant-numeric:tabular-nums;white-space:nowrap}
.sc code{font:13px ui-monospace,SFMono-Regular,Menlo,monospace;background:var(--panel);border:1px solid var(--rule);border-radius:4px;padding:1px 5px;word-break:break-all}
.sc .verdict{border:1px solid var(--rule);border-left:3px solid var(--accent);padding:12px 14px;margin:0 0 18px;background:var(--panel)}
.sc .verdict p:last-child{margin:0}
.sc .pass{border-left-color:#1a7f4b}
.sc .fail{border-left-color:#b33a3a}
.sc .stale{border-left-color:#a8731a}
.sc .pass-t{color:#1a7f4b;font-weight:700}
.sc .fail-t{color:#b33a3a;font-weight:700}
.sc .unk-t{color:#a8731a;font-weight:700}
.sc .notes{color:var(--muted);font-size:13px}
`;

interface CardPageData {
  overview: Overview;
  asset: string;
  card: SettledCard | CardMiss | null;
  now: number;
}

function state(data: CardPageData): { tone: string; title: string; body: string } {
  const card = data.card;
  if (card === null) {
    return {
      tone: "stale",
      title: "The card could not be read",
      body: "The settled run is temporarily unavailable. Do not act on a card you could not fetch.",
    };
  }
  if ("error" in card) {
    if (card.error === "no_settled_card") {
      return card.reason === "no_run"
        ? {
            tone: "stale",
            title: "No card: no settled run yet",
            body: "The nightly settled run has not published. Until it does there is no card, and a carry trade has no evidence.",
          }
        : {
            tone: "fail",
            title: `No card for ${esc(data.asset)}`,
            body: `${esc(data.asset)} is not in the ${esc(card.run_day ?? "latest")} settled run. That is a verdict, not a missing page.`,
          };
    }
    return {
      tone: "fail",
      title: "No card with that ID",
      body: "The ID no longer matches a settled run we keep, or it never described one of our cards.",
    };
  }
  if (card.freshness === "stale") {
    return {
      tone: "stale",
      title: "Stale card",
      body: `The newest settled run is ${card.run_day}. Do not act on it: the nightly run is late.`,
    };
  }
  if (card.kill.verdict === "fail") {
    return {
      tone: "fail",
      title: "Fail: do not trade this pair",
      body: "At least one kill condition failed or could not be measured. This card is the evidence for abstaining, not for entering.",
    };
  }
  return {
    tone: "pass",
    title: "Pass: the settled print clears every check",
    body: "This is what the pair actually settled, after retail taker fees on four fills. It is a record of the past, not a forecast.",
  };
}

export function settledCardPage(data: CardPageData): string {
  const card = data.card;
  const shown = card && !("error" in card) ? card : null;
  const banner = state(data);
  const title = shown
    ? `Settled card · ${shown.pair.asset} · ${shown.run_day}`
    : `Settled card · ${data.asset}`;

  const print = shown
    ? `<div class="wrap"><table><caption>Fee-inclusive settled print · ${DAYS(shown.settled_window.days)} · ${formatUsd(shown.settled_window.size_usd_per_leg)} per leg</caption>
<thead><tr><th>Figure</th><th>USD</th></tr></thead><tbody>
<tr><td>Funding settled (gross)</td><td class="num">${formatUsd(shown.print.funding_gross_usd)}</td></tr>
<tr><td>Fees, four fills at ${bps(shown.print.fee_model.long_taker_bps)} / ${bps(shown.print.fee_model.short_taker_bps)}</td><td class="num">−${formatUsd(shown.print.fees_usd)}</td></tr>
<tr><td><b>Net after fees</b></td><td class="num"><b>${formatUsd(shown.print.funding_net_usd)}</b></td></tr>
<tr><td>Annualised, gross / net</td><td class="num">${pct(shown.print.apr_gross_percent)} / ${pct(shown.print.apr_net_percent)}</td></tr>
</tbody></table></div>
<p class="notes">${esc(shown.print.fee_model.wording)}</p>`
    : "";

  const daysPositive =
    shown && shown.evidence.days_won !== null && shown.evidence.days_with_settlement !== null
      ? `${shown.evidence.days_won} of ${shown.evidence.days_with_settlement} settlement days (${(shown.evidence.win_rate_days * 100).toFixed(1)}%)`
      : shown
        ? `${(shown.evidence.win_rate_days * 100).toFixed(1)}% of settlement days`
        : "";

  const evidence = shown
    ? `<h2>What stands behind it</h2>
<div class="wrap"><table><tbody>
<tr><th>Liquidated side</th><td>${esc(shown.pair.long.venue)} long / ${esc(shown.pair.short.venue)} short</td></tr>
<tr><th>Days positive</th><td class="num">${daysPositive}</td></tr>
<tr><th>Pair stability</th><td class="num">${shown.evidence.pair_stability === null ? "not scored" : shown.evidence.pair_stability.toFixed(3)}</td></tr>
<tr><th>Worst leg's |APR|</th><td class="num">${shown.evidence.worst_leg_abs_apr === null ? "not measured" : pct(shown.evidence.worst_leg_abs_apr)}</td></tr>
<tr><th>Open interest, long / short</th><td class="num">${
        shown.evidence.legs_oi_usd.long === null || shown.evidence.legs_oi_usd.short === null
          ? `thinner leg ${shown.evidence.thinner_leg_oi_usd === null ? "not reported" : formatUsd(shown.evidence.thinner_leg_oi_usd)}`
          : `${formatUsd(shown.evidence.legs_oi_usd.long)} / ${formatUsd(shown.evidence.legs_oi_usd.short)}`
      }</td></tr>
<tr><th>Missed settlements</th><td class="num">${shown.evidence.missed_settlements}</td></tr>
${
  shown.evidence.risk.available
    ? `<tr><th>Worst funding drawdown</th><td class="num">${shown.evidence.risk.max_drawdown_usd === null ? "not measured" : formatUsd(shown.evidence.risk.max_drawdown_usd)}</td></tr>
<tr><th>Round trip repaid in</th><td class="num">${shown.evidence.risk.payback_days === null ? "not repaid in the window" : DAYS(shown.evidence.risk.payback_days)}</td></tr>`
    : ""
}
<tr><th>Deployable at ${(shown.capacity.participation * 100).toFixed(0)}% of that depth</th><td class="num">${formatUsd(shown.capacity.deployable_usd)}</td></tr>
</tbody></table></div>
<p class="notes">${esc(shown.evidence.win_rate_definition)}</p>`
    : "";

  const checks = shown
    ? `<h2>The kill conditions</h2>
<div class="wrap"><table><thead><tr><th>Check</th><th>Must be</th><th>Observed</th><th>Status</th></tr></thead><tbody>
${shown.kill.checks
  .map(
    (check) =>
      `<tr><td>${esc(check.id.replaceAll("_", " "))}</td><td class="num">${esc(check.threshold)}</td><td class="num">${check.actual === null ? "—" : esc(String(check.actual))}</td><td class="${check.status === "pass" ? "pass-t" : check.status === "fail" ? "fail-t" : "unk-t"}">${check.status}</td></tr>`,
  )
  .join("")}
</tbody></table></div>
<p class="notes">${esc(shown.kill.rule)}</p>`
    : "";

  const liquidation = shown?.liquidation_context
    ? `<h2>Liquidation context</h2>
<p>Coverage: <b>${esc(shown.liquidation_context.coverage)}</b> · ${esc(shown.liquidation_context.window)}${
        shown.liquidation_context.cells.length === 0
          ? ""
          : ` · ${shown.liquidation_context.cells
              .map(
                (cell) =>
                  `${esc(cell.leg)} ${esc(cell.venue)} ${formatUsd(cell.notional_usd)} (${formatUsd(cell.longs_usd)} longs / ${formatUsd(cell.shorts_usd)} shorts)`,
              )
              .join(" · ")}`
      }</p>
<p class="notes">${esc(shown.liquidation_context.note)}</p>`
    : `<h2>Liquidation context</h2><p class="notes">No liquidation read was available for this card, so it names no coverage rather than claiming none.</p>`;

  const identity = shown
    ? `<h2>The card</h2>
<p>Card ID <code>${esc(shown.card_id)}</code> · run ${esc(shown.run_day)}</p>
<p class="notes">${esc(shown.falsifier)}</p>
<p><a href="${esc(shown.links.verify)}">Verify this ID</a> · <a href="/pair/${encodeURIComponent(shown.pair.asset)}?long=${encodeURIComponent(shown.pair.long.venue)}&amp;short=${encodeURIComponent(shown.pair.short.venue)}">Replay the pair</a> · <a href="/access#card">How cards are graded</a></p>`
    : "";

  return layout({
    title,
    description: shown
      ? `The fee-inclusive settled funding ${shown.pair.asset} paid on ${shown.pair.long.venue} long and ${shown.pair.short.venue} short, and the kill conditions it passed.`
      : `The settled card for ${data.asset}.`,
    path: `${CARD_PATH}/${data.asset}`,
    overview: data.overview,
    now: data.now,
    body: `<style>${CSS}</style>
${englishOnly(`<div class="sc">
<h1>${shown ? `Settled card · ${esc(shown.pair.asset)}` : `Settled card · ${esc(data.asset)}`}</h1>
<p class="lede">What one venue pair actually settled, inclusive of retail taker fees, and the conditions it had to clear. The machine-readable copy is <code>${SITE_ORIGIN}/v1/settled-card?asset=${encodeURIComponent(data.asset)}</code>.</p>
<div class="verdict ${banner.tone}"><p><b>${banner.title}</b></p><p>${banner.body}</p></div>
${print}
${evidence}
${checks}
${liquidation}
${identity}
</div>`)}`,
  });
}
