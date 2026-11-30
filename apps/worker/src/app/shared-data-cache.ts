import type { DataSource, LiquidationMapOptions } from "./data";

/** Shared market reads change much less often than a reader can open adjacent asset pages. */
const SHARED_READ_TTL_SECONDS = 10;
const SHARED_READ_ORIGIN = "https://airrates.net/__internal-data-cache";
const ISO_DATE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z$/;

function restoreDates(_key: string, value: unknown): unknown {
  return typeof value === "string" && ISO_DATE.test(value) ? new Date(value) : value;
}

/**
 * Reuse only the small set of market-wide reads shared by many distinct page URLs. The HTML cache
 * already handles repeat visits to one URL; this cache keeps /BTC, /ETH, and other asset pages from
 * rescanning the same overview and liquidation map in the same Cloudflare location. Ten seconds is
 * below the page's 30-second freshness window. Other data reads remain page-specific.
 */
export function sharedDataReads(data: DataSource, cache: Cache): DataSource {
  const read = async <T>(key: string, load: () => Promise<T>): Promise<T> => {
    const request = new Request(`${SHARED_READ_ORIGIN}/${key}`);
    const kept = await cache.match(request).catch(() => undefined);
    if (kept) {
      try {
        return JSON.parse(await kept.text(), restoreDates) as T;
      } catch {
        // A damaged or old serialization is a cache miss; the database remains authoritative.
      }
    }

    const value = await load();
    await cache
      .put(
        request,
        new Response(JSON.stringify(value), {
          headers: {
            "cache-control": `public, max-age=${SHARED_READ_TTL_SECONDS}`,
            "content-type": "application/json",
          },
        }),
      )
      .catch(() => {});
    return value;
  };

  return new Proxy(data, {
    get(target, property, receiver) {
      if (property === "overview") return () => read("overview", () => target.overview());
      if (property === "liquidationMap") {
        return (options: LiquidationMapOptions) => {
          const until = options.until?.toISOString() ?? "rolling";
          const key = `liquidation-map/${options.windowHours}/${options.bucketHours}/${options.assets}/${encodeURIComponent(until)}`;
          return read(key, () => target.liquidationMap(options));
        };
      }
      return Reflect.get(target, property, receiver) as unknown;
    },
  });
}
