/**
 * The site's icons, drawn as SVG.
 *
 * WHY NOT GLYPHS. A glyph (⇪, ❝, ×, ▾, ▲, ⇄, →) is drawn by whichever font the reader's system picks
 * for it, at that font's weight, width and baseline, so the masthead's buttons and a table's sort mark
 * looked different on every machine. An SVG is the same lines everywhere. Each icon here is a
 * 24-unit drawing in currentColor at 1em, so it takes the text's colour and size, and is aria-hidden:
 * the words beside it carry the meaning, and a control with no words carries an aria-label.
 *
 * Arrows and signs that are part of a figure -- "↑ 3.1", a move's "↓ 12%", "1375×" -- are not icons:
 * they are read with the number (live.ts parses them as its sign) and stay text. The favicon stays
 * the 📟 the owner chose (layout.ts).
 */
const PATHS = {
  /** Share the chart as an image: out of the tray. */
  share: '<path d="M12 15V3M7 8l5-5 5 5"/><path d="M4 14v6h16v-6"/>',
  /** Cite: a pair of quotation marks. */
  quote:
    '<path fill="currentColor" stroke="none" d="M3 19c3.5-1 5.5-3.9 5.5-7.8V5H3v6.6h3c-.1 2.5-1.2 4.1-3 4.7zm10.5 0c3.5-1 5.5-3.9 5.5-7.8V5h-5.5v6.6h3c-.1 2.5-1.2 4.1-3 4.7z"/>',
  close: '<path d="M6 6l12 12M18 6L6 18"/>',
  /** Leaves the site. */
  external: '<path d="M7 17L17 7M9 7h8v8"/>',
  /** Opens a menu below. */
  caret: '<path d="M6 9l6 6 6-6"/>',
  /** A sort, or what lies beyond the chart's top or bottom edge. */
  up: '<path fill="currentColor" stroke="none" d="M12 5l8 13H4z"/>',
  down: '<path fill="currentColor" stroke="none" d="M12 19L4 6h16z"/>',
  swap: '<path d="M4 8h15M15 4l4 4-4 4M20 16H5M9 12l-4 4 4 4"/>',
  left: '<path d="M20 12H4M10 6l-6 6 6 6"/>',
  right: '<path d="M4 12h16M14 6l6 6-6 6"/>',
  /** Search: a lens. */
  search: '<circle cx="11" cy="11" r="6.5"/><path d="M20 20l-4.2-4.2"/>',
  /** Filters: three sliders. */
  sliders:
    '<path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0"/><circle cx="16" cy="6" r="2"/><circle cx="10" cy="12" r="2"/><circle cx="18" cy="18" r="2"/>',
  /** Exchanges: a stack of venues. */
  stack: '<path d="M12 3l9 5-9 5-9-5z"/><path d="M3 13l9 5 9-5"/>',
  /** An explanation: an i in a circle. */
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5v.5"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  /** Copy to the clipboard: one sheet over another. */
  copy: '<rect x="9" y="9" width="11" height="11" rx="1"/><path d="M5 15V5a1 1 0 0 1 1-1h9"/>',
  /** The footer dock: the member area, the Telegram group, the language and the menu. */
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4.4 3.6-7 8-7s8 2.6 8 7"/>',
  send: '<path d="M21 3L3 10.5l7 3 3 7.5z"/><path d="M10 13.5L21 3"/>',
  globe:
    '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.5 2.6 3.8 5.6 3.8 9s-1.3 6.4-3.8 9c-2.5-2.6-3.8-5.6-3.8-9S9.5 5.6 12 3z"/>',
  menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
  /** The market narrator in the masthead (narrator.ts): a mast sending both ways. */
  signal:
    '<circle cx="12" cy="12" r="2"/><path d="M8.5 15.5a5 5 0 0 1 0-7M15.5 8.5a5 5 0 0 1 0 7M5.6 18.4a9 9 0 0 1 0-12.8M18.4 5.6a9 9 0 0 1 0 12.8"/>',
  /** A narrator line that changes the picture: a warning triangle. */
  alert: '<path d="M12 3.5L2.5 20h19z"/><path d="M12 10v4.5M12 17.2v.3"/>',
  /** A narrator line about a sudden change in size: a bolt. */
  zap: '<path fill="currentColor" stroke="none" d="M13.5 2L4 13.5h6.5L9.5 22 20 9.5h-6.5z"/>',
  /** The Chart page's spot ETF flow indications: a speech bubble (blue) with a bank (white). */
  etfFlow:
    '<g fill="#3b82f6" stroke="none"><path transform="scale(.428571)" d="M 39.0391 51.9297 C 40.375 51.9297 41.125 50.9687 41.125 49.5156 L 41.125 42.6953 L 43.75 42.6953 C 49.1641 42.6953 52.8203 38.9922 52.8203 33.3672 L 52.8203 13.0469 C 52.8203 7.3984 49.1641 4.0703 43.75 4.0703 L 12.25 4.0703 C 6.625 4.0703 3.1797 7.4219 3.1797 13.0469 L 3.1797 33.3672 C 3.1797 38.9688 6.625 42.6953 12.25 42.6953 L 27.8828 42.6953 L 36.3438 50.4297 C 37.4453 51.4609 38.1016 51.9297 39.0391 51.9297 Z"/></g><g transform="translate(5 3.25) scale(.4375)" fill="#fff" stroke="none"><path d="M29.5 9.1l-13-7c-.3-.2-.7-.2-.9 0l-13 7C2.2 9.3 2 9.6 2 10v3c0 .6.4 1 1 1h26c.6 0 1-.4 1-1v-3c0-.4-.2-.7-.5-.9z"/><path d="M17 24c.6 0 1-.4 1-1v-7c0-.6-.4-1-1-1h-2c-.6 0-1 .4-1 1v7c0 .6.4 1 1 1h2z"/><path d="M25 24c.6 0 1-.4 1-1v-7c0-.6-.4-1-1-1h-2c-.6 0-1 .4-1 1v7c0 .6.4 1 1 1h2z"/><path d="M9 24c.6 0 1-.4 1-1v-7c0-.6-.4-1-1-1H7c-.6 0-1 .4-1 1v7c0 .6.4 1 1 1h2z"/><path d="M29 25H3c-.6 0-1 .4-1 1v3c0 .6.4 1 1 1h26c.6 0 1-.4 1-1v-3c0-.6-.4-1-1-1z"/></g>',
  /** The Chart page's KOL mentions: a blue speech bubble with three dots. */
  bubbleSay:
    '<g transform="scale(.072727)" fill="#3b82f6" stroke="none"><path d="M165 0C74.019 0 0 74.019 0 165c0 23.39 4.772 45.921 14.195 67.05L.222 312.431c-.836 4.809.72 9.724 4.172 13.176C7.231 328.444 11.056 330.001 15 330c.854 0 1.714-.073 2.57-.222l80.379-13.974C119.079 325.227 141.611 330 165 330c90.981 0 165-74.019 165-165S255.982 0 165 0zm0 300c-20.499 0-40.178-4.472-58.493-13.292c-2.04-.982-4.266-1.485-6.508-1.485-.857 0-1.717.074-2.569.222l-64.001 11.127l11.127-64.001c.536-3.083.094-6.258-1.264-9.078C34.472 205.179 30 185.499 30 165c0-74.439 60.56-135 135-135s135 60.56 135 135S239.44 300 165 300z"/><path d="M90 150c-3.95 0-7.82 1.6-10.61 4.39C76.6 157.18 75 161.05 75 165c0 3.95 1.6 7.82 4.39 10.61C82.18 178.4 86.05 180 90 180c3.95 0 7.81-1.6 10.61-4.39c2.79-2.8 4.39-6.66 4.39-10.61c0-3.95-1.6-7.81-4.39-10.61C97.81 151.6 93.95 150 90 150z"/><path d="M165 150c-3.95 0-7.82 1.6-10.61 4.39c-2.79 2.8-4.39 6.66-4.39 10.61c0 3.95 1.6 7.81 4.39 10.61c2.8 2.79 6.66 4.39 10.61 4.39c3.95 0 7.81-1.6 10.61-4.39c2.79-2.8 4.39-6.66 4.39-10.61c0-3.95-1.6-7.81-4.39-10.61C172.81 151.6 168.95 150 165 150z"/><path d="M240 150c-3.95 0-7.81 1.6-10.61 4.39c-2.79 2.8-4.39 6.66-4.39 10.61c0 3.95 1.6 7.81 4.39 10.61c2.8 2.79 6.66 4.39 10.61 4.39c3.95 0 7.81-1.6 10.61-4.39c2.79-2.8 4.39-6.66 4.39-10.61c0-3.95-1.6-7.81-4.39-10.61C247.81 151.6 243.95 150 240 150z"/></g>',
  /** The X mark, for the mentions button: the network the KOL posts come from. */
  x: '<g transform="translate(0 1.16) scale(.08)" fill="currentColor" stroke="none"><path d="m236 0h46l-101 115 118 156h-92.6l-72.5-94.8-83 94.8h-46l107-123-113-148h94.9l65.5 86.6zm-16.1 244h25.5l-165-218h-27.4z"/></g>',
} as const;

export type IconName = keyof typeof PATHS;

const svg = (name: IconName, attrs: string) =>
  `<svg ${attrs}viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${PATHS[name]}</svg>`;

/** An icon inline in the text, for markup. */
export function icon(name: IconName): string {
  return svg(name, 'class="ico" width="1em" height="1em" aria-hidden="true" focusable="false" ');
}

/**
 * An icon as a CSS mask image, for a ::before or ::after that cannot hold markup: paint the box with
 * `background: currentColor` (or a colour) and mask it with this. The page's img-src allows data:.
 */
export function iconMask(name: IconName): string {
  return `url("data:image/svg+xml,${encodeURIComponent(svg(name, 'xmlns="http://www.w3.org/2000/svg" ').replace(/currentColor/g, "#000"))}")`;
}

/**
 * Styles every page carries for the icons: on the text's baseline, the size of a capital. The charts
 * size every svg inside them to fill the plot (.fchart svg, .curve svg), which once stretched a whale
 * chart's edge marker over the whole figure; these selectors outrank those, so an icon stays a glyph's
 * size wherever it sits. Size one with font-size.
 */
export const ICON_CSS = `svg.ico,.fchart svg.ico,.curve svg.ico{display:inline-block;position:static;inset:auto;width:1em;height:1em;overflow:hidden;vertical-align:-.125em;flex-shrink:0}`;
