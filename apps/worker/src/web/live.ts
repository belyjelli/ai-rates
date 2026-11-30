/**
 * Live refresh for the data pages: re-fetch the page's own URL, swap in the regions that changed,
 * and flash the cells whose displayed value moved.
 *
 * The page itself rather than a JSON feed, because the server stays the only place a number is
 * formatted: a refreshed cell can never read differently from a reload. The edge cache absorbs the
 * polling, so a thousand open tabs still cost one query per URL per 30 s, and on the wire the pages
 * are 5–15 kB brotli — a bespoke diff feed would barely beat that and would duplicate every format.
 *
 * Markup contract, set by pages.ts and layout.ts:
 *   body[data-rendered]  render time; an unchanged stamp means the edge served the same copy
 *   [data-live="name"]   a region replaced wholesale on refresh (a tbody, the hero, the status line)
 *   [data-k]             a row's identity, so a re-sorted table still matches row to row: a tr, or
 *                        a link in a picker's list (cvd.ts), whose children are its cells
 *   td[data-c]           a column's identity where columns can move (the rates grid's venues)
 *   [data-u]             one figure flashed on its own: inside a row it is scoped to that row, and
 *                        its text is left out of the enclosing cell's or unit's comparison
 *   [data-member-live]   a tab members refresh faster (web/whale-map.ts): see MEMBER LIVE below
 *
 * MEMBER LIVE. A tab holding [data-member-live] asks the member site for a live pass naming the asset
 * and floor it shows (data-base, data-class, data-floor). A signed-in member gets one and the tab is
 * then refreshed every 10 s with the pass in a header (app/live-pass.ts checks it), its
 * [data-live-on] line shown in place of [data-live-off]; the pass is renewed every two minutes while
 * the tab stays shown, and the collector re-reads the tab's nearest accounts while it lasts. Signed
 * out, or with the member site not answering, the tab keeps the ordinary refresh.
 */

export type Change = "up" | "down" | "text" | "new";

/**
 * The number a cell shows, read back from its text, or null when the text is not a single figure.
 * Reading what is displayed rather than a raw attribute keeps the flash honest: it fires only when
 * the reader can see the value move, never on drift below the displayed precision.
 *
 * Embedded in the page via toString, so it must not reference anything outside its own body.
 */
export function parseShown(text: string): number | null {
  const shown = text.replace(/,/g, "").trim();
  // The momentum column's word for no change, in every language the site has (pages.ts's "flat");
  // i18n.test.ts fails if a catalog's word is missing here. A list, because this runs in the browser
  // through toString and cannot look a translation up.
  if (["flat", "持平", "横ばい", "보합", "флэт", "lateral", "seitwärts", "ทรงตัว"].includes(shown))
    return 0;
  const match = /^([+−↑↓-])?\s*\$?(\d+(?:\.\d+)?)\s*([kMB])?[%h×m]?$/.exec(shown);
  if (!match) return null;
  const scale = match[3] === "B" ? 1e9 : match[3] === "M" ? 1e6 : match[3] === "k" ? 1e3 : 1;
  const value = Number(match[2]) * scale;
  return match[1] === "−" || match[1] === "-" || match[1] === "↓" ? -value : value;
}

/**
 * Which units changed between two renders, and which way. A key present only after the refresh is
 * "new"; a key that vanished needs nothing, since its element is already gone. An empty `before`
 * reports nothing, so a region that was empty never lights up wholesale.
 *
 * `parse` is a parameter rather than an import for the same reason as above: the page script gets
 * this function's source, not its module.
 */
export function changes(
  before: ReadonlyMap<string, string>,
  after: ReadonlyMap<string, string>,
  parse: (text: string) => number | null,
): [string, Change][] {
  const found: [string, Change][] = [];
  if (before.size === 0) return found;
  for (const [key, text] of after) {
    const previous = before.get(key);
    if (previous === undefined) {
      found.push([key, "new"]);
      continue;
    }
    if (previous === text) continue;
    const from = parse(previous);
    const to = parse(text);
    found.push([
      key,
      from === null || to === null || from === to ? "text" : to > from ? "up" : "down",
    ]);
  }
  return found;
}

/**
 * The browser half. String.raw so the regexes and escapes reach the page exactly as written.
 *
 * Direction colours: a rise flashes green, a fall red, both at the same ~58% alpha so neither reads
 * louder. The flash is brief and fades back to the cell's own tone. On the rates grid it is a
 * border in the same colours, solid, because that grid's fills already mean funding. A change that
 * is not a comparable figure (a leg moving venue, say) flashes a faint neutral white instead.
 */
export const LIVE_SCRIPT = String.raw`(() => {
  const parseShown = ${parseShown};
  const changes = ${changes};
  if (!document.querySelector("main [data-live]") || !window.DOMParser) return;

  const PERIOD = 30e3; // the pages' edge max-age
  // The page's ink at an alpha, so a flash shows on a light theme as on Night.
  const ink = getComputedStyle(document.documentElement).getPropertyValue("--ink-rgb").trim() || "216,216,216";
  const TINT = { up: "#00ff8893", down: "#ff475793", text: "rgba(" + ink + ",.16)", new: "rgba(" + ink + ",.1)" };
  const EDGE = { up: "#00ff88", down: "#ff4757", text: "rgba(" + ink + ",.6)", new: "rgba(" + ink + ",.4)" };
  const still = matchMedia("(prefers-reduced-motion: reduce)");
  let rendered = document.body.dataset.rendered;
  // The deployed commit this page was built from. Refreshes only swap regions, never the page's CSS or
  // this script, so a tab opened before a deploy would keep an old layout for as long as it stays open.
  const build = document.body.dataset.build || "";
  let pending = null, pendingFor = "", heldSince = 0, timer = 0, controller = null, lastPoll = 0, failures = 0;
  // The address without its fragment: what a poll fetched, compared with where the page is now. A
  // page can move under a poll in flight (the CVD interval switch uses pushState), and a copy of the
  // address it left must never be painted over the one it moved to.
  const address = () => location.href.split("#")[0];

  // Clocks tick every second on their own, so their text is never evidence of new data. A nested
  // [data-u] is its own unit, so it is left out too: an open-interest figure moving inside a leg
  // cell flashes that figure with a direction, not the whole cell as neutral text.
  const signature = (el) => {
    if (!el.querySelector("time, [data-u]")) return el.textContent.replace(/\s+/g, " ").trim();
    const copy = el.cloneNode(true);
    for (const t of copy.querySelectorAll("time, [data-u]")) t.remove();
    return copy.textContent.replace(/\s+/g, " ").trim();
  };
  const units = (region) => {
    const found = new Map();
    for (const row of region.querySelectorAll("[data-k]")) {
      let i = 0;
      for (const cell of row.children) found.set(row.dataset.k + "\t" + (cell.dataset.c ?? i), cell), i++;
      // Scoped to the row, since every row carries the same unit names.
      for (const el of row.querySelectorAll("[data-u]")) found.set(row.dataset.k + "\tu\t" + el.dataset.u, el);
    }
    for (const el of region.querySelectorAll("[data-u]")) if (!el.closest("[data-k]")) found.set("u\t" + el.dataset.u, el);
    return found;
  };
  const texts = (map) => new Map([...map].map(([key, el]) => [key, signature(el)]));

  // Rail parts keyed by their rail (its row, then its place among that row's rails) and their role:
  // the zero tick, the spread bar, or a mark by its data-m.
  const railParts = (region) => {
    const found = new Map();
    for (const rail of region.querySelectorAll(".rail")) {
      const row = rail.closest("[data-k]");
      const id = (row ? row.dataset.k : "") + "\t" + [...(row ?? region).querySelectorAll(".rail")].indexOf(rail) + "\t";
      for (const part of rail.children) found.set(id + (part.dataset.m ? "m\t" + part.dataset.m : part.className), part);
    }
    return found;
  };
  // A mark's colour comes from its tone class, so it is read computed: once the old element is
  // replaced there is nothing left to ask what blue or red it was.
  const positions = (region) =>
    new Map([...railParts(region)].map(([key, part]) => {
      const was = { left: part.style.left, width: part.style.width, tone: part.className };
      if (part.dataset.m) {
        const style = getComputedStyle(part);
        was.fill = style.backgroundColor;
        was.edge = style.borderColor;
      }
      return [key, was];
    }));

  // Indicators ease out from where they were to where they are, alongside the flash, instead of
  // jumping. When a rate crosses zero its mark changes tone, and the colour travels with it on the
  // same curve: blue passes through violet into red just as the rail's own gradient does. A mark
  // with no previous position (a venue newly listed) fades in.
  const slide = (before, region) => {
    if (still.matches || before.size === 0) return;
    for (const [key, part] of railParts(region)) {
      const was = before.get(key);
      if (!was) {
        if (part.dataset.m) part.animate([{ offset: 0, opacity: 0 }], { duration: 600 });
        continue;
      }
      const from = { offset: 0 };
      if (was.left !== part.style.left) from.left = was.left;
      if (was.width !== part.style.width && was.width) from.width = was.width;
      if (was.fill !== undefined && was.tone !== part.className) {
        from.backgroundColor = was.fill;
        from.borderColor = was.edge;
      }
      if (Object.keys(from).length > 1) part.animate([from], { duration: 700, easing: "cubic-bezier(.2,0,.2,1)" });
    }
  };

  // One starting value that eases back to whatever the cell already had. The rates grid already
  // speaks in red and blue fills, so there the flash is an inset border instead: a red fill would
  // be indistinguishable from a cell that is red because funding is high.
  const flash = (el, change) => {
    if (!el) return;
    if (still.matches) return el.classList.add("chg", "chg-" + change);
    const from = el.closest("table.heat") ? { boxShadow: "inset 0 0 0 2px " + EDGE[change] } : { backgroundColor: TINT[change] };
    el.animate([{ offset: 0, ...from }], { duration: change === "new" ? 1800 : 1400, easing: "cubic-bezier(.2,0,.2,1)" });
  };

  // A tab tabs.ts loads by itself (data-lazy) is not in the page's own poll: the server left it as a
  // placeholder there. Its regions are refreshed from its own address instead (refreshPanels), so
  // they are left out of the page's comparison -- counting them would make every poll look like a
  // different page and replace the whole of main.
  const regions = (root) => [...root.querySelectorAll("[data-live]")].filter((el) => !el.closest("[data-lazy]"));
  const swapIn = (here, there) => {
    here.forEach((el, i) => {
      const before = texts(units(el));
      const rails = positions(el);
      el.innerHTML = there[i].innerHTML;
      const after = units(el);
      for (const [key, change] of changes(before, texts(after), parseShown)) flash(after.get(key), change);
      slide(rails, el);
    });
  };
  const sameShape = (here, there) =>
    here.length === there.length && here.every((el, i) => el.dataset.live === there[i].dataset.live);

  const apply = (doc) => {
    for (const el of document.querySelectorAll(".chg")) el.classList.remove("chg", "chg-up", "chg-down", "chg-text", "chg-new");
    const here = regions(document);
    // A tab this page loads by itself is left out of the fresh copy too, even where the server
    // filled it there: a tab loaded in place (liquidations.ts, LQ_SWAP_SCRIPT) becomes one, and
    // counting it on one side only would make the two never line up and replace the whole of main.
    const lazyHere = new Set([...document.querySelectorAll("[data-tab-panel][data-lazy]")].map((el) => el.getAttribute("data-tab-panel")));
    const there = regions(doc).filter((el) => {
      const panel = el.closest("[data-tab-panel]");
      return !panel || !lazyHere.has(panel.getAttribute("data-tab-panel"));
    });
    const aligned = sameShape(here, there);
    if (!aligned) {
      // An empty state became a table, or the reverse: nothing lines up to compare, so take the page.
      const main = doc.querySelector("main"), status = doc.querySelector(".mast .status");
      if (main) document.querySelector("main").innerHTML = main.innerHTML;
      if (status) document.querySelector(".mast .status").replaceWith(document.importNode(status, true));
      return;
    }
    swapIn(here, there);
  };

  // The visible loaded tab, fetched from its own address like the page is: the same flash on what
  // changed, or a plain replacement when its regions no longer line up. Skipped while the reader is
  // pointing at the page, like the page's own swap; the next poll gets it.
  const refreshPanels = async () => {
    if (engaged()) return;
    for (const panel of document.querySelectorAll("[data-lazy][data-lazy-state=loaded]")) {
      // A member tab (liquidations.ts MEMBER_TAB_SCRIPT) is its own: this poll sends no pass.
      if (panel.hidden || panel.dataset.memberLive === "on" || panel.hasAttribute("data-member-tab") || panel.hasAttribute("data-live-static")) continue;
      const body = panel.querySelector(".lazy-body");
      if (!body) continue;
      try {
        const res = await fetch(panel.getAttribute("data-lazy"), { cache: "no-store", credentials: "same-origin" });
        if (!res.ok) continue;
        const html = await res.text();
        const stamp = /data-rendered="(\d+)"/.exec(html);
        if (!stamp || stamp[1] === body.dataset.rendered) continue;
        const fresh = new DOMParser().parseFromString(html, "text/html").querySelector(".lazy-body");
        if (!fresh) continue;
        const here = [...body.querySelectorAll("[data-live]")];
        const there = [...fresh.querySelectorAll("[data-live]")];
        if (sameShape(here, there)) swapIn(here, there);
        else body.innerHTML = fresh.innerHTML;
        body.dataset.rendered = stamp[1];
        panel.dataset.loadedAt = String(Date.now());
      } catch (_) {}
    }
  };

  // Rows never move under a pointer, an open filter or an open picker; the hold lasts one period at most.
  const engaged = () => document.querySelector("main [data-live]:hover, form.filters:focus-within, form.sx:focus-within, .sx-pop[open], .wh-pick[open], tr.arb-more") !== null;
  const settle = () => {
    if (!pending) return;
    // A button waiting on its report (await.ts) is about to leave the page: swapping its region would
    // replace it with an idle copy, so nothing moves until it is done, however long that takes.
    if (document.querySelector("main [aria-busy=true]")) return void setTimeout(settle, 1e3);
    if (engaged() && Date.now() - heldSince < PERIOD) return void setTimeout(settle, 1e3);
    const doc = pending;
    pending = null;
    if (pendingFor !== address()) return;
    apply(doc);
  };

  const markStale = () => {
    const status = document.querySelector(".mast .status");
    if (!status) return;
    const since = status.querySelector("time[data-since]");
    const old = since !== null && Date.now() - Number(since.dataset.since) > 180e3;
    status.classList.toggle("stale", failures >= 3 || old);
  };

  const schedule = (ms) => {
    clearTimeout(timer);
    timer = setTimeout(poll, ms);
  };
  const poll = async () => {
    if (document.hidden) return;
    controller?.abort();
    controller = new AbortController();
    lastPoll = Date.now();
    const asked = address();
    let next = PERIOD + 1e3;
    try {
      const res = await fetch(asked, { signal: controller.signal, cache: "no-store", credentials: "same-origin" });
      if (!res.ok) throw new Error("HTTP " + res.status);
      // Land just after the edge copy expires, so the next request is a fresh render rather than
      // a second read of the copy this one got. Jitter spreads tabs that loaded together.
      const age = Number(res.headers.get("age")) || 0;
      next = Math.min(60, Math.max(5, 30 - age)) * 1e3 + 500 + Math.random() * 1500;
      const html = await res.text();
      failures = 0;
      const stamp = /data-rendered="(\d+)"/.exec(html);
      const nextBuild = (/data-build="([^"]*)"/.exec(html) || [])[1] || "";
      // A newer render from a different build means a deploy landed: reload to take its CSS and script
      // too. Only a NEWER render counts, so an older edge copy mid-rollout cannot bounce the page; once
      // per build, so a reload that lands on a stale copy cannot loop; never under a pointer or an open
      // filter, which waits for the next poll instead.
      if (stamp && build && nextBuild && nextBuild !== build && Number(stamp[1]) > Number(rendered) && !engaged() && !document.querySelector("main [aria-busy=true]")) {
        let seen = "";
        try { seen = sessionStorage.getItem("airates-reloaded-for") || ""; } catch (_) {}
        if (seen !== nextBuild) {
          try { sessionStorage.setItem("airates-reloaded-for", nextBuild); } catch (_) {}
          location.reload();
          return;
        }
      }
      if (asked !== address()) {
        // The page moved while this was in flight: drop it and ask for the new address soon.
        schedule(1e3);
        return;
      }
      if (stamp && stamp[1] !== rendered) {
        rendered = stamp[1];
        const doc = new DOMParser().parseFromString(html, "text/html");
        pendingFor = asked;
        if (pending) pending = doc;
        else {
          pending = doc;
          heldSince = Date.now();
          settle();
        }
      }
      await refreshPanels();
    } catch (error) {
      if (error && error.name === "AbortError") return;
      failures++;
    }
    markStale();
    schedule(next);
  };

  // MEMBER LIVE (see the header). The pass is renewed two minutes after it was issued, a minute
  // before it lapses: the member site's clock is not read, since its Date header is not one CORS shows.
  const PASS_URL = "https://member.airrates.net/api/live-pass";
  const RENEW = 120e3;
  let pass = null, signedOut = false, fastTimer = 0;
  const passKey = (m) => [m.dataset.base, m.dataset.class, m.dataset.floor].join("|");
  const getPass = async (marker) => {
    const key = passKey(marker);
    if (pass && pass.key === key && Date.now() < pass.renewAt) return pass;
    try {
      const res = await fetch(PASS_URL, {
        method: "POST",
        credentials: "include",
        cache: "no-store",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ base: marker.dataset.base, asset_class: marker.dataset.class, floor: marker.dataset.floor, replaces: pass ? pass.token : null }),
      });
      if (res.status === 401) {
        signedOut = true;
        return (pass = null);
      }
      // Anything else (the member site down, the table not there yet): keep a pass still in its time.
      if (!res.ok) return pass && pass.key === key && Date.now() < pass.renewAt + 50e3 ? pass : null;
      const body = await res.json();
      pass = { token: body.pass, key, renewAt: Date.now() + RENEW, every: Math.max(5, Number(body.refresh_seconds) || 10) * 1e3 };
      return pass;
    } catch (_) {
      return null;
    }
  };
  const showLive = (panel, on) => {
    panel.dataset.memberLive = on ? "on" : "";
    for (const m of panel.querySelectorAll("[data-member-live]")) {
      for (const el of m.querySelectorAll("[data-live-on]")) el.hidden = !on;
      for (const el of m.querySelectorAll("[data-live-off]")) el.hidden = on;
    }
  };
  // The tab's own address: where tabs.ts loaded it from, or for a tab the page arrived with, the page's
  // address asking for that tab alone.
  const panelAddress = (panel) => {
    const lazy = panel.getAttribute("data-lazy");
    if (lazy) return lazy;
    const url = new URL(location.href);
    url.hash = "";
    url.searchParams.set("panel", panel.dataset.tabPanel);
    return url.pathname + url.search;
  };
  const refreshLive = async (panel, held) => {
    const body = panel.querySelector(".lazy-body") || panel;
    const res = await fetch(panelAddress(panel), { cache: "no-store", credentials: "same-origin", headers: { "X-Live-Pass": held.token } });
    // Lapsed or unknown: asked for again on the next tick.
    if (res.status === 401) return void (pass = null);
    if (!res.ok) return;
    const html = await res.text();
    const stamp = /data-rendered="(\d+)"/.exec(html);
    if (!stamp || stamp[1] === body.dataset.rendered) return;
    const fresh = new DOMParser().parseFromString(html, "text/html").querySelector(".lazy-body");
    if (!fresh) return;
    const here = [...body.querySelectorAll("[data-live]")];
    const there = [...fresh.querySelectorAll("[data-live]")];
    if (sameShape(here, there)) swapIn(here, there);
    else body.innerHTML = fresh.innerHTML;
    body.dataset.rendered = stamp[1];
    panel.dataset.loadedAt = String(Date.now());
  };
  const fastTick = async () => {
    clearTimeout(fastTimer);
    if (document.hidden || signedOut) return;
    let wait = 5e3; // no member tab shown yet: look again soon, since tabs load themselves
    try {
      const marker = document.querySelector("main [data-member-live]");
      const panel = marker && marker.closest("[data-tab-panel]");
      if (!marker || !panel || panel.hidden) return;
      const held = await getPass(marker);
      showLive(panel, held !== null);
      if (!held) {
        wait = 60e3;
        return;
      }
      wait = held.every;
      if (engaged() || document.querySelector("main [aria-busy=true]")) return;
      await refreshLive(panel, held);
      // A refresh that replaced the tab wholesale brought its lines back as the server wrote them.
      showLive(panel, pass !== null);
    } catch (_) {
    } finally {
      if (!document.hidden && !signedOut) fastTimer = setTimeout(fastTick, wait);
    }
  };
  const memberTabs = document.querySelector("main [data-member-live], main [data-member-live-tab]") !== null;

  document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
      clearTimeout(timer);
      clearTimeout(fastTimer);
      controller?.abort();
      return;
    }
    const elapsed = Date.now() - lastPoll;
    schedule(elapsed >= PERIOD ? 0 : PERIOD - elapsed);
    if (memberTabs) fastTick();
  });
  addEventListener("pageshow", (event) => event.persisted && schedule(0));
  if (memberTabs) fastTimer = setTimeout(fastTick, 1e3);

  lastPoll = Date.now();
  const loaded = Number(rendered) || Date.now();
  schedule(Math.min(PERIOD, Math.max(5e3, loaded + PERIOD + 1e3 - Date.now())));
  markStale();
  setInterval(markStale, 5e3);
})();`;
