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

const INSIGHTS_CSS = `
.si{max-width:1180px;margin:0 auto;color:var(--ink)}
.si *{box-sizing:border-box}
.si a{border-bottom-color:var(--rule)}
.si a:hover{color:var(--accent);border-bottom-color:var(--accent)}
.si-hero{position:relative;overflow:hidden;border:1px solid var(--rule);background:linear-gradient(135deg,rgba(var(--accent-rgb),.07),transparent 44%),var(--panel);padding:32px 34px 28px;margin:4px 0 18px}
.si-hero::before{content:"";position:absolute;inset:0;pointer-events:none;background-image:linear-gradient(rgba(var(--ink-rgb),.035) 1px,transparent 1px),linear-gradient(90deg,rgba(var(--ink-rgb),.035) 1px,transparent 1px);background-size:36px 36px;mask-image:linear-gradient(120deg,#000,transparent 68%)}
.si-hero>*{position:relative}
.si-kicker{display:flex;align-items:center;gap:8px;color:var(--accent);font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:.16em}
.si-kicker i{display:inline-block;width:6px;height:6px;background:var(--accent);box-shadow:0 0 10px rgba(var(--accent-rgb),.8)}
.si-title{font:700 clamp(30px,5vw,54px)/1.02 var(--mono);letter-spacing:-.045em;text-transform:none;margin:18px 0 14px;max-width:15ch}
.si-lede{font-size:14px;line-height:1.6;color:var(--muted);max-width:70ch;margin:0 0 26px}
.si-meta{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:0;border-top:1px solid var(--rule);padding-top:18px}
.si-meta-item{padding-right:22px;border-right:1px solid var(--rule);margin-right:22px}
.si-meta-item:last-child{border-right:0;margin-right:0;padding-right:0}
.si-meta-k{display:block;color:var(--dim);font-size:10px;text-transform:uppercase;letter-spacing:.12em;margin-bottom:5px}
.si-meta-v{display:block;font-size:15px;font-weight:700;letter-spacing:-.01em}
.si-meta-note{display:block;color:var(--muted);font-size:11px;line-height:1.4;margin-top:3px}
.si-panel{border:1px solid var(--rule);background:var(--panel);padding:26px 28px;margin:0 0 18px}
.si-panel.si-loaded{border:0;background:transparent;padding:0}
.si-panel.si-loaded .si-panel-head{display:none}
.si-panel-head{display:flex;align-items:flex-start;justify-content:space-between;gap:24px;flex-wrap:wrap;margin-bottom:20px}
#study-result.si-busy{opacity:.45;pointer-events:none}
.si-eyebrow{color:var(--accent);font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:.14em;margin:0 0 7px}
.si-panel h2,.si-report h2{font:700 22px/1.15 var(--mono);letter-spacing:-.025em;text-transform:none;margin:0 0 8px}
.si-copy{color:var(--muted);max-width:64ch;line-height:1.55;font-size:12px}
.si-access{display:flex;align-items:center;gap:14px;flex-wrap:wrap;padding-top:20px;border-top:1px solid var(--rule);margin-top:6px}
.si-access.si-access-done{display:none}
.si-btn{display:inline-flex;align-items:center;justify-content:center;gap:8px;font:700 11px/1 var(--mono);text-transform:uppercase;letter-spacing:.08em;color:var(--bg);background:var(--accent);border:1px solid var(--accent);padding:11px 18px;cursor:pointer;transition:background .15s,color .15s,border-color .15s}
.si-btn:hover{background:var(--ink);border-color:var(--ink);color:var(--bg)}
.si-btn:disabled{opacity:.5;cursor:progress}
.si-btn[hidden]{display:none}
.si-link{font-size:11px;color:var(--muted);text-transform:uppercase;letter-spacing:.08em;border-bottom:0}
.si-status{flex:1 1 100%;min-height:1.4em;color:var(--warn);font-size:11px;line-height:1.5}
.si-status:empty{display:none}
.si-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px;margin-bottom:18px}
.si-card{border:1px solid var(--rule);background:var(--band);padding:18px 18px 16px}
.si-num{font-size:10px;color:var(--dim);letter-spacing:.12em;margin-bottom:12px}
.si-card h3{font:700 12px/1.25 var(--mono);text-transform:uppercase;letter-spacing:.05em;margin:0 0 7px}
.si-card p{color:var(--muted);line-height:1.55;font-size:11px;margin:0}
.si-details{border-top:1px solid var(--rule);padding:16px 0 0;color:var(--muted)}
.si-details summary{cursor:pointer;font-size:11px;text-transform:uppercase;letter-spacing:.09em;color:var(--ink);font-weight:700}
.si-details[open] summary{margin-bottom:10px;color:var(--accent)}
.si-details p{max-width:76ch;line-height:1.65;margin:0 0 8px}
.si-details a{color:var(--ink)}
.si-report{border:1px solid var(--rule);background:var(--panel);padding:26px 28px 22px;margin:0 0 16px}
.si-report-head{display:flex;align-items:flex-start;justify-content:space-between;gap:20px;flex-wrap:wrap;padding-bottom:20px;border-bottom:1px solid var(--rule)}
.si-report-title{font:700 clamp(24px,4vw,38px)/1.05 var(--mono);letter-spacing:-.035em;margin:0 0 10px}
.si-legs{display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-top:2px}
.si-leg{display:inline-flex;align-items:center;gap:7px;border:1px solid var(--rule);background:var(--bg);padding:6px 9px;font-size:10px;text-transform:uppercase;letter-spacing:.06em}
.si-leg b{font-weight:700}
.si-leg--long{border-color:rgba(var(--long-rgb),.45);color:var(--long)}
.si-leg--short{border-color:rgba(var(--short-rgb),.45);color:var(--short)}
.si-leg em{font-style:normal;color:var(--dim);font-size:9px}
.si-period{color:var(--muted);font-size:11px;margin:8px 0 0}
.si-report-badge{align-self:flex-start;border:1px solid var(--rule);padding:7px 10px;color:var(--muted);font-size:10px;text-transform:uppercase;letter-spacing:.1em;white-space:nowrap}
.si-kpis{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px;padding:18px 0 20px}
.si-kpi{border:1px solid var(--rule);background:var(--band);padding:14px 16px;min-width:0}
.si-kpi .k{display:block;color:var(--dim);font-size:10px;text-transform:uppercase;letter-spacing:.1em;margin-bottom:8px}
.si-kpi .v{display:block;font:700 clamp(20px,2.6vw,28px)/1 var(--mono);letter-spacing:-.035em}
.si-kpi .s{display:block;color:var(--muted);font-size:10px;margin-top:7px}
.si-kpi--accent{border-color:rgba(var(--accent-rgb),.45);background:rgba(var(--accent-rgb),.055)}
.si-kpi--long .v{color:var(--long)}
.si-kpi--short .v{color:var(--short)}
.si-kpi--accent .v{color:var(--accent)}
.si-table-card{border:1px solid var(--rule);background:var(--bg);margin:0 0 14px}
.si-card-head{display:flex;align-items:flex-start;justify-content:space-between;gap:16px;flex-wrap:wrap;padding:14px 16px;border-bottom:1px solid var(--rule)}
.si-card-head h3{font:700 14px/1.2 var(--mono);letter-spacing:-.01em;margin:0}
.si-chip{font-size:10px;color:var(--dim);text-transform:uppercase;letter-spacing:.08em;border:1px solid var(--rule);padding:5px 8px;white-space:nowrap}
.si-table-wrap{overflow-x:auto}
.si-table{border-collapse:collapse;width:100%;min-width:720px}
.si-table th,.si-table td{padding:10px 14px;border-bottom:1px solid var(--rule);text-align:right;white-space:nowrap}
.si-table th:first-child,.si-table td:first-child{text-align:left}
.si-table thead th{color:var(--dim);font-weight:400;font-size:10px;text-transform:uppercase;letter-spacing:.08em;background:var(--panel)}
.si-table tbody th{font-weight:700;color:var(--ink)}
.si-table tbody tr:hover{background:var(--band)}
.si-table tbody tr:last-child th,.si-table tbody tr:last-child td{border-bottom:0}
.si-table .pos{color:var(--accent)}
.si-table .neg{color:var(--short)}
.si-table .diff{font-weight:700}
.si-context{margin:0 0 16px;color:var(--muted);font-size:11px;line-height:1.5}
.si-context b{color:var(--ink)}
.si-form{border:1px solid var(--rule);background:var(--panel);padding:18px 18px 16px;margin:0 0 14px}
.si-form-head{display:flex;align-items:baseline;justify-content:space-between;gap:12px;flex-wrap:wrap;margin-bottom:14px}
.si-form-head h3{font:700 13px/1.2 var(--mono);margin:0;letter-spacing:-.01em}
.si-form-head span{color:var(--dim);font-size:10px;text-transform:uppercase;letter-spacing:.08em}
.si-form-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px;align-items:end}
.si-field{display:grid;gap:5px;min-width:0}
.si-field--wide{grid-column:span 2}
.si-field span{color:var(--dim);font-size:10px;text-transform:uppercase;letter-spacing:.08em}
.si-field select,.si-field input[type=number]{font:12px var(--mono);color:var(--ink);background:var(--bg);border:1px solid var(--rule);padding:9px 10px;width:100%;min-width:0;outline:none}
.si-field select:focus,.si-field input[type=number]:focus{border-color:var(--accent)}
.si-form-foot{display:flex;align-items:center;justify-content:space-between;gap:14px;flex-wrap:wrap;margin-top:14px;padding-top:14px;border-top:1px solid var(--rule)}
.si-form-actions{display:flex;align-items:center;gap:12px;flex-wrap:wrap}
.si-fee-line{color:var(--muted);font-size:11px;line-height:1.5;max-width:68ch}
.si-fee-line b{color:var(--ink)}
.si-notes{color:var(--muted);font-size:10px;line-height:1.6;margin:0 0 16px;max-width:82ch}
.si-snapshot{border:1px solid var(--rule);background:var(--band);padding:16px 18px;display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:18px}
.si-snapshot h3{font:700 11px/1.2 var(--mono);text-transform:uppercase;letter-spacing:.08em;margin:0 0 8px;color:var(--muted)}
.si-hash{display:block;font:11px/1.5 var(--mono);color:var(--accent);background:var(--bg);border:1px solid var(--rule);padding:9px 10px;word-break:break-all}
.si-code{display:block;margin:8px 0 0;padding:9px 10px;background:var(--bg);border:1px solid var(--rule);color:var(--muted);font:10px/1.6 var(--mono);white-space:pre-wrap;word-break:break-word}
.si-code code{color:var(--ink)}
.si-snapshot p{color:var(--muted);font-size:10px;line-height:1.6;margin:0 0 6px}
.si-callout{border:1px solid var(--rule);border-left:3px solid var(--warn);background:var(--panel);padding:12px 14px;color:var(--muted);margin:0 0 14px;line-height:1.5;font-size:12px}
.si-empty{border:1px solid var(--rule);background:var(--panel);padding:20px;color:var(--muted)}
@media (max-width:900px){
.si-hero{padding:24px 20px 22px}
.si-panel,.si-report{padding:20px 18px}
.si-meta{grid-template-columns:1fr;gap:14px}
.si-meta-item{border-right:0;margin-right:0;padding-right:0;padding-bottom:14px;border-bottom:1px solid var(--rule)}
.si-meta-item:last-child{padding-bottom:0;border-bottom:0}
.si-grid,.si-kpis{grid-template-columns:1fr}
.si-form-grid{grid-template-columns:repeat(2,minmax(0,1fr))}
.si-field--wide{grid-column:span 2}
.si-snapshot{grid-template-columns:1fr}
}
@media (max-width:520px){
.si-title{font-size:32px}
.si-form-grid{grid-template-columns:1fr}
.si-field--wide{grid-column:auto}
.si-btn{width:100%}
.si-access{flex-direction:column;align-items:stretch}
.si-link{text-align:center}
}
`;

const SCRIPT = `(() => {
  const box = document.getElementById("study-result"), open = document.getElementById("study-open");
  const status = document.getElementById("study-status");
  const access = open ? open.closest(".si-access") : null;
  const panel = box ? box.closest(".si-panel") : null;
  let token, expires = 0;
  async function load() {
    if (!open || open.disabled) return;
    open.disabled = true;
    box.inert = true;
    box.classList.add("si-busy");
    if (access) access.classList.remove("si-access-done");
    if (panel) panel.classList.remove("si-loaded");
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
      if (access) access.classList.add("si-access-done");
      if (panel) panel.classList.add("si-loaded");
    } catch { status.textContent = status.dataset.busy; }
    finally { open.disabled = false; box.inert = false; box.classList.remove("si-busy"); if (status.textContent) { box.replaceChildren(); open.hidden = false; if (access) access.classList.remove("si-access-done"); if (panel) panel.classList.remove("si-loaded"); } }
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
    body: `<style>${INSIGHTS_CSS}</style><div class="si">
<section class="si-hero">
<p class="si-kicker"><i></i>${t("Research · settled funding", "研究 · 已结算资金费")}</p>
<h1 class="si-title">${title}</h1>
<p class="si-lede">${t("Compare the funding a venue pair settled in the 8 and 24 hours after observed liquidations.", "比较交易所组合在强平发生后 8 小时及 24 小时内已结算的资金费。")}</p>
<div class="si-meta">
<div class="si-meta-item"><span class="si-meta-k">${t("Observation", "观察")}</span><strong class="si-meta-v">${t("Hourly liquidations", "每小时强平")}</strong><span class="si-meta-note">${t("Venue-pair study over up to 30 closed UTC days", "最多 30 个已收盘 UTC 日内的交易所组合研究")}</span></div>
<div class="si-meta-item"><span class="si-meta-k">${t("Forward windows", "远期窗口")}</span><strong class="si-meta-v">8h / 24h</strong><span class="si-meta-note">${t("Median settled funding, net of modeled fills", "扣除模拟成交手续费后的已结算资金费中位数")}</span></div>
<div class="si-meta-item"><span class="si-meta-k">${t("Fee model", "手续费模型")}</span><strong class="si-meta-v">${t("Four fills", "四次成交")}</strong><span class="si-meta-note">${t("Historical settled funding only · excludes basis and slippage", "仅计历史已结算资金费 · 不含基差与滑点")}</span></div>
</div>
</section>
<section class="si-panel">
<div class="si-panel-head">
<div>
<p class="si-eyebrow">${t("Member study", "会员研究")}</p>
<h2>${t("Read the published comparison", "查看已发布对比研究")}</h2>
<p class="si-copy">${t("Sign in to open the latest published snapshot and adjust the venue pair, observation leg, notional, and fee assumptions.", "登录后打开最新已发布快照，并可调整交易所组合、观察腿、名义本金与手续费假设。")}</p>
</div>
</div>
<div id="study-result"></div>
<div class="si-access">
<button type="button" id="study-open" class="si-btn">${t("Open my comparison", "打开我的对比表")}</button>
<a class="si-link" href="https://member.airrates.net/member">${t("Member sign-in", "会员登录")}</a>
<p id="study-status" class="si-status" role="status" data-loading="${t("Checking access…", "正在验证权限…")}" data-login="${t("Sign in to your member account, then open the comparison.", "请登录会员账户，然后打开对比表。")}" data-locked="${t("This account needs an active Insights, API or eligible capital-band grant.", "此账户需要有效的 Insights、API 或符合条件的资金档位权限。")}" data-busy="${t("Study unavailable. Try again shortly.", "研究暂不可用，请稍后重试。")}"></p>
</div>
</section>
<section class="si-grid">
<article class="si-card"><div class="si-num">01</div><h3>${t("Liquidation regime", "强平环境")}</h3><p>${t("Observed liquidation notional above the study percentile defines the high-activity hours.", "观察到的强平名义金额超过研究分位数的小时定义为高活跃时段。")}</p></article>
<article class="si-card"><div class="si-num">02</div><h3>${t("Forward settled funding", "远期已结算资金费")}</h3><p>${t("Each observation compares the following 8 and 24 hours of settled funding across both legs.", "每个观察比较两条腿随后 8 小时及 24 小时的已结算资金费。")}</p></article>
<article class="si-card"><div class="si-num">03</div><h3>${t("Fee-adjusted medians", "扣费后中位数")}</h3><p>${t("Results are shown after modeled round-trip fills, with clear separation from raw basis.", "结果按模拟往返成交手续费调整，并与原始基差清晰区分。")}</p></article>
</section>
<details class="si-details"><summary>${t("Access and fees", "权限与费用")}</summary>
<p><a href="https://member.airrates.net/member/membership">${t("Membership upgrades", "会员升级")}</a></p>
<p>${t("Insights includes the web comparison. API adds the same settled rows in JSON and CSV. Eligible paid capital bands include both.", "Insights 包含网页对比表。API 另提供同一批已结算数据的 JSON 与 CSV。符合条件的付费资金档位包含两项权限。")}</p><p>${feeNote()}</p>
</details>
<noscript>${t("Enable JavaScript to verify your member session.", "请启用 JavaScript 以验证会员会话。")}</noscript><script>${SCRIPT}</script>
</div>`,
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
  if (!pair) {
    return `<style>${INSIGHTS_CSS}</style><div class="si"><p class="si-empty">${t("No observations in this snapshot.", "本快照没有观察值。")}</p></div>`;
  }
  const requestedAsset = params.get("asset");
  const missing =
    requestedAsset && requestedAsset !== pair.asset && !params.has("pair")
      ? `<div class="si-callout"><b>${esc(requestedAsset)}</b> · ${t("Outside this snapshot’s coverage. The available comparison is shown below.", "不在此快照覆盖范围内。下方为可用的组合。")}</div>`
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
  const tone = (n: number | null) => (n === null ? "" : n > 0 ? "pos" : n < 0 ? "neg" : "");
  const first = rows[0];
  const primary = rows.find((r) => r.forward_hours === 24) ?? rows[0];
  const primaryHigh = primary ? median(primary, primary.high_median_net_usd) : null;
  const primaryOther = primary ? median(primary, primary.other_median_net_usd) : null;
  const primaryDiff =
    primaryHigh === null || primaryOther === null ? null : primaryHigh - primaryOther;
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
      const diff = a === null || b === null ? null : a - b;
      return `<tr><th scope="row">${r.forward_hours} h</th><td class="${tone(a)}">${money(a)}</td><td>${r.high_hours}</td><td class="${tone(b)}">${money(b)}</td><td>${r.other_hours}</td><td class="diff ${tone(diff)}">${money(diff)}</td></tr>`;
    })
    .join("");
  const field = (label: string, key: string, value: number, min: number, max: number, wide = false) =>
    `<label class="si-field${wide ? " si-field--wide" : ""}"><span>${label}</span><input type="number" name="${key}" min="${min}" max="${max}" step="any" value="${value}" required></label>`;
  const pairOptions = options([...pairs], pairKey(pair));
  const originOptions = options(
    [
      ["long", t("Long leg", "多头腿")],
      ["short", t("Short leg", "空头腿")],
    ],
    origin,
  );
  const sideOptions = options(
    [
      ["long", sideName("long")],
      ["short", sideName("short")],
    ],
    side,
  );
  const positionOptions = options(
    [
      ["new", t("Open and close (4 fills)", "开仓并平仓（4 笔）")],
      ["close", t("Close existing (2 fills)", "已有持仓平仓（2 笔）")],
    ],
    closing ? "close" : "new",
  );
  const kpi = (label: string, value: string, sub: string, extra = "") =>
    `<div class="si-kpi${extra ? ` ${extra}` : ""}"><span class="k">${label}</span><strong class="v">${value}</strong><span class="s">${sub}</span></div>`;
  const quantile = +(s.quantile * 100).toFixed(2);
  return `<style>${INSIGHTS_CSS}</style><div class="si">${missing}
<section class="si-report">
<div class="si-report-head">
<div>
<p class="si-eyebrow">${t("Published study result", "已发布研究结果")}</p>
<h2 class="si-report-title">${esc(pair.asset)} · ${esc(pair.long[0])} / ${esc(pair.short[0])}</h2>
<div class="si-legs">
<span class="si-leg si-leg--long">${t("Long", "做多")} <b>${esc(pair.long[0])}</b><em>${esc(pair.long[1])}</em></span>
<span class="si-leg si-leg--short">${t("Short", "做空")} <b>${esc(pair.short[0])}</b><em>${esc(pair.short[1])}</em></span>
</div>
<p class="si-period">${period(s)} · ${t("Snapshot", "快照")} ${esc(s.snapshot.slice(0, 12))}…</p>
</div>
<span class="si-report-badge">${t("Hourly study", "小时研究")} · ${s.observation}</span>
</div>
<div class="si-kpis">
${kpi(t("Above threshold", "超过阈值"), money(primaryHigh), `${primary?.high_hours ?? 0} ${t("observed hours", "个已观察小时")} · ${primary?.forward_hours ?? 24}h`, tone(primaryHigh) === "pos" ? "si-kpi--long" : tone(primaryHigh) === "neg" ? "si-kpi--short" : "")}
${kpi(t("Other observed periods", "其余已观察时段"), money(primaryOther), `${primary?.other_hours ?? 0} ${t("observed hours", "个已观察小时")} · ${primary?.forward_hours ?? 24}h`, "")}
${kpi(t("Median spread", "中位数差额"), money(primaryDiff), t("Above threshold minus other hours", "超过阈值减其余时段"), "si-kpi--accent")}
</div>
<div class="si-table-card">
<div class="si-card-head">
<div><p class="si-eyebrow">${t("Scenario results", "情景结果")}</p><h3>${t("Median settled funding after fees", "扣费后已结算资金费中位数")}</h3></div>
<span class="si-chip">${t("USD", "美元")} · ${t("per leg", "每条腿")}</span>
</div>
<div class="si-table-wrap"><table class="si-table">
<thead><tr>${heads.map((h) => `<th scope="col">${h}</th>`).join("")}</tr></thead>
<tbody>${lines}</tbody>
</table></div>
</div>
<p class="si-context"><b>${esc(pair[origin][0])}</b> · ${sideName(side)} · ${t("liquidation threshold", "强平阈值")} P${quantile} = <b>${money(first?.threshold_usd ?? null)}</b> · ${first?.observed_hours ?? 0} ${t("observed hours", "个已观察小时")}${first ? ` · ${t("observed on", "观察于")} ${esc(pair[origin][0])}/${esc(pair[origin][1])}` : ""}</p>
<form method="get" class="si-form">
<div class="si-form-head"><h3>${t("Adjust assumptions", "调整假设")}</h3><span>${t("Live model · no page reload", "实时计算 · 无需刷新页面")}</span></div>
<div class="si-form-grid">
<label class="si-field si-field--wide"><span>${t("Long / short venue pair", "做多 / 做空交易所组合")}</span><select name="pair">${pairOptions}</select></label>
<label class="si-field"><span>${t("Liquidation venue", "强平交易所")}</span><select name="origin">${originOptions}</select></label>
<label class="si-field"><span>${t("Forced side", "强平方向")}</span><select name="side">${sideOptions}</select></label>
${field(t("USD per leg", "每腿 USD"), "size", size, 0.01, 1e12)}
${field(t("Long fee (bps/fill)", "多头每笔费率 (bps)"), "longFee", longFee, 0, 10000)}
${field(t("Short fee (bps/fill)", "空头每笔费率 (bps)"), "shortFee", shortFee, 0, 10000)}
<label class="si-field si-field--wide"><span>${t("Position", "持仓方式")}</span><select name="position">${positionOptions}</select></label>
</div>
<div class="si-form-foot">
<button type="submit" class="si-btn">${t("Update comparison", "更新对比")}</button>
<span class="si-fee-line">${t("Total modeled fees", "计入手续费总额")} <b>${usd(fees)}</b> · ${feeNote()}</span>
</div>
</form>
<p class="si-notes">${t("The threshold uses the full study period. Forward windows can overlap. A dash means insufficient coverage.", "阈值按整个研究时段计算，后续窗口可能重叠。破折号表示覆盖不足。")}</p>
<section class="si-snapshot">
<div><h3>${t("Snapshot ID", "快照 ID")}</h3><code class="si-hash">${esc(s.snapshot)}</code><p>${t("Every published result is content-addressed and tied to this exact study window and assumptions.", "每条已发布结果均按内容寻址，并绑定到该研究窗口与假设。")}</p></div>
<div><h3>${t("Programmatic access", "程序化访问")}</h3><p>${t("API access uses your member API key in the Authorization bearer header.", "API 权限通过 Authorization Bearer 请求头使用会员 API 密钥。")}</p><pre class="si-code"><code>curl -s https://airrates.net/v1/insights \\
  -H "Authorization: Bearer &lt;member API key&gt;"</code></pre><p><code>/v1/insights</code> · <code>/v1/insights?format=csv</code></p></div>
</section>
</section>
</div>`;
}
