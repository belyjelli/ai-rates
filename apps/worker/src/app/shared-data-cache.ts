import type {
  ArbitrageOptions,
  CvdOptions,
  DataSource,
  HeatmapOptions,
  LiquidationMapOptions,
  ScreenerFilters,
} from "./data";
import type { CacheLike } from "./edge-cache";

/** Shared market reads change much less often than a reader can open adjacent asset pages. */
const SHARED_READ_TTL_SECONDS = 10;
const CVD_READ_TTL_SECONDS = 60;
/**
 * How long the location may keep answering from the last good read when the database fails a
 * fresh load. Pages already ride out an outage through app/edge-cache.ts; this is for the JSON API
 * and page sections that call shared reads directly. Ten minutes rides out a bad path without
 * passing off a very old market print as current.
 */
const STALE_IF_ERROR_SECONDS = 600;
const SHARED_READ_ORIGIN = "https://airrates.net/__internal-data-cache";
const ISO_DATE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z$/;

function restoreDates(_key: string, value: unknown): unknown {
  return typeof value === "string" && ISO_DATE.test(value) ? new Date(value) : value;
}

/** A deterministic key for option objects: object keys sorted, arrays preserved, dates ISO. */
function stable(value: unknown): unknown {
  if (value instanceof Date) return value.toISOString();
  if (Array.isArray(value)) return value.map(stable);
  if (value !== null && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>)
        .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
        .map(([key, item]) => [key, stable(item)]),
    );
  }
  return value;
}

const keyOf = (value: unknown) => encodeURIComponent(JSON.stringify(stable(value)));

interface Kept<T> {
  at: number;
  ttl: number;
  value: T;
}

/** Reuse database results across page URLs, JSON requests and MCP calls in this location. */
export function sharedDataReads(
  data: DataSource,
  cache: CacheLike,
  now: () => number = Date.now,
): DataSource {
  const read = async <T>(
    key: string,
    load: () => Promise<T>,
    ttl = SHARED_READ_TTL_SECONDS,
  ): Promise<T> => {
    const request = new Request(`${SHARED_READ_ORIGIN}/${key}`);
    const hit = await cache.match(request).catch(() => undefined);
    let kept: Kept<T> | null = null;
    if (hit) {
      try {
        const parsed = JSON.parse(await hit.text(), restoreDates) as Partial<Kept<T>>;
        if (
          typeof parsed.at === "number" &&
          typeof parsed.ttl === "number" &&
          Object.hasOwn(parsed, "value")
        ) {
          kept = parsed as Kept<T>;
        }
      } catch {
        // A damaged or old serialization is a cache miss; the database remains authoritative.
      }
    }
    if (kept && now() - kept.at >= 0 && now() - kept.at <= kept.ttl * 1000) return kept.value;

    try {
      const value = await load();
      await cache
        .put(
          request,
          new Response(JSON.stringify({ at: now(), ttl, value }), {
            headers: {
              // Keep the copy long enough to serve it stale if the next load fails; freshness is
              // decided inside the payload above, not by the HTTP max-age.
              "cache-control": `public, max-age=${STALE_IF_ERROR_SECONDS}`,
              "content-type": "application/json",
            },
          }),
        )
        .catch(() => {});
      return value;
    } catch (error) {
      if (kept && now() - kept.at <= STALE_IF_ERROR_SECONDS * 1000) return kept.value;
      throw error;
    }
  };

  return new Proxy(data, {
    get(target, property, receiver) {
      if (property === "overview") return () => read("overview", () => target.overview());
      if (property === "bahtSpot") return () => read("baht-spot/v1", () => target.bahtSpot());
      if (property === "screener") {
        return (filters: ScreenerFilters, options?: Parameters<DataSource["screener"]>[1]) => {
          const key = keyOf(["v1", filters, options ?? null]);
          return read(`screener/${key}`, () => target.screener(filters, options));
        };
      }
      if (property === "heatmap") {
        return (options: HeatmapOptions) => {
          const key = keyOf(["v1", options]);
          return read(`heatmap/${key}`, () => target.heatmap(options));
        };
      }
      if (property === "arbitrage") {
        return (options: ArbitrageOptions, pairing?: Parameters<DataSource["arbitrage"]>[1]) => {
          const key = keyOf(["v1", options, pairing ?? null]);
          return read(`arbitrage/${key}`, () => target.arbitrage(options, pairing));
        };
      }
      if (property === "assetBars") {
        return (options: CvdOptions) => {
          const key = keyOf(["v1", options]);
          return read(`asset-bars/${key}`, () => target.assetBars(options), CVD_READ_TTL_SECONDS);
        };
      }
      if (property === "recentCascades") {
        return (hours: number) =>
          read(
            `recent-cascades/v1/${hours}`,
            () => target.recentCascades(hours),
            SHARED_READ_TTL_SECONDS,
          );
      }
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
