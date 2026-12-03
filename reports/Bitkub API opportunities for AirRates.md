# Bitkub can measure a Thai stablecoin premium

**Start with USDT/THB on AirRates’ baht chart.** Bitkub’s public API shows what buyers pay and sellers receive in baht for USDT. A single ticker request also provides USDC/THB for comparison. AirRates already collects a USD/THB reference, so the main missing input for a Thai premium is a time-aligned, independent USD spot price for each stablecoin. Bitkub’s live catalog contained only spot markets. Its published API lists no perpetual funding rate or lending or staking yield. Keep the existing funding adapter retired. [Bitkub API](https://api.bitkub.com/docs) · [AirRates venue catalog](/Users/hesdx/Documents/profitlock/ai-rates/packages/venues/src/catalog.ts:768)

## The exchange was on CoinMarketCap by March 2019

A **22 March 2019** archived CoinMarketCap page already shows Bitkub’s exchange markets. The exact first listing date is unverified. CoinMarketCap also maintains a separate page for KUB Coin. For the price a trader can obtain on a specific Thai order book, Bitkub Exchange is the direct source. [Archived exchange profile](https://web.archive.org/web/20190322010843/https://coinmarketcap.com/exchanges/bitkub/) · [Current exchange profile](https://coinmarketcap.com/exchanges/bitkub/) · [KUB Coin](https://coinmarketcap.com/currencies/bitkub-coin/)

## One public request covers both stablecoins

At **17:34 Bangkok time on 2 December 2026**, unauthenticated production requests returned the following quotes. The bid shows baht received per token sold, and the ask shows baht paid per token bought, before fees and up to the size available at that price. USDT recorded about **71 times** USDC’s 24-hour baht turnover in this snapshot. That makes USDT the better first market to pilot. [Live ticker feed](https://api.bitkub.com/api/v3/market/ticker) · [Field definitions](https://api.bitkub.com/docs/endpoint/api/v3/market/ticker?method=GET)

| Exchange book | Bid (THB) | Ask (THB) | Spread / midpoint | Reported 24h turnover |
| --- | ---: | ---: | ---: | ---: |
| USDT/THB | 33.95 | 33.96 | 2.95 basis points | ฿521.32 million |
| USDC/THB | 33.98 | 33.99 | 2.94 basis points | ฿7.32 million |

All four calls below worked without credentials. The symbol catalog reported 476 listings, including **239 active THB exchange markets** and 110 active THB brokerage markets. Filter by status, quote currency, market segment and source before presenting an instrument as an active exchange book. Bitkub documents 100 requests per second for ticker and symbols, and 10 per second for depth. One bulk ticker poll per collection interval covers the pilot. [Live symbol catalog](https://api.bitkub.com/api/v3/market/symbols) · [Rate limits](https://api.bitkub.com/docs/rate-limits)

| Public GET on `api.bitkub.com` | AirRates use |
| --- | --- |
| [`/api/v3/market/symbols`](https://api.bitkub.com/docs/endpoint/api/v3/market/symbols?method=GET) | Discover exchange books, including base and quote currency, trading status, source and direction-specific restrictions. |
| [`/api/v3/market/ticker`](https://api.bitkub.com/docs/endpoint/api/v3/market/ticker?method=GET) | Read bid, ask and 24h turnover for all markets. For one pair, add `?sym=usdt_thb`. Record collection time because ticker rows lack an exchange timestamp. |
| [`/api/v3/market/depth?sym=usdt_thb&lmt=3`](https://api.bitkub.com/api/v3/market/depth?sym=usdt_thb&lmt=3) | Estimate a pre-fee buy or sell price at a specified size from the book levels. Flag insufficient depth. |
| [`/tradingview/history`](https://github.com/bitkub/bitkub-official-api-docs/blob/master/rest-v1.md#get-tradingviewhistory) | Seed a local spot-price chart with historical candles. The probe returned six hourly bars. Historical bid/ask spreads require their own observations. |

## Add the premium to the baht chart

Compute **premium in basis points** as `10,000 × (Bitkub midpoint / (stablecoin USD spot price × THB per USD) − 1)`. For example, a hypothetical **34.17 THB/USDT** local midpoint, **1.0000 USD/USDT** offshore and **34.00 THB/USD** interbank imply a **+50 bp** Thai premium before costs. That is an illustration. The spot check above did not measure a contemporaneous premium. If the global stablecoin trades below or above one dollar, the offshore leg prevents that move from being misreported as a Thai price change. [Bitkub ticker fields](https://api.bitkub.com/docs/endpoint/api/v3/market/ticker?method=GET) · [AirRates collector’s FX pairs](/Users/hesdx/Documents/profitlock/profitlock-worker/collector/internal/fx/fx.go:110)

Collect native THB bids and asks in the Go collector and add a spot-quote reader to the AirRates chart. Reuse the existing five-minute interbank USD/THB series. Verify an independent stablecoin/USD spot source for each token before enabling the premium. Show the observation time for each leg and suppress the premium when a leg is stale, especially when FX markets close for the weekend. The native THB quote and bid/ask spread can still be shown when only Bitkub is fresh. If only an assumed dollar peg is available, label the comparison “spread to USD/THB.” [AirRates chart FX model](/Users/hesdx/Documents/profitlock/ai-rates/apps/worker/src/app/data.ts:910) · [Existing chart price-source selection](/Users/hesdx/Documents/profitlock/ai-rates/apps/worker/src/web/cvd.ts:1793)

## Depth is the next useful addition

Depth gives users a better sense of available liquidity than 24-hour turnover. In the USDT snapshot, **297.16 USDT** was available at the best ask. A larger purchase could reach higher asks. Show an indicative average price for a chosen baht budget, with trading fees identified separately. BTC/THB and ETH/THB trade flow is a more involved extension for AirRates’ existing cumulative volume delta (CVD) chart. Verify aggressor side, continuity and deduplication before counting buys and sells. Bitkub announced closure of its standalone trade WebSocket channel for May 2026. Recent trades are available through `GET /api/v3/market/trades`, but continuity over time was not tested. The collector must explicitly convert THB trade notional into USD before adding it to five-minute spot totals. [Bitkub depth](https://api.bitkub.com/api/v3/market/depth?sym=usdt_thb&lmt=3) · [API announcements](https://api.bitkub.com/docs) · [Recent trades](https://api.bitkub.com/api/v3/market/trades?sym=usdt_thb&lmt=2) · [AirRates trade collector](/Users/hesdx/Documents/profitlock/profitlock-worker/collector/internal/stream/tape.go:62) · [AirRates CVD endpoint](/Users/hesdx/Documents/profitlock/ai-rates/apps/worker/src/app/openapi.ts:105)

For a future transfer-cost feature, the signed endpoint `GET /api/v4/crypto/coins` exposes per-network withdrawal fees and availability. A request without an API key returned HTTP 400. The quote and premium pilot can run entirely on public reads. [Bitkub v4 reference](https://github.com/bitkub/bitkub-official-api-docs/blob/master/rest-v4.md#get-apiv4cryptocoins)

## Commercial use

On 2 December 2026, the AirRates team confirmed that commercial use of Bitkub data for the proposed integration had already been agreed. [Bitkub User Agreement, §§4.1.4 and 4.2.1–4.2.3](https://www.bitkub.com/en/tos)
