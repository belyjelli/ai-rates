# Bitkub Exchange public data

## Which endpoints can AirRates consume?

### Takeaway

Bitkub offers a native THB spot feed. The useful minimum is symbol discovery and one bulk ticker request, with optional order-book depth to calculate prices for specific trade sizes. [Official v3 reference](https://github.com/bitkub/bitkub-official-api-docs/blob/master/rest-v3.md)

### Cited Findings

- Public GET /api/v3/market/symbols returns an error/result envelope. Select active pairs by base_asset, quote_asset, status, market_segment and source. Source distinguishes exchange from broker; freeze_buy/freeze_sell record direction-specific restrictions. REST symbol order is BTC_THB, USDT_THB, etc. [Symbol documentation](https://api.bitkub.com/docs/endpoint/api/v3/market/symbols?method=GET)
- Public GET /api/v3/market/ticker returns a bare array of all tickers, or filter with sym=usdt_thb. Prices and volumes are decimal strings. Each record supplies highest_bid, lowest_ask, last, 24h high/low, percent change and base/quote volume. There is no exchange event timestamp field. [Ticker documentation](https://api.bitkub.com/docs/endpoint/api/v3/market/ticker?method=GET)
- Public GET /api/v3/market/depth?sym=usdt_thb&lmt=3 returns aggregated asks/bids, each a pair of price and base size. GET /api/v3/market/trades uses sym and lmt to return recent executions. /bids and /asks give individual orders. [Market data specs](https://github.com/bitkub/bitkub-official-api-docs/blob/master/rest-v3.md#get-apiv3marketdepth)
- GET /tradingview/history takes symbol, Unix-second from/to, resolution (1, 5, 15, 60, 240, 1D) and returns parallel OHLCV/time arrays. A Dec 2 check for USDT_THB returned six consecutive hourly bars with status ok. [Reference](https://github.com/bitkub/bitkub-official-api-docs/blob/master/rest-v1.md#get-tradingviewhistory) [Checked endpoint](https://api.bitkub.com/tradingview/history?symbol=USDT_THB&resolution=60&from=1796162400&to=1796180400)
- The official inventory documents public spot, account, trading, transfer and wallet functionality. No public perpetual funding, open interest, lending/staking APR, or fiat-to-fiat USD/THB feed was found in the catalog. [API inventory](https://api.bitkub.com/docs)

### Inferences

- highest_bid is THB one can receive per stablecoin sold at the top of the book. lowest_ask is THB one pays per stablecoin bought at the top. Spread in bps equals (ask−bid)/mid × 10,000. Apply both-side checks (positive, non-crossed), label observation time, and report a separate trade timestamp where required. For stablecoin/THB premium calculations align timestamps to an independent USD/THB FX reference and stablecoin/USD price or label the dollar-peg assumption explicitly. [Ticker response](https://api.bitkub.com/docs/endpoint/api/v3/market/ticker?method=GET)
- For size-aware pricing fill asks up to a THB buy budget, or bids up to a base-asset sell amount, with a partial-depth check. These are pre-fee order-book estimates. [Depth structure](https://github.com/bitkub/bitkub-official-api-docs/blob/master/rest-v3.md#get-apiv3marketdepth)

### Gaps

- No multi-day availability, latency, completeness, history retention, or execution guarantee was established by these spot checks.

## What worked in a direct read-only check?

### Takeaway

At 17:34 Bangkok on Dec 2, 2026 the public production host returned JSON for the symbol catalog, bulk ticker, USDT depth, USDT recent trades and exchange clock with no credentials. USDT/THB had substantially more reported 24h turnover than USDC/THB in that snapshot. [Symbols](https://api.bitkub.com/api/v3/market/symbols) [Tickers](https://api.bitkub.com/api/v3/market/ticker)

### Cited Findings

- The catalog contained 476 pairs, all SPOT. 239 active THB exchange pairs, 110 active THB broker pairs, 10 active USDT broker pairs and 117 stopped listings. Bulk ticker returned 359 records. USDT_THB and USDC_THB had exchange source. [Live symbols](https://api.bitkub.com/api/v3/market/symbols) [Live ticker](https://api.bitkub.com/api/v3/market/ticker)
- Snapshot values in THB per unit: USDT_THB bid 33.95, ask 33.96, last 33.97, quote volume 521,324,076.55 THB. USDC_THB bid 33.98, ask 33.99, last 33.99, quote volume 7,323,337.06 THB. These are time-bound observations; the URLs update. [Source](https://api.bitkub.com/api/v3/market/ticker)
- USDT_THB depth showed 297.16 USDT at best ask and 339,593.23 at best bid. The trades endpoint returned 10-digit epoch seconds (1796207692), whereas the documentation example uses milliseconds. Server-time endpoint returned 1796207694303 in milliseconds. [Depth](https://api.bitkub.com/api/v3/market/depth?sym=usdt_thb&lmt=3) [Trades](https://api.bitkub.com/api/v3/market/trades?sym=usdt_thb&lmt=2) [Clock](https://api.bitkub.com/api/v3/servertime) [Trades reference](https://github.com/bitkub/bitkub-official-api-docs/blob/master/rest-v3.md#get-apiv3markettrades)
- GET /api/v4/crypto/coins includes network-specific deposit/withdraw state and fees. A no-key request for USDT returned HTTP 400 with Missing X-BTK-APIKEY. Its official request example includes signing headers. [v4 reference](https://github.com/bitkub/bitkub-official-api-docs/blob/master/rest-v4.md#get-apiv4cryptocoins) [Tested URL](https://api.bitkub.com/api/v4/crypto/coins?symbol=USDT)

### Inferences

- BTC/THB and ETH/THB can serve as regional spot benchmarks. Display THB units or convert via an explicit reference for cross-market comparisons. Exclude broker-sourced pairs when claiming liquidity directly on the exchange. [Symbols](https://api.bitkub.com/api/v3/market/symbols)

### Gaps

- Snapshot values will vary. There was no continuous feed durability test.

## Which operational and commercial limits matter?

### Takeaway

Use the v3 data endpoints and check Bitkub’s commercial permissions before packaging exchange data for customers. [API announcements](https://api.bitkub.com/docs) [Bitkub User Agreement](https://www.bitkub.com/en/tos)

### Cited Findings

- Bitkub lists limits of 100 requests per second each for ticker, symbols, trades, bids and asks, 10 for depth, and a 30-second block after a rate breach (HTTP 429). Limits apply per user and endpoint across versions. [Rate limits](https://api.bitkub.com/docs/rate-limits)
- Bitkub deprecated the older unversioned /api/market/* public market routes in December 2025. Public WebSocket market.ticker.<symbol> (example market.ticker.thb_btc, reversed from REST) and orderbook.<numeric-pairing-id> are documented. Its separate market.trade.<symbol> stream was slated to close on 18 May 2026. [Announcements](https://api.bitkub.com/docs) [Public WebSocket specification](https://github.com/bitkub/bitkub-official-api-docs/blob/master/websocket-public.md)
- The exchange's User Agreement §§4.2.1–4.2.3 includes digital-asset prices in Content and requires prior written consent for commercial use outside its stated personal investment or education scope. [User Agreement](https://www.bitkub.com/en/tos)

### Inferences

- Confirm AirRates' rights cover the intended commercial API, displays, caching, and derived indicators before launch. Public technical access alone does not settle redistribution permissions. [User Agreement](https://www.bitkub.com/en/tos)

### Gaps

- The research does not establish whether AirRates already has market-data rights, or any licensing price.
