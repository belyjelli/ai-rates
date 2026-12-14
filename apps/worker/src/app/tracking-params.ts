/**
 * Query parameters that only analytics reads: campaign tags (utm_*) and the click ids ad and social
 * networks add (gclid, fbclid, ...). No page reads them, and Google Analytics takes them from the
 * address in the browser, not from anything the Worker renders.
 *
 * Left in the page cache's key they would cost renders: a campaign link is a few extra copies, but a
 * click id is different on every click, so each such visitor would miss the cache and render the page
 * against the database. With them taken out of the key, `/liquidations?utm_source=x` is served the
 * cached `/liquidations`. The address the reader sees keeps them, so GA still counts the campaign.
 *
 * `ref` is not here: app/visits.ts counts it, and the CVD history page reads a `ref` of its own.
 * `rc` is the referral code a share link carries for the member sign-up handoff: the browser script
 * reads it, but the page itself never does, so it must not fragment the cache.
 */
const TRACKING =
  /^(utm_[a-z_]+|gclid|gbraid|wbraid|dclid|fbclid|msclkid|twclid|ttclid|li_fat_id|igshid|mc_cid|mc_eid|_ga|_gl|rc)$/i;

/**
 * The address without its tracking parameters, or null when it carries none. The rest of the query is
 * kept byte for byte, as the reader without a campaign tag would send it, so both land on one cached
 * copy (URLSearchParams would re-encode it: `a=BTC/USDT` back as `a=BTC%2FUSDT`, a different key).
 */
export function withoutTracking(url: URL): URL | null {
  return withoutMatching(url, (name) => TRACKING.test(name));
}

/**
 * Internal cache-key parameters (`__cta`, `__lang`, `__live`, `__member`) are added by this Worker
 * after an incoming request is read. Letting a client send one is a cache-key collision: a normal
 * request could hit the cached copy of a paid or member response, or poison the cache for a member.
 * Strip every double-underscore parameter before routing or caching; no route reads one.
 */
export function withoutReservedParams(url: URL): URL | null {
  return withoutMatching(url, (name) => name.startsWith("__"));
}

function withoutMatching(url: URL, matches: (name: string) => boolean): URL | null {
  const parts = url.search.replace(/^\?/, "").split("&");
  const kept = parts.filter((part) => {
    const name = part.split("=")[0] ?? "";
    let decoded = name;
    try {
      decoded = decodeURIComponent(name.replace(/\+/g, " "));
    } catch {
      // A malformed escape is not a parameter's name.
    }
    return !matches(decoded);
  });
  if (kept.length === parts.length) return null;
  const plain = new URL(url);
  plain.search = kept.filter((part) => part !== "").join("&");
  return plain;
}
