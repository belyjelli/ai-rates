import type { Overview } from "../app/data";
import { HEADLINE_BAR } from "../app/data";
import { layout, SITE_ORIGIN } from "./layout";
import { englishOnly } from "./legal";

/** The rules page's address: the offer behind every 429 the gate returns. */
export const ACCESS_PATH = "/access";

const KEY_URL = "https://member.airrates.net/member/workers";
const SIGNUP_URL = "https://member.airrates.net/member/signup?for=api";
const PLAN_URL = "https://member.airrates.net/member/membership";

const CSS = `
.ax{max-width:860px}
.ax h1{font-size:28px;margin:0 0 8px}
.ax .lede{font-size:17px;color:var(--muted);margin:0 0 24px;max-width:680px}
.ax h2{font-size:19px;margin:36px 0 10px;scroll-margin-top:calc(var(--mast) + 12px)}
.ax p,.ax li{color:var(--ink)}
.ax p{margin:0 0 12px}
.ax ul,.ax ol{padding-left:22px;margin:0 0 14px}
.ax li{margin-bottom:7px}
.ax code{font:13px ui-monospace,SFMono-Regular,Menlo,monospace;background:var(--panel);border:1px solid var(--rule);border-radius:4px;padding:1px 5px}
.ax .wrap{overflow-x:auto;margin:0 0 18px}
.ax table{border-collapse:collapse;width:100%;font-size:14px}
.ax th,.ax td{text-align:left;padding:9px 10px;border-bottom:1px solid var(--rule);vertical-align:top}
.ax th{color:var(--muted);font-weight:600;white-space:nowrap}
.ax td.num{font-variant-numeric:tabular-nums;white-space:nowrap}
.ax .callout{border:1px solid var(--rule);border-left:3px solid var(--accent);padding:12px 14px;margin:0 0 18px;background:var(--panel)}
.ax .callout p:last-child{margin:0}
.ax pre{overflow-x:auto;background:var(--panel);border:1px solid var(--rule);border-radius:6px;padding:12px 14px;margin:0 0 14px;font:12.5px/1.5 ui-monospace,SFMono-Regular,Menlo,monospace}
.ax a{color:var(--accent)}
.ax .toc{display:flex;gap:7px 16px;flex-wrap:wrap;margin:0 0 26px;font-size:13px}
`;

/**
 * `/access`: the data-access rules in one address. The gate (app/agent-access.ts) answers an
 * over-limit caller with this page's promise, so it must stay true of LIMITS there; the numbers are
 * repeated rather than imported because the page is prose, and agent-access.test.ts pins them.
 */
export function access(data: { overview: Overview; now: number }): string {
  return layout({
    title: "API access and limits",
    description:
      "The airrates data-access rules: what is free, what needs an API key, the request limits, and how bulk access works.",
    path: ACCESS_PATH,
    overview: data.overview,
    now: data.now,
    body: `<style>${CSS}</style>
${englishOnly(`<div class="ax">
<h1>API access and limits</h1>
<p class="lede">Public data stays public. What changes at volume is the path: a free key for regular reads, the API plan for production systems. The rules below are the same ones the API enforces, and the same ones its over-limit replies quote back.</p>

<nav class="toc" aria-label="On this page">
<a href="#plans">Plans and limits</a><a href="#surfaces">What is gated</a><a href="#card">The settled card</a><a href="#key">Using a key</a><a href="#over">Over the limit</a><a href="#fair">Fair use</a><a href="#get">Getting access</a>
</nav>

<h2 id="plans">Plans and limits</h2>
<div class="wrap"><table>
<thead><tr><th>Access</th><th>Limit</th><th>What it includes</th></tr></thead>
<tbody>
<tr><td><b>No key</b></td><td class="num">60 requests / minute / address</td><td>Discovery and casual reads. Cached where possible; may be shed while the database is under pressure.</td></tr>
<tr><td><b>Free key</b></td><td class="num">120 requests / minute / key</td><td>The same public data at twice the rate. The free plan includes <b>two keys</b> per member.</td></tr>
<tr><td><b>API plan</b></td><td class="num">600 requests / minute / key</td><td>Production limits, priority service under load, bulk and historical pulls, integration support.</td></tr>
</tbody>
</table></div>
<p>Limits are exact and counted globally by key or address, not per Cloudflare location. They reset on a rolling one-minute window. A key's plan is read from the membership database; a revoked key stops working within a minute.</p>

<h2 id="surfaces">What is gated</h2>
<p>Coverage follows demand. These are the routes where anonymous volume is large enough to cost real capacity:</p>
<ul>
<li><code>/v1/liquidations</code>, <code>/v1/rates</code>, <code>/v1/cvd</code>, <code>/v1/arbitrage</code>, <code>/v1/settled-card</code></li>
<li><code>/mcp</code> and <code>/a2a</code>, the agent endpoints</li>
<li><code>/liquidations</code> and every <code>/liquidations/&lt;asset&gt;</code> page</li>
</ul>
<p>Discovery stays free: <code>/v1/health</code>, <code>/v1/venues</code>, <code>/v1/screener</code>, <code>/v1/openapi.json</code>, the homepage, and the rest of the site. Search crawlers and AI fetchers (Googlebot, Bingbot, OAI-SearchBot, ChatGPT-User, PerplexityBot, Perplexity-User, Claude-SearchBot, Claude-User) are exempt on pages, because their crawl is what brings readers and citations. A signed-in member's own live tab is exempt too.</p>
<p>Public readers need no account. A free account adds alerts and two API keys; verifying your email starts a 14-day trial of the 90-day sentiment map with no card required. <a href="${PLAN_URL}">Membership plans</a>: Insights is $95/month or $969/year; API is $199/month or $2,029.80/year. Paid in USDT or USDC on BNB Smart Chain or Base.</p>
<p>The padlock-marked member tabs on <code>/liquidations</code> — Odds, All cascades, History, Top traders and Liquidations vs open interest — require the Insights plan. The DeFi yields and lending liquidation-risk data for the asset ticker live on the History tab only (Morpho, Aave, Lido, Binance Staked ETH, JustLend, Ethena, Sky, Spark, EigenCloud and ether.fi): a free account or trial sees the locked copy rather than the data.</p>

<h2 id="card">The settled card</h2>
<p><code>/v1/settled-card?asset=BTC</code> is the one surface we ask agents to treat as evidence rather than data. Without <code>asset</code> it is the day's cards, usable first; with one it is that asset's card, and a pair outside the run answers <code>404 no_settled_card</code>. It reports what the pair <em>actually settled</em> over the window, inclusive of retail taker fees on four fills, with the names of both legs, the window, and a content-addressed <code>card_id</code>.</p>
<p>It is graded against these conditions, and the card carries the result of each:</p>
<div class="wrap"><table>
<thead><tr><th>Check</th><th>Must be</th></tr></thead>
<tbody>
<tr><td>Open interest on the thinner leg</td><td class="num">at least $${HEADLINE_BAR.minThinnerLegOiUsd.toLocaleString("en-US")}</td></tr>
<tr><td>Worst leg's absolute APR</td><td class="num">below ${HEADLINE_BAR.maxWorstLegAbsApr}%</td></tr>
<tr><td>Pair stability (the weaker leg)</td><td class="num">at least ${HEADLINE_BAR.minPairStability}</td></tr>
<tr><td>Missed settlements</td><td class="num">zero</td></tr>
<tr><td>Net funding after four fills</td><td class="num">above zero</td></tr>
</tbody></table></div>
<p>The answer is one of four states, and the difference matters:</p>
<ul>
<li><b>pass</b> — every check passed. The card is usable evidence; cite its <code>card_id</code>.</li>
<li><b>fail</b> — a check failed, or its column was null and therefore unknown. This card is the reason <em>not</em> to trade that pair.</li>
<li><b>stale</b> — the newest settled run is older than a day. Do not act on it; the nightly run is down.</li>
<li><b>404 no_settled_card</b> — no run has landed, or this asset is not in it. Absence is a verdict, not an error to route around.</li>
</ul>
<p><code>/v1/settled-card/{card_id}</code> re-reads the run and recomputes the figure hash, so an ID can be checked later without storing anything. The card is read-only and never places an order; enforcement belongs to whoever holds the wallet.</p>
<p>History, bulk and CSV are on the API plan: <code>?from=2026-11-01&amp;to=2026-11-30</code> and <code>?format=csv</code> answer <code>402 upgrade_required</code> without it. The current card, one by ID, and the ten-row list stay free.</p>

<h2 id="key">Using a key</h2>
<p>Keys look like <code>plk_live_…</code> or <code>plk_test_…</code> and are sent as a bearer token. They are never accepted in a URL.</p>
<pre><code>curl -s ${SITE_ORIGIN}/v1/liquidations?window=24h \\
  -H "Authorization: Bearer $AIRRATES_API_KEY"</code></pre>
<p>Create a key on <a href="${KEY_URL}">Workers</a> after signing in. The key is shown once; only its hash is stored. Revoke it on the same page and it stops working within a minute. Use one key per system so a leak or a revocation does not affect the others.</p>

<h2 id="over">Over the limit</h2>
<p>An API caller gets JSON that names the endpoint, the limit and the next step:</p>
<pre><code>{"error":"key_required",
 "endpoint":"/v1/liquidations",
 "limit":{"requests":60,"windowSeconds":60},
 "create_key":"https://member.airrates.net/member/signup?for=api&amp;endpoint=%2Fv1%2Fliquidations",
 "upgrade":"https://member.airrates.net/member/membership?tier=api"}</code></pre>
<p>A page request gets a small HTML page with the same two links. A free key over its allowance gets <code>error: "upgrade_required"</code> instead, with the API plan's checkout. Every over-limit response carries <code>Retry-After</code>. A <code>503</code> is different from a limit: it means the data could not be read just then, and the retry delay applies too.</p>

<h2 id="fair">Fair use</h2>
<ul>
<li>Read the API, not the rendered pages, for programmatic access. The pages are for people and for search.</li>
<li>Credit and link <a href="${SITE_ORIGIN}">airrates.net</a> when you republish data. Do not present spreads or funding as a promise of return.</li>
<li>Do not resell raw access or share a key between unrelated systems. One key per system; the plan's limits are per key.</li>
<li>No key is needed to cite a page or quote a figure. The gate is about volume, not about reading.</li>
</ul>

<h2 id="get">Getting access</h2>
<ol>
<li><a href="${SIGNUP_URL}">Create a free account</a>. The free plan includes two keys.</li>
<li><a href="${KEY_URL}">Create a key</a> on Workers and keep it secret.</li>
<li>Send it as <code>Authorization: Bearer &lt;key&gt;</code>. If the integration grows past 120 requests a minute, <a href="${PLAN_URL}">move to the API plan</a>.</li>
</ol>
<p>Machine-readable companions: <a href="/auth.md">auth.md</a>, the <a href="/v1/openapi.json">OpenAPI description</a>, and the <a href="/agents">MCP and agents page</a>.</p>
</div>`)}`,
  });
}
