# AirRates integration fit

## Which product surfaces can use Bitkub?

### Takeaway

Pilot a Thai spot premium on the Thai baht Chart detail. A spot taker-flow feed for BTC and ETH could then contribute directly to the existing Chart, CVD API and agent tool. A spot liquidity display would be a third priority.

### Cited Findings

- AirRates records Bitkub as a retired perpetuals venue. Its catalog documents 474 spot markets in October and no funding or liquidation endpoints at that check. The repository’s count is historical. [Bitkub catalog entry](/Users/hesdx/Documents/profitlock/ai-rates/packages/venues/src/catalog.ts:768)
- The derivatives model requires a funding rate, period and funding kind, and its rankings would interpret an invented zero as an actual observation. Spot bars already have their own collector table with canonical base, venue, symbol and five-minute UTC bucket. [FundingSnapshot](/Users/hesdx/Documents/profitlock/ai-rates/packages/core/src/market.ts:36) [Spot table](/Users/hesdx/Documents/profitlock/profitlock-worker/collector/schema/migrations/051_spot_taker_flow.sql:16)
- The Chart handles Thai baht FX crosses from five-minute FX data and stores each leg’s source and time. Its source notes identify BingX’s traded USDTHB market separately. The collector’s FX job expressly lists USDTHB as USD base, THB quote, making interbank THB per USD independently available for conversion. [Chart FX model](/Users/hesdx/Documents/profitlock/ai-rates/apps/worker/src/app/data.ts:910) [Collector FX pairs](/Users/hesdx/Documents/profitlock/profitlock-worker/collector/internal/fx/fx.go:110)
- The Chart has spot and futures panes, per-venue details and the set of venues contributing to each asset. Its public REST endpoint is `/v1/cvd` and its corresponding MCP tool is `get_cvd`. [Chart](/Users/hesdx/Documents/profitlock/ai-rates/apps/worker/src/web/cvd.ts:68) [API](/Users/hesdx/Documents/profitlock/ai-rates/apps/worker/src/app/openapi.ts:105) [MCP](/Users/hesdx/Documents/profitlock/ai-rates/apps/worker/src/app/mcp.ts:50)
- The existing exchange grade factors in funding-market open interest and liquidity relative to that OI, while the spread, slippage and depth metrics have standalone meanings. [Grade methodology](/Users/hesdx/Documents/profitlock/ai-rates/apps/worker/src/web/exchange-grade.ts:13)

### Inferences

1. Start with a Thai USDT quote and, where depth supports it, USDC for comparison. Keep native THB bid/ask and the source times. Calculate local stablecoin premium in basis points as 10,000 × (Bitkub midpoint in THB per token ÷ (offshore spot USD per token × interbank THB per USD) − 1). At illustrative values of 34.17 THB per USDT, 1.0000 USD per USDT and 34.00 THB per USD, the premium is +50 bp. It is an indicative midpoint gap before costs. When comparing directly to USDTHB at assumed par, label it “spread to USD/THB” since that mixes the Thai price difference and global stablecoin peg movement. BTC/THB versus contemporaneous BTC/USD multiplied by USDTHB is a natural extension. All legs need a declared source and quote timestamp. On FX weekends or delayed updates show the last FX timestamp or withhold the premium. Reuse FX reads, add dedicated spot quote storage/reader and chart component. The premium itself needs a new surface.
2. After proving trade-side semantics and completeness, stream active, genuine exchange books such as BTC/THB and ETH/THB to the native spot CVD pipeline. Restrict the pilot to assets the existing chart covers. Higher cumulative buys or sells describe aggressive trading on that book, not countrywide flows, funding, liquidations or wallet flows.
3. Display spread, quoted top-of-book size and depth/slippage by THB notional for the same markets. If showing USD equivalents, include the conversion time. Use level-by-level fills for impact at size and report insufficient depth where applicable. Keep the spot figures on a spot comparison, outside the derivative venue grade.

### Gaps

- Current derivatives availability, API permissions and listing stats require external verification. Spot market/licensing/API evidence is covered in the other notes.
- A dedicated offshore stablecoin/USD or BTC/USD spot reference and its freshness must be verified before publishing premiums. The existing CVD reference price can be a derivative candle and cannot be assumed to be the intended independent spot reference. [Chart reference selection](/Users/hesdx/Documents/profitlock/ai-rates/apps/worker/src/web/cvd.ts:1793)

## What would ingestion require?

### Takeaway

Perform collection in the sibling Go collector. The Worker already sums properly normalized spot flow by venue and canonical base. The separate Thai premium would need new quote read/write logic.

### Cited Findings

- The Go collector writes PostgreSQL and applies production migrations. When adding a schema, its production migration and relevant site schema/access grants must be coordinated. [Deployment guide](/Users/hesdx/Documents/profitlock/ai-rates/deploy/hklab/README.md:91) [Migration ownership](/Users/hesdx/Documents/profitlock/ai-rates/deploy/hklab/README.md:112)
- The collector's existing spot listing registry uses a venue-specific discovery function and a stream decoder. Its standard quote filter includes USD, USDC and USDT, excluding THB. [Spot registry](/Users/hesdx/Documents/profitlock/profitlock-worker/collector/internal/stream/tapelist.go:22) [Quote allowlist](/Users/hesdx/Documents/profitlock/profitlock-worker/collector/internal/collector/sweeps.go:386)
- `TapeTrade` carries a normalized taker side, base quantity, event time, price and an explicit `USD` override. The default notional is price times quantity. A five-minute bucket increments on flush and socket replays before the connection began are dropped. [Go tape collector](/Users/hesdx/Documents/profitlock/profitlock-worker/collector/internal/stream/tape.go:18) [Trade fields](/Users/hesdx/Documents/profitlock/profitlock-worker/collector/internal/stream/tape.go:62)
- Spot flows are written through a separate store and keyed by venue, symbol and five-minute bucket. The Worker sums by canonical asset and date across venues. It maintains a static coverage list for labels. [Go spot sink](/Users/hesdx/Documents/profitlock/profitlock-worker/collector/internal/store/tape.go:64) [Spot reads](/Users/hesdx/Documents/profitlock/ai-rates/apps/worker/src/app/data.ts:2457) [Venue names](/Users/hesdx/Documents/profitlock/ai-rates/apps/worker/src/app/data.ts:2539)

### Inferences

- A Bitkub-specific listing and stream decoder should filter active, visible, tradeable exchange books separately from brokerage instruments. Keep the native base, quote and product type. For THB-converted spot flow, derive `USD = base_qty × THB_price / THB_per_USD` using an event-time-aligned FX quote. Account for native versus USD candle prices when exposing the spot OHLC. Confirm maker/taker field orientation and units against observed fills. Deduplicate overlap between REST and stream, mark gaps on reconnect and suppress ambiguous side or currency observations. Quoted turnover and OHLC do not provide buy/sell classification.
- Keep Bitkub’s perpetuals retirement. A spot-specific collector can still use its venue identity after verifying the `venues` foreign-key row exists. Use public reads only, with no need to collect per-user data or configure trading credentials.

### Gaps

- No production DB query or write was performed. This is a source-level assessment, with no product code changes.
