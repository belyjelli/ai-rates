/**
 * Korean for the chart pages and their readouts: web/cvd.ts, web/kchart.ts, web/sentiment.ts,
 * web/funding-chart.ts and web/slot-chart.ts (web/rail.ts has no words of its own). Glossary and
 * style: ./index.ts.
 *
 * Terms: cumulative volume delta 누적 거래량 델타 (CVD left as written), taker flow 테이커 흐름,
 * taker buys / sells 테이커 매수 / 매도, net buy / net sell 순매수 / 순매도, bar (on a time axis) 봉,
 * bar (a drawn bar) 막대, candle 캔들, close 종가, divergence 다이버전스 (bullish 강세, bearish 약세),
 * window 기간, reading 측정값.
 *
 * Keys shared with the liquidations part (months, dates, "Window", the hover hints) carry the same
 * translation there, which i18n.test.ts holds.
 */

import type { Catalog } from "../../i18n";

export const charts: Catalog = {
  // The mentions panel of the Chart page (web/mentions.ts). Keys shared with the liquidations part
  // carry the same translation there.
  Mentions: "멘션",
  "Posts that mention {asset} and spot ETF flows. For signed-in members.":
    "{asset}을(를) 언급한 게시물과 현물 ETF 자금 흐름. 차트에 표시됩니다. 로그인한 멤버용.",
  "Spot ETFs": "현물 ETF",
  "Spot ETF flows: {n}, newest first": "현물 ETF 자금 흐름: {n}건, 최신순",
  "Spot ETF flows are open to every signed-in member. Posts from market accounts need any active grant: Insights, API or an eligible capital band.":
    "현물 ETF 자금 흐름은 로그인한 모든 멤버에게 열려 있습니다. 마켓 계정의 게시물은 유효한 권한(Insights, API 또는 자격을 갖춘 자본 구간)이 필요합니다.",
  "Loading mentions…": "멘션을 불러오는 중…",
  "For members": "회원 전용",
  "Mentions are for signed-in members.": "멘션은 로그인한 멤버를 위한 기능입니다.",
  "Log in to your member account, then open mentions.": "멤버 계정에 로그인한 뒤 멘션을 여세요.",
  "Create a free account": "무료 계정 만들기",
  "Log in": "로그인",
  "Mentions need an active paid plan.": "멘션에는 활성 유료 플랜이 필요합니다.",
  "Membership upgrades": "멤버십 업그레이드",
  "Mentions are unavailable right now. Try again shortly.":
    "멘션을 지금 이용할 수 없습니다. 잠시 후 다시 시도하세요.",
  "No mentions of this asset in the last {days} days.":
    "최근 {days}일 동안 이 자산에 대한 멘션이 없습니다.",
  "Show mentions on the chart": "차트에 멘션 표시",
  "Mentions: {n}, newest first": "멘션: {n}개, 최신순",
  "Mentions of {asset}": "{asset} 멘션",
  "Show this mention on the chart": "이 멘션을 차트에 표시",
  "View post": "게시물 보기",
  "Thai premium": "태국 시장 프리미엄",
  "The premium compares Bitkub’s midpoint with Coinbase USDT/USD × interbank USD/THB, before fees.":
    "수수료를 제외하고 Bitkub의 매수·매도 중간값을 Coinbase USDT/USD와 은행 간 USD/THB 환율을 곱한 값과 비교합니다.",
  "Waiting for fresh quotes.": "최신 호가를 기다리는 중입니다.",
  // Dates on the axes and in the hover readouts; the month names are marked in web/slot-chart.ts.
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
  "{month} {day} {time} {zone}": "{month} {day}일 {time} {zone}",

  // web/slot-chart.ts: the hover readouts of the CVD and longs-vs-shorts charts.
  "{low} – {high} ({pct} from the mark)": "{low} – {high} (마크 가격 대비 {pct})",
  "longs liquidate here: {usd} ({n})": "이 구간 롱 청산: {usd} ({n})",
  "shorts liquidate here: {usd} ({n})": "이 구간 숏 청산: {usd} ({n})",
  "{n} position": "포지션 {n}개",
  "no whale liquidates here": "이 구간에서 청산되는 고래 없음",
  "{usd} of longs liquidate between here and the mark":
    "이 가격과 마크 가격 사이에서 롱 {usd} 청산",
  "{usd} of shorts liquidate between the mark and here":
    "마크 가격과 이 가격 사이에서 숏 {usd} 청산",
  Cursor: "커서",
  cursor: "커서",
  bar: "막대",
  cross: "십자선",
  "Light up the bar under the pointer": "포인터 아래의 막대를 강조",
  "Dashed crosshair at the pointer, with the value there on each axis":
    "포인터 위치에 점선 십자선을 그리고 각 축에 그 지점의 값을 표시",
  "no flow recorded": "기록된 흐름 없음",
  "close {price}": "종가 {price}",
  "close {price} ({pct} since start)": "종가 {price} (시작 대비 {pct})",
  "bought {usd}": "테이커 매수 {usd}",
  "sold {usd}": "테이커 매도 {usd}",
  "net {net}": "순액 {net}",
  "net {net} ({pct} of volume)": "순액 {net} (거래량의 {pct})",
  "nothing force-closed": "강제 청산 없음",
  "longs closed {usd}": "롱 청산 {usd}",
  "shorts closed {usd}": "숏 청산 {usd}",
  "longs − shorts {diff}": "롱 − 숏 {diff}",
  even: "균형",
  "longs heavier, {pct}%": "롱 우세, {pct}%",
  "shorts heavier, {pct}%": "숏 우세, {pct}%",
  "{n} liquidation": "청산 {n}건",
  "{n} liquidations": "청산 {n}건",
  "{when} (still filling)": "{when} (집계 중)",

  // web/cvd.ts: the chart.
  "{asset} · cumulative volume delta · {n}-hour bars, {zone}":
    "{asset} · 누적 거래량 델타 · {n}시간 봉, {zone}",
  "{asset} · cumulative volume delta · {n}-minute bars, {zone}":
    "{asset} · 누적 거래량 델타 · {n}분 봉, {zone}",
  "{asset} futures taker CVD, last {window}: {cvd}. Market buyers {bought} vs sellers {sold}.":
    "최근 {window} {asset} 선물 테이커 CVD: {cvd}. 시장가 매수 {bought}, 시장가 매도 {sold}.",
  "{asset}, last {window}: futures CVD {futures}, spot CVD {spot}, delta {delta}.":
    "최근 {window} {asset}: 선물 CVD {futures}, 현물 CVD {spot}, 델타 {delta}.",
  "Last {window}": "최근 {window}",
  "Loading {interval} bars…": "{interval} 봉 불러오는 중…",
  "Loading {asset}…": "{asset} 불러오는 중…",
  "Not available yet: there is not enough history for {interval} bars":
    "아직 볼 수 없음: {interval} 봉을 그릴 만큼 기록이 쌓이지 않았습니다",
  "Not available yet": "아직 볼 수 없음",
  Price: "가격",
  "Net buy": "순매수",
  "Net sell": "순매도",
  "hover or tap a bar to read it": "막대에 마우스를 올리거나 탭하여 값 확인",
  "{asset} bars; arrow keys read one at a time": "{asset} 막대, 방향키로 하나씩 확인",
  "{asset} price and cumulative volume delta over the last {window}":
    "최근 {window} {asset} 가격과 누적 거래량 델타",
  "{asset} net taker flow per bar": "{asset} 봉별 테이커 순흐름",

  // web/cvd.ts: tiles, controls and the screener table.
  Volume: "거래량",
  CVD: "CVD",
  "CVD / volume": "CVD / 거래량",
  Change: "변동률",
  "CVD breadth": "CVD 폭",
  "of {n} assets with net taker buying": "자산 {n}개 중 테이커 순매수 비율",
  "Bullish divergences": "강세 다이버전스",
  "price down ≥{price}%, takers net buying ≥{flow}% of volume":
    "가격 ≥{price}% 하락, 테이커 순매수 ≥ 거래량의 {flow}%",
  "Bearish divergences": "약세 다이버전스",
  "price up ≥{price}%, takers net selling ≥{flow}% of volume":
    "가격 ≥{price}% 상승, 테이커 순매도 ≥ 거래량의 {flow}%",
  "Top CVD flows": "CVD 상위 흐름",
  "largest net buy / net sell": "최대 순매수 / 순매도",
  Window: "기간",
  "bullish div": "강세 다이버전스",
  "bearish div": "약세 다이버전스",
  "Search symbol": "심볼 검색",
  Find: "찾기",
  "Pick an asset to chart": "차트로 볼 자산 선택",
  "{n} assets": "자산 {n}개",
  "No asset matches.": "일치하는 자산이 없습니다.",
  "No taker flow has been collected in the last {window}. Collection polls each venue every five minutes; a new deployment backfills about a week within its first hour.":
    "최근 {window} 동안 수집된 테이커 흐름이 없습니다. 수집기는 5분마다 각 거래소를 조회하며, 새로 배포되면 첫 1시간 안에 약 일주일치를 채워 넣습니다.",
  Asset: "자산",
  "Reference market's first close to last close in the window":
    "기간 내 기준 종목의 첫 종가 대비 마지막 종가",
  "Taker buys less taker sells, in dollars, summed over the polled venues":
    "테이커 매수에서 테이커 매도를 뺀 달러 금액, 수집 대상 거래소 합계",
  "CVD as a share of the window's taker volume": "기간 내 테이커 거래량 대비 CVD 비율",
  "Taker buys plus taker sells, in dollars": "테이커 매수와 테이커 매도의 합, 달러 기준",
  "Polled venues with flow for this asset": "이 자산의 흐름이 있는 수집 대상 거래소 수",
  Venues: "거래소",
  "Price and flow disagreeing by more than the divergence thresholds in the tiles":
    "가격과 흐름이 위 타일의 다이버전스 기준보다 크게 엇갈림",
  Signal: "신호",
  "No live market lists {asset}, so there is no flow to chart.":
    "{asset}의 운영 중인 종목이 없어 차트로 그릴 흐름이 없습니다.",
  "Newest bucket {age}.": "최신 구간: {age}.",
  "The venues that publish statistics release each 5-minute bucket after it closes, so the newest bar holds only the live tapes for a few minutes.":
    "통계를 발표하는 거래소는 5분 구간이 끝난 뒤에 그 구간을 발표하므로, 최신 봉은 몇 분 동안 실시간 체결 집계만 담습니다.",

  // web/cvd.ts: the page.
  "taker buys": "테이커 매수",
  "taker sells": "테이커 매도",
  "The asset button beside the intervals opens the screener: every polled asset's taker flow over the window. Pick one to chart it, find a ticker in its box, or sort by a heading. Change is the busiest polled market's first to last close in the window. History is uneven by venue: Binance, Aster, Gate and Bitget publish weeks of it and OKX five days, while every other venue, spot books other than Binance's included, is counted from its live trades since 28 October 2026, so older bars sum fewer venues.":
    "봉 간격 옆의 자산 버튼을 누르면 스크리너가 열립니다: 수집 대상인 모든 자산의 기간 내 테이커 흐름입니다. 하나를 골라 차트로 보거나, 검색창에서 티커를 찾거나, 열 제목으로 정렬할 수 있습니다. 변동률은 수집 대상 중 거래가 가장 활발한 종목의 기간 내 첫 종가 대비 마지막 종가입니다. 거래소마다 기록 길이가 다릅니다: Binance, Aster, Gate, Bitget은 몇 주치, OKX는 5일치를 제공하며, 그 밖의 모든 거래소(Binance 외의 현물 호가창 포함)는 2026년 10월 28일부터 실시간 체결로 집계하므로 오래된 봉일수록 더 적은 거래소의 합계입니다.",

  // web/funding-chart.ts
  "The funding chart is unavailable right now. The backtest below is unaffected.":
    "지금은 펀딩비 차트를 표시할 수 없습니다. 아래 백테스트에는 영향이 없습니다.",
  "No stored funding for this window yet.": "이 기간에 저장된 펀딩비가 아직 없습니다.",
  Spread: "스프레드",
  "Funding by exchange, annualized · hourly": "거래소별 펀딩비, 연환산 · 1시간",
  "Funding by exchange, annualized · daily": "거래소별 펀딩비, 연환산 · 1일",
  "Funding APR by exchange over the window": "기간 내 거래소별 펀딩비 연환산",
  "Hover the chart to read every visible line at one moment.":
    "차트에 마우스를 올리면 한 시점에서 보이는 모든 선의 값을 확인할 수 있습니다.",
  "Signed log scale, so ordinary rates keep room beside extreme ones. Each line holds a rate until that exchange's next settlement; a break is time with no recorded funding, not a zero.":
    "부호 있는 로그 스케일이라 극단적인 요율 옆에서도 일반적인 요율이 잘 보입니다. 각 선은 해당 거래소의 다음 정산까지 요율을 유지하며, 끊긴 구간은 0이 아니라 기록된 펀딩비가 없는 시간입니다.",

  // web/sentiment.ts
  "No readings yet in this window.": "이 기간에는 아직 측정값이 없습니다.",
  "Fear & greed: {score}, {label}": "공포와 탐욕: {score}, {label}",
  "Fear and greed score reaches {score} ({label})": "공포와 탐욕 점수 {score} ({label}) 도달",
  "{n} readings, every 30 minutes · {age} to now": "측정값 {n}개, 30분마다 · {age}부터 현재까지",
  "No data in window": "기간 내 데이터 없음",
  "Fear &amp; greed · updated {ago}": "공포와 탐욕 · {ago} 업데이트",
  "Fear &amp; greed": "공포와 탐욕",
  component: "구성 요소",
  reading: "측정값",
  "percentile (30d, greed direction)": "백분위 (30일, 탐욕 방향)",
  "funding (OI-weighted APR)": "펀딩비 (미결제약정 가중 연환산)",
  "open interest": "미결제약정",
  "liquidation skew (24h)": "청산 편향 (24시간)",
  "{pct} long-heavy": "{pct} 롱 편중",
  "taker flow (24h)": "테이커 흐름 (24시간)",
  "{pct} net buy": "{pct} 순매수",
  "Score is the mean of four components, each a percentile rank against this book's own trailing 30-day history — not a fixed scale, so the same raw number reads differently in a quiet stretch than a volatile one. <b>Funding</b> and <b>open interest</b> run high-is-greedy (crowded, levered longs paying to hold). <b>Liquidation skew</b> is inverted before averaging: a book where longs are being forced out is fear, however unusual that reading looks against its own history. <b>Taker flow</b> is net aggressive buying over aggressive selling, last 24h. Computed every 30 minutes by the collector (belyjelli/profitlock-worker, <code>collector rank-eval</code>'s sibling <code>market sentiment</code> job); coverage for liquidations and taker flow is not venue-complete, so this is a proxy, not a market-wide guarantee.":
    "점수는 네 가지 구성 요소의 평균이며, 각 요소는 이 시장 자체의 최근 30일 기록 대비 백분위 순위입니다 — 고정된 척도가 아니므로 같은 원시 값도 조용한 구간과 변동성이 큰 구간에서 다르게 읽힙니다. <b>펀딩비</b>와 <b>미결제약정</b>은 높을수록 탐욕입니다(과밀한 레버리지 롱이 보유 비용을 내는 상태). <b>청산 편향</b>은 평균하기 전에 반전합니다: 롱이 강제로 정리되는 시장은 그 값이 자체 기록 대비 아무리 이례적이어도 공포입니다. <b>테이커 흐름</b>은 최근 24시간 공격적 매수에서 공격적 매도를 뺀 순액입니다. 수집기가 30분마다 계산합니다(belyjelli/profitlock-worker, <code>collector rank-eval</code>과 같은 계열의 <code>market sentiment</code> 작업). 청산과 테이커 흐름은 모든 거래소를 포괄하지 않으므로, 이는 시장 전체를 보장하는 값이 아니라 대리 지표입니다.",
  "A funding-market fear and greed score: OI-weighted funding, open interest, liquidation skew and taker flow, each ranked against its own 30-day history.":
    "펀딩 시장의 공포와 탐욕 점수: 미결제약정 가중 펀딩비, 미결제약정, 청산 편향, 테이커 흐름을 각각 자체 30일 기록과 비교해 순위를 매깁니다.",
  "{month} {day} {time}–{end} {zone}": "{month} {day}일 {time}–{end} {zone}",
  "close, {market}": "종가, {market}",
  "open {open} · high {high} · low {low} · close {close}":
    "시가 {open} · 고가 {high} · 저가 {low} · 종가 {close}",
  "volume {usd}": "거래대금 {usd}",
  "large taker buys {usd} ({n})": "대량 테이커 매수 {usd} ({n}건)",
  "large taker sells {usd} ({n})": "대량 테이커 매도 {usd} ({n}건)",
  "no candle": "캔들 없음",
  "{month} {day} {hours} {zone}": "{month} {day}일 {hours} {zone}",
  "{hours} {zone}": "{hours} {zone}",

  // web/kchart.ts: the trading chart on /cvd.
  "Loading older bars…": "이전 봉 불러오는 중…",
  "Nothing older: taker flow is kept for {days} days.":
    "더 이전 데이터 없음: 테이커 흐름은 {days}일간 보관됩니다.",
  "Older bars did not load. Drag again to retry.":
    "이전 봉을 불러오지 못했습니다. 다시 드래그하면 재시도합니다.",
  "Drag to look back · wheel or pinch to zoom · hover a candle to read it":
    "드래그해서 과거 보기 · 휠 또는 핀치로 확대 · 캔들에 마우스를 올려 값 확인",
  "Futures CVD": "선물 CVD",
  "Spot CVD": "현물 CVD",
  "Delta buy": "델타 순매수",
  "Delta sell": "델타 순매도",
  "{asset} delta per bar, spot and futures net taker flow summed":
    "{asset} 봉별 델타(현물과 선물 테이커 순흐름의 합)",
  "No taker flow for {asset} in the last {window}. Only the ~500 assets deepest on {venues} are polled; pick one from the asset list above.":
    "최근 {window} 동안 {asset}의 테이커 흐름이 없습니다. {venues}에서 미결제약정이 가장 큰 약 500개 자산만 수집합니다. 위의 자산 목록에서 하나를 선택하세요.",
  "Price with cumulative volume delta under it: spot and futures taker buying against taker selling, their combined delta per bar, and where price and order flow disagree.":
    "가격과 그 아래의 누적 거래량 델타: 현물과 선물의 테이커 매수와 테이커 매도 비교, 봉별 합산 델타, 그리고 가격과 주문 흐름이 엇갈리는 지점.",
  "Price, with cumulative volume delta (CVD) under it: {buys} less {sells}, in dollars, summed over every exchange we collect that lists the asset, with its USDT, USDC and USD markets counted as one. Futures CVD adds up the perpetuals on <b>{futures}</b>; spot CVD the spot books on <b>{spot}</b>. It covers the ~500 assets deepest by open interest and every commodity, index and currency pair, in 5-minute buckets. A divergence marks a window where price and flow pointed opposite ways; it describes what happened, not what happens next.":
    "가격, 그리고 그 아래의 누적 거래량 델타(CVD): {buys}에서 {sells}을(를) 뺀 값으로, 달러 기준이며 해당 자산을 상장한 수집 대상 거래소 전체를 합산하고, USDT·USDC·USD 마켓은 하나로 셉니다. 선물 CVD는 <b>{futures}</b>의 무기한 선물을, 현물 CVD는 <b>{spot}</b>의 현물 호가창을 합산합니다. 미결제약정이 가장 큰 약 500개 자산과 모든 원자재·지수·통화쌍이 대상이며, 5분 단위입니다. 다이버전스는 가격과 흐름이 반대 방향을 가리킨 기간을 표시합니다. 이는 일어난 일을 설명할 뿐, 앞으로 일어날 일을 말하지 않습니다.",
  "Each key above the chart says how many venues its line sums for this asset; hover it for their names. Spot covers crypto and stocks: a stock's spot books are its tokenized shares (xStocks, Ondo and the like) on the collected exchanges, counted only while they trade at the stock's own price. Commodities and indices show futures only. Spot and futures each have a pane, because their sizes differ by an order of magnitude on most assets. The histogram under them is the delta: each bar's spot and futures net summed.":
    "차트 위의 각 범례는 그 선이 이 자산에 대해 몇 곳의 거래소를 합산하는지 보여 줍니다. 마우스를 올리면 거래소 이름이 표시됩니다. 현물은 암호화폐와 주식을 다룹니다. 주식의 현물 호가창은 수집 대상 거래소에 상장된 토큰화 주식(xStocks, Ondo 등)이며, 해당 주식 자체의 가격에 거래되는 동안에만 집계합니다. 원자재와 지수는 선물만 표시합니다. 대부분의 자산에서 규모가 한 자릿수 이상 차이 나므로 현물과 선물은 각각 별도의 패널을 씁니다. 그 아래 히스토그램은 델타로, 봉마다 현물 순액과 선물 순액을 합한 값입니다.",
  "Price is the busiest polled market's own candle. Each pane has its own scale, so where lines cross means nothing. Drag to look back, wheel or pinch to zoom, and hover a candle to read it in the box beside it; on a phone, tap.":
    "가격은 수집 대상 중 거래가 가장 활발한 종목의 자체 캔들입니다. 패널마다 축이 따로 있으므로 선이 교차하는 지점에는 아무 의미가 없습니다. 드래그하면 과거를 볼 수 있고, 휠이나 핀치로 확대·축소하며, 캔들에 마우스를 올리면 옆의 상자에 값이 표시됩니다. 휴대폰에서는 탭하세요.",
  "futures net {net}": "선물 순액 {net}",
  "spot net {net}": "현물 순액 {net}",
  "delta {net}": "델타 {net}",
  "delta {net} ({pct} of volume)": "델타 {net} (거래량의 {pct})",
  "CVD futures {futures}, spot {spot}": "CVD 선물 {futures}, 현물 {spot}",
  Open: "시가",
  High: "고가",
  Low: "저가",
  Futures: "선물",
  "Spot (Binance)": "현물(Binance)",
  // The Chart page's fund-flow dropdown (web/fund-flow.ts).
  "No spot book for this asset on the collected exchanges.":
    "수집 대상 거래소에 이 자산의 현물 호가창이 없습니다.",
  "No futures flow for this asset yet.": "이 자산은 아직 선물 자금 흐름이 없습니다.",
  Time: "시간",
  "Taker buys in the window, in dollars": "구간 내 테이커 매수(달러)",
  "Inflow ($)": "유입($)",
  "Taker sells in the window, in dollars": "구간 내 테이커 매도(달러)",
  "Outflow ($)": "유출($)",
  "Inflow less outflow": "유입에서 유출을 뺀 값",
  "Net inflow ($)": "순유입($)",
  "Net inflow against the window of the same length before it":
    "직전 같은 길이 구간의 순유입과 비교",
  "Net inflow change": "순유입 변화",
  "Net inflow as a share of the asset's market cap": "순유입이 자산 시가총액에서 차지하는 비율",
  "F/M cap ratio": "자금/시총 비율",
  "Spot fund": "현물 자금",
  "Spot books on {venues}": "{venues}의 현물 호가창",
  "{count} venues": "거래소 {count}곳",
  "Futures fund": "선물 자금",
  "Perpetuals on {venues}": "{venues}의 무기한 선물",
  "Fund flow": "자금 흐름",
  "Inflow is taker buying and outflow taker selling, summed over each window back from the newest bucket every venue has published. Net inflow change compares the net with the window of the same length before it. F/M cap ratio is the net as a share of the asset's market cap (CoinGecko). A dash means the history does not reach back that far yet.":
    "유입은 테이커 매수, 유출은 테이커 매도이며, 모든 거래소가 발표한 가장 최근 구간부터 각 기간을 거슬러 합산합니다. 순유입 변화는 직전 같은 길이 구간의 순유입과 비교한 값입니다. 자금/시총 비율은 순유입이 자산 시가총액(CoinGecko)에서 차지하는 비율입니다. 대시는 아직 그 기간만큼의 기록이 없다는 뜻입니다.",
  "Up to": "기준",

  // web/cvd.ts: the Detail view, the charted asset's own figures in place of the chart.
  "{ratio} of {volume} taker volume, {venues}": "테이커 거래량 {volume} 중 {ratio}, {venues}",
  "Bullish divergence": "강세 다이버전스",
  "Bearish divergence": "약세 다이버전스",
  "No divergence": "다이버전스 없음",
  "price {change}, futures flow {ratio} of volume; a flag needs both past {price}% and {flow}%":
    "가격 {change}, 선물 흐름은 거래량의 {ratio}. {price}%와 {flow}%를 모두 넘어야 표시됩니다",
  "{venue} spot": "{venue} 현물",
  "largest net buy and net sell by exchange": "거래소별 최대 순매수와 순매도",
  "{n} markets, 24h volume {volume}": "{n}개 시장, 24시간 거래량 {volume}",
  "weighted by open interest; {low} to {high} across markets":
    "미결제약정 가중, 시장별 {low} ~ {high}",
  "Market cap": "시가총액",
  "CoinGecko's, read hourly; crypto only": "CoinGecko 기준, 매시간 갱신, 암호화폐만",
  "{interval} bars": "{interval} 봉",
  "Signal by window": "기간별 신호",
  "More on {asset}:": "{asset} 더 보기:",
  "By exchange": "거래소별",
  "Back to the chart": "차트로 돌아가기",
  "{asset}'s flow by window and by exchange, with its open interest and funding":
    "{asset}의 기간별·거래소별 흐름과 미결제약정, 펀딩비",
  Detail: "상세",
  "Detail, beside Fund flow, puts the asset's own figures where the chart and the market's tiles are, over the same window: its futures and spot CVD, whether it diverged, the exchanges that bought and sold it most, its open interest, funding and market cap; then its signal over every interval's span, and its flow exchange by exchange. Chart brings the chart back.":
    "「자금 흐름」 옆의 「상세」는 차트와 시장 전체 타일 자리에 같은 기간의 해당 자산 수치를 보여 줍니다. 선물·현물 CVD, 다이버전스 여부, 가장 많이 사고판 거래소, 미결제약정, 펀딩비, 시가총액입니다. 그 아래에는 각 인터벌 기간별 신호와 거래소별 흐름이 있습니다. 「차트」를 누르면 차트로 돌아갑니다.",
  // The Chart page's spot ETF flow pins (web/kchart.ts).
  "Spot ETF net inflow": "현물 ETF 순유입",
  "Spot ETF net outflow": "현물 ETF 순유출",
  "Counted: {funds}. Not read: {missing}, whose issuers block automated reads.":
    "집계: {funds}. 미수집: {missing} (발행사가 자동 수집을 차단).",
  "pins: spot ETF net flow per trade day, at the 4 pm New York NAV":
    "핀: 거래일별 현물 ETF 순흐름, 뉴욕 오후 4시 NAV 기준",
  "{date}, 4 pm New York close": "{date}, 뉴욕 오후 4시 마감",
  "Not reported yet: {funds}": "아직 미발표: {funds}",
  "Spot ETF net inflow so far": "현물 ETF 순유입 (잠정)",
  "Spot ETF net outflow so far": "현물 ETF 순유출 (잠정)",
  "{n} of {total} funds reported": "{total}개 중 {n}개 펀드 발표",
  "{asset} chart: price and CVD": "{asset} 차트: 가격과 CVD",
  "{asset} price with cumulative volume delta under it: spot and futures taker buying against taker selling across exchanges, and where price and order flow disagree.":
    "{asset} 가격과 그 아래의 누적 거래량 델타(CVD): 거래소 전체 현물·선물의 테이커 매수 대 테이커 매도, 그리고 가격과 주문 흐름이 엇갈리는 구간.",
  "{asset} · interbank rate · {n}-hour bars, {zone}": "{asset} · 은행 간 환율 · {n}시간 봉, {zone}",
  "{asset} · interbank rate · {n}-minute bars, {zone}": "{asset} · 은행 간 환율 · {n}분 봉, {zone}",
  "Last {window}: {from} to {to}": "최근 {window}: {from} → {to}",
  "No exchange trades {asset}, so it has no taker flow to sum: this is its interbank rate, quoted every five minutes. Last quote {age}.":
    "{asset}를 거래하는 거래소가 없어 합산할 테이커 흐름이 없습니다. 이것은 5분마다 호가를 받는 은행 간 환율입니다. 최신 호가: {age}.",
  "interbank rate": "은행 간 환율",
  "{asset} interbank rate over the last {window}": "최근 {window} {asset} 은행 간 환율",
  "No exchange trades it: its interbank rate, with no taker flow":
    "거래소 거래 없음: 은행 간 환율만 있고 테이커 흐름은 없습니다",
  "rate only": "환율만",
  "{asset} chart: interbank rate": "{asset} 차트: 은행 간 환율",
  "{asset} interbank rate, quoted every five minutes. No exchange trades it, so it has no taker flow or CVD.":
    "{asset} 은행 간 환율, 5분마다 호가. 거래소에서 거래되지 않아 테이커 흐름과 CVD가 없습니다.",
  "A currency pair that no exchange trades, USD/CNY and USD/HKD among them, is listed with its interbank rate instead: quoted every five minutes, with no taker flow, so its row has no CVD and its chart is the rate alone.":
    "거래소에서 거래되지 않는 통화쌍(달러/위안, 달러/홍콩달러 등)은 대신 은행 간 환율로 표시합니다. 5분마다 호가를 받으며 테이커 흐름이 없으므로 해당 행에는 CVD가 없고 차트는 환율만 보여 줍니다.",
  "its interbank rate, quoted every five minutes": "은행 간 환율, 5분마다 호가",
  "No exchange trades {asset}, so it has no taker flow to sum: this is its interbank rate, worked out from {first} and {second}, each quoted every five minutes. Older quote {age}.":
    "{asset}를 거래하는 거래소가 없어 합산할 테이커 흐름이 없습니다. 이것은 {first}와 {second}에서 계산한 은행 간 환율이며, 둘 다 5분마다 호가를 받습니다. 더 오래된 호가: {age}.",
  Currency: "통화",
  "quoted {age}": "호가 {age}",
  Rate: "환율",
  "bid {bid} · ask {ask}": "매수 {bid} · 매도 {ask}",
  "spread {bps} bps": "스프레드 {bps}bp",
  "now {pct} of the way from the low to the high": "현재 저가에서 고가까지의 {pct} 위치",
  "24h range": "24시간 범위",
  "from the last quote that long ago": "그 시점의 마지막 호가 대비",
  "Peg band": "페그 밴드",
  "The HKMA buys Hong Kong dollars at {high} and sells them at {low}: now {pct} of the way to the weak side.":
    "HKMA는 {high}에서 홍콩달러를 사고 {low}에서 팝니다: 현재 약세 쪽까지 {pct} 위치.",
  "{price} in the band from {low} to {high}": "{low}에서 {high} 밴드 안의 {price}",
  Peg: "페그",
  "The UAE central bank holds the dirham at {peg} to the dollar: now {bps} bps from it.":
    "UAE 중앙은행은 디르함을 1달러당 {peg}로 고정합니다: 현재 {bps}bp 차이.",
  "No exchange trades it, so it is the product of two dollar rates, each quoted every five minutes.":
    "거래소에서 거래되지 않아 두 달러 환율의 곱이며, 둘 다 5분마다 호가를 받습니다.",
  "Worked out from": "계산 근거",
  "The interbank rate, quoted every five minutes and held to the other sources.":
    "은행 간 환율, 5분마다 호가를 받고 다른 출처와 대조합니다.",
  Pair: "통화쌍",
  "Related pairs": "관련 통화쌍",
  "Every other pair of {codes} on the site, priced from the same dollar rates, the biggest 24-hour move first.":
    "사이트의 {codes} 다른 모든 통화쌍, 같은 달러 환율로 계산하며 24시간 변동이 큰 순서.",
  traded: "거래됨",
  "Crypto fear and greed index from funding and liquidations":
    "펀딩비와 청산으로 본 암호화폐 공포와 탐욕 지수",
};
