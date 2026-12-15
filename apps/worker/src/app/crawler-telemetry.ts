/**
 * UA-level telemetry for crawlers and AI fetchers: one Analytics Engine point per bot request.
 *
 * The human visit counter (app/visits.ts) deliberately drops bots; the API counter (app/api-analytics.ts)
 * lumps them into "crawler". That hides the thing GEO needs: whether a named answer engine reached a
 * page or Markdown copy, and whether the gate, cold-render limiter or a 5xx stopped it. Every point
 * carries a short normalised crawler name (never the full User-Agent), the endpoint, status, cache
 * state, content kind and colo. Read with apps/worker/scripts/crawlers.ts.
 */
import { apiEndpoint } from "./api-analytics";
import { isCrawler, retrievalAgent } from "./load-shed";

const KNOWN =
  /\b(GPTBot|ClaudeBot|Claude-Web|anthropic-ai|CCBot|Bytespider|Applebot-Extended|meta-externalagent|Amazonbot|Google-Extended|Google-CloudVertexBot|Diffbot|Omgilibot|cohere-ai|PerplexityBot|Perplexity-User|Claude-SearchBot|Claude-User|OAI-SearchBot|ChatGPT-User|Googlebot|Google-InspectionTool|GoogleOther|Storebot-Google|bingbot|Baiduspider|PetalBot|KimiBot)\b/i;

/** A short name for a crawler request, or null for a browser/reader. */
export function crawlerName(request: Request): string | null {
  const asn = (request as Request & { cf?: { asn?: number } }).cf?.asn;
  const retrieval = retrievalAgent(request, asn);
  if (retrieval !== null) return retrieval;
  const agent = request.headers.get("user-agent") ?? "";
  const matched = KNOWN.exec(agent)?.[1];
  if (matched) return matched.toLowerCase();
  return isCrawler(request) ? "other-crawler" : null;
}

/** One Analytics Engine data point for a crawler response. */
export function crawlerPoint(
  request: Request,
  response: Response | undefined,
  elapsedMs: number,
): {
  indexes: string[];
  blobs: string[];
  doubles: number[];
} | null {
  const name = crawlerName(request);
  if (name === null) return null;
  const url = new URL(request.url);
  const endpoint = (apiEndpoint(url) ?? url.pathname).slice(0, 120);
  const type = (response?.headers.get("content-type") ?? "").toLowerCase();
  const kind = type.startsWith("text/markdown")
    ? "markdown"
    : type.startsWith("text/html")
      ? "html"
      : type.startsWith("application/json")
        ? "json"
        : type.startsWith("text/plain")
          ? "text"
          : type.startsWith("application/xml")
            ? "xml"
            : "other";
  const cf = (request as Request & { cf?: { colo?: string } }).cf;
  return {
    indexes: [name],
    blobs: [
      name,
      endpoint,
      request.method,
      String(response?.status ?? 0),
      response?.headers.get("x-airrates-cache") ?? "none",
      kind,
      cf?.colo ?? "",
      response?.headers.get("x-airrates-plan") ?? "none",
    ],
    doubles: [1, Math.max(0, elapsedMs)],
  };
}
