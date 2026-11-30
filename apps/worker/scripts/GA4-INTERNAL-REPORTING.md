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
