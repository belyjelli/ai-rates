import type { AssetClass } from "@ai-rates/core";
import type { EtfMentionEvent, MentionEvent, TimelineEntry } from "../app/mentions";
import { MENTIONS_DAYS, MENTIONS_PATH } from "../app/params";
import { esc, formatUsd, LOCK_ICON } from "./format";
import { tr } from "./i18n";
import { icon } from "./icons";
import { MEMBER_URL } from "./layout";
import { timeTag } from "./localtime";

/**
 * The mentions panel of the Chart page: a button at the right of the chart's controls that drops
 * down a vertical timeline of the spot ETF flows and the market accounts' posts about the charted
 * asset, and marks each post on its price line.
 *
 * WHO SEES WHAT. Every signed-in member sees the spot ETF flows. A member with an active paid grant
 * sees the accounts' posts as well. The page is public and cached for everyone, so it carries the
 * button and every state the panel can show, and reads nothing. MENTIONS_SCRIPT runs when the panel
 * is opened: it takes a member pass from the member site, and only with one asks /data/mentions
 * (app/mentions.ts). A reader who is signed out sees the way in, a signed-in member without a paid
 * grant sees the ETF flows and the way up, and neither has loaded a post.
 *
 * THE TIMELINE is the activity log of the trading app (product-app packages/mormv1
 * components/agent/AgentActivityLogTimeline.tsx), time on the left, a track of dots down the middle,
 * and a badge over a paragraph on the right, newest first. This site has no React, so the same
 * markup is written out here, and the component's styles are brought over under the same class
 * names in MENTIONS_CSS with its terminal colours exchanged for the site's theme variables. Where
 * the activity log shows "Open Long" or "Close Long" in a badge, a mention shows the account that
 * posted and an ETF flow shows the funds that moved. A bull or bear badge is a later enhancement
 * (plans/airrates _improvement.txt): the sheet does not say which a post is.
 *
 * THE MARKERS are drawn by the trading chart itself (web/kchart.ts, a host's kcMentions), which
 * places one on each bar holding a post. The chart's library offers no event on a marker in the
 * version pinned here, so a marker is not read by hovering it: the timeline is where a post is
 * read, and a post's badge brings its bar into view. The ETF flows are the chart's own pins
 * (web/kchart.ts), so they are not drawn twice.
 */

/**
 * The panel as every reader's page holds it. The data address names the charted asset, as the
 * fund-flow tables' does (web/fund-flow.ts).
 */
export function mentionsPanel(asset: string, assetClass: AssetClass): string {
  const src = `${MENTIONS_PATH}?asset=${encodeURIComponent(asset)}&class=${assetClass}`;
  const members = `${MEMBER_URL}member`;
  return `<details class="cvd-mentions" data-mentions="${esc(src)}">
<summary class="wh-pick-btn cvd-mentions-btn" title="${esc(tr("Posts that mention {asset} and spot ETF flows. For signed-in members.", { asset }))}">${icon("bubble")}<b>${tr("Mentions")}</b>${icon("caret")}</summary>
<div class="cvd-mentions-panel" role="region" aria-label="${esc(tr("Mentions"))}">
<p class="notes cvd-mentions-note" data-state="loading">${tr("Loading mentions…")}</p>
<div class="member-lock" data-state="login" hidden>
<p class="eyebrow">${LOCK_ICON} ${tr("For members")}</p>
<p class="member-lock-title">${tr("Mentions are for signed-in members.")}</p>
<p class="dim">${tr("Log in to your member account, then open mentions.")}</p>
<p class="member-lock-ways"><a class="btn" href="${members}/signup">${tr("Create a free account")}</a> <a href="${members}/login">${tr("Log in")}</a></p>
</div>
<p class="notes cvd-mentions-note" data-state="failed" hidden>${tr("Mentions are unavailable right now. Try again shortly.")}</p>
<p class="notes cvd-mentions-note" data-state="empty" hidden>${tr("No mentions of this asset in the last {days} days.", { days: MENTIONS_DAYS })}</p>
<div class="cvd-mentions-view" data-state="view" hidden></div>
</div>
</details>`;
}

/**
 * The sheet appends a note to each post, "(Posted …; airrates key moment: …)". Shown apart from
 * the post and in a muted tone: it is the sheet's, not the poster's.
 */
function splitNote(content: string): [post: string, note: string] {
  const at = content.lastIndexOf("\n(Posted ");
  return at < 0 ? [content, ""] : [content.slice(0, at).trimEnd(), content.slice(at + 1)];
}

/** The most of a post the chart's hover box shows, so a long post cannot cover the candles. */
const MENTION_PREVIEW_CHARS = 200;

/** A post's text for the chart's hover box: the sheet's note left out, at most 200 characters. */
export function mentionPreview(content: string): string {
  const [post] = splitNote(content);
  return post.length > MENTION_PREVIEW_CHARS
    ? `${post.slice(0, MENTION_PREVIEW_CHARS - 1).trimEnd()}…`
    : post;
}

function mentionEntry(event: MentionEvent, latest: boolean, last: boolean): string {
  const [post, note] = splitNote(event.content);
  const jump = tr("Show this mention on the chart");
  // timeTag writes the site's own time element, which carries no class of its own; the timeline's
  // first column is styled by this one (MENTIONS_CSS), so it is named here.
  const when = timeTag(event.at, "mdhm").replace(
    "<time ",
    '<time class="agent-activity-log-time" ',
  );
  const tickers = event.tickers
    .map((ticker) => `<span class="agent-activity-log-symbol">${esc(ticker)}</span>`)
    .join(" ");
  const link = event.url
    ? `<a class="agent-activity-log-symbol-link" href="${esc(event.url)}" target="_blank" rel="noopener noreferrer">${tr("View post")}</a>`
    : "";
  return `<li class="agent-activity-log-item" data-mention="${esc(event.id)}">
${when}
<div class="agent-activity-log-track">${last ? "" : '<span class="agent-activity-log-track-line" aria-hidden></span>'}<span class="agent-activity-log-dot${latest ? " agent-activity-log-dot--latest" : ""}" aria-hidden></span></div>
<div class="agent-activity-log-body">
<button type="button" class="agent-activity-log-badge agent-activity-log-badge--brand" data-mention-jump="${event.at}" aria-label="${esc(jump)}" title="${esc(jump)}">${esc(event.handler)}</button>
<p class="agent-activity-log-narrative">${esc(post)}${note ? `<span class="agent-activity-log-note">${esc(note)}</span>` : ""}${tickers ? ` ${tickers}` : ""}${link ? ` ${link}` : ""}</p>
</div>
</li>`;
}

/** Signed dollars as a flow reads them: "+$74.4M", "−$8.7M"; formatUsd leaves positives unsigned. */
function signedUsd(usd: number): string {
  return usd > 0 ? `+${formatUsd(usd)}` : formatUsd(usd);
}

/** One trade date's spot ETF flow: the day's net flow, the funds that made it, and the ones pending. */
function etfEntry(event: EtfMentionEvent, latest: boolean, last: boolean): string {
  const inflow = event.totalUsd >= 0;
  const jump = tr("Show this mention on the chart");
  const when = timeTag(event.at, "mdhm").replace(
    "<time ",
    '<time class="agent-activity-log-time" ',
  );
  const headline = event.pending.length
    ? inflow
      ? tr("Spot ETF net inflow so far")
      : tr("Spot ETF net outflow so far")
    : inflow
      ? tr("Spot ETF net inflow")
      : tr("Spot ETF net outflow");
  const funds = event.funds
    .map(
      (fund) =>
        `<span class="cvd-mentions-etf-fund"><span>${esc(fund.fund)}</span> <b class="${fund.usd >= 0 ? "cvd-up" : "cvd-down"}">${signedUsd(fund.usd)}</b></span>`,
    )
    .join("");
  const pending = event.pending.length
    ? `<span class="agent-activity-log-note">${tr("Not reported yet: {funds}", { funds: event.pending.map(esc).join(", ") })}</span>`
    : "";
  return `<li class="agent-activity-log-item cvd-mentions-etf" data-mention="${esc(event.id)}">
${when}
<div class="agent-activity-log-track">${last ? "" : '<span class="agent-activity-log-track-line" aria-hidden></span>'}<span class="agent-activity-log-dot${latest ? " agent-activity-log-dot--latest" : ""}" aria-hidden></span></div>
<div class="agent-activity-log-body">
<button type="button" class="agent-activity-log-badge agent-activity-log-badge--etf${inflow ? " is-in" : " is-out"}" data-mention-jump="${event.at}" aria-label="${esc(jump)}" title="${esc(jump)}">${tr("Spot ETFs")}</button>
<p class="agent-activity-log-narrative"><b class="${inflow ? "cvd-up" : "cvd-down"}">${headline} ${signedUsd(event.totalUsd)}</b>${funds ? ` <span class="cvd-mentions-etf-funds">${funds}</span>` : ""}${pending}</p>
</div>
</li>`;
}

/**
 * What a signed-in member's request is answered with (app/mentions.ts handleMentions): the
 * timeline, and, for a paid grant, the switch that shows or hides the chart's markers with the
 * posts for those markers in a data block the browser never runs. A free member is shown the ETF
 * flows and the way up to the posts.
 */
export function mentionsFragment(
  asset: string,
  entries: readonly TimelineEntry[],
  tier: "paid" | "free",
): string {
  const mentions = entries.flatMap((entry) => (entry.kind === "mention" ? [entry.mention] : []));
  // [time, id, account, text]: the chart draws one icon per bar and opens this on hover; a click
  // brings the matching timeline entry into view.
  const marks = mentions.map((event) => [
    event.at,
    event.id,
    event.handler,
    mentionPreview(event.content),
  ]);
  const empty =
    entries.length === 0
      ? `<p class="notes cvd-mentions-note">${tr("No mentions of this asset in the last {days} days.", { days: MENTIONS_DAYS })}</p>`
      : "";
  const count =
    tier === "paid"
      ? tr("Mentions: {n}, newest first", { n: entries.length })
      : tr("Spot ETF flows: {n}, newest first", { n: entries.length });
  const toggle =
    tier === "paid"
      ? `<label class="cvd-mentions-switch"><input type="checkbox" checked data-mentions-toggle>${tr("Show mentions on the chart")}</label>`
      : "";
  const upsell =
    tier === "free"
      ? `<div class="cvd-mentions-upsell">
<p class="eyebrow">${LOCK_ICON} ${tr("For members")}</p>
<p class="cvd-mentions-upsell-title">${tr("Mentions need an active paid plan.")}</p>
<p class="dim">${tr("Spot ETF flows are open to every signed-in member. Posts from market accounts need any active grant: Insights, API or an eligible capital band.")}</p>
<p class="member-lock-ways"><a class="btn" href="${MEMBER_URL}member/membership">${tr("Membership upgrades")}</a></p>
</div>`
      : "";
  return `<div class="cvd-mentions-view" data-tier="${tier}">
<script type="application/json" class="kc-mentions-data">${JSON.stringify(marks).replace(/</g, "\\u003c")}</script>
<div class="cvd-mentions-tools">${toggle}<span class="dim">${esc(count)}</span></div>
${empty}<ol class="agent-activity-log-timeline" aria-label="${esc(tr("Mentions of {asset}", { asset }))}">${entries.map((entry, i) => (entry.kind === "mention" ? mentionEntry(entry.mention, i === 0, i === entries.length - 1) : etfEntry(entry.etf, i === 0, i === entries.length - 1))).join("")}</ol>
${upsell}
</div>`;
}

/**
 * Fills an opened panel. Delegated, because CVD_SWITCH_SCRIPT replaces <main> when another asset
 * is picked: a new panel has loaded nothing and reads its own asset when it is opened. Closes on a
 * click outside or Escape, like the fund-flow dropdown.
 */
export const MENTIONS_SCRIPT = `(() => {
  if (!window.fetch) return;
  const PASS_URL = "https://member.airrates.net/api/live-pass";
  const RENEW = 120e3;
  let pass = null, asking = null, signedOut = false;
  // The member site's pass, as web/liquidations.ts takes it: renewed two minutes after it was
  // issued, and the one it replaces named, so a closed tab stops holding one.
  const getPass = () => {
    if (signedOut) return Promise.resolve(null);
    if (pass && Date.now() < pass.renewAt) return Promise.resolve(pass);
    if (asking) return asking;
    asking = fetch(PASS_URL, {
      method: "POST",
      credentials: "include",
      cache: "no-store",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ scope: "member", replaces: pass ? pass.token : null }),
    })
      .then((res) => {
        if (res.status === 401) { signedOut = true; return (pass = null); }
        if (!res.ok) return (pass = null);
        return res.json().then((body) => (pass = { token: body.pass, renewAt: Date.now() + RENEW }));
      })
      .catch(() => (pass = null))
      .finally(() => { asking = null; });
    return asking;
  };
  // The panel holds every state it can show; one is visible at a time.
  const show = (panel, state) => {
    for (const el of panel.querySelectorAll("[data-state]")) el.hidden = el.dataset.state !== state;
  };
  // Hands the chart its markers: the list when the switch is on, none when it is off. The trading
  // chart's host takes the list when it has mounted, so the order the two arrive in is not read.
  const draw = (pick) => {
    const view = pick.querySelector(".cvd-mentions-view");
    const host = pick.closest("main") ? pick.closest("main").querySelector(".kc-host") : null;
    if (!view || !host) return;
    const box = view.querySelector(".kc-mentions-data");
    const on = view.querySelector("[data-mentions-toggle]");
    host.kcMentionsWant = on && !on.checked ? [] : box ? JSON.parse(box.textContent) : [];
    if (host.kcMentions) host.kcMentions(host.kcMentionsWant);
  };
  const load = async (pick) => {
    const panel = pick.querySelector(".cvd-mentions-panel");
    if (!panel || pick.dataset.mentionsState === "view") return;
    show(panel, "loading");
    try {
      const held = await getPass();
      if (!held) return show(panel, signedOut ? "login" : "failed");
      const res = await fetch(pick.dataset.mentions, { cache: "no-store", credentials: "same-origin", headers: { "X-Live-Pass": held.token } });
      // A pass that lapsed on the way is asked for again, once.
      if (res.status === 401 && !pick.dataset.mentionsAgain) {
        pass = null;
        pick.dataset.mentionsAgain = "1";
        return load(pick);
      }
      if (!res.ok) return show(panel, res.status === 401 ? "login" : "failed");
      const view = panel.querySelector(".cvd-mentions-view");
      view.innerHTML = await res.text();
      // A free member's answer is always the timeline: it carries the ETF flows and the way up,
      // even on a day no fund moved. A paid member's empty answer is the empty state's.
      const loaded = view.querySelector(".cvd-mentions-view") || view;
      pick.dataset.mentionsState =
        loaded.dataset.tier === "free" || loaded.querySelector("li") ? "view" : "empty";
      show(panel, pick.dataset.mentionsState);
      draw(pick);
    } catch (_) {
      show(panel, "failed");
    }
  };
  document.addEventListener("toggle", (e) => {
    const pick = e.target;
    // A sign-out heard earlier is not held against a reader who has since signed in.
    if (pick.matches && pick.matches(".cvd-mentions") && pick.open) { signedOut = false; load(pick); }
  }, true);
  document.addEventListener("change", (e) => {
    if (!e.target.matches || !e.target.matches("[data-mentions-toggle]")) return;
    draw(e.target.closest(".cvd-mentions"));
  });
  // A post's badge brings its bar into view on the chart, and marks the entry it came from.
  document.addEventListener("click", (e) => {
    const jump = e.target.closest && e.target.closest("[data-mention-jump]");
    if (!jump) return;
    const host = jump.closest("main").querySelector(".kc-host");
    if (host && host.kcMentionFocus) host.kcMentionFocus(Number(jump.dataset.mentionJump));
    for (const li of jump.closest("ol").querySelectorAll(".on")) li.classList.remove("on");
    jump.closest("li").classList.add("on");
  });
  // A mention icon on the chart opens the panel and brings its entry into view.
  document.addEventListener("click", (e) => {
    const icon = e.target.closest && e.target.closest(".kc-mention-ico[data-mention-id]");
    if (!icon) return;
    const main = icon.closest("main");
    const pick = main && main.querySelector(".cvd-mentions");
    if (!pick) return;
    pick.open = true;
    const id = icon.dataset.mentionId;
    let tries = 0;
    const reveal = () => {
      const entry = pick.querySelector('[data-mention="' + id + '"]');
      // The panel loads when it opens; its entry appears a moment later.
      if (!entry) { if (++tries < 50) setTimeout(reveal, 100); return; }
      for (const on of pick.querySelectorAll(".on")) on.classList.remove("on");
      entry.classList.add("on");
      entry.scrollIntoView({ block: "nearest", behavior: "smooth" });
    };
    reveal();
  });
  document.addEventListener("click", (e) => {
    // The chart's mention icon opens the panel; it is not a click outside it.
    if (e.target.closest && e.target.closest(".kc-mention-ico")) return;
    for (const pick of document.querySelectorAll(".cvd-mentions[open]")) if (!pick.contains(e.target)) pick.open = false;
  });
  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    const pick = e.target.closest && e.target.closest(".cvd-mentions[open]");
    if (pick) { pick.open = false; pick.querySelector("summary").focus(); }
  });
})();`;

/** The dropdown's own styles, and the activity log's timeline as the panel draws it. */
export const MENTIONS_CSS = `.wh-controls:has(.cvd-mentions){position:relative}
/* At the right end of the chart's controls row, in the space the interval strip leaves: the row is
   the asset picker, Fund flow, Detail, the intervals, then this. */
.cvd-mentions{margin-left:auto;flex:0 0 auto}
.cvd-mentions-btn{min-width:0;align-items:center}
.cvd-mentions-btn .ico{color:var(--muted)}
.cvd-mentions-btn b{font-size:13px}
.cvd-mentions[open] .cvd-mentions-btn{border-color:var(--muted)}
@media (max-width:640px){.cvd-mentions{flex:1 1 100%;margin-left:0}}
.cvd-mentions-panel{position:absolute;z-index:20;top:calc(100% + 4px);right:0;width:min(420px,calc(100vw - 20px));max-height:min(70vh,640px);overflow:auto;padding:10px 12px;border:1px solid var(--muted);background:var(--bg);box-shadow:0 8px 24px rgba(0,0,0,.6)}
.cvd-mentions-note{margin:6px 0}
.cvd-mentions-panel .member-lock{border:0;background:none;padding:4px 0;margin:0;max-width:none}
.cvd-mentions-panel .member-lock .eyebrow{display:flex;align-items:center;gap:6px}
.cvd-mentions-panel .member-lock-title{font-weight:600;margin:4px 0 6px}
.cvd-mentions-panel .member-lock-ways{display:flex;gap:14px;align-items:center;flex-wrap:wrap;margin-top:12px}
.cvd-mentions-tools{display:flex;flex-wrap:wrap;align-items:center;gap:6px 12px;margin:4px 0;font-size:12px}
.cvd-mentions-switch{display:inline-flex;align-items:center;gap:6px;cursor:pointer}
/* The activity log's timeline (product-app packages/mormv1 components/agent/agent.css) under the
   same class names, its terminal colours exchanged for the site's theme variables so every theme
   re-colours it. An account is a name, so its badge takes the page's own type: the site's button
   rule (layout.ts) would otherwise shout it in capitals. */
.cvd-mentions-view .agent-activity-log-badge{font:inherit;font-size:11px;font-weight:500;line-height:1.3;text-transform:none;letter-spacing:0}
.cvd-mentions-view .agent-activity-log-timeline{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;overflow:visible}
.cvd-mentions-view .agent-activity-log-item{display:grid;grid-template-columns:auto 20px minmax(0,1fr);gap:8px;padding:10px 4px;align-items:start;position:relative;border-radius:4px}
.cvd-mentions-view .agent-activity-log-item.on{background:rgba(var(--accent-rgb),.07)}
.cvd-mentions-view .agent-activity-log-track{position:relative;display:flex;justify-content:center;align-self:stretch;padding-top:6px}
.cvd-mentions-view .agent-activity-log-track-line{position:absolute;top:10px;left:50%;width:1px;transform:translateX(-50%);background:rgba(var(--ink-rgb),.5);pointer-events:none;z-index:0;bottom:-30px}
.cvd-mentions-view .agent-activity-log-dot{position:relative;width:8px;height:8px;border-radius:50%;flex-shrink:0;z-index:1;background:rgba(var(--ink-rgb),.5)}
.cvd-mentions-view .agent-activity-log-dot--latest{background:var(--accent)}
.cvd-mentions-view .agent-activity-log-body{min-width:0;display:flex;flex-direction:column;gap:6px}
.cvd-mentions-view .agent-activity-log-time{font:11px var(--mono);font-variant-numeric:tabular-nums;color:rgba(var(--ink-rgb),.75);white-space:nowrap;text-align:right;justify-self:end}
.cvd-mentions-view .agent-activity-log-badge{display:inline-flex;align-items:center;align-self:flex-start;width:fit-content;max-width:100%;padding:2px 8px;border-radius:6px;font-size:11px;font-weight:500;line-height:1.3;border:none;flex-shrink:0}
.cvd-mentions-view .agent-activity-log-badge--brand{color:var(--accent);background:rgba(var(--accent-rgb),.14);cursor:pointer}
.cvd-mentions-view .agent-activity-log-badge--brand:hover{filter:brightness(1.08)}
.cvd-mentions-view .agent-activity-log-badge:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
.cvd-mentions-view .agent-activity-log-narrative{margin:0;font-size:12px;line-height:1.55;color:rgba(var(--ink-rgb),.75);white-space:pre-line}
.cvd-mentions-view .agent-activity-log-note{display:block;margin-top:4px;color:var(--muted)}
.cvd-mentions-view .agent-activity-log-symbol{color:var(--ink);text-decoration:underline;text-underline-offset:2px}
.cvd-mentions-view .agent-activity-log-symbol-link{font-weight:500;color:var(--ink);text-decoration:underline;text-underline-offset:2px}
.cvd-mentions-view .agent-activity-log-symbol-link:hover{color:var(--accent)}
/* A spot ETF flow is not an account: its badge names the funds and takes the flow's own colour. */
.cvd-mentions-view .agent-activity-log-badge--etf{cursor:pointer;border:1px solid rgba(var(--ink-rgb),.2);background:rgba(var(--ink-rgb),.06)}
.cvd-mentions-view .agent-activity-log-badge--etf.is-in{color:var(--long);border-color:rgba(var(--long-rgb),.35);background:rgba(var(--long-rgb),.1)}
.cvd-mentions-view .agent-activity-log-badge--etf.is-out{color:var(--short);border-color:rgba(var(--short-rgb),.35);background:rgba(var(--short-rgb),.1)}
.cvd-mentions-view .cvd-mentions-etf-funds{display:flex;flex-wrap:wrap;gap:4px 10px;margin-top:4px;font:11px var(--mono);font-variant-numeric:tabular-nums}
.cvd-mentions-view .cvd-mentions-etf-fund{white-space:nowrap;color:var(--muted)}
.cvd-mentions-view .cvd-mentions-etf-fund b{font-weight:500}
.cvd-mentions-upsell{margin-top:10px;padding-top:10px;border-top:1px solid rgba(var(--ink-rgb),.14)}
.cvd-mentions-upsell .eyebrow{display:flex;align-items:center;gap:6px;margin:0 0 4px}
.cvd-mentions-upsell-title{margin:0 0 4px;font-weight:600}
.cvd-mentions-upsell .dim{margin:0}
.cvd-mentions-upsell .member-lock-ways{display:flex;align-items:center;gap:12px;margin-top:10px}`;
