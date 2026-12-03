# CoinMarketCap history and commercial use

## When did CoinMarketCap cover Bitkub?

### Takeaway

CoinMarketCap already tracked Bitkub Exchange in March 2019. It separately tracks KUB Coin, the native asset of KUB Chain. [Archived CoinMarketCap exchange profile, 22 March 2019](https://web.archive.org/web/20190322010843/https://coinmarketcap.com/exchanges/bitkub/) · [Current exchange profile](https://coinmarketcap.com/exchanges/bitkub/) · [KUB Coin profile](https://coinmarketcap.com/currencies/bitkub-coin/)

### Cited findings

- The Internet Archive capture dated 22 March 2019 returned the original page titled “Bitkub trade volume and market listings | CoinMarketCap.” RUSI researchers also recorded consulting the Bitkub entry in CoinMarketCap’s exchange volume rankings on 14 March 2019 in footnote 73 of their April 2019 paper. [Archived CoinMarketCap profile](https://web.archive.org/web/20190322010843/https://coinmarketcap.com/exchanges/bitkub/) · [RUSI, page 27 footnote 73](https://static.rusi.org/20190412_closing_the_crypto_gap_web.pdf#page=34)
- The current exchange profile reports spot markets and THB trading pairs. The KUB Coin profile includes price history from December 2021. [Bitkub exchange](https://coinmarketcap.com/exchanges/bitkub/) · [KUB Coin](https://coinmarketcap.com/currencies/bitkub-coin/)

### Inferences

- For a THB venue quote use Bitkub Exchange directly. CoinMarketCap's general KUB price and Bitkub's KUB/THB market have different source and quote-currency semantics. [CMC exchange](https://coinmarketcap.com/exchanges/bitkub/) · [Bitkub Exchange market data API](https://github.com/bitkub/bitkub-official-api-docs/blob/master/rest-v3.md)

### Gaps

- I could not verify the date of the very first exchange listing. The current CMC profile embeds a dateLaunched for the exchange, which does not establish when CMC added it. [Current profile](https://coinmarketcap.com/exchanges/bitkub/)

## What terms cover commercial use?

### Takeaway

For a commercial API carrying Bitkub prices, obtain written consent or verify that an existing agreement covers the intended use. The exchange user agreement explicitly includes digital-asset prices in its content definition. [Bitkub User Agreement, §§4.1.4 and 4.2.1–4.2.3](https://www.bitkub.com/en/tos)

### Cited findings

- Section 4.1.4 describes third-party connections via the public API and reserves Bitkub’s right to set its limits and terms. Section 4.2.1 defines the exchange’s content to include asset prices, electronic data and downloadable data. Sections 4.2.2 and 4.2.3 describe personal-investment and investment-education use and require prior written consent for commercial exploitation outside those purposes. Section 4.2.3 explicitly covers storage, derivatives, display and distribution of platform content. [Bitkub User Agreement](https://www.bitkub.com/en/tos)
- The developer center links to the exchange's Terms of Service. The separate API management notice addresses key security, operational risk and responsibility for usage. [Bitkub Developer Center](https://api.bitkub.com/docs) · [Bitkub API management](https://www.bitkub.com/en/api-management)

### Inferences

- Confirm the scope in writing for the actual product, particularly third-party API delivery, historical storage, and any published derived metrics. Anonymous HTTP access proves technical availability. It does not establish a commercial downstream license. [Exchange terms](https://www.bitkub.com/en/tos)

### Gaps

- No specific market-data redistribution agreement, commercial rates, freely licensed feed, or exemption for aggregated/derived indicators was found in the public developer documentation. The user agreement does not explicitly assign a separate licensing regime to each market-data endpoint. [Developer Center](https://api.bitkub.com/docs) · [Exchange terms](https://www.bitkub.com/en/tos)

## Which additional rates are documented?

### Takeaway

The spot API and transfer fee metadata have different access requirements and business meanings. I found no public exchange endpoint returning lending APY, staking APR, perpetual funding, fiat FX, or executable bank payout quotes in Bitkub’s published catalog. [Developer Center](https://api.bitkub.com/docs) · [Official v4 reference](https://github.com/bitkub/bitkub-official-api-docs/blob/master/rest-v4.md#get-apiv4cryptocoins)

### Cited findings

- Bitkub publishes a standard spot fee of 0.25% per matched trade for both makers and takers. Crypto withdrawal fees vary by asset and network. Its scheduled reviews for significant fee changes occur four times daily in Bangkok time. [Fees](https://www.bitkub.com/en/fee) · [Withdrawal fee details](https://support.bitkub.com/en/solutions/articles?id=151000033822)
- GET /api/v4/crypto/coins can supply network-specific withdrawal fee/minimum and deposit/withdrawal status to a future transfer-cost feature. Bitkub classifies this metadata endpoint as secure and requires signed headers despite needing no trade, deposit or withdrawal privilege. [Bitkub REST v4](https://github.com/bitkub/bitkub-official-api-docs/blob/master/rest-v4.md#get-apiv4cryptocoins)

### Inferences

- If displaying a cash-out estimate, distinguish exchange spread, trade fee and rail-specific costs. Generic spot bids/asks are available without credentials. Signed transfer metadata is unnecessary for reference-only pricing. [Bitkub fees](https://www.bitkub.com/en/fee) · [Spot API](https://github.com/bitkub/bitkub-official-api-docs/blob/master/rest-v3.md) · [Crypto metadata](https://github.com/bitkub/bitkub-official-api-docs/blob/master/rest-v4.md#get-apiv4cryptocoins)

### Gaps

- The published API catalog does not establish availability of private partner endpoints or staking-return products through other Bitkub group entities. [Developer Center](https://api.bitkub.com/docs)
