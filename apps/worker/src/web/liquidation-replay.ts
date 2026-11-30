import { LWC_PATH } from "./kchart";

const REPLAY_PATH = "/assets/liquidation-replay.js";

// Loaded only after a replay is selected. The existing chart library comes from the same origin.
const REPLAY_SCRIPT = `(() => {
  let library, pending, mounted;
  const analyticsKey = "airrates-cascade-replay";
  let recent;
  try { recent = JSON.parse(sessionStorage.getItem(analyticsKey) || "null"); } catch (_) {}
  const emit = (name, params) => {
    try { window.gtag?.("event", name, params); } catch (_) {}
  };
  const loadLibrary = () => {
    if (window.LightweightCharts) return Promise.resolve(window.LightweightCharts);
    if (!library) {
      library = new Promise((resolve, reject) => {
        const script = document.createElement("script");
        script.src = ${JSON.stringify(LWC_PATH)};
        script.onload = () => window.LightweightCharts ? resolve(window.LightweightCharts) : reject();
        script.onerror = reject;
        document.head.appendChild(script);
      }).catch((error) => { library = null; throw error; });
    }
    return library;
  };

  const css = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  const formatTime = (ms) => new Date(ms).toISOString().slice(11, 16) + " UTC";
  const dollars = new Intl.NumberFormat(document.documentElement.lang, {
    style: "currency", currency: "USD", notation: "compact", maximumFractionDigits: 2,
  });
  const date = new Intl.DateTimeFormat(document.documentElement.lang, { dateStyle: "medium", timeZone: "UTC" });
  const price = new Intl.NumberFormat(document.documentElement.lang, { maximumSignificantDigits: 7 });

  // Both panes paint the same interval behind their series. Time stays on the candle grid.
  const shade = (chart, data, accent) => ({
    paneViews: () => [{
      zOrder: () => "bottom",
      renderer: () => ({
        draw: (target) => target.useMediaCoordinateSpace(({ context, mediaSize }) => {
          const scale = chart.timeScale();
          const first = Math.floor(data.start / data.barMs) * data.barMs;
          const last = Math.min(data.toMs - data.barMs,
            Math.ceil(data.end / data.barMs) * data.barMs - data.barMs);
          const left = scale.timeToCoordinate(first / 1000);
          const right = scale.timeToCoordinate(last / 1000);
          if (left === null || right === null) return;
          const half = scale.options().barSpacing / 2;
          context.save();
          context.globalAlpha = 0.13;
          context.fillStyle = accent;
          context.fillRect(left - half, 0, right - left + half * 2, mediaSize.height);
          context.restore();
        }),
      }),
    }],
  });

  const create = (root, LC) => {
    const host = root.querySelector("[data-replay-chart]");
    const readout = root.querySelector("[data-replay-readout]");
    const scrub = root.querySelector("[data-replay-scrub]");
    const chart = LC.createChart(host, {
      autoSize: true,
      layout: {
        background: { color: css("--bg") },
        textColor: css("--muted"),
        fontFamily: css("--mono"),
        panes: { separatorColor: css("--rule"), enableResize: false },
      },
      grid: { vertLines: { color: css("--rule") }, horzLines: { color: css("--rule") } },
      timeScale: { timeVisible: true, secondsVisible: false, borderColor: css("--rule") },
    });
    const candles = chart.addSeries(LC.CandlestickSeries, {
      priceLineVisible: false, lastValueVisible: false,
    });
    const options = {
      base: 0, priceFormat: { type: "custom", formatter: (value) => dollars.format(Math.abs(value)) },
      priceLineVisible: false, lastValueVisible: false,
    };
    const longs = chart.addSeries(LC.HistogramSeries, { ...options, color: css("--long") }, 1);
    const shorts = chart.addSeries(LC.HistogramSeries, { ...options, color: css("--short") }, 1);
    chart.panes()[0].setStretchFactor(2);
    const state = { root, chart, candles, longs, shorts, scrub, rows: new Map(), times: [], bands: [] };
    const read = (time) => {
      const row = state.rows.get(time);
      if (!row) { readout.textContent = ""; return; }
      const [close, long, short] = row;
      readout.textContent = [
        formatTime(time * 1000),
        close === null ? "" : root.dataset.closeLabel + " " + price.format(close),
        root.dataset.longsLabel + " " + dollars.format(long),
        root.dataset.shortsLabel + " " + dollars.format(short),
      ].filter(Boolean).join(" · ");
      scrub.value = String(state.times.indexOf(time));
      scrub.setAttribute("aria-valuetext", readout.textContent);
    };
    chart.subscribeCrosshairMove(({ time }) => read(time));
    scrub.oninput = () => {
      const time = state.times[Number(scrub.value)];
      const row = state.rows.get(time);
      if (!row) return;
      const [close, long] = row;
      chart.setCrosshairPosition(close ?? -long, time, close === null ? longs : candles);
      read(time);
    };
    return state;
  };

  const paint = (root, LC, data) => {
    if (mounted?.root !== root) {
      mounted?.chart.remove();
      mounted = create(root, LC);
    }
    const { chart, candles, longs, shorts, scrub, rows } = mounted;
    const byTime = new Map(data.candles.map((row) => [row[0], row]));
    const flows = new Map(data.flows.map((row) => [row[0], row]));
    const priceBars = [], longBars = [], shortBars = [];
    rows.clear();
    let limit = 1;
    for (let at = data.fromMs; at < data.toMs; at += data.barMs) {
      const time = at / 1000;
      const [, open, high, low, close] = byTime.get(at) || [];
      const [, long, short] = flows.get(at) || [0, 0, 0];
      priceBars.push(close == null ? { time } : { time, open, high, low, close });
      longBars.push({ time, value: -long });
      shortBars.push({ time, value: short });
      limit = Math.max(limit, long, short);
      rows.set(time, [close ?? null, long, short]);
    }
    const sample = priceBars.find((bar) => bar.close > 0);
    const minMove = sample ? 10 ** Math.min(-2, Math.floor(Math.log10(sample.close)) - 4) : 0.01;
    candles.applyOptions({ priceFormat: { type: "custom", formatter: (value) => price.format(value), minMove } });
    const symmetricScale = () => ({ priceRange: { minValue: -limit, maxValue: limit } });
    longs.applyOptions({ autoscaleInfoProvider: symmetricScale });
    shorts.applyOptions({ autoscaleInfoProvider: symmetricScale });
    for (const [series, band] of mounted.bands) series.detachPrimitive(band);
    const accent = css("--accent");
    mounted.bands = [[candles, shade(chart, data, accent)], [longs, shade(chart, data, accent)]];
    for (const [series, band] of mounted.bands) series.attachPrimitive(band);
    candles.setData(priceBars);
    longs.setData(longBars);
    shorts.setData(shortBars);
    chart.timeScale().fitContent();
    mounted.times = [...rows.keys()];
    scrub.max = String(mounted.times.length - 1);
    scrub.value = String(Math.floor((data.start - data.fromMs) / data.barMs));
    scrub.hidden = false;
    scrub.oninput();
  };

  const report = (link, loadMs) => {
    const id = link.pathname + link.hash;
    const now = Date.now();
    let event;
    if (!recent || now - recent.at >= 30 * 60e3) {
      recent = { id, at: now };
      event = "liquidation_replay_open";
    } else if (recent.id !== id && !recent.second) {
      recent = { ...recent, second: true };
      event = "liquidation_replay_second";
    }
    if (!event) return;
    try { sessionStorage.setItem(analyticsKey, JSON.stringify(recent)); } catch (_) {}
    emit(event, { load_ms: loadMs });
  };

  window.airratesCascadeReplay = async (link) => {
    const panel = link.closest("[data-tab-panel]");
    const root = panel?.querySelector("[data-cascade-replay]");
    if (!root) return;
    const status = root.querySelector("[data-replay-status]");
    const host = root.querySelector("[data-replay-chart]");
    const copy = root.querySelector("[data-replay-copy]");
    const permalink = root.querySelector("[data-replay-link]");
    const title = root.querySelector("[data-replay-time]");
    const links = [...panel.querySelectorAll("a[data-replay-at]")];
    const index = links.indexOf(link);
    for (const [selector, neighbor] of [
      ["[data-replay-older]", links[index + 1]], ["[data-replay-newer]", links[index - 1]],
    ]) {
      const button = root.querySelector(selector);
      button.hidden = links.length <= 1;
      button.disabled = !neighbor;
      button.onclick = neighbor ? () => window.airratesCascadeReplay(neighbor) : null;
    }
    const started = performance.now();
    pending?.abort();
    const request = new AbortController();
    pending = request;
    root.hidden = false;
    root.setAttribute("aria-busy", "true");
    for (const previous of panel.querySelectorAll("a[data-replay-url][aria-current]")) {
      previous.removeAttribute("aria-current");
    }
    link.setAttribute("aria-current", "true");
    copy.hidden = true;
    permalink.hidden = true;
    root.querySelector("[data-replay-readout]").textContent = "";
    host.hidden = true;
    root.querySelector("[data-replay-scrub]").hidden = true;
    status.textContent = root.dataset.loading;
    title.textContent = "";
    root.scrollIntoView({ block: "nearest" });
    let failureStage = "render";
    const failure = (stage) => {
      if (!request.signal.aborted) failureStage = stage;
      throw new Error(stage);
    };
    try {
      const [data, LC] = await Promise.all([
        fetch(link.dataset.replayUrl, { signal: request.signal }).then((response) => {
          if (!response.ok) throw new Error(String(response.status));
          return response.json();
        }).catch(() => failure("data")),
        loadLibrary().catch(() => failure("library")),
      ]);
      if (request.signal.aborted || !root.isConnected) return;
      host.hidden = false;
      paint(root, LC, data);
      root.scrollIntoView({ block: "start" });
      title.textContent = date.format(data.start) + " · " + formatTime(data.start) + " – " + formatTime(data.end);
      status.textContent = data.priceVenue
        ? data.priceSymbol + " · " + data.priceVenue
        : root.dataset.noPrice;
      permalink.href = link.href;
      const shareUrl = new URL(link.href);
      const currentUrl = new URL(location.href);
      if (currentUrl.pathname === shareUrl.pathname &&
          (currentUrl.searchParams.get("window") || "24h") === shareUrl.searchParams.get("window")) {
        history.replaceState(history.state, "", shareUrl.hash);
      }
      permalink.hidden = false;
      if (navigator.clipboard?.writeText) {
        copy.hidden = false;
        copy.onclick = async () => {
          try {
            await navigator.clipboard.writeText(link.href);
            copy.textContent = root.dataset.copied;
            emit("liquidation_replay_share", { method: "copy_link" });
          } catch (_) { permalink.focus(); }
        };
        copy.textContent = root.dataset.copyLabel;
      }
      report(link, Math.round(performance.now() - started));
    } catch (_) {
      if (!request.signal.aborted && root.isConnected) {
        host.hidden = true;
        status.textContent = root.dataset.failed;
        emit("liquidation_replay_failed", { stage: failureStage });
      }
    } finally {
      if (!request.signal.aborted) root.removeAttribute("aria-busy");
    }
  };

  // Tab switches can replace their fragment. Release the canvas and any observers it owns.
  const panel = document.getElementById("panel-liq-cascades");
  if (panel) new MutationObserver(() => {
    if (mounted && !mounted.root.isConnected) {
      mounted.chart.remove();
      mounted = null;
    }
  }).observe(panel, { childList: true });
})();`;

export function replayAsset(path: string): Response | null {
  if (path !== REPLAY_PATH) return null;
  return new Response(REPLAY_SCRIPT, {
    headers: {
      "content-type": "text/javascript; charset=utf-8",
      "cache-control": "public, max-age=3600",
    },
  });
}

// This runs with the existing tab handler. The full script and chart library are fetched on intent.
export const REPLAY_ENTRY = `
  const replayTab = document.getElementById("panel-liq-cascades");
  if (replayTab) {
    let replayScript, selection = 0;
    const openReplay = async (link) => {
      const selected = ++selection;
      if (!window.airratesCascadeReplay) {
        replayScript ||= new Promise((resolve, reject) => {
          const script = document.createElement("script");
          script.src = ${JSON.stringify(REPLAY_PATH)} + "?v=" + encodeURIComponent(document.body.dataset.build || "1");
          script.onload = resolve;
          script.onerror = reject;
          document.head.appendChild(script);
        });
        try { await replayScript; }
        catch (_) {
          replayScript = null;
          const root = replayTab.querySelector("[data-cascade-replay]");
          if (root && selected === selection) {
            root.hidden = false;
            root.querySelector("[data-replay-status]").textContent = root.dataset.failed;
            try { window.gtag?.("event", "liquidation_replay_failed", { stage: "script" }); } catch (_) {}
          }
          return;
        }
      }
      if (selected === selection && link.isConnected) window.airratesCascadeReplay?.(link);
    };
    document.addEventListener("click", (event) => {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey ||
          event.shiftKey || event.altKey || !event.target.closest) return;
      const featured = event.target.closest("a[data-featured-replay]");
      const link = featured ? replayTab.querySelector("a[data-replay-at]")
        : event.target.closest("a[data-replay-url]");
      if (!link) return;
      event.preventDefault();
      openReplay(link);
    });
    let waitForReplay;
    const followReplayLink = () => {
      waitForReplay?.disconnect();
      const deepLink = /^#cascades\\/(\\d{13})$/.exec(location.hash);
      if (!deepLink) return;
      const match = () => {
        const link = replayTab.querySelector('a[data-replay-at="' + deepLink[1] + '"]');
        if (link && link.pathname === location.pathname) { openReplay(link); return true; }
        if (!replayTab.querySelector(".lazy-body")) return false;
        const root = replayTab.querySelector("[data-cascade-replay]");
        if (root) {
          root.hidden = false;
          root.querySelector("[data-replay-status]").textContent = root.dataset.failed;
        }
        return true;
      };
      if (!match()) {
        waitForReplay = new MutationObserver(() => { if (match()) waitForReplay.disconnect(); });
        waitForReplay.observe(replayTab, { childList: true });
      }
    };
    followReplayLink();
    addEventListener("hashchange", followReplayLink);
  }
`;
