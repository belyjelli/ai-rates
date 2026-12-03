import { percent, poolCohorts } from "./metrics";
import type { Snapshot } from "./report";

const number = new Intl.NumberFormat("en-US", { maximumFractionDigits: 1 });
export function escapeHtml(value: unknown) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}
const count = (v: number | null) => (v === null ? "—" : number.format(v));
const pct = (v: number | null) => (v === null ? "—" : `${number.format(v)}%`);
function table(headers: string[], values: unknown[][]) {
  return (
    '<div class="scroll"><table><thead><tr>' +
    headers.map((h) => `<th scope="col">${escapeHtml(h)}</th>`).join("") +
    "</tr></thead><tbody>" +
    values
      .map((row) => `<tr>${row.map((cell) => `<td>${escapeHtml(cell)}</td>`).join("")}</tr>`)
      .join("") +
    "</tbody></table></div>"
  );
}
export function render(s: Snapshot) {
  const sessions = s.growth.filter((row) => row.metric === "sessions");
  const returns = [1, 7, 30].map((offset) => {
    const rows = s.cohorts.filter((row) => row.offset === offset);
    const pooled = poolCohorts(rows);
    return [
      `D${offset}`,
      `${rows[0].date} – ${rows.at(-1)?.date}`,
      count(pooled.users),
      count(pooled.returned),
      pct(pooled.rate),
    ];
  });
  const memberEvents = s.features.filter(
    (row) => row.eventName === "sign_up" || row.eventName === "login",
  );
  const actions = s.features.filter(
    (row) =>
      !["page_view", "session_start", "first_visit", "user_engagement", "scroll"].includes(
        String(row.eventName),
      ),
  );
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<title>AirRates · Growth review</title><style>
*{box-sizing:border-box}body{margin:0;background:#f5f7f8;color:#142c40;font:16px/1.5 system-ui,sans-serif}main{max-width:1090px;margin:auto;padding:clamp(16px,4vw,50px)}header{border-top:6px solid #174c73;padding-top:14px}h1{font:600 clamp(36px,6vw,68px)/1.06 Georgia,serif;letter-spacing:-.045em;margin:20px 0}h2{font:600 30px Georgia,serif;margin:0 0 12px}p{max-width:85ch}nav{display:flex;flex-wrap:wrap;gap:6px 20px;padding:12px 0;border-block:1px solid #b5c5cd}a,summary{color:#12537b}section{margin:38px 0}.strip{display:grid;grid-template-columns:repeat(3,1fr);background:#173b51;color:white;margin:20px 0}.strip div{padding:16px;border-right:1px solid #466375}.strip strong{display:block;font:500 clamp(24px,4vw,47px) Georgia,serif}.scroll{overflow:auto}table{border-collapse:collapse;width:100%;font-variant-numeric:tabular-nums;background:white}td,th{padding:8px 12px;text-align:right;border-bottom:1px solid #d4dee4}th{font-size:13px;background:#e4edf1}td:first-child,th:first-child{text-align:left}details{margin:12px 0}summary{cursor:pointer;padding:5px 0}footer{font-size:14px}.note{border-left:3px solid #ae682b;padding-left:12px}@media(max-width:550px){.strip div{padding:10px 6px}.strip{font-size:12px}td,th{padding:6px}}
</style></head><body><main><header><b>AirRates / Internal analytics</b><h1>Growth review</h1>
<p>Through ${s.end} · ${escapeHtml(s.timeZone)} · Latest complete reporting day</p></header>
<nav>${["Growth", "Retention", "Acquisition", "Engagement", "Conversion", "Benchmarks", "Validation"].map((n) => `<a href="#${n}">${n}</a>`).join("")}</nav>
<section id="Growth"><h2>Growth</h2><div class="strip">${sessions.map((r) => `<div>${r.days} days<strong>${count(r.latest)}</strong>sessions</div>`).join("")}</div>
<p>Each period ends on ${s.end} and compares with the preceding period of equal length. The first session in the 180-day query was ${escapeHtml(s.observed ?? "unavailable")}. A dash indicates an incomplete comparison or zero baseline.</p>
${table(
  ["Days", "Metric", "Current", "Previous", "Change"],
  s.growth.map((r) => [r.days, r.metric, count(r.latest), count(r.prior), pct(r.change)]),
)}</section>
<section id="Retention"><h2>Exact-day retention</h2><p>Each row pools the seven latest first-session dates old enough to reach that day. Users must be active on that exact day. Each horizon has a different acquisition week.</p>
${table(["Horizon", "First sessions", "Cohort users", "Returned", "Retention"], returns)}
<details><summary>Daily cohort counts</summary>${table(
    ["First session", "Day", "Cohort users", "Returned"],
    s.cohorts.map((r) => [r.date, r.offset, r.users, r.returned]),
  )}</details></section>
<section id="Acquisition"><h2>Acquisition</h2><p>${s.month.startDate} through ${s.end}. Channels are attributed at session scope.</p>
${table(
  ["Source / medium", "Sessions", "Engaged sessions", "Engagement"],
  s.acquisition
    .slice(0, 15)
    .map((r) => [
      r.sessionSourceMedium,
      r.sessions,
      r.engagedSessions,
      pct(percent(Number(r.engagedSessions), Number(r.sessions))),
    ]),
)}</section>
<section id="Engagement"><h2>Feature engagement</h2><p>Leading interactions by active users over 30 days. A user can appear in several rows.</p>
${table(
  ["Product area", "Event", "Active users", "Events"],
  actions.slice(0, 20).map((r) => [r.contentGroup, r.eventName, r.activeUsers, r.eventCount]),
)}</section>
<section id="Conversion"><h2>Signup and login</h2><p>Closed sequence across the stream over 30 days. Entry includes every session source. A dash means GA4 omitted the step.</p>
${table(
  ["Step", "Users", "Share of entry"],
  s.funnel.map((r, i) => [
    i === 0 ? "Session start" : r.step,
    count(r.users),
    pct(r.users === null ? null : percent(r.users, s.funnel[0].users ?? 0)),
  ]),
)}
<p>Member events across all journeys over the same period</p>
${table(
  ["Area", "Event", "Active users", "Events"],
  memberEvents.map((r) => [r.contentGroup, r.eventName, r.activeUsers, r.eventCount]),
)}</section>
<section id="Benchmarks"><h2>Peer rankings</h2><p>Global rank from Rank.to. Smaller ranks indicate a higher position. Places gained compares each domain’s first and last observed days in the requested 30-day window.</p>
${table(
  ["Domain", "First day", "First rank", "Latest day", "Latest rank", "Places gained", "Points"],
  s.ranks.map((r) => [
    r.domain,
    r.start ?? "—",
    count(r.first),
    r.end ?? "—",
    count(r.latest),
    count(r.gained),
    r.points,
  ]),
)}</section>
<section id="Validation"><h2>Source checks</h2><p>30-day sessions · Aggregate ${count(s.validation.monthSessions)} · Sum by day ${count(s.validation.dailyTotal)} · Sum by source ${count(s.validation.attributed)}.</p>
${s.warnings.map((w) => `<p class="note">${escapeHtml(w)}</p>`).join("")}
<footer>Property ${s.property} · Stream ${s.measurement} · Generated ${s.generatedAt}</footer></section></main></body></html>`;
}
