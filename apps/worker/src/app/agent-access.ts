/**
 * The gate that turns high-volume anonymous demand into a key, and a free key into an upgrade.
 *
 * WHY. The 28 days to 2026-12-12 carried 13.6M 5xx replies, 12.8M of them on `/liquidations/<asset>`:
 * a distributed crawler walking public pages that the database has to render. None of it is measured
 * as a customer, and all of it competes with the readers who can subscribe. The product's free plan
 * already issues two API keys per member, so the funnel exists; what was missing was a moment where
 * creating one is the obvious next step and a moment where the free key stops being enough.
 *
 * THREE STATES, TWO PROMPTS.
 *   anonymous  no credential, or one this site does not know: `key_required`, and the link carries
 *              the endpoint they just asked for so the signup page can pre-fill the reason.
 *   free       a valid key without an active `api`/`capital` grant: the same data at a higher rate,
 *              then `upgrade_required` with the plan they are on and the one that removes the cap.
 *   api        a valid key with the paid grant: full rate, no prompt that sells anything.
 *
 * The responses are deliberately useful, not a generic 429: the exact endpoint, the limit, both
 * next steps, and the OpenAPI document. An operator's next request should be the one we named.
 *
 * The gate only covers the surfaces the demand actually uses: `/v1/liquidations`, `/v1/rates`,
 * `/v1/cvd`, `/v1/arbitrage`, and `/liquidations/*` pages. Discovery paths (`/v1/health`,
 * `/v1/venues`, `/v1/openapi.json`, the screener, the homepage) stay free so citations and casual
 * readers still work. Search crawlers and AI fetchers are exempt on the page surface: their crawl is
 * the top of the human funnel, not a cost.
 */
import { esc } from "../web/format";

export type Plan = "anonymous" | "free" | "api";
/** What the membership database's plan lookup may answer: a plan, no such key, or it could not ask. */
export type Resolution = Plan | "invalid" | "unavailable";

/** The limit each plan gets per Cloudflare location. Free is the key-creation reward; api is paid. */
export const LIMITS: Record<Plan, { requests: number; windowSeconds: number }> = {
  anonymous: { requests: 60, windowSeconds: 60 },
  free: { requests: 120, windowSeconds: 60 },
  api: { requests: 600, windowSeconds: 60 },
};

export const MEMBER_ORIGIN = "https://member.airrates.net";
export const SITE_ORIGIN = "https://airrates.net";
/** Where an agent starts its own key request; a person approves it in a browser. */
export const AGENT_SIGNUP_URL = `${MEMBER_ORIGIN}/api/agent/signup`;
export const AGENT_AUTH_URL = `${MEMBER_ORIGIN}/auth.md`;

const KEY = /^plk_(?:live|test)_[A-Za-z0-9_-]{43}$/;
/** The paths whose anonymous demand is large enough to be worth a prompt. */
const API_GATED = new Set([
  "/v1/liquidations",
  "/v1/rates",
  "/v1/cvd",
  "/v1/arbitrage",
  "/v1/settled-card",
  "/mcp",
  "/a2a",
]);

/** The key from an `Authorization: Bearer plk_…` header, or null. Keys are never accepted in a URL. */
export function keyFrom(request: Request): string | null {
  const header = request.headers.get("authorization") ?? "";
  if (!header.startsWith("Bearer ")) return null;
  const token = header.slice("Bearer ".length).trim();
  return KEY.test(token) ? token : null;
}

/** Whether an address is behind the gate: a high-volume API route or a liquidation page. */
export function gatedSurface(pathname: string): "api" | "page" | null {
  const path = pathname.replace(/\/+$/, "") || "/";
  // The card is gated as a prefix as well as a path: `/v1/settled-card/{id}` must not be the one
  // uncapped read on the surface, or a crawler walking IDs would get the whole history for free.
  if (API_GATED.has(path) || path.startsWith("/v1/settled-card/")) return "api";
  if (path === "/liquidations" || path.startsWith("/liquidations/")) return "page";
  return null;
}

/** The URL that starts the key funnel, carrying the endpoint the caller actually wanted. */
export function createKeyUrl(endpoint: string): string {
  return `${MEMBER_ORIGIN}/member/signup?for=api&endpoint=${encodeURIComponent(endpoint)}`;
}

export function upgradeUrl(): string {
  return `${MEMBER_ORIGIN}/member/membership?tier=api`;
}

const LINKS = {
  create_key: createKeyUrl,
  keys: `${MEMBER_ORIGIN}/member/workers`,
  upgrade: upgradeUrl,
  docs: `${SITE_ORIGIN}/access`,
  openapi: `${SITE_ORIGIN}/v1/openapi.json`,
} as const;

interface Prompt {
  status: number;
  error: "key_required" | "upgrade_required" | "rate_limited" | "key_invalid";
  message: string;
  retryAfter: number;
}

function promptFor(plan: Resolution): Prompt {
  if (plan === "invalid") {
    return {
      status: 401,
      error: "key_invalid",
      message:
        "That API key is not valid, or it was revoked. Create a key, or check the one you sent.",
      retryAfter: 0,
    };
  }
  if (plan === "free") {
    return {
      status: 429,
      error: "upgrade_required",
      message:
        "Your free key reached its request limit. The API plan removes the cap and adds bulk history.",
      retryAfter: LIMITS.free.windowSeconds,
    };
  }
  if (plan === "api") {
    return {
      status: 429,
      error: "rate_limited",
      message: `The API plan allows ${LIMITS.api.requests} requests a minute. Wait a moment and retry.`,
      retryAfter: LIMITS.api.windowSeconds,
    };
  }
  return {
    status: 429,
    error: "key_required",
    message: `This request rate needs an API key. The free plan includes two keys; the API plan raises the limit to ${LIMITS.api.requests} a minute.`,
    retryAfter: LIMITS.anonymous.windowSeconds,
  };
}

const JSON_HEADERS = {
  "content-type": "application/json; charset=utf-8",
  "cache-control": "no-store",
  "x-robots-tag": "noindex, nofollow",
} as const;

function payload(prompt: Prompt, plan: Resolution, endpoint: string) {
  return {
    error: prompt.error,
    message: prompt.message,
    endpoint,
    plan: plan === "invalid" || plan === "unavailable" ? "anonymous" : plan,
    limit: plan === "api" ? LIMITS.api : plan === "free" ? LIMITS.free : LIMITS.anonymous,
    create_key: createKeyUrl(endpoint),
    agent_signup: { start: AGENT_SIGNUP_URL, auth: AGENT_AUTH_URL },
    keys: LINKS.keys,
    upgrade: upgradeUrl(),
    docs: LINKS.docs,
    openapi: LINKS.openapi,
  };
}

/** A plain retry when the plan lookup itself is unavailable: do not sell a key we could not check. */
export function plainRateLimit(surface: "api" | "page", retryAfter = 60): Response {
  if (surface === "api") {
    return new Response(
      JSON.stringify({
        error: "rate_limited",
        message: "Too many requests. Retry shortly.",
        retry_after: retryAfter,
      }),
      {
        status: 429,
        headers: {
          ...JSON_HEADERS,
          "retry-after": String(retryAfter),
          "x-airrates-plan": "anonymous",
        },
      },
    );
  }
  return new Response(
    `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="robots" content="noindex"><title>Too many requests</title></head><body style="font:15px system-ui;padding:32px"><h1>Too many requests</h1><p>Retry in ${retryAfter} seconds.</p></body></html>`,
    {
      status: 429,
      headers: {
        "content-type": "text/html; charset=utf-8",
        "cache-control": "no-store",
        "retry-after": String(retryAfter),
        "x-airrates-plan": "anonymous",
      },
    },
  );
}

export function keyPrompt(surface: "api" | "page", plan: Resolution, endpoint: string): Response {
  const prompt = promptFor(plan);
  const reportedPlan = plan === "invalid" || plan === "unavailable" ? "anonymous" : plan;
  if (surface === "api") {
    return new Response(JSON.stringify(payload(prompt, plan, endpoint)), {
      status: prompt.status,
      headers: {
        ...JSON_HEADERS,
        "x-airrates-plan": reportedPlan,
        ...(prompt.retryAfter ? { "retry-after": String(prompt.retryAfter) } : {}),
        link: `<${LINKS.docs}>; rel="help", <${LINKS.openapi}>; rel="service-desc"`,
      },
    });
  }
  const create = createKeyUrl(endpoint);
  const upgrade = upgradeUrl();
  const body = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex"><title>${prompt.error === "upgrade_required" ? "Upgrade for bulk access" : "Bulk access needs a key"}</title>
<style>
:root{color-scheme:light dark;--ink:#1b1b1f;--muted:#63636e;--bg:#fbfbfd;--card:#fff;--accent:#1c66a8;--rule:#d9d9e0}
@media(prefers-color-scheme:dark){:root{--ink:#ececf1;--muted:#a0a0ab;--bg:#101014;--card:#17171c;--rule:#33333d}}
*{box-sizing:border-box}body{margin:0;min-height:100vh;display:grid;place-items:center;padding:32px;background:var(--bg);color:var(--ink);font:15px/1.55 ui-sans-serif,system-ui,-apple-system,"Segoe UI",sans-serif}
main{max-width:560px}code{font:13px ui-monospace,SFMono-Regular,Menlo,monospace;background:var(--card);border:1px solid var(--rule);border-radius:4px;padding:1px 5px}
h1{font-size:22px;margin:0 0 10px}p{color:var(--muted)}.why{color:var(--muted);font-size:13px;margin-top:22px}
a.btn{display:inline-block;background:var(--accent);color:#fff;text-decoration:none;padding:10px 14px;border-radius:6px;font-weight:600;margin:8px 8px 0 0}
a.alt{background:transparent;color:var(--accent);border:1px solid var(--rule)}
</style></head><body><main>
<h1>${prompt.error === "upgrade_required" ? "Your free key reached its limit" : "This is bulk access"}</h1>
<p>${esc(prompt.message)} You asked for <code>${esc(endpoint)}</code>.</p>
<p><a class="btn" href="${esc(create)}">Create a free API key</a><a class="btn alt" href="${esc(upgrade)}">Compare the API plan</a></p>
<p class="why">Free keys include two keys and ${LIMITS.free.requests} requests a minute. The API plan includes ${LIMITS.api.requests} a minute, bulk history and priority access. <a href="${esc(LINKS.docs)}">How agent access works</a> · <a href="${esc(LINKS.openapi)}">OpenAPI</a></p>
<p class="why">Running as an AI agent? <code>POST ${esc(AGENT_SIGNUP_URL)}</code> starts a request; the person with you approves it in a browser and you poll for the key. <a href="${esc(AGENT_AUTH_URL)}">Agent onboarding</a>.</p>
</main></body></html>`;
  return new Response(body, {
    status: prompt.status,
    headers: {
      "content-type": "text/html; charset=utf-8",
      "cache-control": "no-store",
      "x-robots-tag": "noindex, nofollow",
      "x-airrates-plan": reportedPlan,
      ...(prompt.retryAfter ? { "retry-after": String(prompt.retryAfter) } : {}),
    },
  });
}
