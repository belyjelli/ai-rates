# GEO baseline and measurement plan — 2026-12-15

Internal baseline taken before measuring the GEO release. GA4 property `555065971`, shared stream
`G-PJNK8JFLTQ`, America/Los_Angeles; latest complete day is **2026-12-14**. GEO code deployed
2026-12-15 19:34 UTC (see `STATUS.md`); GA4 has not yet observed a full post-launch day.

## What is live

- `ai-rates`: commits `dbe6f82`, `6dd52c2` (Worker versions `cab35399…`, `d30453fb…`).
  - `robots.txt` allows citation crawlers and blocks training crawlers in the Worker response.
  - Citation crawlers get per-crawler cold-render budgets; Claude answer agents recognised; known
    citation crawlers keep HTML and Markdown under pressure.
  - `/llms.txt`, `/agents`, `/access`, `/auth.md`, `SKILL.md` and MCP server card name the free
    account, 14-day trial and paid plans.
  - Visible `<details class="agent-glance">` HTML briefs, dynamic deep-link titles, Markdown footers
    with canonical/data-time/plans, member-loading noise removed.
  - `/card/<asset>` pages in the sitemap and Dataset JSON-LD; stylesheet content hash replaces `?v=dev`.
- `profitlock-member`: commit `72084d9` (Worker version `a975454b…`).
  - Signed-out `/member/membership` indexable with canonical, Open Graph, `Product`/`Offer` and
    `FAQPage` JSON-LD; `/sitemap.xml` lists it; `/auth.md` names plans/trial; browser purchase event
    carries the shared `transaction_id`.
- **Edge-cache lag:** `/robots.txt`, `/llms.txt`, `/auth.md`, `/SKILL.md` and `/sitemap.xml` were
  still the pre-deploy Cloudflare edge copies at 19:48 UTC (`age ~1474s`, `max-age=3600`); they expire
  around **20:24 UTC (04:24 HKT)**. Query-string copies already show the new payloads. The Wrangler
  OAuth token has no cache-purge scope; a dashboard purge can force it sooner.
- **Accepted external constraints:** `PerplexityBot` returns 403 at the Cloudflare edge (owner: the
  board will not change); `Perplexity-User` returns 200. Cloudflare-managed robots content remains as
  the platform default (duplicate Content-Signal line and managed block list).

## Baseline — 30 days ending 2026-12-14

| Metric | Baseline |
|---|---:|
| Sessions | 5,635 |
| Active users | 4,317 |
| New users | 4,257 |
| Page views | 16,066 |
| Engaged sessions (approx.) | 1,475 (26%) |
| Mobile sessions / engaged | 1,137 / 770 (67.7%) |
| Desktop sessions / engaged | 4,473 / 710 (15.9%) |
| `chatgpt.com / ai-assistant` sessions / engaged | 799 / 558 (69.8%) |
| `google / organic` sessions | 48 |
| Direct sessions / engaged | 4,528 / 716 (15.8%) |
| Campaign users → signup click → completed signup → login | 4,258 → 14 → 2 → 1 |
| AI-campaign users → signup click → signup → login (28d funnel) | 339 → 3 → 2 → 1 |
| Member `member_link` clicks | 115 events |
| Member `sign_up` / `login` / `checkout_started` / `purchase` | 4 users / 3 users (18 events) / 1 user (2 events) / 0 |
| Revenue recorded | $0 |
| D1 / D7 pooled cohort return | 0.88% / 0.29% (bot noise inflates denominators) |
| Chart surface data failures | 55.3 per 100 viewers |
| API calls total / 503 | 2,261 / 572 (25.3%) |
| MCP calls | 40 |
| Rank.to global rank (Nov 15 → Dec 14) | 2,174,498 → 262,709 |

## Measurement checkpoints

Check after GA4 processing and Cloudflare cache expiry:

| Checkpoint | When (approx.) | What to read |
|---|---|---|
| Cache/access verification | 20:24 UTC 2026-12-15 + | normal `/robots.txt`, `/llms.txt`, `/auth.md`, `/SKILL.md`, `/sitemap.xml` contain new payloads; crawler UAs get 200 on page + `.md` |
| T+2 days | 2026-12-17 | GA4 processing, crawler hits/status by UA, first AI-referred sessions |
| T+7 days | 2026-12-22/23 | 7-day sessions/engaged vs prior week (baseline 2,517 / prior 1,709); AI funnel; checkout/purchase events |
| T+14 days | 2026-12-29/30 | AI-referred engaged sessions, signups, trials, member host users |
| T+28 days | 2027-01-12/13 | full comparison vs baseline; indexed pages (Search Console/Bing), prompt-citation checks, purchases/revenue |

## Core metrics to watch

1. **AI-referred engaged sessions** (`chatgpt.com / ai-assistant`; baseline 558/30d) and AI share of
   signup funnel (baseline 2 completed signups, 1 login in 28d).
2. **Offer funnel:** pricing-page views → `member_link` (`member_target=membership/signup`) → signup →
   email verified → trial start → `checkout_started` → `purchase` (baseline 0 purchases).
3. **Crawl/access health:** AI crawler hits by UA and endpoint, 200/429/503, cache hits; verify after
   edge TTL expiry.
4. **Citation/visibility:** weekly prompt set (funding rates, CVD divergence, whale walls,
   liquidations, settled carry), Google/Bing indexing, manual AI answers citing airrates.net.
5. **Product reliability:** chart `market_data_unavailable` per 100 viewers (baseline 55.3), API 503
   share (baseline 25.3%).
6. **Retention:** D1/D7 cohorts after filtering out bot-like direct spikes.

## Commands for refresh

```sh
bun run ga:growth     # .local/growth/<timestamp>/report.json + index.html
bun run ga:evaluate   # .local/ga4/campaign-evaluation.md + .json
bun run ga:heatmap    # .local/ga4/feature-heatmap.md + .json
bun run ga:funnel --replay 7   # daily cascade replay counts
```

Treat GA4 counts as a floor (SPA/consent undercount). Direct traffic includes bot/noise spikes; do not
report raw sessions alone as marketing success.
