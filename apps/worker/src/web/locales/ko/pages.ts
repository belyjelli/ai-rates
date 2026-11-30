/**
 * Korean for web/pages.ts (every page but the /status body, which stays English) and
 * web/venues.ts. Glossary and style: ./index.ts.
 *
 * Terms: live market 활성 종목, price gap 가격 차이, good for (resting size a gap can take) 가용 규모,
 * top of book 최우선 호가, resting size 잔량, bid / ask 매수 호가 / 매도 호가, charging day 부과일,
 * distressed listing 부실 상장, cumulative funding 누적 펀딩비, drawdown 낙폭, window 기간.
 */

import type { Catalog } from "../../i18n";

export const pages: Catalog = {
  "Live market data": "실시간 시장 데이터",
  "Compare live funding rates": "실시간 펀딩비율 비교",
  "No funding rates match these filters.": "이 필터에 맞는 펀딩비율이 없습니다.",
  // shared helpers
  flat: "보합",
  crypto: "암호화폐",
  equity: "주식",
  commodity: "원자재",
  fx: "외환",
  index: "지수",
  "{days} charging days in the last 30": "최근 30일 중 펀딩비 부과일 {days}일",
  Asset: "자산",
  "7d settled": "7일 정산",
  Stability: "안정성",
  "Long on {venue}": "{venue}에서 롱",
  "Short on {venue}": "{venue}에서 숏",
  day: "1일",
  "{n} days": "{n}일",
  Any: "전체",

  // home: verified ranking and hero
  "No replay yet: the nightly run needs a week of settled funding on both legs of a pair.":
    "아직 리플레이가 없습니다. 야간 실행에는 페어의 두 레그 모두 1주일치 정산된 펀딩비가 필요합니다.",
  "Replayed, not forecast: {asset} long {long} / short {short} settled {net} on {size} a leg over 7 days. {apr} annualized, {win}% of days positive.":
    "예측이 아닌 리플레이: {asset} 롱 {long} / 숏 {short}, 레그당 {size}로 7일간 {net} 정산. 연환산 {apr}, 수익이 난 날 {win}%.",
  "Open interest on the thinner of the two legs. A big figure earned on a shallow market is not a trade you can size into":
    "두 레그 중 얇은 쪽의 미결제약정. 얕은 시장에서 나온 큰 숫자는 규모를 키울 수 있는 거래가 아닙니다",
  "The more extreme leg's funding, absolute. Rates past a few hundred percent usually mean a delisting or a distressed listing rather than carry":
    "더 극단적인 레그의 펀딩비(절댓값). 수백 퍼센트를 넘는 요율은 대개 캐리가 아니라 상장 폐지나 부실 상장을 뜻합니다",
  "Funding both legs actually settled over the last 7 days, per $10,000 of notional on each leg":
    "최근 7일간 두 레그에서 실제로 정산된 펀딩비, 레그당 명목 $10,000 기준",
  Annualized: "연환산",
  "Long leg": "롱 레그",
  "Short leg": "숏 레그",
  "Days the pair was net positive, as a share of days that settled at all":
    "정산이 있었던 날 중 페어가 순수익을 낸 날의 비율",
  "Win rate": "승률",
  "Thinner leg OI": "얇은 레그 미결제약정",
  "Worst leg APR": "최악 레그 연환산",
  "How often the weaker leg held its funding direction over 30 days":
    "30일 동안 약한 레그가 펀딩비 방향을 유지한 빈도",
  "Widest funding spread right now": "현재 가장 큰 펀딩비 스프레드",
  "No venue has reported in the last five minutes, so there's nothing to pair. Check again in a minute.":
    "최근 5분 동안 데이터를 보낸 거래소가 없어 페어를 만들 수 없습니다. 1분 뒤 다시 확인하세요.",
  "Widest spreads": "가장 큰 스프레드",
  "Open the screener": "스크리너 열기",
  "No pairs yet: an asset needs live markets on at least two venues.":
    "아직 페어가 없습니다. 자산이 최소 두 거래소에 활성 종목을 가져야 합니다.",
  "What actually paid, last 7 days": "최근 7일 실제 수익",
  "replayed {date}": "{date} 리플레이",
  "Not a forecast: both legs replayed at their own settlement times from stored funding, on $10,000 per leg. Ranked by what settled, with nothing filtered out — so check the thinner leg's depth and the worse leg's rate before reading a big number as a trade.":
    "예측이 아닙니다. 저장된 펀딩비로 두 레그를 각자의 정산 시각에 리플레이했으며, 레그당 $10,000 기준입니다. 정산된 금액순이며 아무것도 걸러내지 않았습니다. 그러니 큰 숫자를 거래로 받아들이기 전에 얇은 레그의 깊이와 나쁜 레그의 요율을 확인하세요.",
  "{asset} carry, long {long} / short {short}: {funding} of funding settled on {size} a leg over the last {span}. {net} after retail fees. Price risk hedged, not guessed.":
    "{asset} 캐리, 롱 {long} / 숏 {short}: 최근 {span} 동안 레그당 {size}로 펀딩비 {funding} 정산. 일반 수수료 차감 후 {net}. 가격 위험은 추측이 아니라 헤지했습니다.",
  "Best verified carry, last {span}": "최근 {span} 검증된 최고 캐리",
  "funding settled on {size} per leg": "레그당 {size} 기준 정산된 펀딩비",
  "after retail fees {value}": "일반 수수료 차감 후 {value}",
  "annualized {value} before fees": "수수료 전 연환산 {value}",
  "win rate {value} of days": "일별 승률 {value}",
  "thinner leg {value} open interest": "얇은 레그 미결제약정 {value}",
  "stability {value}": "안정성 {value}",
  "Open this backtest": "이 백테스트 열기",
  "Settled, not forecast: both legs replayed at their own settlement times. This is the best pair in the newest nightly run with at least {oi} of open interest on its thinner leg, neither leg past {apr}% a year, stability of {stability} or better and no missed settlements. Retail fees are {bps} bps on each of {fills} fills, opening and closing both legs. Last week's funding is not a promise about next week's.":
    "예측이 아닌 정산 결과: 두 레그를 각자의 정산 시각에 리플레이했습니다. 최신 야간 실행에서 얇은 레그의 미결제약정이 {oi} 이상이고, 두 레그 모두 연 {apr}% 이하이며, 안정성 {stability} 이상이고 누락된 정산이 없는 페어 중 최고입니다. 일반 수수료는 두 레그의 진입과 청산을 합친 {fills}번 체결에 각각 {bps} bps입니다. 지난주 펀딩비가 다음 주를 보장하지 않습니다.",
  "Widest funding spread across perp exchanges right now: {asset} at {spread} a year. Long {long} at {longApr}, short {short} at {shortApr}.":
    "현재 무기한 선물 거래소 간 가장 큰 펀딩비 스프레드: {asset}, 연 {spread}. 롱 {long}({longApr}), 숏 {short}({shortApr}).",
  "funding spread, per year": "펀딩비 스프레드, 연간",
  "{symbol} at {apr}": "{symbol}, {apr}",
  "Holding equal size on both legs cancels the price exposure; the gap between the two funding rates is what the pair collects over a year, before trading fees and before either rate moves.":
    "두 레그를 같은 규모로 보유하면 가격 노출이 상쇄됩니다. 두 펀딩비의 차이가 페어가 1년 동안 받는 수익이며, 거래 수수료와 요율 변동은 반영하기 전입니다.",

  // screener
  "Funding spread screener": "펀딩비 스프레드 스크리너",
  "For each asset, the cheapest market to hold long and the richest to hold short, on different exchanges. Each leg must pass the filters.":
    "자산마다 서로 다른 거래소에서 롱 보유 비용이 가장 낮은 종목과 숏 보유 수익이 가장 높은 종목을 찾습니다. 각 레그는 필터를 통과해야 합니다.",
  "No pairs match these filters. Lower the minimum open interest or include more exchange types.":
    "이 필터에 맞는 페어가 없습니다. 최소 미결제약정을 낮추거나 거래소 유형을 더 포함하세요.",
  "Min open interest, each leg": "레그별 최소 미결제약정",
  "Min 24h volume, each leg": "레그별 최소 24시간 거래량",
  "A USDT leg against a USDC leg carries the basis between the two stablecoins and needs collateral in both. Ticked, each asset is paired only within one quote currency":
    "USDT 레그와 USDC 레그를 짝지으면 두 스테이블코인 사이의 베이시스를 떠안고 양쪽 모두에 담보가 필요합니다. 체크하면 자산마다 같은 견적 통화 안에서만 페어를 만듭니다",
  "Same quote currency on both legs": "두 레그 같은 견적 통화",
  "Delisting and distressed listings can pay beyond ±2000% APR and crowd out tradeable spreads":
    "상장 폐지 및 부실 상장 종목은 연환산 ±2000%를 넘을 수 있어 거래 가능한 스프레드를 밀어냅니다",
  "Include beyond ±1000% APR": "연환산 ±1000% 초과 포함",
  Rows: "행 수",
  Spread: "스프레드",
  Venues: "거래소",
  "Neither leg has settled funding to score yet":
    "두 레그 모두 아직 점수를 매길 정산 펀딩비가 없습니다",
  "The long leg has no settled funding to score yet":
    "롱 레그에 아직 점수를 매길 정산 펀딩비가 없습니다",
  "The short leg has no settled funding to score yet":
    "숏 레그에 아직 점수를 매길 정산 펀딩비가 없습니다",
  "Weaker leg held its direction on {days} of its charging days in the last 30":
    "최근 30일 중 약한 레그가 부과일 {days}일에 방향을 유지했습니다",
  "This exchange does not say what the leg settles in, so it cannot be shown to match the other leg":
    "이 거래소는 레그의 정산 통화를 밝히지 않아 다른 레그와 일치하는지 보여줄 수 없습니다",
  "Settles in {quote} while the other leg settles in {other}: the pair carries the basis between them":
    "{quote}(으)로 정산되고 다른 레그는 {other}(으)로 정산됩니다. 이 페어는 둘 사이의 베이시스를 떠안습니다",
  "an undeclared currency": "밝히지 않은 통화",
  "quote ?": "견적 ?",
  OI: "미결제약정",
  "{asset} pays {spread} a year to hold both sides: long {long} at {longApr}, short {short} at {shortApr}. Same coin, two exchanges, price exposure cancelled.":
    "{asset} 양쪽을 보유하면 연 {spread}: 롱 {long}({longApr}), 숏 {short}({shortApr}). 같은 코인, 두 거래소, 가격 노출 상쇄.",
  "Signed log scale, so ordinary rates keep room next to extreme ones":
    "부호 있는 로그 척도라 극단적인 요율 옆에서도 보통 요율이 보입니다",
  "Long − short, log scale": "롱 − 숏, 로그 척도",
  "Exchanges with a live market for this asset": "이 자산의 활성 종목이 있는 거래소",
  "How often the weaker leg held its funding direction over 30 days. 0.50 is a coin flip; 0.88 is the most a full month can score":
    "30일 동안 약한 레그가 펀딩비 방향을 유지한 빈도. 0.50은 동전 던지기 수준이고, 0.88이 한 달 전체로 받을 수 있는 최고점입니다",

  // exchanges and one exchange
  Exchanges: "거래소",
  "No exchange has reported in the last five minutes.":
    "최근 5분 동안 데이터를 보낸 거래소가 없습니다.",
  Exchange: "거래소",
  Type: "유형",
  "Open interest": "미결제약정",
  "24h volume": "24시간 거래량",
  Updated: "업데이트",
  "{venue}: {count} live perp markets, {oi} open interest. Richest funding {richest} at {richestApr} a year; cheapest {cheapest} at {cheapestApr}.":
    "{venue}: 활성 무기한 선물 종목 {count}개, 미결제약정 {oi}. 펀딩비 최고 {richest}(연 {richestApr}), 최저 {cheapest}(연 {cheapestApr}).",
  "{venue} funding rates": "{venue} 펀딩비",
  "Live funding rates, open interest and volume for every {venue} perpetual market.":
    "{venue} 모든 무기한 선물 종목의 실시간 펀딩비, 미결제약정, 거래량.",
  "No live markets from {venue}: it isn't collected yet, or its last update is more than five minutes old.":
    "{venue}의 활성 종목이 없습니다. 아직 수집하지 않았거나 마지막 업데이트가 5분 이상 지났습니다.",
  "{count} live markets": "활성 종목 {count}개",
  "{value} open interest": "미결제약정 {value}",
  "updated {value}": "{value} 업데이트",
  Market: "종목",
  "Funding APR": "펀딩비 연환산",
  "Rate, log scale": "요율, 로그 척도",
  Interval: "정산 주기",
  "Next funding": "다음 정산",
  "Mark price": "마크 가격",
  "Centralized exchange": "중앙화 거래소",
  "Onchain perp exchange": "온체인 무기한 선물 거래소",
  "Hyperliquid HIP-3 dex": "Hyperliquid HIP-3 DEX",

  // rates
  now: "현재",
  asset: "자산",
  "open interest": "미결제약정",
  spread: "스프레드",
  "{asset} funding runs from {low} on {lowVenue} to {high} on {highVenue}: {gap} a year apart across {count} exchanges.":
    "{asset} 펀딩비는 {lowVenue}의 {low}부터 {highVenue}의 {high}까지, 거래소 {count}곳 사이에서 연 {gap} 차이가 납니다.",
  previous: "이전",
  "assets {from}–{to}": "자산 {from}–{to}",
  next: "다음",
  "No asset has live markets on two or more venues right now.":
    "지금 두 곳 이상의 거래소에 활성 종목이 있는 자산이 없습니다.",
  Rates: "요율",
  "Every exchange's funding for the deepest assets at once. Positive means longs pay, so a short collects; an empty cell means that exchange has no market for the asset, not that funding is flat.":
    "가장 깊은 자산들의 거래소별 펀딩비를 한눈에 봅니다. 양수는 롱이 지불하고 숏이 받는다는 뜻입니다. 빈 칸은 펀딩비가 0이라는 뜻이 아니라 그 거래소에 해당 자산 종목이 없다는 뜻입니다.",

  // price gaps
  "{asset}: buy on {buyVenue} at {buyPrice}, sell on {sellVenue} at {sellPrice}. A {gap} bps gap at the top of the book.":
    "{asset}: {buyVenue}에서 {buyPrice}에 매수, {sellVenue}에서 {sellPrice}에 매도. 최우선 호가 기준 {gap} bps 차이.",
  "Quotes seen {quoted}; the older leg's funding row fetched {fetched}":
    "호가 확인 {quoted}, 오래된 레그의 펀딩비 데이터 수집 {fetched}",
  "No asset quotes a gap this wide right now. The median comparable asset sits near 1.6 bps, so try a lower floor.":
    "지금 이만큼 큰 차이를 보이는 자산이 없습니다. 비교 가능한 자산의 중앙값이 약 1.6 bps이니 하한을 낮춰 보세요.",
  "Highest bid against lowest ask, across two different exchanges":
    "서로 다른 두 거래소의 최고 매수 호가 대 최저 매도 호가",
  "Gap, bps": "차이(bps)",
  "The sell price less the buy price, in the asset's own price units":
    "매도 가격에서 매수 가격을 뺀 값, 자산 자체의 가격 단위",
  Basis: "베이시스",
  "The smaller of the two resting sizes: what the gap is actually good for":
    "양쪽 잔량 중 작은 쪽: 이 차이로 실제 거래할 수 있는 규모",
  "Good for": "가용 규모",
  "Buy price": "매수 가격",
  "Buy at": "매수 거래소",
  "Ask size": "매도 잔량",
  "Sell price": "매도 가격",
  "Sell at": "매도 거래소",
  "Bid size": "매수 잔량",
  "Exchanges quoting this asset that survived the mark-agreement check":
    "이 자산을 호가하며 마크 가격 일치 검사를 통과한 거래소",
  Quoted: "호가 시각",
  "Price gaps": "가격 차이",
  "For each asset, the cheapest exchange to buy and the dearest to sell, at the top of each book. These are <b>quotable gaps</b>, not fillable trades: nothing here reflects the book below level 1, the taker fees, or the two transfers a real position needs. The widest gaps sit on the thinnest books — when this was measured, 395 of 721 assets showed any gap at a median of 1.6 bps, while the leaders were good for as little as $3 of resting size.":
    "자산마다 각 호가창의 최우선 호가에서 가장 싸게 살 수 있는 거래소와 가장 비싸게 팔 수 있는 거래소를 찾습니다. 이것은 체결 가능한 거래가 아니라 <b>호가상의 차이</b>입니다. 1호가 아래의 호가창, 테이커 수수료, 실제 포지션에 필요한 두 번의 이체는 반영하지 않습니다. 가장 큰 차이는 가장 얇은 호가창에 있습니다. 측정 당시 721개 자산 중 395개에 차이가 있었고 중앙값은 1.6 bps였으며, 상위 종목의 잔량은 고작 $3인 경우도 있었습니다.",
  Apply: "적용",
  "This venue's mark disagrees with the rest, so it is excluded from the gap":
    "이 거래소의 마크 가격이 다른 곳과 맞지 않아 차이 계산에서 제외했습니다",
  "Marked {ratio}× above this asset's deepest market, so it is a different instrument, not a price gap":
    "마크 가격이 이 자산의 가장 깊은 종목보다 {ratio}× 높아 가격 차이가 아니라 다른 상품입니다",
  "Marked {ratio}× below this asset's deepest market, so it is a different instrument, not a price gap":
    "마크 가격이 이 자산의 가장 깊은 종목보다 {ratio}× 낮아 가격 차이가 아니라 다른 상품입니다",
  best: "최우선",
  "This venue's own bid-ask spread, which a taker crosses on entry and again on exit":
    "이 거래소 자체의 매수·매도 스프레드로, 테이커는 진입할 때와 청산할 때 한 번씩 넘습니다",
  "This venue's funding row has not been refreshed within the freshness window, so its mark is withheld rather than shown stale — the quote beside it is live":
    "이 거래소의 펀딩비 데이터가 유효 시간 안에 갱신되지 않아, 오래된 마크 가격을 보여주는 대신 숨겼습니다. 옆의 호가는 실시간입니다",
  "Quote seen {quoted}; funding row fetched {fetched}":
    "호가 확인 {quoted}, 펀딩비 데이터 수집 {fetched}",
  "Every pair": "모든 페어",
  "One row per direction: buy at the first exchange, sell at the second. The widest gap is often not the one to take — a narrower pair can rest far more size behind it, and most directions lose outright.":
    "방향마다 한 행입니다. 첫 번째 거래소에서 매수, 두 번째 거래소에서 매도합니다. 가장 큰 차이가 꼭 잡을 만한 것은 아닙니다. 더 좁은 페어 뒤에 훨씬 많은 잔량이 있을 수 있고, 대부분의 방향은 그냥 손실입니다.",
  "The smaller of the buying side's ask size and the selling side's bid size — what this direction is good for":
    "매수 쪽 매도 잔량과 매도 쪽 매수 잔량 중 작은 쪽: 이 방향으로 거래할 수 있는 규모",
  "No two exchanges quote {asset} in a way that can be compared right now.":
    "지금 {asset}을(를) 비교 가능하게 호가하는 거래소가 두 곳이 되지 않습니다.",
  "Buying on {buy} and selling on {sell} quotes {gap}, though one side's resting size is unknown.":
    "{buy}에서 매수하고 {sell}에서 매도하면 호가 차이는 {gap}이지만, 한쪽의 잔량을 알 수 없습니다.",
  "Buying on {buy} and selling on {sell} quotes {gap}, good for about {size}.":
    "{buy}에서 매수하고 {sell}에서 매도하면 호가 차이는 {gap}, 가용 규모는 약 {size}입니다.",
  "That is a quote at the size shown, not a fillable trade: it is before fees, before the book below level 1, and before the transfer between two exchanges.":
    "표시된 규모의 호가일 뿐 체결 가능한 거래가 아닙니다. 수수료, 1호가 아래의 호가창, 두 거래소 간 이체를 반영하기 전입니다.",
  Status: "상태",
  "{count} venue is shown dimmed and left out of the gap: {venues}. Their marks disagree by more than 10% with this asset's deepest market by open interest, which means a differently-sized or differently-named instrument rather than a price difference — the check that stops a 1375× mismatch being published as a 13,660,780 bps opportunity. {status} names the reason for each one.":
    "거래소 {count}곳은 흐리게 표시하고 차이 계산에서 뺐습니다: {venues}. 마크 가격이 미결제약정 기준 이 자산의 가장 깊은 종목과 10% 넘게 달라, 가격 차이가 아니라 계약 단위나 이름이 다른 상품이라는 뜻입니다. 이 검사가 1375× 불일치를 13,660,780 bps 기회로 게시하는 일을 막습니다. 각각의 이유는 {status} 페이지에 있습니다.",
  "{count} venues are shown dimmed and left out of the gap: {venues}. Their marks disagree by more than 10% with this asset's deepest market by open interest, which means a differently-sized or differently-named instrument rather than a price difference — the check that stops a 1375× mismatch being published as a 13,660,780 bps opportunity. {status} names the reason for each one.":
    "거래소 {count}곳은 흐리게 표시하고 차이 계산에서 뺐습니다: {venues}. 마크 가격이 미결제약정 기준 이 자산의 가장 깊은 종목과 10% 넘게 달라, 가격 차이가 아니라 계약 단위나 이름이 다른 상품이라는 뜻입니다. 이 검사가 1375× 불일치를 13,660,780 bps 기회로 게시하는 일을 막습니다. 각각의 이유는 {status} 페이지에 있습니다.",
  "{asset} price gaps by exchange": "{asset} 거래소별 가격 차이",
  "{asset} best bid and ask on every exchange that quotes it, with the size resting at each.":
    "{asset}을(를) 호가하는 모든 거래소의 최우선 매수·매도 호가와 각 잔량.",
  "Every exchange": "모든 거래소",
  "Best bid": "최우선 매수",
  "Best ask": "최우선 매도",
  "The venue's own bid-ask spread in basis points": "거래소 자체의 매수·매도 스프레드(bps)",
  "Own spread": "자체 스프레드",
  Mark: "마크 가격",
  "Sizes are the money resting at the very top of each book, converted to USD because the three venues that publish depth count it differently — Gate in contracts, OKX in contracts against <code>ctVal</code>, Bybit in base coin. Reading those raw, side by side, is a 10,000× error.":
    "규모는 각 호가창 최우선 호가에 걸린 금액을 USD로 환산한 것입니다. 깊이를 공개하는 세 거래소의 단위가 다르기 때문입니다. Gate는 계약 수, OKX는 <code>ctVal</code>을 곱한 계약 수, Bybit는 기초 코인 단위입니다. 원래 숫자를 나란히 읽으면 10,000× 오차가 납니다.",

  // one asset
  "Best pair: long on {long} at {longApr}, short on {short} at {shortApr}, a {spread} spread per year.":
    "최고 페어: {long}에서 롱({longApr}), {short}에서 숏({shortApr}), 연 {spread} 스프레드.",
  "Only markets with at least {minOi} open interest are paired.":
    "미결제약정이 {minOi} 이상인 종목만 페어로 묶습니다.",
  "Funding only, before trading fees: none were entered.":
    "펀딩비만 반영, 거래 수수료 전: 수수료를 입력하지 않았습니다.",
  "Only one exchange lists it right now, so there's no cross-exchange pair.":
    "지금은 한 거래소에만 상장되어 있어 거래소 간 페어가 없습니다.",
  "No two exchanges have at least {minOi} open interest in it, so there's no pair to show.":
    "미결제약정이 {minOi} 이상인 거래소가 두 곳이 되지 않아 보여줄 페어가 없습니다.",
  "{asset} funding rates by exchange": "{asset} 거래소별 펀딩비",
  "{asset} perpetual funding rates across {count} exchanges, with the widest long/short spread.":
    "거래소 {count}곳의 {asset} 무기한 선물 펀딩비와 가장 큰 롱/숏 스프레드.",
  "Funding by exchange": "거래소별 펀딩비",
  "{markets} live markets on {venues} exchanges.": "거래소 {venues}곳, 활성 종목 {markets}개.",
  "{asset} funding across {count} exchanges: long {long} at {longApr}, short {short} at {shortApr}. A {spread} spread a year on one coin.":
    "거래소 {count}곳의 {asset} 펀딩비: 롱 {long}({longApr}), 숏 {short}({shortApr}). 한 코인으로 연 {spread} 스프레드.",
  "Backtest this pair": "이 페어 백테스트",
  "long {long} · short {short} · {spread} a year, replayed on settled funding":
    "롱 {long} · 숏 {short} · 연 {spread}, 정산된 펀딩비로 리플레이",
  "24h settled": "24시간 정산",
  "How often this market held its funding direction over 30 days. 0.50 is a coin flip; 0.88 is the most a full month can score":
    "30일 동안 이 종목이 펀딩비 방향을 유지한 빈도. 0.50은 동전 던지기 수준이고, 0.88이 한 달 전체로 받을 수 있는 최고점입니다",
  "Last 7 charging days against the days before them, in APR points. Up means funding is widening in the direction it already had":
    "최근 부과일 7일과 그 이전 날들의 비교, 연환산 %p 단위. 상승은 펀딩비가 기존 방향으로 커지고 있다는 뜻입니다",
  "30d trend": "30일 추세",

  // pair backtest
  "capital {amount} — {venue} will not open a position above {max} on {symbol}":
    "자본 {amount} — {venue}에서는 {symbol} 포지션을 {max} 넘게 열 수 없습니다",
  "capital {amount} across both legs at {leverage}":
    "두 레그 합계 자본 {amount}, 레버리지 {leverage}",
  "capital {amount} across both legs, unleveraged": "두 레그 합계 자본 {amount}, 레버리지 없음",
  "capital at least {amount} across both legs — {leverage} is the small-size maximum":
    "두 레그 합계 자본 최소 {amount} — {leverage}는 소규모 포지션의 최대 레버리지입니다",
  "capital {amount} across both legs at {leverage} (small size)":
    "두 레그 합계 자본 {amount}, 레버리지 {leverage}(소규모)",
  "Cumulative funding reaches {amount} after {days} days": "{days}일 후 누적 펀딩비 {amount} 도달",
  "Cumulative funding on {size} per leg · {from} to {to}":
    "레그당 {size} 기준 누적 펀딩비 · {from} ~ {to}",
  "Taker fee in basis points, per fill. Both legs must be filled in before costs are charged.":
    "체결당 테이커 수수료(bps). 두 레그를 모두 입력해야 비용이 반영됩니다.",
  "blank = ignore": "비우면 무시",
  Window: "기간",
  "Long on": "롱 거래소",
  "Short on": "숏 거래소",
  "Size per leg": "레그당 규모",
  "Long taker fee": "롱 테이커 수수료",
  "Short taker fee": "숏 테이커 수수료",
  "Run backtest": "백테스트 실행",
  "swap legs": "레그 바꾸기",
  "What entering and exiting would cost at each exchange's top of book":
    "각 거래소 최우선 호가에서 진입하고 청산할 때의 비용",
  "price gap": "가격 차이",
  "{asset} funding carry, long {long} / short {short}: {net} on {size} per leg over the last {span}, before fees. Replayed from settled funding:":
    "{asset} 펀딩비 캐리, 롱 {long} / 숏 {short}: 최근 {span} 동안 레그당 {size}로 {net}, 수수료 전. 정산된 펀딩비로 리플레이:",
  "{asset} funding carry, long {long} / short {short}: {net} on {size} per leg over the last {span}, after fees. Replayed from settled funding:":
    "{asset} 펀딩비 캐리, 롱 {long} / 숏 {short}: 최근 {span} 동안 레그당 {size}로 {net}, 수수료 차감 후. 정산된 펀딩비로 리플레이:",
  "Share on X": "X에 공유",
  "opens a post with this result and a link back to it": "이 결과와 링크가 담긴 게시물을 엽니다",
  "after costs {net} on {fees} of fees": "수수료 {fees} 차감 후 {net}",
  "never repays the fees at this rate": "이 요율로는 수수료를 회수하지 못합니다",
  "fees repay in {days}": "수수료 회수까지 {days}",
  "under a day": "1일 미만",
  Jan: "1월",
  Feb: "2월",
  Mar: "3월",
  Apr: "4월",
  May: "5월",
  Jun: "6월",
  Jul: "7월",
  Aug: "8월",
  Sep: "9월",
  Oct: "10월",
  Nov: "11월",
  Dec: "12월",
  "{month} {day}": "{month} {day}일",
  "best day {amount} {date}": "일간 최고 {amount} ({date})",
  "worst day {amount} {date}": "일간 최저 {amount} ({date})",
  "The largest fall in cumulative funding from a previous high, before costs":
    "누적 펀딩비가 직전 고점에서 가장 크게 떨어진 폭, 비용 전",
  "max drawdown {amount}": "최대 낙폭 {amount}",
  "{days}d avg {apr}": "{days}일 평균 {apr}",
  "now {apr}, {average}, every {interval}": "현재 {apr}, {average}, {interval}마다",
  "now {apr}, every {interval}": "현재 {apr}, {interval}마다",
  "net funding over the last {span} · {apr} annualized": "최근 {span} 순 펀딩비 · 연환산 {apr}",
  "Long {venue}": "롱 {venue}",
  "{n} settlements": "정산 {n}회",
  "Short {venue}": "숏 {venue}",
  "win rate {value} of {days} days": "{days}일 중 승률 {value}",
  "average {value} a day": "하루 평균 {value}",
  "Missed settlements: {long} on {longVenue}, {short} on {shortVenue}. A gap is reported rather than counted as zero, so this total covers only the settlements actually recorded.":
    "누락된 정산: {longVenue} {long}회, {shortVenue} {short}회. 빈 곳은 0으로 치지 않고 그대로 알리므로, 이 합계는 실제로 기록된 정산만 포함합니다.",
  "Only {have} of the {asked} days asked for have stored settlements. The annualized figure still divides by the whole window, so it reads low. The daily rollup keeps 70 days, and history is still filling on some venues.":
    "요청한 {asked}일 중 저장된 정산이 있는 날은 {have}일뿐입니다. 연환산 수치는 여전히 전체 기간으로 나누므로 낮게 나옵니다. 일별 집계는 70일간 보관하며, 일부 거래소는 아직 기록을 채우는 중입니다.",
  "Funding only, on a position kept at {size} per leg. Trading fees are excluded because none were given: taker fees depend on your own volume tier and discounts, so fill in both legs' fees above to see this net of costs. Price moves between settlements aren't modelled either, because venue funding history gives a rate and a time, and almost never a mark price.":
    "레그당 {size}로 유지한 포지션의 펀딩비만 반영합니다. 수수료를 입력하지 않아 거래 수수료는 빠졌습니다. 테이커 수수료는 본인의 거래량 등급과 할인에 따라 다르니, 비용을 뺀 결과를 보려면 위에서 두 레그의 수수료를 입력하세요. 정산 사이의 가격 변동도 모델링하지 않습니다. 거래소의 펀딩비 기록에는 요율과 시각만 있고 마크 가격은 거의 없기 때문입니다.",
  "Net of the fees you entered, on a position kept at {size} per leg: {long} bps long and {short} bps short, charged on four fills — entry and exit on both legs. Opening and closing once is assumed; rolling the position would cost this again each time. Price moves between settlements still aren't modelled, because venue funding history gives a rate and a time, and almost never a mark price.":
    "입력한 수수료를 뺀 결과이며, 포지션은 레그당 {size}로 유지합니다: 롱 {long} bps, 숏 {short} bps를 네 번의 체결, 즉 두 레그의 진입과 청산에 부과합니다. 한 번 열고 한 번 닫는다고 가정합니다. 포지션을 롤오버하면 그때마다 이 비용이 다시 듭니다. 정산 사이의 가격 변동은 여전히 모델링하지 않습니다. 거래소의 펀딩비 기록에는 요율과 시각만 있고 마크 가격은 거의 없기 때문입니다.",
  "Only one exchange lists {asset} right now, so there's no pair to hold.":
    "지금은 한 거래소에만 {asset}이(가) 상장되어 있어 보유할 페어가 없습니다.",
  "Pick two exchanges to hold against each other.": "서로 맞세워 보유할 거래소 두 곳을 고르세요.",
  "{asset} funding carry backtest": "{asset} 펀딩비 캐리 백테스트",
  "What holding {asset} long on one exchange and short on another would have paid in funding.":
    "한 거래소에서 {asset} 롱, 다른 거래소에서 숏을 보유했다면 받았을 펀딩비.",
  backtest: "백테스트",
  "{asset} carry": "{asset} 캐리",
  "Every exchange's funding over one window, and what the two legs you pick actually settled, summed per UTC day. Windows are whole calendar days ending today, and the figures refresh hourly.":
    "한 기간 동안 모든 거래소의 펀딩비와, 선택한 두 레그가 실제로 정산한 금액을 UTC 일 단위로 합산합니다. 기간은 오늘로 끝나는 온전한 달력 날짜이며, 수치는 매시간 갱신됩니다.",

  // errors
  "Too many requests": "요청이 너무 많습니다",
  "Too many backtests from this address.": "이 주소에서 백테스트를 너무 많이 실행했습니다.",
  "That is more backtests than one address may run in a minute. Wait a moment and try again. Results already computed are served from the cache and are never limited, so a combination someone has run before still loads immediately.":
    "한 주소가 1분에 실행할 수 있는 백테스트 수를 넘었습니다. 잠시 후 다시 시도하세요. 이미 계산된 결과는 캐시에서 제공되며 제한이 없으므로, 누군가 실행한 적 있는 조합은 바로 열립니다.",
  "Back to the screener": "스크리너로 돌아가기",
  "Not found": "찾을 수 없음",
  "Page not found.": "페이지를 찾을 수 없습니다.",
  "Nothing lives at {path}.": "{path}에는 아무것도 없습니다.",
  "See today's widest spreads": "오늘 가장 큰 스프레드 보기",
  "Market data is temporarily unavailable": "시장 데이터를 일시적으로 사용할 수 없습니다",
  "We could not load market data for this page. Try again in a moment.":
    "이 페이지의 시장 데이터를 불러오지 못했습니다. 잠시 후 다시 시도하세요.",
  "Try again": "다시 시도",
  // pages.ts invertedMark: an FX leg quoted the other way round (migration 041).
  "short this contract": "이 종목 숏",
  "long this contract": "이 종목 롱",
  "sell this contract": "이 종목 매도",
  "buy this contract": "이 종목 매수",
  "{symbol} quotes this pair the other way round, so this side of the pair is the opposite side of that contract. Its price is shown inverted and its funding with the sign flipped, in the pair's terms.":
    "{symbol}은(는) 이 통화쌍을 반대 방향으로 호가하므로, 통화쌍의 이쪽은 그 종목의 반대쪽입니다. 가격은 역수로, 펀딩비는 부호를 바꿔 통화쌍 기준으로 표시합니다.",
  Now: "현재",
  "Payback, days": "회수 일수",
  Long: "롱",
  Short: "숏",
  "7d {apr}": "7일 {apr}",
  "Where to hold the long side: exchange and its funding now; contract, interval, open interest and 7-day funding below":
    "롱을 보유할 곳: 거래소와 현재 펀딩비. 아래에 종목, 정산 주기, 미결제약정, 7일 펀딩비",
  "Where to hold the short side: exchange and its funding now; contract, interval, open interest and 7-day funding below":
    "숏을 보유할 곳: 거래소와 현재 펀딩비. 아래에 종목, 정산 주기, 미결제약정, 7일 펀딩비",
  "Days of the {days}-day spread it takes to repay {bps} bps of fees: a taker fill in and out of both legs, at public retail rates":
    "{days}일 차이로 {bps} bps 수수료를 회수하는 데 걸리는 일수: 두 레그 모두 테이커로 진입과 청산 한 번씩, 공개된 일반 수수료 기준",
  "No {days} days of settlements yet, so this is from the spread now: days to repay {bps} bps of fees, a taker fill in and out of both legs, at public retail rates":
    "아직 {days}일치 정산이 없어 현재 차이로 계산: {bps} bps 수수료를 회수하는 데 걸리는 일수, 두 레그 모두 테이커로 진입과 청산 한 번씩, 공개된 일반 수수료 기준",
  "per {unit}": "{unit}당",
  "Days of funding it takes to repay the fees of opening and closing both legs, at public retail taker rates. From the {days}-day spread; dimmed where there is only the spread now":
    "공개된 일반 테이커 수수료 기준으로, 두 레그의 진입과 청산 수수료를 펀딩비로 회수하는 데 걸리는 일수. {days}일 차이로 계산하며 현재 차이만 있으면 흐리게 표시",
  "The funding spread now: short leg's rate minus long leg's":
    "현재 펀딩비 차이: 숏 레그 비율에서 롱 레그 비율을 뺀 값",
  "The same two markets' spread, averaged over the settlements of the last {days} days":
    "같은 두 종목의 차이를 최근 {days}일 정산으로 평균한 값",
  "dollars, or 250k, 1.5m": "달러, 또는 250k, 1.5m",
  "Delete preset": "프리셋 삭제",
  "No presets yet.": "아직 프리셋이 없습니다.",
  Presets: "프리셋",
  "Preset name": "프리셋 이름",
  "Preset name…": "프리셋 이름…",
  Save: "저장",
  "Clear all": "모두 해제",
  "Select all": "모두 선택",
  "{n} selected": "{n} 선택됨",
  Filters: "필터",
  "Asset class": "자산군",
  TradFi: "전통 금융",
  "Spread now (APR %)": "현재 차이 (연환산 %)",
  "Both legs settle at this interval": "두 레그 모두 이 주기로 정산",
  "Funding interval": "펀딩 주기",
  "No USDT leg against a USDC one": "USDT 레그와 USDC 레그를 짝짓지 않음",
  "Distressed and delisting markets": "부실·상장폐지 예정 종목",
  "Reset all": "모두 초기화",
  Steadiness: "안정도",
  "Funding steadiness": "펀딩 안정도",
  "How often a leg's funding kept its direction over the last 30 days: the dot beside each exchange in the Long and Short columns. The Stability column is the weaker leg's score.":
    "지난 30일 동안 레그의 펀딩비가 방향을 유지한 빈도: 롱·숏 열의 각 거래소 앞에 있는 점. 안정성 열은 더 약한 레그의 점수입니다.",
  "Holds its direction almost every day. Income you can plan on.":
    "거의 매일 방향을 유지. 계획할 수 있는 수익.",
  "Flips now and then. Usable for a carry, but size for the days it pays the other way.":
    "가끔 뒤집힘. 캐리에는 쓸 수 있지만 반대로 지급하는 날을 감안해 규모를 정하세요.",
  "Flips often. Today's rate says little about next week's, and a backtest of it says less.":
    "자주 뒤집힘. 오늘의 비율은 다음 주에 대해 거의 말해주지 않고, 그 백테스트는 더더욱 그렇습니다.",
  "Scored by direction, not by the coefficient of variation: that explodes whenever the average rate sits near zero. 0.50 is a coin flip; 0.88 is the most a full month can score.":
    "변동계수가 아니라 방향으로 점수를 매깁니다: 평균 비율이 0 근처면 변동계수가 폭주하기 때문입니다. 0.50은 동전 던지기, 0.88은 한 달이 받을 수 있는 최고 점수입니다.",
  "Search asset": "자산 검색",
  "Search asset…": "자산 검색…",
  Period: "기간",
  "Rate unit": "비율 단위",
  Day: "일",
  "No settled funding to score yet": "점수를 매길 정산된 펀딩이 아직 없습니다",
  "Funding held its direction on {days} of its charging days in the last 30: {band}":
    "지난 30일 중 {days} 부과일에 방향을 유지: {band}",
  erratic: "불안정",
  mixed: "보통",
  steady: "안정",
  Chart: "차트",
  "Running the backtest…": "백테스트 실행 중…",
  "pick one": "선택하세요",
  "A price-convergence pair across two exchanges.": "두 거래소 간 가격 수렴 페어.",
  "All quotes": "전체 호가",
  Average: "평균",
  "Best bid / ask": "최우선 매수 / 매도",
  "Bid-ask, both books": "호가 스프레드, 양쪽 호가창",
  "Breakeven move {pct}": "손익분기 변동 {pct}",
  "Dollars resting at the best bid and the best ask": "최우선 매수·매도 호가에 걸린 달러 금액",
  "Each hour's average mark on the two exchanges. Where a venue publishes no mark, its index stands in.":
    "두 거래소의 시간별 평균 마크 가격. 마크 가격을 공개하지 않는 거래소는 지수 가격으로 대신합니다.",
  "Entry at the top of the book": "호가창 최우선 가격 진입",
  "Every time in the window the spread rose to at least today's width, the hours until it next fell to the window's median. Hourly averages, so nothing shorter than an hour is seen, and the past is not a promise.":
    "기간 내 스프레드가 오늘 폭 이상으로 벌어질 때마다 다시 기간 중앙값까지 내려오기까지 걸린 시간. 시간 평균이라 1시간보다 짧은 움직임은 보이지 않으며, 과거가 미래를 보장하지 않습니다.",
  "Exit target: the window's median spread, {median}. Full convergence to zero is rare, and waiting for it usually makes no sense.":
    "청산 목표: 기간 중앙값 스프레드 {median}. 0까지 완전히 수렴하는 경우는 드물어 기다릴 의미가 거의 없습니다.",
  "Fees, four taker fills": "수수료, 테이커 체결 4회",
  "From {n} comparable episodes in the last {window}; {open} had not closed by the end.":
    "최근 {window} 동안 비교 가능한 {n}번의 사례 기준; {open}번은 기간 끝까지 닫히지 않았습니다.",
  "Funding, est. {hold} hold": "펀딩, 예상 보유 {hold}",
  Gross: "총이익",
  "Hold time, from history": "보유 시간 (과거 기준)",
  "Hover the chart to read every line at one hour.":
    "차트에 마우스를 올리면 한 시간의 모든 선 값을 볼 수 있습니다.",
  "If the spread closes from where it is now to each target. Fees are four taker fills, in and out of both legs. The books are each exchange's own bid-ask, crossed half on the way in and half on the way out, at the top of the book only. Funding is the short leg's rate less the long leg's over the hold, which can pay or cost.":
    "스프레드가 현재에서 각 목표까지 좁혀질 경우. 수수료는 두 레그의 진입과 청산, 테이커 체결 4회입니다. 호가창 비용은 각 거래소의 매수-매도 스프레드를 진입과 청산에 절반씩, 최우선 호가 기준으로만 계산합니다. 펀딩은 보유 기간 동안 숏 레그 비율에서 롱 레그 비율을 뺀 값으로, 수익일 수도 비용일 수도 있습니다.",
  "If the spread closes to": "스프레드가 좁혀지는 수준",
  "Long leg · {venue}": "롱 레그 · {venue}",
  "Long the exchange where the asset is cheaper, short the one where it is dearer, and close when the two prices meet. Price moves cancel between the legs; what is left is the gap closing, less fees, the books and funding. Marks are the exchanges' own fair prices, not fills, and the history is hourly averages.":
    "자산이 싼 거래소에서 롱, 비싼 거래소에서 숏을 잡고 두 가격이 만나면 청산합니다. 가격 변동은 레그끼리 상쇄되고, 남는 것은 차이가 좁혀지는 부분에서 수수료, 호가창, 펀딩을 뺀 것입니다. 마크 가격은 각 거래소의 공정 가격이지 체결가가 아니며, 과거 데이터는 시간 평균입니다.",
  "Mark prices, hourly": "마크 가격, 시간별",
  Median: "중앙값",
  "Not verified for this exchange: the site's retail assumption of {bps} bps":
    "이 거래소는 확인되지 않음: 사이트의 일반 가정 {bps} bps",
  "Off the market median": "시장 중앙값 대비",
  "One leg was listed recently or reported unevenly. The spread now is more trustworthy than the window's statistics.":
    "한 레그가 최근 상장되었거나 보고가 고르지 않았습니다. 현재 스프레드가 기간 통계보다 더 믿을 만합니다.",
  "Over the window's hours in which both legs reported a price, from each hour's average mark.":
    "기간 중 두 레그 모두 가격을 보고한 시간에 대해, 시간별 평균 마크 가격으로 계산합니다.",
  "Own bid-ask": "자체 호가 스프레드",
  "Price history is unavailable right now. The live figures below are unaffected.":
    "가격 기록을 지금 불러올 수 없습니다. 아래 실시간 수치는 영향이 없습니다.",
  "Price spread, hourly": "가격 스프레드, 시간별",
  "Profit calculator": "수익 계산기",
  Range: "범위",
  "Seen {age}": "{age} 확인",
  "Short leg · {venue}": "숏 레그 · {venue}",
  "Sparse history ({share}% of expected samples): statistics may be unreliable.":
    "기록이 드묾 (예상 표본의 {share}%): 통계를 신뢰하기 어려울 수 있습니다.",
  "Spread now (mark)": "현재 스프레드 (마크)",
  "Spread statistics": "스프레드 통계",
  "Std dev": "표준편차",
  "Swap legs": "레그 바꾸기",
  "Taker fee": "테이커 수수료",
  "The exchange's published standard taker fee": "거래소가 공개한 표준 테이커 수수료",
  "The price gap between {long} and {short} for {asset}: now, after costs, and over its history.":
    "{asset}의 {long}와 {short} 간 가격 차이: 현재, 비용 차감 후, 그리고 과거 추이.",
  "The short leg is not the dearer one right now, so there is no gap to close in this direction.":
    "지금은 숏 레그가 더 비싼 쪽이 아니므로 이 방향으로 좁혀질 차이가 없습니다.",
  "The short leg's hourly mark less the long leg's, as a share of the long leg's. The dashed lines are the spread now and the window's median.":
    "숏 레그의 시간별 마크 가격에서 롱 레그를 뺀 값을 롱 레그 대비 비율로 표시. 점선은 현재 스프레드와 기간 중앙값입니다.",
  "The short leg's mark less the long leg's, as a share of the long leg's. Marks are each exchange's fair price, not a price anyone traded at; the entry below is what the books offer.":
    "숏 레그의 마크 가격에서 롱 레그를 뺀 값을 롱 레그 대비 비율로 표시. 마크 가격은 각 거래소의 공정 가격이지 실제 체결가가 아니며, 아래 진입가가 호가창이 제시하는 가격입니다.",
  "The spread is already at or below its median for the window ({median}): nothing to wait for.":
    "스프레드가 이미 기간 중앙값({median}) 이하입니다: 기다릴 것이 없습니다.",
  "This leg's mark against the median mark of every exchange quoting the asset":
    "이 레그의 마크 가격과 해당 자산을 호가하는 모든 거래소 마크 가격 중앙값의 비교",
  "This pair: long {long}, short {short}": "이 페어: {long} 롱, {short} 숏",
  Ticker: "티커",
  "Too few comparable episodes in the last {window} to estimate how long this takes. Try a longer window.":
    "최근 {window} 동안 비교 가능한 사례가 너무 적어 걸리는 시간을 추정할 수 없습니다. 더 긴 기간을 선택해 보세요.",
  "Top of book": "최우선 호가 잔량",
  "Trade long · {venue}": "롱 거래 · {venue}",
  "Trade short · {venue}": "숏 거래 · {venue}",
  "Window {window} · {n} hours of {expected}": "기간 {window} · {expected}시간 중 {n}시간",
  "buying {venue}'s ask, selling {other}'s bid":
    "{venue}의 매도 호가에 사고 {other}의 매수 호가에 팔기",
  details: "상세",
  "full convergence pays {times}× the round trip": "완전 수렴 시 왕복 비용의 {times}배",
  "long {long} · short {short}": "롱 {long} · 숏 {short}",
  "long {long} · short {short}, good for {size}; deeper fills cost more and are not shown":
    "롱 {long} · 숏 {short}, 약 {size}까지 체결 가능; 더 깊은 체결은 비용이 더 들며 표시하지 않습니다",
  "market median {price} · long {long} · short {short}":
    "시장 중앙값 {price} · 롱 {long} · 숏 {short}",
  median: "중앙값",
  pair: "페어",
  "seen {long} / {short}": "확인 {long} / {short}",
  "sized at {size} a leg": "레그당 {size}",
  "the book is thinner than this size": "호가창이 이 규모보다 얇습니다",
  "thin book: only {size} rests at those prices": "얇은 호가창: 해당 가격에 {size}만 걸려 있습니다",
  "typical time to close (middle half {from} to {to})":
    "일반적인 해소 시간 (중간 절반 {from}~{to})",
  "wider than {share}% of the last {window}'s hours": "최근 {window} 시간 중 {share}%보다 넓음",
  "{asset} convergence trade": "{asset} 수렴 거래",
  "{asset} convergence trade: long {long}, short {short}":
    "{asset} 수렴 거래: {long} 롱, {short} 숏",
  "{asset} · convergence trade": "{asset} · 수렴 거래",
  "{long} bps on the long leg and {short} bps on the short, in and out":
    "롱 레그 {long} bps, 숏 레그 {short} bps, 진입과 청산",
  "{n}th percentile": "{n} 백분위",
  "{venues} has no comparable {asset} book right now. Pick another exchange above.":
    "{venues}에는 지금 비교 가능한 {asset} 호가창이 없습니다. 위에서 다른 거래소를 선택하세요.",
  "~1h": "약 1시간",
  "~{n} days": "약 {n}일",
  "~{n}h": "약 {n}시간",
  "Price gap (bps)": "가격 차이 (bps)",
  "Min resting size, thinner side": "최소 잔량, 얇은 쪽",
  "A HIP-3 market: listed by a third-party deployer and settled on Hyperliquid":
    "HIP-3 시장: 제3자 배포자가 상장하고 Hyperliquid에서 정산",
  "A HIP-3 market: listed by a third-party deployer and settled on Hyperliquid, with its own book and its own risks.":
    "HIP-3 시장: 제3자 배포자가 상장하고 Hyperliquid에서 정산하며, 자체 호가창과 자체 위험이 있습니다.",
  "A row offers a trade only with a LONG and a SHORT leg. Everything else is context.":
    "롱과 숏 레그가 모두 있는 행만 거래가 됩니다. 나머지는 참고 정보입니다.",
  Badges: "배지",
  LONG: "롱",
  "Left out of the gap: its price disagrees with the asset's deepest market by more than a real arbitrage ever does, so it is a different instrument. Hover it for how far out.":
    "가격 차이에서 제외: 자산의 가장 깊은 시장과의 차이가 실제 차익거래로는 있을 수 없을 만큼 커서 다른 상품입니다. 얼마나 벗어났는지는 마우스를 올려 확인하세요.",
  "NO LIQ": "유동성 없음",
  "OFF-SYNC": "시점 불일치",
  OUTLIER: "이상치",
  "Quoted more than a minute before the price it is compared with. Pairing the two would read the asset's own move in the meantime as a gap.":
    "비교하는 가격보다 1분 이상 앞선 호가입니다. 둘을 짝지으면 그 사이 자산 자체의 움직임을 가격 차이로 잘못 읽게 됩니다.",
  "Quoted {seconds}s before the price it is compared with":
    "비교하는 가격보다 {seconds}초 앞선 호가",
  SHORT: "숏",
  "The cheapest venue: the leg you buy.": "가장 싼 거래소: 매수하는 레그.",
  "The dearest venue: the leg you sell.": "가장 비싼 거래소: 매도하는 레그.",
  "Under {volume} traded in 24 hours: a price with almost no trading behind it, which you may not be able to fill.":
    "24시간 거래가 {volume} 미만: 거의 거래가 없는 가격이라 체결되지 않을 수 있습니다.",
  "VIA HL": "HL 경유",
  "What the badges mean": "배지의 의미",
  "{volume} traded in 24 hours: a price with almost no trading behind it":
    "24시간 거래 {volume}: 거의 거래가 없는 가격",
  "Quarantined on {date}: {evidence}. Its numbers are still collected and shown here, but it is left out of the default Screener and Arbitrage rankings until the venue review clears it.":
    "{date}에 격리됨: {evidence}. 데이터는 계속 수집해 여기에 보여 주지만, 거래소 점검에서 해제될 때까지 스크리너와 차익거래의 기본 순위에서는 제외합니다.",
  quarantined: "격리됨",
  "Quarantined exchanges are left out unless you tick them: their numbers are still collected, but not trusted to rank.":
    "격리된 거래소는 체크하지 않으면 제외됩니다. 데이터는 계속 수집하지만 순위에 쓸 만큼 신뢰하지 않습니다.",
  "Default exchanges": "기본 거래소",
  "Crypto funding rate arbitrage across perp exchanges":
    "무기한 선물 거래소 간 암호화폐 펀딩비 차익거래",
  "Live crypto funding rate spreads between perpetual futures exchanges, refreshed every minute: which exchange to long, which to short, and what the best pair paid over the last 7 days.":
    "무기한 선물 거래소 간 암호화폐 펀딩비 스프레드를 매분 갱신: 어느 거래소에서 롱, 어디서 숏할지, 그리고 최적의 페어가 지난 7일간 얻은 수익.",
  "Find funding rate arbitrage: filter live cross-exchange funding spreads for every perpetual pair by open interest, volume, steadiness and exchange.":
    "펀딩비 차익거래 찾기: 모든 무기한 선물 페어의 거래소 간 실시간 펀딩비 스프레드를 미결제약정, 거래량, 안정성, 거래소별로 필터링.",
  "Live perpetual futures funding rates for every asset on every exchange in one grid, as APR now or averaged over 7, 30 or 60 days, with options gamma, macro and prediction market tabs.":
    "모든 자산의 모든 거래소 무기한 선물 펀딩비를 한 표에: 현재 APR 또는 7·30·60일 평균, 옵션 감마·매크로·예측 시장 탭 포함.",
  "Crypto arbitrage: price gaps across exchanges": "암호화폐 차익거래: 거래소 간 가격 차이",
  "Live crypto arbitrage across perpetual futures exchanges: where one exchange's bid sits above another's ask, by how much, and the basis between them.":
    "무기한 선물 거래소 간 실시간 암호화폐 차익거래: 한 거래소의 매수 호가가 다른 거래소의 매도 호가보다 높은 곳, 그 차이, 그리고 둘 사이의 베이시스.",
  "Funding rate arbitrage screener": "펀딩비 차익거래 스크리너",
  "Crypto funding rates on every exchange": "모든 거래소의 암호화폐 펀딩비",

  // the notice on an old copy of a page (app/old-copy.ts)
  "Live data is delayed. This is the last saved copy of this page, made {ago}; it updates by itself once the database answers again.":
    "실시간 데이터가 지연되고 있습니다. 이 페이지의 마지막 저장본({ago} 생성)이며, 데이터베이스가 다시 응답하면 자동으로 업데이트됩니다.",
  "Crypto liquidation cascade alerts on Telegram": "텔레그램 암호화폐 청산 연쇄 알림",
  "Get private Telegram alerts for detected crypto liquidation cascades. Choose up to 30 assets or all, set a $1M–$100M threshold, and choose long, short or both.":
    "감지된 암호화폐 청산 연쇄를 텔레그램으로 비공개 알림 받으세요. 최대 30개 또는 전체 자산을 고르고, 최소 규모를 100만~1억 달러로 설정한 뒤 롱·숏 또는 모두를 선택하세요.",
  "AirRates sends a message when a monitored cascade meets your rules. Each alert includes the cascade size, the liquidated side and a link to the asset's Cascades page.":
    "감시 중인 연쇄 청산이 설정한 조건에 맞으면 AirRates가 메시지를 보냅니다. 알림에는 규모와 청산된 방향, 해당 자산의 연쇄 청산 페이지 링크가 포함됩니다.",
  "Choose what to receive": "받을 알림 선택",
  "Watch up to 30 assets or all assets. Set a minimum cascade size from $1M to $100M. Choose long liquidations, short liquidations or both.":
    "최대 30개 또는 전체 자산을 감시하세요. 최소 규모를 100만~1억 달러로 설정하고 롱 청산, 숏 청산 또는 모두를 선택할 수 있습니다.",
  "Set up in three steps": "세 단계로 설정",
  "Create a free account, open Alerts, and connect your private Telegram chat. The bot sends alerts only to your linked chat; it does not post them to groups.":
    "무료 계정을 만들고 Alerts를 연 다음 개인 텔레그램 채팅을 연결하세요. 봇은 연결한 채팅으로만 알림을 보내며 그룹에는 게시하지 않습니다.",
  "These messages report detected liquidation activity. They are not trade recommendations or predictions.":
    "이 메시지는 감지된 청산 활동을 알립니다. 매매 추천이나 가격 예측이 아닙니다.",
  "Telegram alerts": "텔레그램 알림",
};
