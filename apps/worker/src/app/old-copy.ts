/**
 * The line a page gets when the edge cache answers with an old copy of it because the database could
 * not be reached (app/edge-cache.ts): it says, at the top of the page, that the numbers are not live
 * and how old they are.
 *
 * WHY (2026-11-22). The cache now keeps a page's last good copy for a day, for the days hklab's link
 * is down, where it kept it an hour. A copy hours old must not pass for the market: the masthead's
 * "updated ... ago" turns amber after three minutes (web/live.ts), but that is easy to miss, so the
 * page says it in words. The age ticks in the browser like the masthead's (`since`, web/format.ts),
 * and the line goes when the page's live refresh brings a fresh render, which does not carry it.
 */

import { since } from "../web/format";
import { type Locale, tr, withLocale } from "../web/i18n";
import { CACHE_STATE } from "./edge-cache";

/** A copy at least this old gets the line. Under it, the masthead's own clock says enough. */
export const OLD_COPY_MS = 10 * 60_000;

/** The cache's answers that are a copy served in place of a render (app/edge-cache.ts). */
const STAND_INS = new Set(["stale-error", "stale-slow", "last-copy", "shed-copy"]);

/** The response, with the line at the top of its `<main>` when it is an old copy of a page. */
export function withOldCopyNotice(response: Response, now: number, locale: Locale): Response {
  if (response.status !== 200 || !STAND_INS.has(response.headers.get(CACHE_STATE) ?? "")) {
    return response;
  }
  if (!(response.headers.get("content-type") ?? "").includes("text/html")) return response;
  const ageMs = Number(response.headers.get("age")) * 1000;
  if (!Number.isFinite(ageMs) || ageMs < OLD_COPY_MS) return response;
  const notice = withLocale(locale, () => {
    const message = tr(
      "Live data is delayed. This is the last saved copy of this page, made {ago}; it updates by itself once the database answers again.",
      { ago: since(new Date(now - ageMs), now) },
    );
    return `${message} <a href="">${tr("Try again")}</a>`;
  });
  // Classes the stylesheet already has, so a copy rendered by an older build shows it the same way.
  const html = `<p class="xq-lede lqc-warn" role="status" data-old-copy>${notice}</p>`;
  return new HTMLRewriter()
    .on("main", {
      element(element) {
        element.prepend(html, { html: true });
      },
    })
    .transform(response);
}
