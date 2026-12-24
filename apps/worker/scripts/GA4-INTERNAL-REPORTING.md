# Local GA4 reporting for internal decisions

This is a read-only analyst tool for Codex and the project owner. It runs on the local Mac, saves
aggregate reports under `.local/ga4/`, and does not publish data or change the site.

## One-time setup

1. Install Google Cloud CLI on the Mac (`brew install --cask google-cloud-sdk` if Homebrew is
   installed).
2. In a Google Cloud project, enable the Google Analytics Admin API and Google Analytics Data API,
   then create an OAuth client ID of type **Desktop app**. Download its JSON configuration to a
   private local path, for example
   `~/.config/gcloud/airrates-oauth-client.json`.
3. In Google Analytics, grant the same Google account **Viewer** access to the shared property. The
   script uses the known web stream measurement ID `G-PJNK8JFLTQ` to find its numeric property ID
   through the read-only Admin API. Override it with `GA4_MEASUREMENT_ID` only if the stream changes.
4. Authenticate locally with read-only Analytics scope:

   ```sh
   gcloud auth application-default login \
     --client-id-file="$HOME/.config/gcloud/airrates-oauth-client.json" \
     --scopes=https://www.googleapis.com/auth/cloud-platform,https://www.googleapis.com/auth/analytics.readonly
   ```

   This stores refreshable ADC credentials in the local gcloud config; the script requests an access
   token on each run. The app uses the user's existing GA4 Viewer permission and does not write to GA.

   `ga:provision` (below) is the one writer and needs Editor access plus the edit scope. Sign in
   again with both scopes only when provisioning:
   `--scopes=https://www.googleapis.com/auth/cloud-platform,https://www.googleapis.com/auth/analytics.readonly,https://www.googleapis.com/auth/analytics.edit`

## Run

Run the last 28 full days against the previous 28 full days:

```sh
bun run ga:evaluate 28
```

`ga:funnel` is an alias. The `gcloud` local credentials refresh access tokens between runs. A
one-off `GA4_ACCESS_TOKEN` can be supplied instead, but it expires and is not the recommended setup.

## Outputs and decision use

- `.local/ga4/campaign-evaluation.md` — readable brief with period comparisons.
- `.local/ga4/campaign-evaluation.json` — complete structured reports for follow-up analysis.

Both outputs are gitignored. Reports include campaign/source traffic, landing pages, product-area
usage, interaction events, and a campaign-broken-down sequential funnel:

`campaign session → signup click → completed signup → login`

The sequence uses existing GA4 events from both `airrates.net` and `member.airrates.net` in the shared
property. Treat low-volume campaigns cautiously and check campaign tagging before drawing conclusions.
This is behavior and conversion evidence; it has no ad spend or revenue feed, so it cannot calculate
CAC or ROAS.

Property discovery uses the Admin API's read-only account/property/stream listings. The sequential
funnel uses Google's Data API `runFunnelReport` v1alpha preview endpoint and shows up to 15 campaign
breakdowns. If Google changes that endpoint, the campaign, landing-page, product-area, and event
reports still use the stable `runReport` endpoint; update the funnel call if needed.


For daily public Cascade Replay event and user counts, run:

```sh
bun run ga:evaluate --replay 7
```

The table shows counts per event, so users may appear in multiple rows. Use a GA4 funnel exploration
for sequential conversion and a completed acquisition cohort for next-week retention.

## Feature demand heatmap

```sh
bun run ga:heatmap [days]
```

Writes `.local/ga4/feature-heatmap.html`, `.md` and `.json` for the last N complete days (default
28). Rows are `content_group` surfaces; columns are page views, viewers, views trend (second half
against the first), engaged sessions, interactors, clicks per interactor, tab switches, settings
changes, signup intent, market-data failures per 100 viewers and scroll depth. Priority weights
engaged sessions, clicks and failures, so crawler spikes with no engaged sessions do not rank as
demand. The agent/API panel reads `api_call` events; those only exist when `GA_API_SECRET` is set
and their parameters are registered as GA4 custom dimensions.

## Agent and API telemetry

The Worker reports one `api_call` event per `/v1/*`, `/mcp` or `/a2a` call through GA4's Measurement
Protocol (`app/api-analytics.ts`). It stays silent until the Worker secret `GA_API_SECRET` exists.

```sh
bun run ga:provision --print-secret | npx wrangler secret put GA_API_SECRET
```

`ga:provision` is idempotent: it checks the six `api_*` custom dimensions and creates a named
Measurement Protocol secret on the `G-PJNK8JFLTQ` stream if one is missing. A secret's value is only
returned at creation; use `--rotate` when the Worker's copy is lost. The secret is injected into
Cloudflare, never written to a repository file. After a call, GA4 Realtime shows `api_call` within
seconds; the standard reports and `ga:heatmap` pick it up after processing.

Without the secret the heatmap cannot rank the data feeds agents pull — including liquidations — and
the agent panel says so.

## Daily review

`bun run ga:daily` writes `.local/growth/<end>-daily.md` and `.json` for the last complete
property day. It compares yesterday with the same weekday, the trailing seven days with the prior
seven, and reports source and content-group movement, the signup funnel, pooled D1/D7 return and a
session reconciliation check. Its **Agents** section is deliberately separate from the human metrics:
it counts `api_call` events by plan/client/endpoint and the agent onboarding events
(`agent_signup_started`, `agent_approve`, `agent_key_issued`, `agent_deny`). It is read-only and
deterministic. The scheduled automation runs it after the property day closes and reports only the
headline and the "What stands out" alerts.

## Growth dashboard

From the repository root, run `bun run ga:growth` with the same read-only credentials. Open the
printed HTML path locally. Each successful refresh creates a dated directory under
`.local/growth/` with a self-contained dashboard and its aggregate JSON. Keep these internal.
A failed refresh exits with an error and leaves earlier snapshots available.

The growth command verifies that property 555065971 contains the single web stream G-PJNK8JFLTQ.
Cohorts and the signup funnel use property-scoped reports. If more streams are added, revisit
that scope before comparing new snapshots. Both AirRates hostnames contribute to these metrics.

- Growth compares the last 7, 30 and 90 completed property-calendar days with the adjacent
  equal-length periods. Period active users come directly from GA4. The first day with sessions
  in a 180-day lookup provides a conservative coverage boundary. A missing comparison or a
  zero prior value has no growth percentage. GA4 may revise recently processed dates.
- Acquisition uses session source/medium. Feature usage counts active users and events by
  content group and event. Users can appear in multiple groups. The dashboard shows the first
  15 sources and 20 interactions. JSON includes all returned rows.
- For each horizon, report seven individual acquisition dates ending D days before the cutoff.
  Each cohort uses firstSessionDate and daily offsets. Sum cohortActiveUsers at the exact offset
  and divide by the sum of cohortTotalUsers from day zero. Sparse offset rows contribute zero
  for an observed cohort. Empty cohorts contribute no denominator. Limited reports suppress the
  pooled rate. Comparing D1 and D7 directly mixes different acquisition weeks.
- The closed funnel requires session_start, member_link with member_target equal to signup,
  sign_up and login in order. A missing trailing row is displayed as unavailable. The separate
  member event counts include every path. GA4 records observable events under its reporting
  identity and consent settings.
- Rank.to supplies 30 daily global rank positions for each of the four domains. The importer
  verifies domain, date range, row count and endpoint change against the source summary.
  Missing observations stay missing. The table includes the observation dates for each domain.
  Rank movement alone cannot establish visits, market share or competitor retention.
  [Rank.to public API](https://rank.to/api-docs)
- The validation panel compares the period session count with sums by date and source.
  Use the aggregate for growth and the dimension reports for their own breakdowns. Inspect
  warnings for discrepancies, thresholding, sampling or cardinality loss before interpreting
  a change. A truncated or malformed report fails the refresh.

For offline checks run `bun test apps/worker/scripts/growth`. The scripts are included in
`tsconfig.bun.json`. For an independent check in GA4 Explore, use the displayed property dates,
session source/medium with sessions, or daily first-session cohorts with active users at the
same offsets. Keep the reporting identity, filters and timezone consistent.

### December 3 development priorities

1. **Verify signup attribution across the public and member hosts.** The December 2 snapshot
   contains signup events outside the closed funnel. Trace a consented test user's click, signup
   and login, including event order and identifiers, before evaluating changes to signup copy.
2. **Pilot a saved pair and timeframe on charts.** Charts led measured UI-click reach. Measure
   saves and reopens, then compare exact D7 return between assigned treatment and control users.
   CoinGlass exposes a watchlist alongside comparable market data. [CoinGlass](https://www.coinglass.com/)
3. **Test the leading AI referral landing page.** AI-assistant referrals were the second-largest
   session source. Use the existing campaign report to identify their entry page, then test a
   direct route into a relevant chart. Track chart activation and D7 return by assignment.
4. **Test opt-in alerts on saved liquidation markets.** Liquidations showed repeated interactions.
   Validate demand for the saved view first. Follow alert opens, opt-outs and incremental return
   against a holdout. Comparable product patterns include market-specific heatmaps and real-time
   notifications. [CoinAnk](https://coinank.com/) · [CryptoQuant](https://cryptoquant.com/)

The internal dated review under `.local/growth/` records the baseline counts, cohort eligibility,
peer ranks and checks supporting this order. Revisit priorities as mature cohorts accumulate.
