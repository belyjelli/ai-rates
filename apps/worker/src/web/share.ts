/**
 * Two ways out of a page and onto X, both in the masthead so every page has them in one place:
 *
 *   ⇪ chart  the chart in view, redrawn onto a 1600×900 card (X's own 16:9, so the timeline shows
 *            it uncropped) with the title, the legend, the axes and the address it came from.
 *   ❝ cite   one line worth quoting, picked from what the page itself says, with a link back to
 *            the exact page, venue and filters it was read on.
 *
 * Modelled on askthetape.com's "Share your line" and "Cite / embed" dialogs, in this site's terms.
 *
 * A SIGNED-IN MEMBER's existing referral code rides on the link as `rc` and in the post text; the
 * page's handoff script passes it to the member sign-up links as `ref`. A visitor without a code
 * shares a plain link: no source tag is added for anyone.
 *
 * WHERE THE LINES COME FROM. The server marks each quotable figure with `citeMark`, inside the
 * region that live refresh replaces, so a line is always the page's current number and never one
 * the reader can no longer see. The dialog gathers every mark in document order; a page with none
 * falls back to its own heading and lede, so the button is never dead.
 *
 * WHY THE CHART IS REDRAWN rather than screenshotted: the plots are SVG stretched to their box with
 * HTML labels laid over them, so the script copies each SVG with its computed colours inlined
 * (a standalone SVG cannot read the page's CSS variables), rasterises it into the card, and draws
 * the labels at the same fractions of the box they sat at on screen. No library, no network.
 *
 * A PLOT DRAWN IN HTML, marked `data-share-plot` (the levels ladder, levels.ts: its lines and bands
 * are positioned boxes so they stay crisp), has no SVG to copy, so it is painted from its boxes
 * instead: each one's background as a fill and its borders and outline as rules, in stacking order,
 * and its labels written over them as on any plot. Without the mark it would not count as a chart.
 *
 * A TRADING CHART (kchart.ts, the Chart page) is a canvas drawn by Lightweight Charts beside its
 * figure, which then hides its own SVG panels. Its host hands over a picture of itself (`kcShot`),
 * re-rendered at the card's shape, and that is drawn in the plot area with the figure's title and
 * legend above it. Without this the card came out with a title, a legend and nothing under them.
 *
 * With no chart in view -- a table page, or a tab whose panel is hidden -- the chart button is
 * disabled rather than removed, so the masthead does not shift as the reader moves between tabs.
 */

import { esc } from "./format";
import { scriptStrings, tr, trLabel } from "./i18n";
import { icon } from "./icons";

/**
 * A quotable line, hidden, for the cite dialog to find. `text` is plain text: it is escaped here,
 * once. `href` is the page the line should link back to when it is not the page it sits on — a
 * table row naming one pair links to that pair's page.
 *
 * Place it INSIDE a `data-live` region, never on one: live refresh swaps the region's children,
 * so a mark on the region itself would keep quoting the number the page loaded with.
 */
export function citeMark(text: string, href?: string): string {
  return `<span hidden data-cite="${esc(text)}"${href ? ` data-cite-href="${esc(href)}"` : ""}></span>`;
}

/** A label rendered as HTML (an asset name with its class tag), back to the words it says. */
export const plainLabel = (html: string): string =>
  html
    .replace(/<[^>]+>/g, " ")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();

/**
 * The masthead's two buttons. The chart one starts disabled; the script enables it on a chart. On a
 * phone they show their icons alone (SHARE_CSS), leaving the row's width to the market count beside
 * them, which a longer language's labels would otherwise cut to a letter; aria-label keeps the name.
 */
export const shareBar = (): string =>
  `<span class="share-acts"><button type="button" class="share-btn" data-share-chart disabled title="${tr("Share the chart in view as an image sized for X")}" aria-label="${trLabel("chart")}">${icon("share")}<span class="share-lbl"> ${trLabel("chart")}</span></button><button type="button" class="share-btn" data-share-cite title="${tr("Quote this page's best line, with a link back to it")}" aria-label="${tr("cite")}">${icon("quote")}<span class="share-lbl"> ${tr("cite")}</span></button></span>`;

/**
 * Every word the script shows, in the reader's language. Handed in as one object at render time,
 * so the script itself stays free of interpolation apart from this one deliberate line.
 */
const shareStrings = () =>
  scriptStrings({
    chartTitle: tr("Share the chart in view as an image sized for X"),
    noChart: tr("No chart on this view"),
    close: tr("close"),
    copied: tr("Copied"),
    selectCopy: tr("Select + copy"),
    citeTitle: tr("Cite this page"),
    pick: tr("Pick the line · the page's own numbers, as they read now"),
    yourPost: tr("Your post · edit it freely"),
    backLink: tr("Back-link · this exact page, venue and filters"),
    copy: tr("Copy"),
    postX: tr("Post on X"),
    copyAll: tr("Copy line + link"),
    citeNote: tr(
      "Quote the number, link back to where it was read. Funding moves every minute, so the line says when it was true: {stamp}. Not financial advice.",
    ),
    referral: tr("Referral code: {code}"),
    left: tr("{count} characters left with the link"),
    sheet: tr("What settled. Not what might."),
    more: tr("+{count} more"),
    source: tr("public venue APIs · not financial advice"),
    shareTitle: tr("Share your line"),
    imageAlt: tr("chart image"),
    imageNote: tr(
      "Image · 1600 × 900, X's own 16:9 — shows uncropped in the timeline. Right-click or long-press to save.",
    ),
    copyImage: tr("Copy image"),
    download: tr("Download PNG"),
    viewLink: tr("Link · this exact view"),
    shareNote: tr(
      "Copy the image, press Post on X, paste it into the post. The card carries the address it came from; the link opens the same view. We never call direction — the numbers are the venues', the call is yours.",
    ),
    noImage: tr("The image could not be drawn in this browser"),
    blocked: tr("Copy blocked — download instead"),
  });

export const SHARE_CSS = `
.share-acts{display:flex;gap:4px;flex-shrink:0}
.share-btn{font:700 11px/14px var(--mono);text-transform:uppercase;letter-spacing:.04em;color:var(--muted);background:transparent;border:1px solid var(--rule);padding:0 6px;cursor:pointer;white-space:nowrap}
.share-btn:hover:not(:disabled){color:var(--accent);border-color:var(--accent)}
.share-btn:disabled{opacity:.35;cursor:not-allowed}
@media (max-width:480px){.share-lbl{display:none}}
.dlg{position:fixed;inset:0;background:rgba(0,0,0,.72);display:flex;align-items:center;justify-content:center;z-index:20;padding:16px}
.dlg .box{width:min(560px,100%);background:var(--panel);border:1px solid var(--rule);padding:16px;display:flex;flex-direction:column;gap:12px;box-shadow:0 18px 50px rgba(0,0,0,.6);max-height:92vh;overflow:auto}
.dlg .hd{display:flex;justify-content:space-between;align-items:baseline;gap:12px}
.dlg .hd b{font-size:15px;text-transform:uppercase;letter-spacing:.04em}
.dlg img{width:100%;display:block;background:var(--bg);border:1px solid var(--rule);aspect-ratio:16/9}
.dlg .row{display:flex;gap:8px;align-items:center}
.dlg .url{flex:1 1 auto;min-width:0;padding:6px 8px;background:var(--bg);border:1px solid var(--rule);color:var(--ink);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dlg small{color:var(--muted);text-transform:uppercase;letter-spacing:.04em;font-size:11px}
.dlg p{color:var(--muted);line-height:1.45}
.dlg .acts{display:flex;flex-wrap:wrap;gap:6px}
.dlg button.btn,.dlg a.btn{font:700 12px var(--mono);text-transform:uppercase;letter-spacing:.04em;color:var(--bg);background:var(--ink);border:1px solid var(--ink);padding:4px 10px;cursor:pointer;text-decoration:none}
.dlg .btn.ghost{background:transparent;color:var(--ink);border-color:var(--rule)}
.dlg .btn.x{background:var(--accent);border-color:var(--accent)}
.dlg .btn:hover{filter:brightness(1.15)}
.dlg .picks{display:flex;flex-direction:column;gap:4px}
.dlg .picks label{display:flex;gap:8px;align-items:flex-start;padding:6px 8px;border:1px solid var(--rule);cursor:pointer;line-height:1.4}
.dlg .picks label:has(input:checked){border-color:var(--accent);color:var(--ink)}
.dlg .picks input{margin:2px 0 0;accent-color:var(--accent)}
.dlg textarea{width:100%;min-height:92px;resize:vertical;background:var(--bg);color:var(--ink);border:1px solid var(--rule);padding:8px;font:13px/1.45 var(--mono)}
.dlg .count{text-align:right}
.dlg .count.over{color:var(--short)}
@media (max-width:560px){.brand small,.clock{display:none}}
`;

/**
 * The browser half, built at render time. String.raw so the regexes reach the page as written; no
 * template literals inside, so nothing in it is interpolated by accident -- except the one line that
 * hands over the words (shareStrings), which is JSON and carries no "${" of its own.
 */
export const shareScript = (): string => String.raw`(() => {
  const T = ${shareStrings()};
  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => [...(r || document).querySelectorAll(s)];
  const chartBtn = $("[data-share-chart]");
  const citeBtn = $("[data-share-cite]");
  if (!chartBtn || !citeBtn) return;
  const ga = (name, params) => { try { if (window.gtag) window.gtag("event", name, params || {}); } catch (e) {} };
  const escH = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const text = (el) => (el ? el.textContent.replace(/\s+/g, " ").trim() : "");
  // SVG elements have no offsetWidth, so a bare <svg> chart would read as hidden: measure the box instead.
  const shown = (el) => { if (!el || el.getClientRects().length === 0) return false; const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
  const W = 1600, H = 900, PAD = 64;
  const MONO = 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", monospace';
  const labelsOf = (p) => $$(":scope > :not(svg)", p).filter((l) => l instanceof HTMLElement);
  const css = (name, fallback) => getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback;

  // A signed-in member's existing referral code, read once. It is never generated here: a member who
  // has not made one shares the plain page link. The marker cookie only avoids the request for
  // visitors who are not members; the answer itself is decided by the member session.
  const refReady = (() => {
    if (!/(?:^|;\s*)airrates_member=1(?:;|$)/.test(document.cookie)) return Promise.resolve("");
    return fetch("https://member.airrates.net/api/referral", { credentials: "include", headers: { Accept: "application/json" } })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => (j && typeof j.code === "string" && /^[A-F0-9]{12}$/i.test(j.code) ? j.code.toUpperCase() : ""))
      .catch(() => "");
  })();

  // A page can carry its own pre-written X post (the backtest result). Add the same code to that
  // link when the member has one, so every share from the site reaches sign-up with it.
  refReady.then((code) => {
    if (!code) return;
    for (const a of $$("a[data-share-referral]")) {
      try {
        const u = new URL(a.href);
        const target = new URL(u.searchParams.get("url"));
        target.searchParams.set("rc", code);
        u.searchParams.set("url", target.toString());
        const text = u.searchParams.get("text") || "";
        if (!text.includes(code)) u.searchParams.set("text", text + "\n\n" + T.referral.replace("{code}", code));
        a.href = u.toString();
      } catch (e) {}
    }
  });

  // A figure's trading chart, when one has replaced its SVG panels (kchart.ts): the host beside it.
  const tradingChart = (f) => {
    const anchor = f.parentElement;
    const host = anchor && anchor.classList.contains("kc-on") ? $(".kc-host", anchor) : null;
    return host && typeof host.kcShot === "function" && shown(host) ? host : null;
  };
  // Every figure in main drawing an SVG or an HTML plot and visible now; the one nearest the middle
  // of the viewport is the one the reader is looking at, measured with its trading chart if it has one.
  const charts = () => $$("main figure").filter((f) => ($("svg", f) || $("[data-share-plot]", f)) && shown(f));
  const pickChart = () => {
    const mid = innerHeight / 2;
    let best = null, gap = Infinity;
    for (const f of charts()) {
      const r = (tradingChart(f) ? f.parentElement : f).getBoundingClientRect();
      const d = r.top <= mid && r.bottom >= mid ? 0 : Math.min(Math.abs(r.top - mid), Math.abs(r.bottom - mid));
      if (d < gap) { gap = d; best = f; }
    }
    return best;
  };
  const sync = () => {
    const n = charts().length;
    chartBtn.disabled = n === 0;
    chartBtn.title = n ? T.chartTitle : T.noChart;
  };
  let queued = false;
  const later = () => { if (!queued) { queued = true; requestAnimationFrame(() => { queued = false; sync(); }); } };
  const main = $("main");
  if (main) new MutationObserver(later).observe(main, { childList: true, subtree: true, attributes: true, attributeFilter: ["hidden"] });
  addEventListener("resize", later);
  addEventListener("hashchange", later);
  sync();

  // The link back: this page, its filters and tab. A signed-in member's referral code rides in "rc",
  // which the page hands to the member sign-up links. No source tag is added when there is no code:
  // a plain share stays a plain link.
  const backLink = (href, code) => {
    const u = new URL(href || location.href, location.href);
    if (code) u.searchParams.set("rc", code);
    return u.toString();
  };
  const withRef = (line, code) => (code ? line + "\n\n" + T.referral.replace("{code}", code) : line);
  const stamp = () => new Date().toISOString().slice(0, 16).replace("T", " ") + " UTC";

  const dialog = (label, inner) => {
    const old = $(".dlg");
    if (old) old.remove();
    const dlg = document.createElement("div");
    dlg.className = "dlg";
    dlg.innerHTML = '<div class="box" role="dialog" aria-modal="true" aria-label="' + escH(label) + '"><div class="hd"><b>' + escH(label) + '</b><button type="button" class="btn ghost" data-x>' + escH(T.close) + "</button></div>" + inner + "</div>";
    document.body.appendChild(dlg);
    const close = () => { dlg.remove(); removeEventListener("keydown", onKey); };
    const onKey = (e) => { if (e.key === "Escape") close(); };
    addEventListener("keydown", onKey);
    dlg.addEventListener("click", (e) => { if (e.target === dlg || e.target.closest("[data-x]")) close(); });
    const x = $("[data-x]", dlg);
    if (x) x.focus();
    return dlg;
  };
  const copyText = async (button, value, kind) => {
    ga("share_copy", { kind });
    try { await navigator.clipboard.writeText(value); button.textContent = T.copied; }
    catch (e) {
      const t = button.parentElement.querySelector(".url,textarea");
      if (t) { const r = document.createRange(); r.selectNodeContents(t); const s = getSelection(); s.removeAllRanges(); s.addRange(r); }
      button.textContent = T.selectCopy;
    }
  };
  const postOnX = (line, link, kind, code) => {
    ga("share_x", { kind });
    open("https://x.com/intent/post?text=" + encodeURIComponent(withRef(line, code)) + "&url=" + encodeURIComponent(link), "_blank", "noopener");
  };

  // ---- cite -----------------------------------------------------------------------------------

  const lines = () => {
    const seen = new Set();
    const out = [];
    for (const el of $$("main [data-cite]")) {
      const t = (el.dataset.cite || "").trim();
      if (!t || seen.has(t)) continue;
      seen.add(t);
      out.push({ text: t, href: el.dataset.citeHref || "" });
    }
    if (out.length === 0) {
      const h = text($("main h1"));
      // The page's explanation: under its title, or in the "?" panel beside it (help.ts).
      const lede = text($("main .lede") || $("main .help-body p")).split(/(?<=\.)\s|(?<=。)/)[0] || "";
      const t = h && lede ? h + ": " + lede : h || lede || document.title;
      out.push({ text: t, href: "" });
    }
    return out.slice(0, 6);
  };
  // X counts any link as 23 characters, plus the space before it.
  const room = (t) => 280 - 24 - [...t].length;

  citeBtn.addEventListener("click", async () => {
    const code = await refReady;
    const picks = lines();
    ga("cite_open", { lines: picks.length });
    const list = picks.map((p, i) => '<label><input type="radio" name="cite" value="' + i + '"' + (i === 0 ? " checked" : "") + "><span>" + escH(p.text) + "</span></label>").join("");
    const dlg = dialog(T.citeTitle,
      (picks.length > 1 ? "<div><small>" + escH(T.pick) + '</small></div><div class="picks">' + list + "</div>" : "") +
      "<div><small>" + escH(T.yourPost) + '</small><textarea data-line></textarea><div class="count"><small data-count></small></div></div>' +
      "<div><small>" + escH(T.backLink) + '</small><div class="row"><span class="url" data-link></span><button type="button" class="btn ghost" data-copy-link>' + escH(T.copy) + "</button></div></div>" +
      '<div class="acts"><button type="button" class="btn x" data-post>' + escH(T.postX) + '</button><button type="button" class="btn" data-copy-all>' + escH(T.copyAll) + "</button></div>" +
      "<p>" + escH(T.citeNote).replace("{stamp}", escH(stamp())) + "</p>");
    const area = $("[data-line]", dlg), count = $("[data-count]", dlg), linkEl = $("[data-link]", dlg);
    let link = "";
    const choose = (i) => {
      const p = picks[i] || picks[0];
      area.value = p.text;
      link = backLink(p.href, code);
      linkEl.textContent = link;
      recount();
    };
    const recount = () => {
      const left = room(withRef(area.value, code));
      count.textContent = T.left.replace("{count}", left);
      count.parentElement.classList.toggle("over", left < 0);
    };
    area.addEventListener("input", recount);
    $$("input[name=cite]", dlg).forEach((r) => r.addEventListener("change", () => choose(Number(r.value))));
    choose(0);
    $("[data-copy-link]", dlg).onclick = (e) => copyText(e.currentTarget, link, "cite_link");
    $("[data-copy-all]", dlg).onclick = (e) => copyText(e.currentTarget, withRef(area.value.trim(), code) + "\n" + link, "cite_line");
    $("[data-post]", dlg).onclick = () => postOnX(area.value.trim(), link, "cite", code);
  });

  // ---- chart image ----------------------------------------------------------------------------

  // Colours live in CSS variables a standalone SVG cannot see, so each shape carries its computed
  // paint inline. Hover furniture (cursor, hover band) is dropped: the card is the whole chart.
  const PAINT = ["fill", "fill-opacity", "stroke", "stroke-width", "stroke-opacity", "stroke-dasharray", "stroke-linecap", "stroke-linejoin", "opacity", "shape-rendering"];
  const svgImage = (svg, w, h, grow) => {
    const clone = svg.cloneNode(true);
    const src = [svg, ...svg.querySelectorAll("*")];
    const dst = [clone, ...clone.querySelectorAll("*")];
    const drop = [];
    src.forEach((el, i) => {
      const c = dst[i];
      const cs = getComputedStyle(el);
      const cls = el.getAttribute("class") || "";
      if (cs.display === "none" || cs.visibility === "hidden" || /cursor|slot-band|slot-mark/.test(cls)) { if (i) drop.push(c); return; }
      let style = "";
      for (const p of PAINT) {
        let v = cs.getPropertyValue(p);
        if (!v) continue;
        if (p === "stroke-width" && cs.getPropertyValue("vector-effect") === "non-scaling-stroke") v = (parseFloat(v) * grow).toFixed(2) + "px";
        style += p + ":" + v + ";";
      }
      if (cs.getPropertyValue("vector-effect") === "non-scaling-stroke") style += "vector-effect:non-scaling-stroke;";
      c.setAttribute("style", style);
      c.removeAttribute("class");
    });
    drop.forEach((c) => c.remove());
    clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
    clone.setAttribute("width", String(Math.round(w)));
    clone.setAttribute("height", String(Math.round(h)));
    return new Promise((ok) => {
      const img = new Image();
      img.onload = () => ok(img);
      img.onerror = () => ok(null);
      img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(new XMLSerializer().serializeToString(clone));
    });
  };

  // An HTML plot's boxes onto the card at (x0, y0, w, h): a fill for each background, a rule for
  // each border and outline, dashed or dotted as on screen, lowest z-index first and document order
  // within one. The labels are written afterwards, over all of it, as they sit on screen.
  const paintHtml = (g, p, x0, y0, w, h) => {
    const R = p.getBoundingClientRect();
    const sx = w / R.width, sy = h / R.height;
    const z = (el) => { const v = parseInt(getComputedStyle(el).zIndex, 10); return Number.isFinite(v) ? v : 0; };
    const boxes = $$("*", p).filter((el) => el instanceof HTMLElement && shown(el)).map((el, i) => [el, i]);
    boxes.sort((a, b) => z(a[0]) - z(b[0]) || a[1] - b[1]);
    const clear = (c) => !c || c === "transparent" || c === "rgba(0, 0, 0, 0)";
    const rule = (width, style, color, ax, ay, bx, by) => {
      if (!(width > 0) || style === "none" || style === "hidden" || clear(color)) return;
      const lw = Math.max(1, width * Math.min(2.5, sy));
      g.strokeStyle = color; g.lineWidth = lw;
      g.setLineDash(style === "dashed" ? [lw * 4, lw * 3] : style === "dotted" ? [lw, lw * 2] : []);
      g.beginPath(); g.moveTo(ax, ay); g.lineTo(bx, by); g.stroke();
    };
    g.font = "400 16px " + MONO;
    for (const [el] of boxes) {
      const s = getComputedStyle(el);
      const r = el.getBoundingClientRect();
      let bx = x0 + (r.left - R.left) * sx, bw = r.width * sx;
      const by = y0 + (r.top - R.top) * sy, bh = r.height * sy;
      // A label's box behind it, widened to the card's own text, which is set larger than the
      // page's: a rule passing under the label must not show through its first letters.
      const label = el.parentElement === p ? text(el) : "";
      if (label) {
        const tw = g.measureText(label).width + 12;
        if (tw > bw) { bx -= (tw - bw) / 2; bw = tw; }
      }
      const alpha = parseFloat(s.opacity);
      g.globalAlpha = Number.isFinite(alpha) ? alpha : 1;
      if (!clear(s.backgroundColor)) { g.fillStyle = s.backgroundColor; g.fillRect(bx, by, bw, bh); }
      const side = (name) => [parseFloat(s.getPropertyValue("border-" + name + "-width")), s.getPropertyValue("border-" + name + "-style"), s.getPropertyValue("border-" + name + "-color")];
      rule(...side("top"), bx, by, bx + bw, by);
      rule(...side("bottom"), bx, by + bh, bx + bw, by + bh);
      rule(...side("left"), bx, by, bx, by + bh);
      rule(...side("right"), bx + bw, by, bx + bw, by + bh);
      const ow = parseFloat(s.outlineWidth);
      if (ow > 0 && s.outlineStyle !== "none") {
        const o = [ow, s.outlineStyle, s.outlineColor];
        rule(...o, bx, by, bx + bw, by);
        rule(...o, bx, by + bh, bx + bw, by + bh);
        rule(...o, bx, by, bx, by + bh);
        rule(...o, bx + bw, by, bx + bw, by + bh);
      }
    }
    g.globalAlpha = 1; g.setLineDash([]);
  };

  const fit = (g, s, max) => {
    if (g.measureText(s).width <= max) return s;
    while (s.length > 4 && g.measureText(s + "…").width > max) s = s.slice(0, -1);
    return s + "…";
  };

  const render = async (fig) => {
    const cv = document.createElement("canvas");
    cv.width = W; cv.height = H;
    const g = cv.getContext("2d");
    const C = { bg: css("--bg", "#000"), ink: css("--ink", "#d8d8d8"), mut: css("--muted", "#7a7a7a"), dim: css("--dim", "#494949"), rule: css("--rule", "#242424"), acc: css("--accent", "#c8f5a8") };
    g.fillStyle = C.bg; g.fillRect(0, 0, W, H);
    g.fillStyle = C.acc; g.fillRect(0, 0, W, 6);
    g.textBaseline = "alphabetic";

    // Masthead: the brand left, the moment right.
    g.font = "700 22px " + MONO; g.fillStyle = C.ink; g.fillText("AIRRATES", PAD, 58);
    const bw = g.measureText("AIRRATES").width;
    g.font = "400 18px " + MONO; g.fillStyle = C.mut; g.fillText(T.sheet, PAD + bw + 14, 58);
    g.textAlign = "right"; g.fillText(stamp(), W - PAD, 58); g.textAlign = "left";

    // Title: the chart's own, else its caption, else the page heading.
    const own = fig.dataset.shareTitle || text($(".fchart-title", fig));
    const title = own || text($("figcaption", fig)) || text($("main h1")) || document.title;
    g.font = "700 38px " + MONO; g.fillStyle = C.ink;
    g.fillText(fit(g, title, W - 2 * PAD), PAD, 118);

    // Legend: every key still switched on, with its swatch.
    let lx = PAD, ly = 160;
    g.font = "400 18px " + MONO;
    // The cursor switch sits in the keys row but is a control, not a key; a hidden key is not on the chart.
    const keys = $$(".fchart-keys > *", fig).filter((k) => { const box = $("input[type=checkbox]", k); return !(box && !box.checked) && !k.classList.contains("slot-modes") && shown(k) && text(k); });
    if (fig.dataset.shareTitle && keys.length === 0) {
      const sub = text($("figcaption", fig));
      if (sub) { g.fillStyle = C.mut; g.fillText(fit(g, sub, W - 2 * PAD), PAD, ly); }
    }
    for (let ki = 0; ki < keys.length; ki++) {
      const k = keys[ki];
      const label = text(k);
      const sw = $("i", k);
      const w = g.measureText(label).width + (sw ? 26 : 0);
      if (lx + w > W - PAD) { lx = PAD; ly += 28; }
      // Three rows at most; say how many were left off rather than dropping them silently.
      if (ly > 216 || (ly > 188 && lx + w + g.measureText(T.more.replace("{count}", "99")).width + 28 > W - PAD && ki < keys.length - 1)) {
        g.fillStyle = C.dim; g.fillText(T.more.replace("{count}", keys.length - ki), lx, ly);
        break;
      }
      if (sw) {
        const s = getComputedStyle(sw);
        const bg = s.backgroundColor, bc = s.borderTopColor;
        g.fillStyle = bg && bg !== "rgba(0, 0, 0, 0)" && bg !== "transparent" ? bg : bc || C.mut;
        g.fillRect(lx, ly - 13, 16, 14);
        lx += 24;
      }
      g.fillStyle = C.mut; g.fillText(label, lx, ly);
      lx += g.measureText(label).width + 28;
    }

    const top = ly + 34, bottom = H - 96;

    // A trading chart draws its own axes and labels, so its picture takes the whole plot area. It is
    // rendered at two thirds of the card's pixels and scaled up, so its 11px labels read as ~16px.
    const trading = tradingChart(fig);
    if (trading) {
      const w = W - 2 * PAD, h = bottom - top + 40;
      let shot = null;
      try { shot = trading.kcShot((w * 2) / 3, (h * 2) / 3); } catch (e) {}
      if (shot) g.drawImage(shot, PAD, top, w, h);
    }

    // Plots: each stretched SVG and the labels laid over it, stacked by their on-screen heights.
    const plots = trading ? [] : $$(".fchart-plot, [data-share-plot]", fig).filter(shown);
    const parts = trading || plots.length ? plots : $$("svg", fig).filter(shown);
    const hasLeft = parts.some((p) => labelsOf(p).some((l) => { const r = l.getBoundingClientRect(), R = p.getBoundingClientRect(); return shown(l) && r.right <= R.left + 2; }));
    const hasRight = parts.some((p) => labelsOf(p).some((l) => { const r = l.getBoundingClientRect(), R = p.getBoundingClientRect(); return shown(l) && r.left >= R.right - 2; }));
    // A chart with no HTML labels of its own can hand over its y-axis: "fraction of its height:label", pipe-separated.
    const yAxis = (fig.dataset.shareY || "").split("|").map((a) => a.split(":")).filter((a) => a.length === 2 && Number.isFinite(Number(a[0])));
    const x0 = PAD + (hasLeft || yAxis.length ? 110 : 0), x1 = W - PAD - (hasRight ? 110 : 0);
    const heights = parts.map((p) => p.getBoundingClientRect().height || 1);
    const gaps = 40 * (parts.length - 1) + 30;
    const scale = (bottom - top - gaps) / heights.reduce((a, b) => a + b, 0);
    let y = top;
    for (let i = 0; i < parts.length; i++) {
      const p = parts[i];
      const R = p.getBoundingClientRect();
      const h = heights[i] * scale, w = x1 - x0;
      const svg = p.tagName.toLowerCase() === "svg" ? p : $("svg", p);
      if (svg) {
        const grow = Math.max(1, Math.min(2.5, Math.min(w / R.width, h / R.height)));
        const img = await svgImage(svg, w, h, grow);
        if (img) g.drawImage(img, x0, y, w, h);
      } else if (p.hasAttribute("data-share-plot")) {
        paintHtml(g, p, x0, y, w, h);
      }
      g.font = "400 16px " + MONO;
      for (const l of labelsOf(p)) {
        if (!shown(l)) continue;
        const t = text(l);
        if (!t) continue;
        const r = l.getBoundingClientRect();
        const fx = (r.left + r.width / 2 - R.left) / R.width;
        const fy = (r.top + r.height / 2 - R.top) / R.height;
        g.fillStyle = getComputedStyle(l).color || C.mut;
        if (r.right <= R.left + 2) { g.textAlign = "right"; g.fillText(t, x0 - 12, y + fy * h + 6); }
        else if (r.left >= R.right - 2) { g.textAlign = "left"; g.fillText(t, x1 + 12, y + fy * h + 6); }
        else if (fy > 1) { g.textAlign = "center"; g.fillText(t, x0 + fx * w, y + h + 24); }
        else { g.textAlign = "center"; g.fillText(t, x0 + fx * w, y + fy * h + 6); }
        g.textAlign = "left";
      }
      if (i === 0) {
        g.font = "400 16px " + MONO; g.fillStyle = C.mut; g.textAlign = "right";
        for (const [f, label] of yAxis) g.fillText(label, x0 - 12, y + Number(f) * h + 6);
        g.textAlign = "left";
      }
      y += h + 40;
    }

    // Footer: where it came from, and that it is not advice.
    g.fillStyle = C.rule; g.fillRect(PAD, H - 64, W - 2 * PAD, 1);
    g.font = "700 18px " + MONO; g.fillStyle = C.acc;
    g.fillText(fit(g, location.host + location.pathname, W / 2), PAD, H - 30);
    g.font = "400 16px " + MONO; g.fillStyle = C.dim; g.textAlign = "right";
    g.fillText(T.source, W - PAD, H - 30);
    g.textAlign = "left";
    return cv;
  };

  chartBtn.addEventListener("click", async () => {
    const fig = pickChart();
    if (!fig) { sync(); return; }
    ga("share_chart_open", { page: location.pathname });
    const code = await refReady;
    const link = backLink(undefined, code);
    const title = fig.dataset.shareTitle || text($(".fchart-title", fig)) || text($("main h1")) || document.title;
    const cite = lines()[0];
    const line = cite ? cite.text : title;
    const dlg = dialog(T.shareTitle,
      '<img alt="' + escH(T.imageAlt) + '" data-img>' +
      "<small>" + escH(T.imageNote) + "</small>" +
      '<div class="acts"><button type="button" class="btn x" data-post>' + escH(T.postX) + '</button><button type="button" class="btn" data-copy-img>' + escH(T.copyImage) + '</button><button type="button" class="btn ghost" data-dl>' + escH(T.download) + "</button></div>" +
      "<div><small>" + escH(T.viewLink) + '</small><div class="row"><span class="url">' + escH(link) + '</span><button type="button" class="btn ghost" data-copy-link>' + escH(T.copy) + "</button></div></div>" +
      "<p>" + escH(T.shareNote) + "</p>");
    const imgEl = $("[data-img]", dlg);
    let blob = null;
    const cv = await render(fig);
    const ready = new Promise((ok) => cv.toBlob((b) => ok(b), "image/png"));
    ready.then((b) => { blob = b; if (b) imgEl.src = URL.createObjectURL(b); else imgEl.alt = T.noImage; });
    $("[data-copy-link]", dlg).onclick = (e) => copyText(e.currentTarget, link, "chart_link");
    $("[data-post]", dlg).onclick = () => postOnX(line, link, "chart", code);
    $("[data-dl]", dlg).onclick = async () => {
      const b = blob || (await ready);
      if (!b) return;
      ga("share_chart_download", {});
      const a = document.createElement("a");
      a.href = URL.createObjectURL(b);
      a.download = "airrates-" + (location.pathname.replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "") || "home") + ".png";
      a.click();
    };
    $("[data-copy-img]", dlg).onclick = async (e) => {
      const button = e.currentTarget;
      ga("share_chart_copy", {});
      try {
        // A promise, not a blob: Safari only allows the write inside the click's own task.
        await navigator.clipboard.write([new ClipboardItem({ "image/png": ready })]);
        button.textContent = T.copied;
      } catch (err) { button.textContent = T.blocked; }
    };
  });
})();`;

/**
 * Takes a referral code from a shared public page and carries it into the member site's sign-up
 * links. The share dialog puts the code in `rc` so it does not mix with `ref`, the page-view source
 * tag; this script maps it to the member form's `ref`. Session storage keeps it while the reader
 * moves between pages, and a signed-in member is skipped so they cannot refer themselves.
 */
export const referralHandoffScript = (): string => String.raw`(() => {
  if (/(?:^|;\s*)airrates_member=1(?:;|$)/.test(document.cookie)) return;
  const KEY = "airrates_ref";
  const CODE = /^[A-F0-9]{12}$/i;
  const params = new URLSearchParams(location.search);
  const raw = params.get("rc") || params.get("ref") || "";
  let code = CODE.test(raw) ? raw.toUpperCase() : "";
  try {
    if (code) sessionStorage.setItem(KEY, code);
    else code = (sessionStorage.getItem(KEY) || "").toUpperCase();
  } catch (e) {}
  if (!CODE.test(code)) return;
  for (const a of document.querySelectorAll('a[href*="member.airrates.net/member/signup"]')) {
    try {
      const u = new URL(a.href);
      u.searchParams.set("ref", code);
      a.href = u.toString();
    } catch (e) {}
  }
})();`;
