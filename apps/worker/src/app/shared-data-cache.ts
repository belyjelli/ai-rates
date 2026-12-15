import type { CvdOptions, DataSource, LiquidationMapOptions } from "./data";
import type { CacheLike } from "./edge-cache";

/** Shared market reads change much less often than a reader can open adjacent asset pages. */
const SHARED_READ_TTL_SECONDS = 10;
const CVD_READ_TTL_SECONDS = 60;
const SHARED_READ_ORIGIN = "https://airrates.net/__internal-data-cache";
const ISO_DATE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z$/;

function restoreDates(_key: string, value: unknown): unknown {
  return typeof value === "string" && ISO_DATE.test(value) ? new Date(value) : value;
}

/** Reuse database results across page URLs, JSON requests and MCP calls in this location. */
export function sharedDataReads(data: DataSource, cache: CacheLike): DataSource {
  const read = async <T>(
    key: string,
    load: () => Promise<T>,
    ttl = SHARED_READ_TTL_SECONDS,
  ): Promise<T> => {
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
            "cache-control": `public, max-age=${ttl}`,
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
      if (property === "bahtSpot") return () => read("baht-spot/v1", () => target.bahtSpot());
      if (property === "cvd") {
        return (options: CvdOptions) => {
          const { base, assetClass, windowHours, barMinutes } = options;
          const key = encodeURIComponent(
            JSON.stringify([base, assetClass, windowHours, barMinutes]),
          );
          return read(`cvd/v1/${key}`, () => target.cvd(options), CVD_READ_TTL_SECONDS);
        };
      }
      if (property === "cvdDetail") {
        return (options: Parameters<DataSource["cvdDetail"]>[0]) => {
          const { base, assetClass, windowHours, spans } = options;
          const hours = [...new Set([...spans, windowHours])].sort((a, b) => a - b);
          const key = encodeURIComponent(JSON.stringify([base, assetClass, windowHours, hours]));
          return read(
            `cvd-detail/v1/${key}`,
            () => target.cvdDetail(options),
            CVD_READ_TTL_SECONDS,
          );
        };
      }
      if (property === "liquidationMap") {
        return (options: LiquidationMapOptions) => {
          const until = options.until?.toISOString() ?? "rolling";
          const key = `liquidation-map/${options.windowHours}/${options.bucketHours}/${options.assets}/${encodeURIComponent(until)}/${encodeURIComponent(options.venues?.slice().sort().join(",") || "*")}`;
          return read(key, () => target.liquidationMap(options));
        };
      }
      if (property === "liquidationAsset") {
        return (options: Parameters<DataSource["liquidationAsset"]>[0]) => {
          const key = encodeURIComponent(
            JSON.stringify([
              options.base,
              options.assetClass,
              options.windowHours,
              options.bucketHours,
              options.bandPct,
              options.venues?.slice().sort() ?? null,
              options.bandChoices,
              options.reach,
              options.sideMinutes,
              options.pendingWide === true,
            ]),
          );
          return read(`liquidation-asset/v1/${key}`, () => target.liquidationAsset(options));
        };
      }
      if (property === "largestLiquidations") {
        return (options: Parameters<DataSource["largestLiquidations"]>[0]) => {
          const key = encodeURIComponent(
            JSON.stringify([
              options.windowHours,
              options.base,
              options.assetClass,
              options.venues?.slice().sort() ?? null,
              options.order,
              options.minUsd,
              options.limit,
              options.until?.toISOString() ?? null,
            ]),
          );
          return read(`largest-liquidations/v1/${key}`, () => target.largestLiquidations(options));
        };
      }
      if (property === "whaleSummary" && target.whaleSummary) {
        const load = target.whaleSummary.bind(target);
        return (options: Parameters<NonNullable<DataSource["whaleSummary"]>>[0]) => {
          const key = encodeURIComponent(
            JSON.stringify([options.base, options.assetClass, options.floorUsd]),
          );
          return read(`whale-summary/v1/${key}`, () => load(options));
        };
      }
      if (property === "whalePositions") {
        return (options: Parameters<DataSource["whalePositions"]>[0]) => {
          const key = encodeURIComponent(JSON.stringify([options.base, options.assetClass]));
          return read(`whale-positions/v1/${key}`, () => target.whalePositions(options));
        };
      }
      return Reflect.get(target, property, receiver) as unknown;
    },
  });
}
