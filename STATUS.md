# AirRates status — 2026-12-18

## 2026-12-18 · Top traders: overview tabs were throttled as asset pages (deployed)

- `LIQUIDATION_COLD_LIMITER` (wrangler.jsonc) raised from **2 to 30 cold renders a minute per
  Cloudflare location**. The shared `liquidations:cold` key also covers every `?panel=` lazy-tab URL,
  so at 2/min a reader opening `/liquidations/ENA` and switching tabs got the busy page or "This tab
  did not load. TRY AGAIN" (503), even though the data was healthy. Thirty matches
  `COLD_RENDER_LIMITER` and still caps a distributed crawler per location; `assetEdge` keeps the
  two-flight isolate cap.
- **Why Top traders was empty:** `isLiquidationAssetPage` matched `/liquidations/overview` and every
  `?panel=` URL under it, so the shared 2/min asset-page limiter and 2-flight cap covered the
  market-wide overview too. `MEMBER_TAB_SCRIPT` also ran before `TAB_SCRIPT` hid inactive panels and
  upgraded all three overview member tabs at once (`winners`, `oi`, `feed`), spending the cold budget
  and flight cap before the reader's tab was even shown. The member fetch got the busy 503 and left
  the locked copy in place.
  - `isLiquidationAssetPage` now excludes `/liquidations/overview` (and trailing slash): the
    market-wide hub keeps the ordinary page rules.
  - `MEMBER_TAB_SCRIPT` waits for `DOMContentLoaded` (after `TAB_SCRIPT` chooses the first tab) and
    upgrades only the shown member tab, then each tab as it is shown.
  - Member renders use their own cache budget (15 s no-copy budget vs 8 s), and Hyperliquid's
    leaderboard timeout is 12 s for the cold 39.5 MB read; a cold render succeeded in 8.3 s before
    this, right at the old budget.
- **Deployed** as `airates` version `105153bb-13c6-4b36-97e4-1a8b2e817987` (from a clean worktree of
  `97a66a5` plus these files, so unrelated uncommitted work in `apps/worker` was not shipped).
  Verified live: `/liquidations/overview?panel=winners&top=day` 200 with 25 trader rows, `?top=week`
  200, `?panel=oi`/`largest` 200; `/liquidations/overview` serves the deferred script.
  `bun test` (load-shed, hyperliquid, app) and `typecheck` pass.
- **Member tab loading (deployed, `7ff5aaf`):** while a signed-in reader's member tab is fetching
  (Top traders, Liquidations vs open interest, and the other `data-member-tab` tabs), the panel now
  hides the locked/upgrade offer and shows the chart-skeleton loader ("Loading the member view…")
  instead. If the pass or paid check fails (401/402/error) the locked offer returns. Deployed as
  `airates` version `594fdb7d-9242-4b3b-aedc-c8fd2b2444d3`. Browser-verified against the live Worker
  with a temporary pass: on clicking Top traders the panel showed `.chart-skel` with the offer hidden,
  then 25 trader rows; the pass was deleted afterwards.

# AirRates status — 2026-12-17

This is the durable handoff. The detailed incident report is
[`reports/postgres-cvd-incident-20261213.md`](reports/postgres-cvd-incident-20261213.md); the off-site
backup plan is [`reports/offsite-backup-20261213.md`](reports/offsite-backup-20261213.md).

## 2026-12-17 · mentions direct ingestion API (deployed)

- **New endpoint:** `POST https://airrates.net/v1/mentions` in the `airrates` Worker, deployed as
  version `318789aa-b46d-4bbc-96fa-bbe06df658df`. It accepts one post or `{ posts: [...] }`, up to
  1,000 posts / 4 MB per request, and replaces the collector's Google Sheet download entirely.
- **Security:** bearer token from the Worker Secret `MENTIONS_INGEST_TOKEN` (64 hex chars; local copy
  at `~/.config/airrates/mentions-ingest.token`, mode 600); constant-time SHA-256 comparison; token
  never accepted in the URL; missing/short secret fails closed (503); per-IP `MENTIONS_INGEST_LIMITER`
  120 requests/min; `no-store` responses; strict `Content-Type: application/json`; batch and body
  caps. A live unauthenticated request returns 401.
- **Sanitization:** markup/script/style/comments stripped, HTML entities decoded, control and bidi
  characters removed, whitespace normalized, content capped at 2,000 chars; handler trimmed and
  validated (an optional leading `@` is kept so legacy `<time>:<handler>` ids stay stable); only
  `https://x.com|twitter.com/<account>/status/<id>` URLs accepted and canonicalized to `x.com`;
  tickers upper-cased/deduped ($/# prefix dropped, max 12); times RFC3339 or epoch ms, future beyond
  5 minutes refused; any invalid post rejects the whole batch with 422 details.
- **Storage (reused `vaultdeck`, no new database):** existing `public.mentions` table, keeping
  history (old 35-day prune removed from ingestion; `/data/mentions` still reads the chart's 35-day
  window). New dedicated Postgres role `airates_mentions` has only SELECT/INSERT/UPDATE/DELETE on
  `mentions` (verified permission denied on `market_latest`), wired to new Hyperdrive config
  `airrates-mentions` (`4f8bdd7f7f254b098a3a3e8844109287`, caching disabled) and selector
  `MENTIONS_HYPERDRIVE`. Bulk upsert is one `jsonb_to_recordset` statement per request; 1,000 rows
  live-tested in 0.385s and cleaned up.
- **Read scale:** `readMentions` now filters `tickers && string_to_array(...)` in SQL (GIN index)
  using `mentionTickerCandidates` (asset + sheet aliases + $/# forms) instead of fetching every
  post in 35 days and filtering in the Worker.
- **Old ingestion retired:** collector commit `1cadfd2` removed the `mentions` job,
  `internal/mentions`, `SaveMentions`, CLI job key and `MENTIONS_CSV_URL` config; the server `.env`
  line was removed. Collector deployed and healthy; `collector jobs list` has no mentions job and logs
  show no further sheet failure. `go test ./...`, `go vet ./...`, ai-rates typecheck, Biome and full
  `bun test` (1,283 pass, 63 skip, 0 fail) pass.
- **One-time CSV backfill:** imported the published sheet (36,724 rows) through the new API in 33
  batches of up to 1,000; 32,259 unique valid posts stored, 4,451 skipped for invalid handlers
  (newsletter/substack-style labels the old parser also refused), 14 duplicate ids collapsed, 64
  non-X rows kept without a URL. `mentions` now holds 32,259 rows from 2026-08-31 to 2026-12-17
  02:40 UTC; cleanup verified a 0-row count for the temporary test posts.
- **Token note:** `curl -H "Authorization: Bearer $(cat ~/.config/airrates/mentions-ingest.token)"`
  and see `/v1/openapi.json` for the documented request/response schema.

## 2026-12-17 · Rates grouped mega-menu (deployed)

- `ai-rates` `3639020` deployed as version `02d1fc0c-057b-45a4-bccf-ed9d6c1a235e`. The Rates nav item
  opens a three-column hover/focus mega-menu linking every `/rates` tab, grouped as Rates & options,
  Macro and Prediction & indexes. The Liquidations submenu stays flat. Group headings are translated
  in all seven locales; the new app test covers the grouped markup and all 16 tab links.
- Verified live: `/rates` serves `nav-menu--groups` and all 16 `/rates#…` menuitems in English and
  Japanese. Pre-deploy: Biome, typecheck and full `bun test` (1,267 pass, 63 skip, 0 fail).

## 2026-12-17 · liquidation crawler flood, corrupt chunk repair (deployed)

- **Incident.** The database ran at 1,400% CPU on 16 cores and hklab at load average 45; `/liquidations`
  served an 11-hour-old `last-copy` and `/v1/liquidations` answered `503 shed`. Cause: a crawler on
  rented residential proxies (1,668 addresses in 40 s; AS28573, AS8193, AS55836, …) walking
  `/liquidations/<asset>` — 1,312 distinct URLs at 42 requests a second, one request per address. Every
  URL was a cache miss, so every request rendered the whole market's liquidation map (`shared hit=44,069`
  buffers for 88k rows, ~350 MB). The per-address cold-render budgets never filled, and the pressure
  detector never tripped: a contended render took 1.5 s, under its 8 s threshold, while 40 ran at once.
- **Fix, `ai-rates` `2190635`** deployed as version `063a5586-2e5a-49ab-b0a1-8caa04c251fd`.
  `isLiquidationAssetPage` (app/load-shed.ts) puts every per-asset page on one `liquidations:cold` key:
  `LIQUIDATION_COLD_LIMITER` allows 2 cold renders a minute per Cloudflare location, and a second
  `EdgeCache` caps flights at 2 per isolate. Kept copies still answer (up to the day-old last resort); a
  reader with no copy gets the busy page, a crawler a 429; verified citation crawlers keep their own
  budget. Cache-key canonicalisation needed no change — `canonicalLiquidationQuery` already folds
  parameter order, defaults and junk; it cannot merge different assets, which the shared key does.
- **Measured after (06:08 UTC).** load 45 → 2.8, database CPU 1,420% → 43%, active queries 46 → 4,
  liquidation query 1.5 s → 0.15 s, `/liquidations` rendering fresh (`x-airrates-cache: miss`),
  `/v1/liquidations` 200. At 06:15 UTC: load 2.6, CPU 88%, one query.
- **Corrupt chunk repaired.** Autovacuum had failed every ~10 s on
  `_timescaledb_internal._hyper_5_852_chunk` (`collector_runs`): `found xmax 210 from before
  relfrozenxid 55165162` at block 1646 offset 12. Seven tuples on that block had garbage `xmax` (2, 72,
  85, 118, 118, 171, 210) and `t_ctid`, and one carried a `started_at` outside the chunk's own
  constraint. Backed up to `public.collector_runs_852_backup_20261217` (687,314 rows, 109 MB), deleted
  by `ctid`, reinserted through the parent (Timescale routed the out-of-range row to its own chunk) and
  vacuumed. `found xmax` errors since: 0. A torn page, most likely from the P3's earlier link drops; the
  P3 is clean now (8.0 GT/s, 0 link errors, 36 °C).
- **Open.** The Cloudflare WAF rule is not applied: the Wrangler OAuth token has `zone:read` only (the
  API returns 403). Needs a zone token with WAF edit, or the dashboard rule
  `(http.request.uri.path matches "^/(?:(?:zh|ru|ko|ja|es|pt|fr|de|it|tr|id|vi|th|ar)/)?liquidations/" and cf.bot_management.score lt 30 and not cf.bot_management.verified_bot)`
  → Managed Challenge. Also open: covering index on `liquidations`
  `INCLUDE (notional_usd, side)`; the collector's `lighter positions` 23002 retry every 1.6 s;
  `velocity` stale since 2026-12-16 14:26 UTC; hyperliquid liquidations 403 (`today_needs_build`);
  bluefin returning no book (retired in collector `1c7f81b`); the mentions sheet job was replaced
  by the direct ingestion API above on 2026-12-17. Drop
  `public.collector_runs_852_backup_20261217` when satisfied.

## 2026-12-16 · GEO access and offer visibility (deployed)

- `ai-rates` `dbe6f82` deployed as version `cab35399-96fb-42be-9acc-105841a38e53`. `robots.txt` now
  allows the retrieval agents (`OAI-SearchBot`, `ChatGPT-User`, `PerplexityBot`, `Perplexity-User`,
  `Claude-SearchBot`, `Claude-User`, Googlebot, Bingbot) and disallows named training crawlers.
  Claude answer agents are recognised from their user agent (no published ranges), and each citation
  crawler gets its own cold-render bucket instead of sharing one per ASN. Known citation crawlers keep
  HTML and Markdown pages under load shedding; the API is still shed. `/llms.txt`, `/agents`,
  `/access`, `/auth.md`, `SKILL.md` and the MCP server card now name the free account, 14-day trial
  and paid plans. Dataset JSON-LD gained `dateModified` and Markdown/HTML distributions. The shared
  stylesheet URL now carries a content hash instead of `?v=dev` (which would have stayed immutable
  for a year under a direct deploy).
- `profitlock-member` `72084d9` deployed as version `a975454b-1c3d-4d0e-9366-0ed92cba9809`. Signed-out
  `/member/membership` is indexable (no noindex), has canonical, description, OpenGraph, sitemap link,
  `Product` + `Offer` and `FAQPage` JSON-LD, and is served `public, max-age=300; Vary: Cookie` with
  a nonce for its JSON-LD. `/sitemap.xml` on the member host lists it; `/auth.md` names plans and
  trial. The browser `purchase` event now carries `transaction_id = invoice.id`, shared with the
  payment service's server copy so GA4 deduplicates them.
- `settled_insights.api_access(bytea)` was applied to `profitlock_members` as `profitlock_admin`
  with `insight_reader=pl_members_insight_reader`; verified present, granted `EXECUTE`, and returns
  null for an unknown hash. Payment status at 19:37 UTC: chains 56 and 8453 both fresh,
  `detection_ok=t`, `sweeps_ok=t`; 6 invoices exist.
- **Live cache caveat (verify after 20:24 UTC):** Cloudflare's edge still had pre-deploy copies of
  `/robots.txt`, `/llms.txt`, `/auth.md` and `/SKILL.md` (`max-age=3600`, age ~14m) and the Wrangler
  OAuth token has only `zone:read` (no cache purge). Query-string copies show the new payloads;
  normal URLs will refresh when the cached TTL expires. Top AI landing URLs were requested after
  deploy to warm the edge cache.
- **Accepted constraint (not an open item):** Cloudflare edge returns `403` ("Your request was
  blocked") for the `PerplexityBot` user agent (and for GPTBot/ClaudeBot/CCBot/Bytespider, as policy
  intends); `Perplexity-User` returns 200. The owner confirmed the Perplexity board will not change:
  treat `PerplexityBot` as a fixed external block and do not schedule work for it. The
  Cloudflare-managed robots block also prepends its own `User-agent: *` Content-Signal
  (`use=reference`) and blocks Google-Extended/GoogleOther etc.; that managed behaviour is likewise
  accepted as the current platform default.
- **Next-layer GEO changes (deployed):** `ai-rates` `6dd52c2` deployed as version
  `d30453fb-4f06-4da5-97b7-c389bc540daf`. Agent briefs now render as a visible, collapsed
  `<details class="agent-glance">` block in the HTML as well as the Markdown template, with a source
  line, data time and plans link; Markdown copies drop the duplicate visible block, remove the
  hidden "Loading the member view…" placeholder, and end with canonical, data-time and plans lines.
  Deep-linked chart/rates/whales views name their interval/book in the title (e.g. "ZEC Detail · 5m
  bars"; "NDX options"; "Hyperliquid · 8h"). `/card/<asset>` pages are now Dataset JSON-LD and listed
  in the sitemap. `bun test` 1,246 pass / 63 skip / 0 fail; typecheck and Biome pass.
- **Cascade pages, crawler telemetry and stale-if-error (deployed):** `ai-rates` `c29f60f` /
  `4beb0f2`, Worker versions `cb06bbd6-4c30-4a2b-99bd-fed8c1fac2ca` and
  `1f60f896-3c38-4d8d-b153-2f31a9e5bc76`. `/cascades` lists the latest stored events in 24h,
  `/cascades/<asset>` lists an asset's 7-day events, and `/cascades/<asset>/<startedAtMs>` is one
  event as a permanent page; all have visible `agent-glance` briefs, Markdown copies, Dataset JSON-LD
  and sitemap entries for the index + asset pages. Crawler telemetry binding `CRAWLER` writes to the
  `airrates_crawlers` Analytics Engine dataset: bot, endpoint, method, status, cache state, content
  kind, colo and key plan; read with `CLOUDFLARE_ACCOUNT_ID=… CLOUDFLARE_API_TOKEN=…
  bun apps/worker/scripts/crawlers.ts [days]`. `sharedDataReads` now keeps copies long enough to serve
  the last good read for up to 10 minutes when a fresh load fails (stale-if-error) and wraps
  `screener`, `heatmap`, `arbitrage`, `assetBars`, `recentCascades` in addition to the previous hot
  reads. Live checks: `/cascades`, a ZEC event page and its Markdown 200; `/v1/rates`,
  `/v1/liquidations`, `/v1/screener` 200. Tests 1,255 pass / 63 skip / 0 fail; typecheck and Biome pass.
- **Still open:** weekly prompt citation test set and hosted AI-source funnel analytics beyond GA4.
  The earlier discovery-file cache caveat remains until its Cloudflare edge TTL expires (~20:24 UTC).

## 2026-12-14 · mentions: the tickers were read as a string (deployed)

Every paid member's panel answered `503` after the table read landed: Hyperdrive needs
`fetch_types: false`, and with type introspection off postgres.js returns the collector's `text[]` as
its bare literal `"{BTC,GOLD}"`. `mentionsFor` called `.some` on that string, and the handler's catch
turned the TypeError into "Mentions are unavailable right now". Free members were unaffected: they
never read the posts. The column is now joined in SQL and split in `app/mentions.ts` (`9838cca`,
version `0a9ccc14`); the catch also logs its cause. Checked against the real Hyperdrive before the
deploy: BTC 42/42, NVDA 45/45, XAU 5/5, times and tickers exact and newest first.

The Worker's unused `MENTIONS_CSV_URL` secret, a leftover from the CSV era, was deleted on
2026-12-14. The sheet link now lives only in the collector's `deploy/.env`; the collector's job still
reads it and writes the table (116 posts every five minutes).

## 2026-12-16 · the card can name the pair a desk trades (built, not deployed)

The run stored **one pair per asset** — the widest spread. That answers "what was best" and not "what
did the pair I trade settle", so a desk running binance/bybit could never hold a card for its own pair
and the order precondition refused every entry. Measured on the live database: BTC's widest pair was
`mexc/bullet`, and `bullet` publishes no funding history at all, so the backtest job also dropped BTC
from the run entirely — one bug, two symptoms.

Migration `070_pair_backtests_multi_pair.sql` widens the key to include both legs. The job now stores
each asset's widest pairs **and** its deepest pairs (by thinner-leg OI), because those answer the two
different questions; five and three per asset, about 3.3k rows a night, all restricted to markets with
a full seven-day funding history. `/v1/settled-card?asset=BTC&long=binance&short=bybit` selects that
pair's card; without the pair it is the asset's best. `/v1/verified` and the homepage still show one
row per asset. The worker's `settled_card` tool takes `long`/`short` for the same reason.

**Sequencing matters:** `070` is not applied. The running collector's insert targets the old key, so
the migration ships with the new collector binary, which applies it at boot before the jobs run.

Validated read-only against production before shipping: 3,277 candidate rows over 622 assets, BTC
storing `binance/bybit`, `binance/mexc`, `bybit/mexc` among its eight pairs.

## 2026-12-14 · the settled card: the print an agent must carry (built, not deployed)

`/v1/settled-card`, `/v1/settled-card/{card_id}`, `/card/<asset>` and the `get_settled_card` MCP tool
(`0243db9`). One pair, one nightly run: the fee-inclusive funding it actually settled, the five kill
conditions it was graded against, liquidation coverage that names what it could not see, and a
content-addressed `card_id`. Four states — `pass`, `fail`, `stale`, and a 404 `no_settled_card` — and
absence is a verdict rather than an error to route around.

Three things the stored row forced, each of which is in the code comments rather than here:
`net_funding_usd` is **gross** of fees (the engine returns costs separately and migration 011 stores
none of them), so the fee arithmetic lives in `app/settled-card.ts` and the fields say `gross`/`net`.
`win_rate_days` counts settlement days, not window days, and neither count is stored, so `days_won`
stays null until the collector writes it. And coverage is computed from `LIVE_LIQUIDATION_VENUES`,
which is now five venues, not the two the concept assumed.

The route lives inside `handleApp`, beside `/v1/verified`, on purpose: a handler dispatched from
`index.ts` would run ahead of the agent gate and the edge cache. `agent-access.test.ts` and the
integration tests pin that.

The old settled-insights study is gone (`/insights`, `/v1/insights`, the `/liquidations` block), so the
$95 Insights tier currently has no headline object. The card's keyed history is the natural
replacement; that is the open product decision, not a code one.

Tests: 16 unit, 11 route/MCP. `bun test` 1215 pass / 63 skip / 0 fail; three typechecks pass.

Still open, and owned outside this repo:

- **Collector (`workerpro`)**: `069_card_evidence.sql` adds the columns the card waits on —
  `long/short_open_interest_usd`, `days_with_settlement`, `days_won`, `max_drawdown_usd`,
  `payback_days`. All nullable; the card reads them when present and renders absence as unknown
  until the run writes them. Nothing else here needs to change.
- **BTC is absent from almost every nightly run.** Measured 2026-12-14: the 2026-12-13 run has 606
  pairs and no BTC row; BTC appears on only 2 of the last 13 days. The data is there (72 live BTC
  markets, 914 daily funding rows since Dec 1) and so are the candidates — 1,326 on Dec 13, with a
  chosen pair (binance long / hyperliquid short, $2.07B thinner-leg OI). So the gap is in the
  collector's candidate → backtest write, not in the market data or the card. Worth chasing there:
  every other asset with a chosen candidate gets a row.
- **Profitlock worker**: refuse a carry proposal without a fresh `pass` card. The card is evidence;
  this repo cannot enforce the wallet.

The paid depth is built: `?from=&to=` and `?format=csv` on `/v1/settled-card` answer `402
upgrade_required` unless `agentPlan` is `api`. `index.ts` now passes the gate's plan into
`handleApp`, which is how the route knows. The free tier keeps the current card, one by ID, and the
ten-row list.

## 2026-12-14 · the agent gate sells a key instead of returning a bare 429 (deployed)

The high-volume surfaces now answer with the next step, not a generic error. Anonymous callers to
`/v1/liquidations`, `/v1/rates`, `/v1/cvd`, `/v1/arbitrage`, `/mcp`, `/a2a` and `/liquidations/*`
get **60 requests a minute**; a valid free key **120**; an `api`/`capital` grant **600**. The JSON
prompt carries the endpoint, the limit, a `create_key` link pre-filled with that endpoint, the
upgrade link and the OpenAPI address; the page prompt is a small branded page with the same offer.
Search crawlers and the AI fetchers are exempt on pages, so citations still work.

**Why the gate is a Durable Object.** Cloudflare's rate-limiting binding is approximate by design;
measured against production it let 80 requests through in six seconds with a 60/minute limit, and
the existing 20/minute backtest binding let 25 through. The binding is a blunt scraper filter, not a
funnel counter. `GateDO` (`apps/worker/src/app/gate-do.ts`) keeps an exact in-memory window per key
or address, one instance shared by every location. Verified live: 70 rapid asset-page requests
returned **60 × 200 and 10 × 429**, with the page and JSON prompts intact.

**Key validation is ready but needs one membership migration.** `settled_insights.api_access(hash)`
returns `'api'`, `'free'` or null; the SQL is in
`profitlock-member/payment-service/deploy/api-access.sql` (same SECURITY DEFINER pattern and
`pl_members_insight_reader` grant as `can_read_mentions`). Until it is applied, a keyed **page**
request is limited as anonymous, while a keyed **API** request fails open — a paying agent must not
be throttled before its key can be checked. Once applied, keys resolve through the 60-second cache
and paid keys skip load shedding; verified with a placeholder key: 65 API calls, all 200.

GA4 gained `api_plan` and `session_kind` custom dimensions; the next `api_call` pull can separate
anonymous from keyed demand. The rules themselves are public at **`/access`** ("API access and
limits"), linked from the footer's resources column, `/agents`, `/auth.md` and every over-limit
reply; its `.md` copy answers for agents. The rules page shipped in version
`bcf407dc-e21c-4a31-ba3e-776d816a2d64` (the gate itself last changed in `cbe03b83`); the
membership migration is the only unapplied piece.

## 2026-12-14 · agent API telemetry was silently broken (fixed, deployed)

`GA_API_SECRET` had never been set on the Worker, so `api_call` events did not exist and the agent/API
surface was unmeasurable in GA4. Provisioning it exposed a second bug: `reportApiCall` called
`o.fetch(...)`, a method call, and Workers' global `fetch` rejects that with **“Illegal invocation:
function called with incorrect `this` reference”**. Every event was dropped inside the catch that
exists so analytics can never break a response. The send is now bound to a bare function, with a
regression test that fails on the method-call shape.

Provisioning: `bun run ga:provision` creates the six `api_*` custom dimensions (all already existed)
and the named Measurement Protocol secret on `G-PJNK8JFLTQ`, then the value is piped to
`wrangler secret put GA_API_SECRET`. The property's user-data-collection acknowledgement was attested
through the Admin API, which Google requires before a secret may be created. `GA_API_SECRET` is live
on the Worker. Verification: three real `/v1/*` calls produced **6 `api_call` events in GA4
Realtime** within 40 seconds. Deployed as version `1cbb31cf-cadc-4e8b-b702-d47eeb4210f6`.

The heatmap itself is local-only: `bun run ga:heatmap` writes `.local/ga4/feature-heatmap.html` and
is not part of the Worker bundle. Its agent panel stayed empty until this fix; the next pull after
GA4 processing will carry the endpoint/tool breakdown.

## 2026-12-13 · English labels and sentences in sentence case (deployed)

Every label in the English UI now starts with a capital: the dock and menu (`Login`/`Account`,
`Telegram`, `Cascade alerts`, `Farm rates`, `Menu` and its column heads), nav and search labels,
settings controls, buttons, table headers, glossary headwords and the keyboard page. Standalone
sentences that still opened lowercase were rewritten, including the masthead status, liquidation
empty states, the share error, the levels and confluence notes, and the gamma/greeks captions.

Labels are capitalised at render by `trLabel()` (web/i18n.ts) rather than renamed in the catalogs:
several English words change meaning with case and keep separate translations (`Open` the candle vs
`open` a result, `Total` the column vs the total in prose), so a capitalised key would merge two
senses. Brand names (`airrates`, `dYdX`) and hints joined to a `·` readout stay as written.

Deployed as version `b0e09755-92e0-4651-abdd-9cbd1c1d1976`. Live: `/` serves `Login` and `Holdings`
in sentence case, and `/press-releases` is 200 with the timeline entries. `bun test` (1,009 pass,
63 skip, 0 fail) and all three typecheck configs passed before the deploy.

## 2026-12-13 · Press releases page, and the footer menu in columns (deployed)

The About page now carries only a **Mission** and a **Vision**; its release history moved to a new
`/press-releases` page, together with the running commit's version stamp. The history itself is
unchanged: `CHANGELOG` moved from `web/about.ts` to `web/press.ts`, so the entries stay hand-kept and
English-only, and the page follows the old changelog rule that release notes are not translated
(the headings and the version labels are).

The footer's ☰ menu is now a three-column grid — **markets** (settings, exchanges, status),
**company** (about, press releases, telegram alerts, referral links), **resources** (MCP & agents,
terminology, keyboard, geo-probe) — with legal & privacy and terms on a full-width line under a rule.
It stacks to one column on phones. `markets`, `company`, `resources`, `Press releases`, `Mission`,
`Vision` and the vision copy were added to all seven catalogs.

`/press-releases` was added to `SITEMAP_PATHS`; the generic `.md` copy answers at
`/press-releases.md`. Committed as `1b7bd1d` and deployed as version
`7211138f-27c3-4705-ac11-7b86f71aba12`. Live checks: `/about` and `/press-releases` 200; About carries
Mission and Vision and no "Recent changes"; the press page stamps commit `1b7bd1d`; the footer link
is `/press-releases`; the sitemap lists it; `/press-releases.md` answers 200. `bun test` (1,177 pass,
63 skip, 0 fail), `typecheck`, and Biome (only the two pre-existing non-null-assertion warnings)
passed before the deploy.

## 2026-12-13 · the US option venue is credited, not named (deployed)

No reader-facing surface names the US option books' venue any more. The publisher entry in
`apps/worker/src/web/gamma.ts` gained a `credit` line and shows the book as **Institutional Partner**;
every footnote reads **Options via a credited institutional partner**, and the shared `deadNote` /
`staleNote` helpers drop the name from late and unreadable books. The Gamma, Greeks, IV Walls and
Ceiling & Floor help copy, and the About changelog, say "the partner" or "the 1-day VIX". All seven
catalogs carry the translated credit line and notices (`locales/*/gamma.ts`).

Committed as `62814cd` and deployed as version `784e26de-98cd-4deb-9d5c-9cc6b47d0009`. Live checks:
`/rates?panel=gamma&gex=SPX` carries "Options via a credited institutional partner" and
"Institutional Partner · …" in the picker, with zero occurrences of the venue's name; the Thai copy
renders the localized credit line. `bun test` (1,229), `typecheck` and Biome pass. Internal `source`
keys and code comments still say `cboe`; they are not rendered. This note is the only commit after the
deployed one.

## 2026-12-13 · mentions on the Chart page (deployed, locked until a grant exists)

A paid member's posts about the charted asset are marked on its price line, with a dropdown at the
right of the chart's controls, in the empty space beside the interval strip
(`apps/worker/src/app/mentions.ts`, `apps/worker/src/web/mentions.ts`). The timeline is the trading
app's activity log (`product-app` mormv1 `AgentActivityLogTimeline`), its markup written out and its
styles brought over in `MENTIONS_CSS` against the site's theme variables. Merged to `main` as PR #4
(merge `155900b`), and `main`'s code is identical to the deployed commit. Deployed as version
`874bb708`; the version before it was `66559afe`.

**Done:**

1. `settled_insights.can_read_mentions(bytea)` applied to the membership database
   (`profitlock_members`) as `profitlock_admin`, granted to `pl_members_insight_reader`. Verified:
   the reader may execute it, the web role may not, an unknown pass answers false, and the reader
   still cannot read `members.insight_grants` directly.
2. `MENTIONS_CSV_URL` must be set in the collector's `deploy/.env`; the collector's "mentions" job
   (migration 067) then reads the sheet every few minutes and stores the posts in `mentions`. The
   Worker reads that table for `/data/mentions`; the link is no longer a Worker secret.
3. Live checks: `/v1/health` and `/insights` 200; `/data/mentions` 401 with no pass and 403 with a
   well-formed pass nobody holds, which is the function answering, not failing; the public `/chart`
   carries the button and no post, handler, link or marker.

**Open — why it looks locked for everyone:** `members.insight_grants` holds **0 rows** (12 members,
2 live passes). The same is true for `/insights`, which reads `read_private` over the same table, so
this is data, not code. A member sees the panel the day a grant exists:

```sql
insert into members.insight_grants(member_id, source_ref, tier, starts_at, expires_at)
values ('<member uuid>', 'manual-mentions-test-20261213', 'insights', now(), now() + interval '2 days');
```

**Not verified:** the 200 path with a real member pass and a grant (needs a signed-in member), and
the panel's own load against the live Worker. Everything else was measured in a browser harness:
markers drew (0 lavender pixels before a post was clicked, 8,756 after), the button sits flush at the
chart's right edge, and the panel fits at 1225 and at 390 wide.


**Known limits:** one on/off switch for all markers, not per ticker. No marker tooltip: this
version of lightweight-charts offers no marker event. Tickers with no charted asset here (FED,
OPENAI, KOSPI, SKHYNIX, BRENT) appear in no timeline. A post's time is read from its "(Posted …
SGT)" note, else its row's clock time as Singapore time.

**Later, not built:** a green/red bull-or-bear badge on each timeline entry, the way the activity
log shows Open Long and Close Long (owner, 2026-12-13). First version's badge names the account
that posted. The sheet has no sign column, so a rule comes first: a column set by hand, or the
price move in the hour after the post. `plans/` is gitignored; the note there is local only.

## 2026-12-13 close-out

All four release PRs merged and the deployables are live:

- AirRates live at commit `9cb23db`; `/insights` 200, `POST /v1/probe/run` 401, `/v1/health` 200.
- Member Worker `7269a34e` and strategy Worker `08e09476` deployed with the split bindings.
- Collector at `9c6f2a0`; `bybit:walls` fresh with 3 markets; migrations applied through 065.
- December lab: E004 KILL, E005 FAIL, **E006 PAPER at cooldown 72/168** (member PR #2 merged).

The release branches and PRs:

- AirRates: <https://github.com/belyjelli/ai-rates/pull/1> (merged)
- Member: <https://github.com/airrates/airrates-member/pull/1> (merged)
- Profitmining publisher: <https://github.com/airrates/profitmining/pull/1> (merged)
- Collector walls/merge: <https://github.com/airrates/workerpro/pull/1> (merged)
- Probe auth / API parity: <https://github.com/belyjelli/ai-rates/pull/2> (merged and deployed)
- December lab: <https://github.com/airrates/airrates-member/pull/2> (merged)

The tracked Wrangler configs carry the live split bindings:

- AirRates: `HYPERDRIVE` = market DB, `MEMBERSHIP_HYPERDRIVE` = membership DB.
- Member: `HYPERDRIVE` = membership DB, `MARKET_HYPERDRIVE` = market DB.
- Strategies: `HYPERDRIVE` = membership DB, `MARKET_HYPERDRIVE` = market DB.

A deploy from `main` now uses the split. Checkout and sweeps remain disabled (`CHECKOUT_ENABLED=0`,
`SWEEPS_ENABLED=0`).

## P0 closed

- **CVD crash loop fixed.** TimescaleDB job 1015 (`cvd_refresh_cache`) was segfaulting every five
  minutes on corrupt `taker_flow` pages. The Dec 3–10 page was repaired with `pg_surgery`; the
  Oct 29–Nov 5 and Nov 19–26 weeks were rebuilt from their valid blocks and re-attached (13,215,939
  and 13,345,195 rows). `pg_amcheck` is clean, the CAGG ranges were refreshed, and the 21:21 UTC job
  run succeeded.
- **Plaintext secrets removed.** The three `access.md`/`crediential.txt` files are in the macOS
  Keychain. 13 token-bearing Git URL rewrites were removed; all five repos authenticate through
  `gh`. The pre-cleanup `.gitconfig` backup is in the Keychain.
- **Backups verified and automated.** A fresh membership backup restored as 12 members, 11 wallets,
  both snapshot schemas. `net.profitlock.membership-backup` runs daily at 03:30 and restores on
  Sundays, independent of Codex.

## P0 open (owner/external)

1. **Off-box backup.** R2 is not enabled on the Cloudflare account. Need R2 enabled, a private
   bucket, and a separate home for the encryption key (password manager).
2. **Payment signer.** `payment-service/signer-policy` is still fail-closed. Need a separate
   Turnkey/KMS payment identity, enforced chain/token/treasury/limits, independent review, and the
   controlled ~79 USDT mainnet rehearsal.
3. **Host exposure.** `postgres_container` is on `0.0.0.0:5432`, `timescaledb_container` on
   `0.0.0.0:5437`, and Portainer on `0.0.0.0:9443`/`:9023`. External TCP tests timed out, but the
   server logs show internet startup packets. Verify the provider firewall; rebind or restrict in a
   maintenance window. `pg_hba` uses SCRAM externally with SSL off.
4. **Data checksums/hardware.** `data_checksums=off`; the corruption is consistent with the host's
   memory-fault history. Plan `pg_checksums` and physical memtest/DIMM checks.
5. **Revoke the removed GitHub tokens** if they were not already rotated.
6. **Connection headroom.** `airates_web` held 50 of its 60 allowed sessions, mostly idle. Review the
   Hyperdrive origin pool.

## P1 open

- Publish a real settled-insights snapshot. The scheduler code is merged, but the live HKLab timer
  still defers because `SETTLED_MONITOR_DIR/load.json` is empty and the scoped token is not set.
  Create a Cloudflare API token with **Account Analytics Read**, add
  `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_API_TOKEN` (mode 0600) to
  `~/.config/profitmining/scheduler.env`, deploy the updated scheduler to the live release
  directory, and verify a row in `settled_insights.public_snapshot`.
- E006: PAPER at cooldown 72/168. It needs a forward paper record and the Auditor's KEEP before any
  listing; the router/production shelf is unchanged. E004 is KILL and E005 is FAIL.
- Carry engine W1/W2: `carrysafety.Gate()`/`Watch()` still have no callers; member fee settings and
  console trading are not built.
- Public site: ToS entity/governing law, API/MCP coverage, retention decisions, session purge. The
  probe auth and cross-FX API parity are now done.
- Vault LP: the repository still has no commits and the pool shows an honest empty state.

## Commands

```sh
# DB health and the CVD job
ssh -i ~/.ssh/id_rsa_hklab_20261211 -p 26341 eflash31@hub.msbit.cn \
  'docker exec -i timescaledb_container psql -U mmdata -d vaultdeck -Atc
   "select job_id, scheduled from timescaledb_information.jobs where job_id=1015;"'

# Membership backup and restore check
cd profitlock-member
python3 payment-service/scripts/backup-membership.py --source staged
python3 payment-service/scripts/verify-membership-backup.py --source staged

# Local checks (Node v25 is required for tsc/biome)
cd ai-rates
PATH=/Users/hesdx/.nvm/versions/node/v25.8.2/bin:$PATH bun run typecheck
PATH=/Users/hesdx/.nvm/versions/node/v25.8.2/bin:$PATH bun run lint
bun test
```

The Keychain items are `profitlock/ai-rates/plans-access`, `profitlock/member/plans-access`,
`profitlock/worker/credential`, `profitlock/git/gitconfig-backup-20261213`. Retrieve them with
`keyring`; the `security` CLI truncates long values at 128 characters.
