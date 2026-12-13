import type { Overview } from "../app/data";
import { esc } from "./format";
import { helpHeading } from "./help";
import { keyboardIcon } from "./hotkeys";
import { currentLocale, LOCALE_INFO, LOCALES, switchHref, tr, trLabel, trMsg } from "./i18n";
import { layout } from "./layout";
import { SYSTEM_THEME, THEMES } from "./themes";

/**
 * /settings, from the footer menu (owner, 2026-10-28): every choice a reader makes on the site, in one
 * list. The choices live in this browser's localStorage, so they need no login and apply from the next
 * page's first paint (the theme through THEME_HEAD_SCRIPT, the others where each page reads them).
 *
 * The theme is also a member's when they are signed in: this page reads the account's saved theme
 * (GET /api/theme on the member area) and saves each new choice there (PUT), with the browser's copy
 * kept as the fallback and the first paint. A click made before the account answers is not overwritten.
 * The page lists what the site already remembers -- the clock's zone, the chart cursor -- beside the
 * theme, so none of it is a hidden toggle any more.
 */
const THEME_API = "https://member.airrates.net/api/theme";

const CSS = `
.set-list{display:grid;gap:22px;max-width:880px;margin:6px 0 20px}
.set-row{border:1px solid var(--rule);background:var(--panel);padding:12px 14px}
.set-row h2{margin:0 0 4px;font-size:13px;text-transform:uppercase;letter-spacing:.06em;color:var(--ink)}
.set-row>p{margin:0 0 10px;color:var(--muted);font-size:12px}
.set-themes{display:grid;grid-template-columns:repeat(auto-fill,minmax(190px,1fr));gap:8px}
.set-theme{display:grid;grid-template-columns:auto 1fr;gap:4px 10px;align-items:center;text-align:left;padding:8px 10px;border:1px solid var(--rule);background:var(--bg);color:var(--ink);font:inherit;cursor:pointer}
.set-theme:hover{border-color:var(--muted)}
.set-theme[aria-pressed=true]{border-color:var(--accent);box-shadow:inset 0 0 0 1px var(--accent)}
.set-theme b{font-weight:700}
.set-theme small{grid-column:2;color:var(--muted);font-size:11px;line-height:1.4;text-transform:none;letter-spacing:0}
.set-swatch{grid-row:span 2;display:grid;grid-template-columns:repeat(2,9px);grid-template-rows:repeat(2,9px);gap:2px;padding:4px;border:1px solid var(--rule)}
.set-swatch i{display:block}
.set-choice{display:flex;flex-wrap:wrap;gap:6px}
.set-choice button,.set-choice a{padding:5px 12px;border:1px solid var(--rule);background:var(--bg);color:var(--muted);font:inherit;cursor:pointer}
.set-choice button[aria-pressed=true],.set-choice a[aria-current]{color:var(--bg);background:var(--ink);border-color:var(--ink)}
.set-choice button:hover,.set-choice a:hover{color:var(--accent);border-color:var(--accent)}
.set-choice button[aria-pressed=true]:hover{color:var(--bg)}
.set-msg{min-height:1.4em;color:var(--accent);font-size:12px;margin:8px 0 0}
`;

/** A theme's swatch: its ground with its ink, accent, long and short on it. */
function swatch(vars: Record<string, string>): string {
  const bg = vars["--bg"] ?? "#000";
  const dots = ["--ink", "--accent", "--long", "--short"].map((k) => vars[k] ?? "#888");
  return `<span class="set-swatch" style="background:${bg}" aria-hidden="true">${dots.map((c) => `<i style="background:${c}"></i>`).join("")}</span>`;
}

// Applies a choice as the head script would and keeps it, and the other rows' buttons likewise. A
// storage error (private mode) still applies the choice to this page. A signed-in member's choice is
// saved to their account too; the browser's copy remains the fallback and the first paint.
const SCRIPT = `(()=>{
const st=(k,v)=>{try{v===null?localStorage.removeItem(k):localStorage.setItem(k,v)}catch(e){}};
const get=k=>{try{return localStorage.getItem(k)}catch(e){return null}};
const msg=document.getElementById("set-msg");
const say=t=>{if(t)msg.textContent=t};
const press=(sel,on)=>{for(const b of document.querySelectorAll(sel))b.setAttribute("aria-pressed",String(on(b)))};
const API=${JSON.stringify(THEME_API)};
const themeNow=()=>get("theme")||"night";
const showTheme=t=>{window.airratesTheme&&window.airratesTheme(t);press(".set-theme",x=>x.dataset.theme===t)};
let touched=false;
// A save the account did not answer (signed out, offline) leaves the browser's copy in place.
const pushTheme=async t=>{try{await fetch(API,{method:"PUT",credentials:"include",headers:{"Content-Type":"application/json"},body:JSON.stringify({theme:t})})}catch(e){}};
// The account's theme wins over this browser's. A click made while the answer is in flight is kept.
const pullTheme=async()=>{try{const r=await fetch(API,{credentials:"include",headers:{Accept:"application/json"}});if(!r.ok)return;const j=await r.json();if(touched||!j||typeof j.theme!=="string")return;const t=j.theme;st("theme",t==="night"?null:t);showTheme(t)}catch(e){}};
showTheme(themeNow());
for(const b of document.querySelectorAll(".set-theme"))b.addEventListener("click",()=>{const t=b.dataset.theme;touched=true;st("theme",t==="night"?null:t);showTheme(t);say(msg.dataset.saved);pushTheme(t)});
const clock=get("clock")==="utc"?"utc":"local";press("[data-clock]",b=>b.dataset.clock===clock);
for(const b of document.querySelectorAll("[data-clock]"))b.addEventListener("click",()=>{st("clock",b.dataset.clock);press("[data-clock]",x=>x===b);dispatchEvent(new Event("airrates:clock"));say(msg.dataset.saved)});
const cur=get("chart-cursor")==="bar"?"bar":"cross";press("[data-cursor-mode]",b=>b.dataset.cursorMode===cur);
for(const b of document.querySelectorAll("[data-cursor-mode]"))b.addEventListener("click",()=>{st("chart-cursor",b.dataset.cursorMode);press("[data-cursor-mode]",x=>x===b);say(msg.dataset.saved)});
const narr=()=>{const v=get("narrator");return v==="collapsed"||v==="off"?v:"expanded"};
const tellNarr=()=>{document.documentElement.dataset.narr=narr();dispatchEvent(new Event("airrates:narrator"))};
press("[data-narr-set]",b=>b.dataset.narrSet===narr());
for(const b of document.querySelectorAll("[data-narr-set]"))b.addEventListener("click",()=>{const v=b.dataset.narrSet;st("narrator",v==="expanded"?null:v);tellNarr();press("[data-narr-set]",x=>x===b);say(msg.dataset.saved)});
const typing=get("narrator-typing")==="off"?"off":"on";press("[data-narr-typing]",b=>b.dataset.narrTyping===typing);
for(const b of document.querySelectorAll("[data-narr-typing]"))b.addEventListener("click",()=>{st("narrator-typing",b.dataset.narrTyping==="off"?"off":null);press("[data-narr-typing]",x=>x===b);say(msg.dataset.saved)});
document.getElementById("set-reset").addEventListener("click",()=>{touched=true;for(const k of ["theme","clock","chart-cursor","gamma-view","gamma-expiry-view","whale-gex","narrator","narrator-typing","narrator-book"])st(k,null);showTheme("night");press("[data-clock]",b=>b.dataset.clock==="local");press("[data-cursor-mode]",b=>b.dataset.cursorMode==="cross");press("[data-narr-set]",b=>b.dataset.narrSet==="expanded");press("[data-narr-typing]",b=>b.dataset.narrTyping==="on");tellNarr();dispatchEvent(new Event("airrates:clock"));say(msg.dataset.reset);pushTheme(null)});
pullTheme();
})();`;

export function settings(data: { overview: Overview; now: number }): string {
  const themes = [
    ...THEMES.map(
      (t) =>
        `<button type="button" class="set-theme" data-theme="${t.id}" aria-pressed="false">${swatch(t.vars)}<b>${trMsg(t.name)}</b><small>${trMsg(t.note)}</small></button>`,
    ),
    `<button type="button" class="set-theme" data-theme="${SYSTEM_THEME}" aria-pressed="false"><span class="set-swatch" aria-hidden="true" style="background:linear-gradient(135deg,${THEMES[1]?.vars["--bg"]} 50%,${THEMES[0]?.vars["--bg"]} 50%)"></span><b>${tr("System")}</b><small>${tr("Day or Night, as your device is set")}</small></button>`,
  ].join("");
  const languages = LOCALES.map(
    (locale) =>
      `<a href="${switchHref(locale, "/settings")}" hreflang="${LOCALE_INFO[locale].htmlLang}" lang="${LOCALE_INFO[locale].htmlLang}"${locale === currentLocale() ? ' aria-current="true"' : ""}>${esc(LOCALE_INFO[locale].name)}</a>`,
  ).join("");
  return layout({
    title: tr("Settings"),
    description: tr(
      "Your settings on airrates: theme, clock, chart cursor, language and keyboard.",
    ),
    path: "/settings",
    overview: data.overview,
    now: data.now,
    body: `<style>${CSS}</style>
${helpHeading("h1", tr("Settings"), "settings", `<p>${tr("Each choice is kept in this browser. A signed-in member's theme is also saved to their member account, so the member area and their other devices use it; without a login it stays in this browser. Clearing the site's data resets the browser's copy.")}</p>`)}
<div class="set-list">
<section class="set-row"><h2>${tr("Theme")}</h2><p>${tr("The colours of every page. Saved to your member account when you are signed in, and in this browser either way. Charts take the new colours from the next page you open.")}</p><div class="set-themes">${themes}</div></section>
<section class="set-row"><h2>${tr("Clock")}</h2><p>${tr("The clock in the header, and the times on charts and tables.")}</p><div class="set-choice"><button type="button" data-clock="local" aria-pressed="false">${tr("Local time")}</button><button type="button" data-clock="utc" aria-pressed="false">UTC</button></div></section>
<section class="set-row"><h2>${tr("Chart cursor")}</h2><p>${tr("What follows the pointer on a chart: a crosshair with the value on each axis, or the whole bar lit.")}</p><div class="set-choice"><button type="button" data-cursor-mode="cross" aria-pressed="false">${trLabel("cross")}</button><button type="button" data-cursor-mode="bar" aria-pressed="false">${trLabel("bar")}</button></div></section>
<section class="set-row"><h2>${tr("Market narrator")}</h2><p>${tr("The running commentary between the header and the menu: where price sits against the gamma flip and the walls of the BTC and ETH option books, written as they move. Open, folded to one line, or off.")}</p><div class="set-choice"><button type="button" data-narr-set="expanded" aria-pressed="false">${trLabel("expanded")}</button><button type="button" data-narr-set="collapsed" aria-pressed="false">${trLabel("collapsed")}</button><button type="button" data-narr-set="off" aria-pressed="false">${trLabel("off")}</button></div></section>
<section class="set-row"><h2>${tr("Narrator typing")}</h2><p>${tr("Each new line types itself out. Off shows it whole at once.")}</p><div class="set-choice"><button type="button" data-narr-typing="on" aria-pressed="false">${trLabel("on")}</button><button type="button" data-narr-typing="off" aria-pressed="false">${trLabel("off")}</button></div></section>
<section class="set-row"><h2>${tr("Language")}</h2><p>${tr("The site's language, kept for this browser.")}</p><div class="set-choice">${languages}</div></section>
<section class="set-row"><h2>${tr("Keyboard")}</h2><p>${tr("Every shortcut on the site. Members remap them into profiles kept on their account.")}</p><div class="set-choice"><a href="/keys">${keyboardIcon()} ${trLabel("keyboard shortcuts")}</a></div></section>
<section class="set-row"><h2>${tr("Reset")}</h2><p>${tr("Back to the defaults: Night, local time, the crosshair, the narrator open and typing, and every chart's own view.")}</p><div class="set-choice"><button type="button" id="set-reset">${trLabel("reset settings")}</button></div></section>
</div>
<p class="set-msg" id="set-msg" aria-live="polite" data-saved="${esc(tr("Saved in this browser."))}" data-reset="${esc(tr("Back to the defaults."))}"></p>
<script>${SCRIPT}</script>`,
  });
}
