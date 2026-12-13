# CBOE gamma feed: blocked by Cloudflare, fixed with request headers (2026-12-13)

## The issue

US options gamma (SPX, NDX, RUT and the US equity/ETF chains) stopped being written on
**2026-11-19 21:33 UTC**. The collector kept running the job every 15 minutes through the US session,
and every run failed:

```
WARN options gamma us failed: cboe SPX: cboe:gamma: HTTP 403 <!DOCTYPE html> ...
<title>Attention Required! | Cloudflare
```

`gamma_exposure` holds 359 CBOE rows, all from before that date. Every other gamma source was healthy:
deribit (BTC, ETH) writes every 5 minutes; eurex, hkex, jpx, asx, taifex, nse, bse and cffex still
read, their newest data 2026-12-11 (the Friday close, as those markets are shut for the weekend).

## It is not an IP ban and not a rate limit

- CBOE's rate-limit status is HTTP 1015; this was a 403 with a Cloudflare "Attention Required!" page —
  bot/WAF protection.
- The same URL returns **HTTP 200 and a 14,124,504-byte chain** when the request carries ordinary
  browser headers. Verified from a dev machine **and from hklab**:

```
curl -H "User-Agent: Mozilla/5.0 ... Chrome/131..." \
     -H "Accept: application/json, text/plain, */*" \
     -H "Referer: https://www.cboe.com/" -H "Origin: https://www.cboe.com" \
     https://cdn-api.cboe.com/api/global/delayed_quotes/options/_SPX.json
→ HTTP/1.1 200 OK, Content-Length: 14124504
```

The payload is the shape the adapter already parses: 31,682 SPX options with `iv`, `open_interest` and
`last_trade_time`, and the underlying's `current_price`.

## The fix (implemented 2026-12-13)

**Status: implemented and verified; not yet deployed.** The change is `profitlock-worker` commit
`9792cd9`; the collector must be rebuilt and restarted on hklab for the feed to resume.

`collector/internal/httpclient` already had `GetJSONWithHeaders`, so no new client was needed:

- `internal/gamma/deribit.go` — `GetJSONWithHeaders` added to the gamma `Getter`, so no source can be
  handed a client that silently drops the headers.
- `internal/gamma/cboe.go` — `CboeHeaders` (`accept`, `referer`, `origin`) and `BrowserUserAgent`;
  `FetchCboe` now calls `GetJSONWithHeaders`.
- `internal/gamma/wallstats.go` — the history CSV sends the same headers (the bands/walls job reads it).
- `cmd/collector/main.go`, `cmd/collector/gamma.go` — both Cboe clients (daemon and CLI) carry the
  browser agent.
- `internal/gamma/cboe_headers_test.go` — pins the headers, so a refactor back to the plain call fails a
  test instead of silently stopping the feed again.

Verified by reading a live chain through the changed code — `go run ./cmd/collector gamma --source us SPX`
printed 23,436 options across 52 expiries, spot 7,066.17, with the full greeks tables. That is the
response CBOE had been refusing since Nov 19.

Caveats:

- **The gap cannot be backfilled from this endpoint.** `delayed_quotes` is a snapshot with no history, so
  US gamma resumes from the next successful run; 2026-11-19 → today stays missing. Only a paid historical
  source could fill it.
- **It is scrape-grade access.** CBOE can tighten the rule again, which is why the job keeps alerting on
  failure rather than failing silently.
- **Deploy note.** `collector/deploy/deploy.sh` streams the working tree, so any uncommitted local change
  in `collector/` is deployed with it. Commit or stash those before deploying this fix.

## Alternative sources, measured from a dev machine on 2026-12-13

| Source | HTTP | Open interest | IV | Index chains | Notes |
|---|---|---|---|---|---|
| **CBOE `cdn-api` with browser headers** | **200** | yes | yes | SPX, NDX, RUT, ETFs | same parser already in the repo; chosen |
| Nasdaq `api.nasdaq.com` option-chain | 200 | yes (`c_Openinterest`) | **no** | **no** — `SPX` returns "Symbol not exists" | ETFs/stocks only; undocumented |
| OptionsProfitCalculator `ajax/getOptions` | 200 | yes (`oi`) | **no** (last/bid/ask/volume only) | SPY tested | third-party scrape; gamma would have to be computed from prices |
| Yahoo `query2/v7/finance/options` | **401** | — | — | — | needs a cookie + crumb; fragile |
| MarketData.app `v1/options/chain` | **401** | yes | yes | yes | token required; free tier ~100 requests/day, paid from a low monthly fee |
| Polygon, Tradier, ORATS, CBOE DataShop | — | yes | yes | yes | paid, licensed, with real history — the only path that also fills the gap |

Only the CBOE endpoint with headers gives open interest, IV and index chains at no cost; the free
alternatives each lose IV or the index chains, and only the paid ones also recover the missing history.
