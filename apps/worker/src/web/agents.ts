import { A2A_PATH, SKILLS } from "../app/a2a";
import type { Overview } from "../app/data";
import { MCP_PATH, PROTOCOLS, TOOLS } from "../app/mcp";
import { SKILL_PATH } from "../app/openapi";
import { esc } from "./format";
import { layout, SITE_ORIGIN } from "./layout";
import { englishOnly } from "./legal";

/** The page's address. Not /mcp: that is the server itself, and a GET there must stay a 405. */
export const AGENTS_PATH = "/agents";

const MCP_URL = `${SITE_ORIGIN}${MCP_PATH}`;
const A2A_URL = `${SITE_ORIGIN}${A2A_PATH}`;

/** A block to copy from: the text as served, and a button that copies it. */
const block = (text: string) =>
  `<div class="ag-code"><pre><code>${esc(text)}</code></pre><button type="button" class="ag-copy">copy</button></div>`;

const json = (value: unknown) => JSON.stringify(value, null, 2);

/** One client's setup: where it goes and what to paste. */
interface Client {
  id: string;
  name: string;
  steps: string;
  code: string;
}

const CLIENTS: Client[] = [
  {
    id: "claude-code",
    name: "Claude Code",
    steps:
      "Run this once in a terminal. <code>--scope user</code> makes it available in every project; leave it out to add it to the current project only. Then type <code>/mcp</code> in Claude Code: airrates should be listed as connected, with three tools.",
    code: `claude mcp add --transport http --scope user airrates ${MCP_URL}`,
  },
  {
    id: "claude",
    name: "Claude (web, desktop and mobile)",
    steps: `Open <b>Settings → Connectors → Add custom connector</b>. Name it <code>airrates</code> and paste the URL below. Leave the OAuth client ID and secret empty: there is nothing to sign in to. Then turn the connector on for a chat from the tools menu under the message box.`,
    code: MCP_URL,
  },
  {
    id: "claude-desktop-config",
    name: "Claude Desktop, by config file",
    steps:
      "For a version without custom connectors, or if you keep servers in the config file. The file is <code>claude_desktop_config.json</code> (Settings → Developer → Edit Config). This runs <code>mcp-remote</code>, a small bridge for clients that only start local servers, so it needs Node.js. Restart Claude Desktop afterwards.",
    code: json({
      mcpServers: { airrates: { command: "npx", args: ["-y", "mcp-remote", MCP_URL] } },
    }),
  },
  {
    id: "cursor",
    name: "Cursor",
    steps:
      "Add this to <code>~/.cursor/mcp.json</code> for every project, or <code>.cursor/mcp.json</code> in one project. Cursor lists airrates under Settings → MCP; switch it on there.",
    code: json({ mcpServers: { airrates: { url: MCP_URL } } }),
  },
  {
    id: "vscode",
    name: "VS Code (Copilot agent mode)",
    steps:
      "Add this to <code>.vscode/mcp.json</code> in your workspace, or run <b>MCP: Add Server</b> from the command palette and choose HTTP. Start the server from the file's code lens, then pick its tools in agent mode.",
    code: json({ servers: { airrates: { type: "http", url: MCP_URL } } }),
  },
  {
    id: "windsurf",
    name: "Windsurf",
    steps:
      "Add this to <code>~/.codeium/windsurf/mcp_config.json</code>, then refresh the MCP list in Cascade.",
    code: json({ mcpServers: { airrates: { serverUrl: MCP_URL } } }),
  },
  {
    id: "gemini-cli",
    name: "Gemini CLI",
    steps:
      "Add this to <code>~/.gemini/settings.json</code>. <code>/mcp</code> in the CLI lists the tools.",
    code: json({ mcpServers: { airrates: { httpUrl: MCP_URL } } }),
  },
  {
    id: "codex",
    name: "OpenAI Codex CLI",
    steps: "Add this to <code>~/.codex/config.toml</code>.",
    code: `[mcp_servers.airrates]\nurl = "${MCP_URL}"`,
  },
  {
    id: "other",
    name: "Any other client",
    steps:
      "If it speaks Streamable HTTP, give it the URL and choose no authentication. If it can only start a local (stdio) server, have it run the bridge below.",
    code: `npx -y mcp-remote ${MCP_URL}`,
  },
];

const curl = (body: unknown, url = MCP_URL) =>
  `curl -s ${url} \\\n  -H 'content-type: application/json' \\\n  -d '${JSON.stringify(body)}'`;

/** The documents an agent can find the site by, in the order one would read them. */
const INDEX: { path: string; what: string; spec: string }[] = [
  {
    path: "/.well-known/ai-catalog.json",
    what: "The agent index: one entry for each way an agent can use the site (the MCP server, the A2A agent, the API catalog, the OpenAPI description and the skill), with example questions each one answers. Start here to find everything else.",
    spec: "ARD AI catalog 1.0",
  },
  {
    path: "/.well-known/mcp/server-card.json",
    what: "The MCP server card: the server's name, version, endpoint, transport, that it needs no authentication, and its tools. A client or registry reads this to learn about the server without connecting to it.",
    spec: "MCP server card",
  },
  {
    path: "/.well-known/agent-card.json",
    what: "The A2A agent card: who runs the agent, where to send messages, what it accepts and returns, and its skills with example questions.",
    spec: "A2A 1.0, with 0.3 fields",
  },
  {
    path: "/.well-known/agent-skills/index.json",
    what: "The skills index: one skill, airrates-api, with a SHA-256 digest of the exact file served, so an agent can check it has not changed.",
    spec: "Agent Skills Discovery 0.2",
  },
  {
    path: SKILL_PATH,
    what: "The skill itself: a Markdown file an agent loads to learn every API endpoint and how to use the data fairly.",
    spec: "SKILL.md",
  },
  {
    path: "/.well-known/api-catalog",
    what: "The API catalog: where the JSON API's description, docs and health check are. Every page also points here in its HTTP Link header.",
    spec: "RFC 9727",
  },
  {
    path: "/v1/openapi.json",
    what: "The JSON API, described endpoint by endpoint with every parameter.",
    spec: "OpenAPI 3.1",
  },
  {
    path: "/auth.md",
    what: "How an agent gets access: public discovery needs no key; bulk volume uses a free member key, and the API plan raises the limit. Includes the exact limits and where keys are created.",
    spec: "auth.md",
  },
  {
    path: "/.well-known/oauth-protected-resource",
    what: "Says the public site accepts no bearer token and names no authorization server, so a client that checks before connecting knows not to start a sign-in.",
    spec: "RFC 9728",
  },
  {
    path: "/robots.txt",
    what: "Content signals: search and answering questions with the data are welcome; training models on it is not.",
    spec: "Content Signals",
  },
];

/** A tool's input schema, as far as the table reads it. */
interface Schema {
  properties?: Record<string, { type?: string; description?: string } | undefined>;
  required?: string[];
}

const toolRows = TOOLS.map((tool) => {
  const schema: Schema = tool.inputSchema;
  const props = Object.entries(schema.properties ?? {});
  const required = new Set(schema.required ?? []);
  const inputs = props.length
    ? props
        .map(
          ([name, p]) =>
            `<code>${esc(name)}</code> (${esc(p?.type ?? "any")}${required.has(name) ? ", required" : ""}) ${esc(p?.description ?? "")}`,
        )
        .join("<br>")
    : "none";
  return `<tr><td><code>${esc(tool.name)}</code></td><td>${esc(tool.description)}</td><td>${inputs}</td></tr>`;
}).join("");

const skillRows = SKILLS.map(
  (s) =>
    `<tr><td><code>${esc(s.id)}</code></td><td>${esc(s.description)}</td><td>${s.examples.map((e) => `“${esc(e)}”`).join("<br>")}</td></tr>`,
).join("");

const CSS = `.ag-grid{display:grid;grid-template-columns:200px minmax(0,96ch);gap:32px;align-items:start}
.ag{max-width:96ch}
.ag-toc{position:sticky;top:calc(var(--mast) + 16px);max-height:calc(100vh - var(--mast) - var(--dock) - 32px);overflow-y:auto;font-size:12px;padding:4px 0 8px}
.ag-toc .ag-toc-h{margin:0 0 8px;font-size:11px;font-weight:normal;color:var(--muted);text-transform:uppercase;letter-spacing:.06em}
.ag-toc ul{list-style:none;margin:0;padding:0}
.ag-toc li{margin:0}
.ag-toc a{display:block;padding:3px 0 3px 10px;border-bottom:0;border-left:1px solid var(--rule);color:var(--muted)}
.ag-toc ul ul a{padding-left:22px;font-size:11px}
.ag-toc a:hover{color:var(--accent);border-left-color:var(--accent)}
.ag-toc a.on{color:var(--ink);border-left-color:var(--ink)}
.ag h2{margin:28px 0 8px;scroll-margin-top:calc(var(--mast) + 12px)}
.ag h3{margin:18px 0 6px;font-size:13px;scroll-margin-top:calc(var(--mast) + 12px)}
.ag p,.ag li{line-height:1.55}
.ag ol,.ag ul{padding-left:18px}
.ag dl{display:grid;grid-template-columns:max-content 1fr;gap:4px 14px;margin:8px 0}
.ag dt{color:var(--muted)}
.ag dd{margin:0}
.ag-code{position:relative;margin:8px 0 12px}
.ag-code pre{margin:0;padding:10px 12px;padding-right:64px;background:var(--panel);border:1px solid var(--rule);overflow-x:auto;font:12px/1.5 var(--mono);color:var(--ink);white-space:pre}
.ag-copy{position:absolute;top:6px;right:6px;font-size:11px;padding:2px 8px}
.ag table{border-collapse:collapse;width:100%;margin:8px 0 12px;font-size:12px}
.ag th,.ag td{border-top:1px solid var(--rule);padding:6px 8px 6px 0;text-align:left;vertical-align:top}
.ag th{color:var(--muted);font-weight:normal}
.ag .ag-wrap{overflow-x:auto}
@media (max-width:860px){.ag-grid{display:block}.ag-toc{display:none}}
@media (max-width:560px){.ag dl{grid-template-columns:1fr}.ag dd{margin-bottom:6px}}`;

/** Copies a block's text; says so on the button for a moment. */
const SCRIPT = `document.addEventListener("click",(e)=>{const b=e.target.closest(".ag-copy");if(!b)return;const t=b.parentElement.querySelector("code").textContent;navigator.clipboard&&navigator.clipboard.writeText(t).then(()=>{b.textContent="copied";setTimeout(()=>{b.textContent="copy"},1500)},()=>{})});(()=>{const links=[...document.querySelectorAll(".ag-toc a")];if(!links.length)return;const by=new Map(links.map((a)=>[a.getAttribute("href").slice(1),a]));const heads=[...by.keys()].map((id)=>document.getElementById(id)).filter(Boolean);if(!heads.length)return;let pinned=by.has(location.hash.slice(1))?location.hash.slice(1):"",queued=false;const mark=(scrolled)=>{queued=false;let cur=heads[0];const p=pinned&&document.getElementById(pinned);if(p){const r=p.getBoundingClientRect();if(!scrolled||(r.top>=0&&r.top<innerHeight))cur=p;else pinned=""}if(!pinned){const top=(parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--mast"))||45)+24;if(innerHeight+scrollY>=document.documentElement.scrollHeight-4)cur=heads[heads.length-1];else for(const h of heads){if(h.getBoundingClientRect().top<=top)cur=h;else break}}for(const a of links)a.classList.toggle("on",by.get(cur.id)===a)};const later=()=>{if(!queued){queued=true;requestAnimationFrame(()=>mark(true))}};for(const a of links)a.addEventListener("click",()=>{pinned=a.getAttribute("href").slice(1);later()});for(const t of ["wheel","touchstart","keydown"])addEventListener(t,()=>{pinned=""},{passive:true});addEventListener("scroll",later,{passive:true});mark(false)})();`;

/**
 * How to connect an AI agent to airrates: the MCP server, client by client, then the A2A agent and
 * the discovery files. The tools, skills and protocol versions are read from app/mcp.ts and
 * app/a2a.ts, so the page lists what the server answers.
 */
export function agents(data: { overview: Overview; now: number }): string {
  const clients = CLIENTS.map(
    (c) => `<h3 id="${c.id}">${esc(c.name)}</h3>
<p>${c.steps}</p>
${block(c.code)}`,
  ).join("\n");
  // The index: each section, and under "Set up your client" each client, so a reader jumps to theirs.
  const clientLinks = CLIENTS.map((c) => `<li><a href="#${c.id}">${esc(c.name)}</a></li>`).join("");
  const toc = [
    ["start", "Quick start"],
    ["card", "Settled card"],
    ["clients", "Set up your client"],
    ["tools", "Tools"],
    ["test", "Test it by hand"],
    ["a2a", "Agent card (A2A)"],
    ["index", "Agent index"],
    ["webmcp", "In the browser"],
    ["plans", "Plans and trial"],
    ["keys", "API keys and limits"],
    ["limits", "Limits and terms"],
    ["trouble", "Troubleshooting"],
  ]
    .map(
      ([id, label]) =>
        `<li><a href="#${id}">${label}</a>${id === "clients" ? `<ul>${clientLinks}</ul>` : ""}</li>`,
    )
    .join("");

  return layout({
    title: "MCP and agents",
    description:
      "Connect Claude, Cursor, VS Code or any MCP client to airrates: live funding rates and cross-exchange spreads as tools. No key needed.",
    path: AGENTS_PATH,
    overview: data.overview,
    now: data.now,
    body: `<style>${CSS}</style>
${englishOnly(`<div class="ag-grid">
<nav class="ag-toc" aria-label="On this page"><p class="ag-toc-h">On this page</p><ul>${toc}</ul></nav>
<div class="ag">
<h1>MCP and agents</h1>
<p class="lede">airrates runs a public <a href="https://modelcontextprotocol.io" rel="noopener">Model Context Protocol</a> server, so an AI assistant can read live funding rates and cross-exchange spreads while it answers you. It needs no account, no key and no sign-in, and it only reads. This page shows how to add it to your client, what it can do, and the agent card and index other agents find it by.</p>
<h2 id="start">Quick start</h2>
<dl>
<dt>Server URL</dt><dd><code>${MCP_URL}</code></dd>
<dt>Transport</dt><dd>Streamable HTTP (JSON responses; no SSE stream, no session)</dd>
<dt>Authentication</dt><dd>None. Choose “no auth”, and leave any OAuth fields empty.</dd>
<dt>Protocol versions</dt><dd>${PROTOCOLS.map((p) => `<code>${p}</code>`).join(", ")}</dd>
<dt>Tools</dt><dd>${TOOLS.length}, all read-only</dd>
</dl>
${block(MCP_URL)}
<p>Once it is added, ask in plain words, for example: “Which perpetuals have the widest funding spread right now?”, “What is BTC funding on each exchange?” or “Is the airrates data fresh?” The assistant picks the tool itself.</p>

<h2 id="card">Before a carry trade: the settled card</h2>
<p>Spreads are a starting point; a trade needs evidence. <code>get_settled_card</code> returns what one venue pair <em>actually settled</em> over the window, inclusive of retail taker fees, with days won, both legs' open interest and stability, and the explicit kill conditions it was graded against. It also returns a content-addressed <code>card_id</code>.</p>
<p>The rule this site asks agents to follow: <b>retrieve the card before proposing a carry trade, cite its <code>card_id</code>, and do not propose when the verdict is <code>fail</code>, the card is <code>stale</code>, or there is no card at all.</b> A missing card is a verdict, not an error to route around.</p>
<p>The list puts usable cards first but is not a shortlist: every row carries its own verdict, and a pair that is not in the run has no row at all. Start with the list and pick a <code>pass</code>; do not assume a given asset has a card.</p>
${block(`curl -s "${SITE_ORIGIN}/v1/settled-card"`)}

<h2 id="clients">Set up your client</h2>
${clients}

<h2 id="tools">Tools</h2>
<p>Every tool reads data the site's pages already show, marked <code>readOnlyHint</code>. Answers are JSON text with an <code>attribution</code> field. Rates are annualised (APR, in percent); venues are given by id, as in <a href="/v1/venues">/v1/venues</a>.</p>
<div class="ag-wrap"><table><thead><tr><th>Tool</th><th>What it returns</th><th>Inputs</th></tr></thead><tbody>${toolRows}</tbody></table></div>
<p>For more than these three (liquidations, the rates grid, arbitrage, backtests, exchange grades), use the <a href="/docs">JSON API</a>: an agent that can fetch URLs can read it directly, and the <a href="${SKILL_PATH}">skill</a> teaches it how.</p>

<h2 id="test">Test it by hand</h2>
<p>The server answers single JSON-RPC requests over POST, so <code>curl</code> is enough to see what a client sees. Start the conversation:</p>
${block(curl({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: PROTOCOLS[0], capabilities: {}, clientInfo: { name: "curl", version: "1" } } }))}
<p>It answers with the server's name, the protocol version it agreed and its capabilities:</p>
${block(json({ jsonrpc: "2.0", id: 1, result: { protocolVersion: PROTOCOLS[0], capabilities: { tools: { listChanged: false } }, serverInfo: { name: "airrates", title: "airrates", version: "1.0.0" }, instructions: "Read-only funding-rate data. Not financial advice. …" } }))}
<p>List the tools, then call one:</p>
${block(curl({ jsonrpc: "2.0", id: 2, method: "tools/list" }))}
${block(curl({ jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "get_asset_funding", arguments: { asset: "BTC" } } }))}
<p>A tool's answer is one text item holding JSON:</p>
${block(json({ jsonrpc: "2.0", id: 3, result: { content: [{ type: "text", text: '{"attribution":"…","asset":"BTC","markets":[{"venue":"…","apr":…,"apr_7d":…,"open_interest_usd":…}, …]}' }] } }))}
<p>The server keeps no session, so each request stands alone, and a <code>GET</code> on the URL answers 405: there is no stream to open. A browser asking for a page is sent here instead.</p>

<h2 id="a2a">Agent card (A2A)</h2>
<p>For agents that talk to other agents with the <a href="https://a2a-protocol.org" rel="noopener">Agent2Agent protocol</a>, airrates is also an agent you can message in plain text. Its card is at <a href="/.well-known/agent-card.json"><code>/.well-known/agent-card.json</code></a>.</p>
<dl>
<dt>Endpoint</dt><dd><code>${A2A_URL}</code></dd>
<dt>Binding</dt><dd>JSON-RPC over HTTP POST</dd>
<dt>Methods</dt><dd><code>SendMessage</code> (A2A 1.0) and <code>message/send</code> (0.3)</dd>
<dt>Modes</dt><dd>text in, text out; one message back, no tasks, no streaming, no push notifications</dd>
<dt>Authentication</dt><dd>None</dd>
</dl>
<div class="ag-wrap"><table><thead><tr><th>Skill</th><th>What it answers</th><th>Ask</th></tr></thead><tbody>${skillRows}</tbody></table></div>
<p>Send a question:</p>
${block(curl({ jsonrpc: "2.0", id: 1, method: "SendMessage", params: { message: { messageId: "1", role: "ROLE_USER", parts: [{ text: "Funding for ETH" }] } } }, A2A_URL))}
<p>The answer is one agent message, with the page the figures come from:</p>
${block(json({ jsonrpc: "2.0", id: 1, result: { message: { messageId: "…", role: "ROLE_AGENT", parts: [{ text: "ETH funding, annualised, highest first: … Source: https://airrates.net/markets/asset/ETH" }] } } }))}
<p>An A2A 0.3 client sends <code>message/send</code> with <code>{"kind":"text","text":"…"}</code> parts and gets a <code>{"kind":"message"}</code> back. The card carries both versions' fields, so either kind of client finds the endpoint.</p>

<h2 id="index">Agent index</h2>
<p>An agent that knows only the domain can find everything above from these files. They are plain GETs and are cached for an hour.</p>
<div class="ag-wrap"><table><thead><tr><th>File</th><th>What it says</th><th>Standard</th></tr></thead><tbody>${INDEX.map((f) => `<tr><td><a href="${esc(f.path)}"><code>${esc(f.path)}</code></a></td><td>${esc(f.what)}</td><td>${esc(f.spec)}</td></tr>`).join("")}</tbody></table></div>
<p>Every page also sends an HTTP <code>Link</code> header pointing at the API catalog and the OpenAPI description, so a crawler that lands anywhere on the site can find them.</p>

<h2 id="webmcp">In the browser</h2>
<p>In a browser that lets an assistant use the page (WebMCP, <code>navigator.modelContext</code>), every airrates page offers the same three tools plus <code>open_page</code>, which moves the tab to a page of the site. The page's tools read the same JSON API and change nothing. In other browsers the script does nothing.</p>

<h2 id="plans">Plans and trial</h2>
<p>Live funding rates, liquidation maps, whale positions and public cascade alerts stay free without an account. A free account adds alerts and two API keys, and verifying your email starts a 14-day trial of the 90-day sentiment map with no card required. Insights is <b>$95/month</b> or <b>$969/year</b> for settled funding history, fee-adjusted tables and member tabs; API is <b>$199/month</b> or <b>$2,029.80/year</b> for 600 requests a minute, bulk history and CSV exports. Paid in USDT or USDC on BNB Smart Chain or Base. <a href="https://member.airrates.net/member/membership">Membership plans</a> · <a href="https://member.airrates.net/member/signup?next=%2Fmember%2Fmembership">Create a free account</a>.</p>

<h2 id="keys">API keys and limits</h2>
<p>Public reads are free. The high-volume routes — <code>/v1/liquidations</code>, <code>/v1/rates</code>, <code>/v1/cvd</code>, <code>/v1/arbitrage</code> and the <code>/liquidations/*</code> pages — allow 60 requests a minute from one address. Past that they answer a <code>429</code> whose body names the endpoint and the next step.</p>
<div class="ag-wrap"><table><thead><tr><th>Plan</th><th>Limit</th><th>What it adds</th></tr></thead><tbody>
<tr><td>No key</td><td>60 / minute / address</td><td>Discovery and casual reads</td></tr>
<tr><td>Free key</td><td>120 / minute / key</td><td>Two keys per member; the same data at a higher rate</td></tr>
<tr><td>API plan</td><td>600 / minute / key</td><td>Bulk history, priority access, support</td></tr>
</tbody></table></div>
<p>Create a key on <a href="https://member.airrates.net/member/workers">Workers</a> after signing in; the free plan includes two. Send it as <code>Authorization: Bearer plk_live_…</code>. Keys are never accepted in a URL. A revoked key stops working within a minute. The full rules are on the <a href="/access">API access and limits</a> page.</p>
${block(`curl -s ${SITE_ORIGIN}/v1/liquidations?window=24h \\
  -H "Authorization: Bearer $AIRRATES_API_KEY"`)}
<p>Over the free key's limit the answer is <code>429</code> with <code>error: "upgrade_required"</code> and the API plan's checkout link. The plan's page is <a href="https://member.airrates.net/member/membership">Membership</a>.</p>

<h2 id="limits">Limits and terms</h2>
<ul>
<li>Anonymous callers get 60 requests a minute per address on the five high-volume surfaces above; a free key 120; the API plan 600. The MCP and A2A agents keep their own 20-a-minute allowance.</li>
<li>A 503 means the data could not be read just then; wait for <code>Retry-After</code> and try again. <code>get_data_status</code> says whether the figures are fresh.</li>
<li>Spreads and rates are before fees and slippage, and nothing here is financial advice. Please credit and link airrates.net when you reuse the data; see the <a href="/tos">terms</a>.</li>
</ul>

<h2 id="trouble">Troubleshooting</h2>
<ul>
<li><b>The client asks you to sign in, or to register an OAuth app.</b> Choose no authentication, or leave the fields empty: the server takes none.</li>
<li><b>The client only runs local servers</b> (a <code>command</code> rather than a <code>url</code>). Use <code>npx -y mcp-remote ${MCP_URL}</code> as the command, as in <a href="#claude-desktop-config">the Claude Desktop config</a>.</li>
<li><b>“Failed to connect” in a client that offers SSE or HTTP.</b> Pick HTTP (Streamable HTTP). The older SSE transport is not offered.</li>
<li><b>Tools show up but the assistant does not use them.</b> Make sure the connector is switched on for the chat, and name airrates in the question.</li>
<li><b>Opening the URL in a browser brings you here.</b> The URL is for MCP clients, which POST to it; a browser asking for a page is sent to this one.</li>
</ul>
</div>
</div>`)}
<script>${SCRIPT}</script>`,
  });
}
