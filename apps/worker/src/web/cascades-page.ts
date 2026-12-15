import type { AssetClass } from "@ai-rates/core";
import type { Overview, StoredCascade } from "../app/data";
import { agentBrief, agentTable, utcMinute } from "./agent-brief";
import { esc, formatPrice, formatUsd } from "./format";
import { layout, SITE_ORIGIN } from "./layout";
import { englishOnly } from "./legal";

/** The permanent, indexable copy of the liquidation cascades the minute watch stored. */
export const CASCADES_PATH = "/cascades";

const MINUTE = 60_000;
const CSS = `
.casc{max-width:1000px}
.casc h1{font-size:26px;margin:0 0 8px}
.casc .lede{color:var(--muted);margin:0 0 18px;max-width:760px}
.casc h2{font-size:17px;margin:26px 0 10px}
.casc table{border-collapse:collapse;width:100%;font-size:13px;margin:0 0 14px}
.casc th,.casc td{text-align:left;padding:7px 9px;border-bottom:1px solid var(--rule);vertical-align:top}
.casc th{color:var(--muted);font-weight:600;white-space:nowrap}
.casc td.num{font-variant-numeric:tabular-nums;white-space:nowrap}
.casc code{font:12px ui-monospace,SFMono-Regular,Menlo,monospace;background:var(--panel);border:1px solid var(--rule);border-radius:4px;padding:1px 5px}
.casc .notes{color:var(--muted);font-size:12px}
.casc .cvd-tiles{display:flex;flex-wrap:wrap;gap:10px;margin:12px 0 16px}
.casc .cvd-tile{border:1px solid var(--rule);background:var(--panel);padding:10px 12px;min-width:150px}
.casc .cvd-big{font-size:22px;font-weight:700;font-variant-numeric:tabular-nums}
.casc .cvd-up{color:var(--up)}.casc .cvd-down{color:#ff6b6b}.casc .lq-ink-l{color:#6aa7ff}.casc .lq-ink-s{color:#ff6b6b}
.casc .badge{display:inline-block;border:1px solid var(--rule);padding:2px 7px;font-size:11px;text-transform:uppercase}
.casc .wrap-x{overflow-x:auto}
`;

export const cascadeAssetTail = (asset: string, assetClass: AssetClass | null): string =>
  assetClass === null || assetClass === "crypto"
    ? encodeURIComponent(asset)
    : `${encodeURIComponent(assetClass)}/${encodeURIComponent(asset)}`;

export const cascadeAssetPath = (asset: string, assetClass: AssetClass | null): string =>
  `${CASCADES_PATH}/${cascadeAssetTail(asset, assetClass)}`;

export const cascadeEventPath = (
  c: Pick<StoredCascade, "base" | "asset_class" | "started_at">,
): string => `${cascadeAssetPath(c.base, c.asset_class)}/${c.started_at.getTime()}`;

const longLed = (c: StoredCascade) => c.long_usd >= c.short_usd;
const total = (c: StoredCascade) => c.long_usd + c.short_usd;
const minutes = (c: StoredCascade) =>
  Math.round((c.last_minute.getTime() - c.started_at.getTime()) / MINUTE) + 1;

function move(
  c: StoredCascade,
  mark: number | null,
  afterMinutes: number,
  now: number,
): number | "later" | null {
  if (mark !== null && c.mark_detected !== null && c.mark_detected > 0) {
    return mark / c.mark_detected - 1;
  }
  return c.last_minute.getTime() + afterMinutes * MINUTE > now ? "later" : null;
}

function moveText(value: number | "later" | null): string {
  if (value === "later") return "later";
  if (value === null) return "–";
  const pct = Math.abs(value * 100).toFixed(1);
  if (Number(pct) === 0) return "0.0%";
  return `${value < 0 ? "−" : "+"}${pct}%`;
}

function moveCell(value: number | "later" | null): string {
  if (value === "later" || value === null) return `<td class="num dim">${moveText(value)}</td>`;
  return `<td class="num ${value > 0 ? "cvd-up" : value < 0 ? "cvd-down" : ""}">${moveText(value)}</td>`;
}

function sideText(c: StoredCascade): string {
  const down = longLed(c);
  const sum = total(c);
  const share = sum > 0 ? `${Math.round(((down ? c.long_usd : c.short_usd) / sum) * 100)}%` : "—";
  return down ? `longs ${share}` : `shorts ${share}`;
}

function venueNames(venues: string): string[] {
  return venues
    .split(",")
    .map((v) => v.trim())
    .filter(Boolean);
}

function tiles(list: readonly StoredCascade[]): string {
  const sum = list.reduce((acc, c) => acc + total(c), 0);
  const longs = list.filter(longLed).length;
  const shorts = list.length - longs;
  const assets = new Set(list.map((c) => `${c.asset_class}:${c.base}`)).size;
  return `<div class="cvd-tiles">
<div class="cvd-tile"><p class="eyebrow">Cascades</p><p class="cvd-big">${list.length}</p><p class="dim">in ${assets} assets</p></div>
<div class="cvd-tile"><p class="eyebrow">Liquidated</p><p class="cvd-big">${formatUsd(sum)}</p><p class="dim">across ${list.length} events</p></div>
<div class="cvd-tile"><p class="eyebrow">Side</p><p class="cvd-big"><span class="lq-ink-l">${longs} long</span> / <span class="lq-ink-s">${shorts} short</span></p><p class="dim">events led by longs or shorts</p></div>
</div>`;
}

function eventTable(
  list: readonly StoredCascade[],
  now: number,
  link: (c: StoredCascade) => string,
): string {
  if (list.length === 0) return `<p class="notes">No cascade was stored in this window.</p>`;
  const rows = list
    .map((c) => {
      const after1h = move(c, c.mark_1h, 60, now);
      const after4h = move(c, c.mark_4h, 240, now);
      const venues = venueNames(c.venues);
      const href = link(c);
      return `<tr>
<td class="dim">${utcMinute(c.started_at)}</td>
<td><a href="${esc(cascadeAssetPath(c.base, c.asset_class))}">${esc(c.base)}</a></td>
<td class="num">${minutes(c)} min</td>
<td class="num"><b>${formatUsd(total(c))}</b></td>
<td class="${longLed(c) ? "lq-ink-l" : "lq-ink-s"}">${sideText(c)}</td>
<td class="num" title="${esc(venues.join(", "))}">${venues.length}</td>
<td class="num">${c.mark_detected === null ? "–" : formatPrice(c.mark_detected)}</td>
${moveCell(after1h)}${moveCell(after4h)}
<td><a href="${esc(href)}">Open event</a></td>
</tr>`;
    })
    .join("\n");
  return `<div class="wrap-x"><table>
<thead><tr><th>Start (UTC)</th><th>Asset</th><th class="num">Length</th><th class="num">Liquidated</th><th>Side</th><th class="num">Venues</th><th class="num">Price when seen</th><th class="num">1h after</th><th class="num">4h after</th><th></th></tr></thead>
<tbody>${rows}</tbody></table></div>`;
}

function methodNote(): string {
  return `<p class="notes">A cascade is a burst of liquidations that ran at least 10× the asset's 7-day average pace in consecutive hot minutes (with no more than 2 quiet minutes between them), packed at least an hour's worth of that pace, and cleared $100,000 in all. Every exchange whose liquidation feed airrates reads is counted. Prices are marks from the asset's deepest market when the minute watch first saw the event and an hour and four hours after it ended. Past settlements, not a forecast or advice. <a href="/liquidations">Liquidations</a> · <a href="/access">Data rules</a>.</p>`;
}

function briefTable(list: readonly StoredCascade[], now: number): string {
  return agentTable(
    [
      "Start (UTC)",
      "Asset",
      "Length",
      "Liquidated",
      "Side",
      "Venues",
      "Price when seen",
      "1h after",
      "4h after",
    ],
    list
      .slice(0, 25)
      .map((c) => [
        utcMinute(c.started_at),
        `<a href="${esc(cascadeEventPath(c))}.md">${esc(c.base)}</a>`,
        `${minutes(c)} min`,
        formatUsd(total(c)),
        sideText(c),
        String(venueNames(c.venues).length),
        c.mark_detected === null ? "–" : formatPrice(c.mark_detected),
        moveText(move(c, c.mark_1h, 60, now)),
        moveText(move(c, c.mark_4h, 240, now)),
      ]),
  );
}

function pageShell(o: {
  title: string;
  description: string;
  path: string;
  overview: Overview;
  now: number;
  body: string;
}): string {
  return layout({
    title: o.title,
    description: o.description,
    path: o.path,
    overview: o.overview,
    now: o.now,
    body: `<style>${CSS}</style>
${englishOnly(`<div class="casc">${o.body}</div>`)}`,
  });
}

/** /cascades: every stored cascade in the last 24 hours, newest first. */
export function cascadesIndexPage(data: {
  overview: Overview;
  cascades: readonly StoredCascade[] | null;
  now: number;
}): string {
  const { overview, cascades, now } = data;
  const list = cascades ?? [];
  const brief = cascades
    ? agentBrief(
        () =>
          `<h2>In figures</h2>
<p>Liquidation cascades stored by the airrates minute watch in the last 24 hours: the latest ${list.length} stored events across ${new Set(list.map((c) => `${c.asset_class}:${c.base}`)).size} assets, ${formatUsd(list.reduce((sum, c) => sum + total(c), 0))} liquidated in all. Times are UTC. A cascade is a burst at least 10× the asset's 7-day average pace, packing an hour's worth of that pace and clearing $100,000. This is a record of forced closures, not a forecast or advice.</p>
${briefTable(list, now)}`,
        { asOf: new Date(now), canonical: `${SITE_ORIGIN}${CASCADES_PATH}` },
      )
    : "";
  return pageShell({
    title: "Liquidation cascades: recent forced-selling bursts across assets",
    description:
      "Recent crypto, stock and commodity liquidation cascades: when forced selling clustered, how much was liquidated, which exchanges, and what price did an hour and four hours later.",
    path: CASCADES_PATH,
    overview,
    now,
    body: `<h1>Liquidation cascades</h1>
<p class="lede">The bursts in which one asset's forced closes piled up within minutes, found each minute by the airrates watch, with what the price did into each one and an hour and four hours after it ended. Showing up to the latest 200 stored cascades in the last 24 hours.</p>
${cascades === null ? `<p class="notes">The cascade watch could not be read just now. Try again shortly.</p>` : `${tiles(list)}${eventTable(list, now, (c) => cascadeEventPath(c))}${brief}${methodNote()}`}`,
  });
}

/** /cascades/<asset>: one asset's stored cascades over the last 7 days. */
export function cascadeAssetPage(data: {
  overview: Overview;
  asset: string;
  assetClass: AssetClass | null;
  path: string;
  cascades: readonly StoredCascade[] | null;
  now: number;
}): string {
  const { overview, asset, assetClass, path, cascades, now } = data;
  const list = cascades ?? [];
  const brief = cascades
    ? agentBrief(
        () =>
          `<h2>In figures</h2>
<p>${esc(asset)} liquidation cascades stored by the airrates minute watch in the last 7 days: ${list.length} events, ${formatUsd(list.reduce((sum, c) => sum + total(c), 0))} liquidated in all. A cascade is a burst of forced closes at least 10× the asset's 7-day average pace, packing an hour's worth of that pace and clearing $100,000. Past forced closures, not a forecast or advice.</p>
${briefTable(list, now)}`,
        { asOf: new Date(now), canonical: `${SITE_ORIGIN}${path}` },
      )
    : "";
  return pageShell({
    title: `${asset} liquidation cascades: recent forced-selling bursts`,
    description: `Recent liquidation cascades in ${asset}: when forced closes clustered, how much was liquidated, on which exchanges, and what the price did an hour and four hours later.`,
    path,
    overview,
    now,
    body: `<h1>${esc(asset)} liquidation cascades</h1>
<p class="lede">The bursts in which ${esc(asset)}'s forced closes piled up within minutes, with what the price did into each one and an hour and four hours after it ended.</p>
<p class="notes"><a href="${esc(CASCADES_PATH)}">All assets</a> · <a href="${esc(`/liquidations/${cascadeAssetTail(asset, assetClass)}`)}">${esc(asset)} liquidations</a></p>
${cascades === null ? `<p class="notes">The cascade watch could not be read just now. Try again shortly.</p>` : `${tiles(list)}${eventTable(list, now, (c) => cascadeEventPath(c))}${brief}${methodNote()}`}`,
  });
}

/** /cascades/<asset>/<startedAtMs>: one cascade as a permanent, citable page. */
export function cascadeEventPage(data: {
  overview: Overview;
  event: StoredCascade;
  path: string;
  now: number;
}): string {
  const { overview, event: c, path, now } = data;
  const after1h = move(c, c.mark_1h, 60, now);
  const after4h = move(c, c.mark_4h, 240, now);
  const venues = venueNames(c.venues);
  const down = longLed(c);
  const sum = total(c);
  const share = sum > 0 ? `${Math.round(((down ? c.long_usd : c.short_usd) / sum) * 100)}%` : "—";
  const brief = agentBrief(
    () =>
      `<h2>In figures</h2>
<p>${esc(c.base)} liquidation cascade starting ${utcMinute(c.started_at)}, lasting ${minutes(c)} minutes: ${formatUsd(sum)} of positions were force-closed in ${c.events.toLocaleString("en-US")} liquidations across ${venues.length} exchanges${venues.length ? ` (${esc(venues.join(", "))})` : ""}. ${down ? "Longs" : "Shorts"} took ${share}: longs ${formatUsd(c.long_usd)}, shorts ${formatUsd(c.short_usd)}. The minute watch saw it at a mark of ${c.mark_detected === null ? "unknown" : formatPrice(c.mark_detected)}; one hour after the last minute the move was ${moveText(after1h)}, four hours after ${moveText(after4h)}. This describes forced closes that happened, not a forecast or advice.</p>`,
    { asOf: new Date(now), canonical: `${SITE_ORIGIN}${path}` },
  );
  return pageShell({
    title: `${c.base} liquidation cascade · ${utcMinute(c.started_at)}`,
    description: `${c.base} liquidation cascade on ${utcMinute(c.started_at)}: ${formatUsd(sum)} force-closed across ${venues.length} exchanges, with what the price did an hour and four hours later.`,
    path,
    overview,
    now,
    body: `<p class="eyebrow"><a href="${esc(CASCADES_PATH)}">Liquidation cascades</a> / ${esc(c.base)}</p>
<h1>${esc(c.base)} liquidation cascade</h1>
<p class="lede">Starting ${utcMinute(c.started_at)}, lasting ${minutes(c)} minutes. ${esc(c.base)} forced closes piled up at ${c.per_minute > 0 ? `${Math.round(c.per_minute).toLocaleString("en-US")} per minute` : "an unusual pace"} against the asset's 7-day average pace.</p>
<div class="badge">${down ? "Long-led" : "Short-led"}</div>
<h2>What was liquidated</h2>
<div class="wrap-x"><table><tbody>
<tr><th>Asset</th><td>${esc(c.base)}${c.asset_class === "crypto" ? "" : ` (${esc(c.asset_class)})`}</td></tr>
<tr><th>Started (UTC)</th><td>${utcMinute(c.started_at)}</td></tr>
<tr><th>Last hot minute (UTC)</th><td>${utcMinute(c.last_minute)}</td></tr>
<tr><th>Length</th><td>${minutes(c)} minutes</td></tr>
<tr><th>Total liquidated</th><td><b>${formatUsd(sum)}</b></td></tr>
<tr><th>Longs / shorts</th><td>${formatUsd(c.long_usd)} / ${formatUsd(c.short_usd)} (${down ? `longs ${share}` : `shorts ${share}`})</td></tr>
<tr><th>Liquidations</th><td>${c.events.toLocaleString("en-US")}</td></tr>
<tr><th>Exchanges</th><td>${venues.length ? esc(venues.join(", ")) : "—"}</td></tr>
<tr><th>Average pace</th><td>${c.per_minute > 0 ? `${Math.round(c.per_minute).toLocaleString("en-US")} per minute` : "—"} (7-day average)</td></tr>
<tr><th>Price when first seen</th><td>${c.mark_detected === null ? "—" : formatPrice(c.mark_detected)}</td></tr>
<tr><th>1 hour after</th><td>${moveText(after1h)}</td></tr>
<tr><th>4 hours after</th><td>${moveText(after4h)}</td></tr>
</tbody></table></div>
${brief}
${methodNote()}
<p class="notes"><a href="${esc(cascadeAssetPath(c.base, c.asset_class))}">All ${esc(c.base)} cascades</a> · <a href="${esc(`/liquidations/${cascadeAssetTail(c.base, c.asset_class)}`)}">${esc(c.base)} liquidations</a> · <a href="${esc(CASCADES_PATH)}">All assets</a></p>`,
  });
}
