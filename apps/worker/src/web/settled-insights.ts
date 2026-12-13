import type { Study, StudyRow } from "../app/settled-insights";
import { esc } from "./format";
import { currentLocale } from "./i18n";
import { layout } from "./layout";

const t = (en: string, zh: string) => (currentLocale() === "zh" ? zh : en);
const usd = (value: number, digits = 2) =>
  value.toLocaleString("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
const day = (epoch: number) => new Date(epoch * 1000).toISOString().slice(0, 10);
const sideName = (side: string) => (side === "long" ? t("long", "多头") : t("short", "空头"));
const feeNote = () =>
  t(
    "Historical settled funding less the stated fill fees. Basis moves and slippage are excluded.",
    "历史已结算资金费扣除所列成交手续费。未计入基差变动及滑点。",
  );
const period = (s: Study) => `${day(s.from_epoch)} – ${day(s.until_epoch - 1)} UTC`;
const link = (asset: string, side: string) =>
  `<a href="/insights?asset=${encodeURIComponent(asset)}&amp;side=${encodeURIComponent(side)}">${t("Compare my venue pair", "比较我的交易所组合")} →</a>`;

// The one published daily comparison from the December 3 HKLab pilot.
const archived = {
  asset: "BTC",
  long: "binance",
  short: "bybit",
  venue: "binance",
  side: "long",
  dates: "2026-11-03 – 2026-12-02 UTC",
  size: 10000,
  longFee: 5,
  shortFee: 5,
  fees: 20,
  high: -20.4017,
  other: -20.3741,
  highCount: 8,
  otherCount: 21,
  threshold: 46980249.50289,
};
export function settledCard(study?: Study | null, asset?: string | null) {
  const row = study?.rows[0];
  const hourly =
    study &&
    row &&
    row.high_median_net_usd !== null &&
    row.other_median_net_usd !== null &&
    row.threshold_usd !== null
      ? {
          asset: row.asset,
          long: row.long[0],
          short: row.short[0],
          venue: row.observed_on[0],
          side: row.liquidated_side,
          dates: period(study),
          size: study.size_usd_per_leg,
          longFee: study.fee_bps_per_fill[row.long[0]],
          shortFee: study.fee_bps_per_fill[row.short[0]],
          fees: row.fees_usd,
          high: row.high_median_net_usd,
          other: row.other_median_net_usd,
          highCount: row.high_hours,
          otherCount: row.other_hours,
          threshold: row.threshold_usd,
        }
      : null;
  const sample = hourly ?? archived;
  const {
    asset: pick,
    long,
    short,
    venue,
    side,
    size,
    high,
    other,
    highCount,
    otherCount,
  } = sample;
  const title = t("Funding after liquidation spikes", "强平高峰后的资金费");
  if (asset && asset !== pick)
    return `<section><h2>${title}</h2><p>${link(asset, "long")}</p></section>`;
  const unit = hourly ? t("hours", "小时") : t("days", "天");
  const when = hourly
    ? t("Following 24 hours", "随后 24 小时")
    : t("Following UTC day", "下一 UTC 日");
  const threshold = usd(sample.threshold);
  return `<section class="member-lock"><h2>${title}</h2>
<p>${hourly ? t("Hourly study", "小时研究") : t("Archived daily study", "历史日度研究")} · ${sample.dates}</p>
<p><b>${esc(pick)}</b> · ${t("Long", "做多")} ${esc(long)} / ${t("short", "做空")} ${esc(short)} · ${usd(size, 0)} ${t("per leg", "每条腿")}</p>
<p>${esc(venue)} · ${sideName(side)} · ${t("forced closes above", "强平金额超过")} ${threshold} / ${hourly ? t("hour", "小时") : t("day", "日")}</p>
<div class="sheet-wrap"><table class="sheet"><caption>${when} · ${t("median funding after fees", "扣费后资金费中位数")}</caption>
<thead><tr><th>${t("Observation group", "观察组")}</th><th>USD</th><th>${unit}</th></tr></thead><tbody>
<tr><td>${t("Above threshold", "超过阈值")}</td><td>${usd(high, 4)}</td><td>${highCount}</td></tr>
<tr><td>${t("Other observed periods", "其余已观察时段")}</td><td>${usd(other, 4)}</td><td>${otherCount}</td></tr></tbody></table></div>
<p class="notes">${t("Four fills", "四次成交")} · ${sample.longFee} / ${sample.shortFee} bps · ${usd(sample.fees)} ${t("total fees.", "总手续费。")} ${feeNote()}</p>
<p>${link(pick, side)}</p></section>`;
}

const SCRIPT = `(() => {
  const box = document.getElementById("study-result"), open = document.getElementById("study-open");
  const status = document.getElementById("study-status");
  let token, expires = 0;
  async function load() {
    if (open.disabled) return;
    open.disabled = true;
    box.inert = true;
    status.textContent = status.dataset.loading;
    try {
      if (!token || expires <= Date.now()) {
        const res = await fetch("https://member.airrates.net/api/live-pass", {method:"POST",credentials:"include",
          headers:{"content-type":"application/json"},body:JSON.stringify({scope:"member"})});
        if (!res.ok) { status.textContent = res.status === 401 ? status.dataset.login : status.dataset.busy; return; }
        const pass = await res.json();
        token = pass.pass;
        expires = Date.parse(pass.expires_at) - 5000;
      }
      const res = await fetch(location.pathname + location.search, {headers:{"X-Live-Pass": token},cache:"no-store"});
      if (!res.ok) {
        box.replaceChildren();
        token = null;
        status.textContent = res.status === 403 ? status.dataset.locked : status.dataset.busy;
        return;
      }
      box.innerHTML = await res.text();
      status.textContent = "";
      open.hidden = true;
    } catch { status.textContent = status.dataset.busy; }
    finally { open.disabled = false; box.inert = false; if (status.textContent) { box.replaceChildren(); open.hidden = false; } }
  }
  open.addEventListener("click",load);
  box.addEventListener("submit",event => {
    event.preventDefault();
    const params = new URLSearchParams(new FormData(event.target));
    history.replaceState(null,"",location.pathname + "?" + params);
    load();
  });
  if (document.cookie.split(";").some(c => c.trim() === "airrates_member=1")) load();
})();`;

export function insightsPage() {
  const title = t("Settled funding insights", "已结算资金费研究");
  return layout({
    title,
    path: "/insights",
    description: title,
    now: Date.now(),
    body: `<h1>${title}</h1>
<p>${t("Compare the funding a venue pair settled in the 8 and 24 hours after observed liquidations.", "比较交易所组合在强平发生后 8 小时及 24 小时内已结算的资金费。")}</p>
<div id="study-result"></div>
<p><button type="button" id="study-open">${t("Open my comparison", "打开我的对比表")}</button> · <a href="https://member.airrates.net/member">${t("Member sign-in", "会员登录")}</a></p>
<p id="study-status" role="status" data-loading="${t("Checking access…", "正在验证权限…")}" data-login="${t("Sign in to your member account, then open the comparison.", "请登录会员账户，然后打开对比表。")}" data-locked="${t("This account needs an active Insights, API or eligible capital-band grant.", "此账户需要有效的 Insights、API 或符合条件的资金档位权限。")}" data-busy="${t("Study unavailable. Try again shortly.", "研究暂不可用，请稍后重试。")}"></p>
<details><summary>${t("Access and fees", "权限与费用")}</summary><p><a href="https://member.airrates.net/member/membership">${t("Membership upgrades", "会员升级")}</a></p>
<p>${t("Insights includes the web comparison. API adds the same settled rows in JSON and CSV. Eligible paid capital bands include both.", "Insights 包含网页对比表。API 另提供同一批已结算数据的 JSON 与 CSV。符合条件的付费资金档位包含两项权限。")}</p><p>${feeNote()}</p></details>
<noscript>${t("Enable JavaScript to verify your member session.", "请启用 JavaScript 以验证会员会话。")}</noscript><script>${SCRIPT}</script>`,
  });
}

function numeric(params: URLSearchParams, key: string, fallback: number, min: number, max: number) {
  const text = params.get(key);
  const value = Number(text);
  return text?.trim() && Number.isFinite(value) && value >= min && value <= max ? value : fallback;
}
function options(choices: [string, string][], selected: string) {
  return choices
    .map(
      ([value, label]) =>
        `<option value="${esc(value)}"${value === selected ? " selected" : ""}>${esc(label)}</option>`,
    )
    .join("");
}
const pairKey = (r: StudyRow) => JSON.stringify([r.asset, ...r.long, ...r.short]);
export function comparison(s: Study, params: URLSearchParams) {
  const pair =
    s.rows.find((r) => pairKey(r) === params.get("pair")) ??
    s.rows.find((r) => r.asset === params.get("asset")) ??
    s.rows[0];
  if (!pair) return `<p>${t("No observations in this snapshot.", "本快照没有观察值。")}</p>`;
  const requestedAsset = params.get("asset");
  const missing =
    requestedAsset && requestedAsset !== pair.asset && !params.has("pair")
      ? `<p>${esc(requestedAsset)} · ${t("Outside this snapshot’s coverage. The available comparison is shown below.", "不在此快照覆盖范围内。下方为可用的组合。")}</p>`
      : "";
  const pairs = new Map(
    s.rows.map((r) => [
      pairKey(r),
      `${r.asset} · ${sideName("long")} ${r.long.join("/")} · ${sideName("short")} ${r.short.join("/")}`,
    ]),
  );
  const origin = params.get("origin") === "short" ? "short" : "long";
  const side = params.get("side") === "short" ? "short" : "long";
  const rows = s.rows.filter(
    (r) =>
      pairKey(r) === pairKey(pair) &&
      r.observed_on[0] === pair[origin][0] &&
      r.liquidated_side === side,
  );
  const size = numeric(params, "size", s.size_usd_per_leg, 0.01, 1e12);
  const longFee = numeric(params, "longFee", s.fee_bps_per_fill[pair.long[0]] ?? 0, 0, 10000);
  const shortFee = numeric(params, "shortFee", s.fee_bps_per_fill[pair.short[0]] ?? 0, 0, 10000);
  const closing = params.get("position") === "close";
  const fees = ((size * (longFee + shortFee)) / 10000) * (closing ? 1 : 2);
  const median = (r: StudyRow, v: number | null) =>
    v === null ? null : ((v + r.fees_usd) * size) / s.size_usd_per_leg - fees;
  const money = (n: number | null) => (n === null ? "—" : usd(n, 4));
  const heads = [
    t("Funding window", "资金费窗口"),
    t("Above threshold", "超过阈值"),
    t("Hours", "小时数"),
    t("Other hours", "其他时段"),
    t("Hours", "小时数"),
    t("Difference", "差额"),
  ];
  const lines = rows
    .map((r) => {
      const a = median(r, r.high_median_net_usd),
        b = median(r, r.other_median_net_usd);
      return `<tr><th scope="row">${r.forward_hours} h</th><td>${money(a)}</td><td>${r.high_hours}</td><td>${money(b)}</td><td>${r.other_hours}</td><td>${money(a === null || b === null ? null : a - b)}</td></tr>`;
    })
    .join("");
  const field = (label: string, key: string, value: number, min: number, max: number) =>
    `<label>${label} <input type="number" name="${key}" min="${min}" max="${max}" step="any" value="${value}" required></label>`;
  const first = rows[0];
  return `${missing}<h2>${esc(pair.asset)} · ${esc(pair.long[0])} / ${esc(pair.short[0])}</h2>
<p>${period(s)} · ${t("Median settled funding after fees", "扣费后已结算资金费中位数")} (USD)</p>
<div class="sheet-wrap"><table class="sheet"><thead><tr>${heads.map((h) => `<th>${h}</th>`).join("")}</tr></thead><tbody>${lines}</tbody></table></div>
<p>${esc(pair[origin][0])} · ${sideName(side)} · ${t("liquidation threshold", "强平阈值")} P${+(s.quantile * 100).toFixed(2)} = ${money(first?.threshold_usd ?? null)} · ${first?.observed_hours ?? 0} ${t("observed hours", "个已观察小时")}</p>
<form method="get"><p><label>${t("Long / short venue pair", "做多 / 做空交易所组合")} <select name="pair">${options([...pairs], pairKey(pair))}</select></label></p>
<p><label>${t("Liquidation venue", "强平交易所")} <select name="origin">${options(
    [
      ["long", t("Long leg", "多头腿")],
      ["short", t("Short leg", "空头腿")],
    ],
    origin,
  )}</select></label>
<label>${t("Forced side", "强平方向")} <select name="side">${options(
    [
      ["long", sideName("long")],
      ["short", sideName("short")],
    ],
    side,
  )}</select></label></p>
<p>${field(t("USD per leg", "每腿 USD"), "size", size, 0.01, 1e12)} ${field(t("Long fee (bps/fill)", "多头每笔费率 (bps)"), "longFee", longFee, 0, 10000)} ${field(t("Short fee (bps/fill)", "空头每笔费率 (bps)"), "shortFee", shortFee, 0, 10000)}</p>
<label>${t("Position", "持仓方式")} <select name="position">${options(
    [
      ["new", t("Open and close (4 fills)", "开仓并平仓（4 笔）")],
      ["close", t("Close existing (2 fills)", "已有持仓平仓（2 笔）")],
    ],
    closing ? "close" : "new",
  )}</select></label>
<button>${t("Update comparison", "更新对比")}</button></form>
<p>${t("Total modeled fees", "计入手续费总额")} ${usd(fees)} · ${feeNote()}</p>
<p class="notes">${t("The threshold uses the full study period. Forward windows can overlap. A dash means insufficient coverage.", "阈值按整个研究时段计算，后续窗口可能重叠。破折号表示覆盖不足。")}</p>
<details><summary>${t("Snapshot and API", "快照与 API")}</summary><p><code>${esc(s.snapshot)}</code></p>
<p>${t("API access uses your member API key in the Authorization bearer header.", "API 权限通过 Authorization Bearer 请求头使用会员 API 密钥。")} <code>/v1/insights</code> · <code>/v1/insights?format=csv</code></p></details>`;
}
