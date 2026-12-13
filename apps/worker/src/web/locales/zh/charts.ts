/**
 * Simplified Chinese for the chart pages and their readouts: web/cvd.ts, web/kchart.ts,
 * web/sentiment.ts, web/funding-chart.ts and web/slot-chart.ts (web/rail.ts has no words of its own). Glossary and
 * style: ./index.ts.
 *
 * Keys shared with the liquidations part (months, dates, "Window", the hover hints) carry the same
 * translation there, which i18n.test.ts holds.
 */

import type { Catalog } from "../../i18n";

export const charts: Catalog = {
  // The mentions panel of the Chart page (web/mentions.ts). Keys shared with the liquidations part
  // carry the same translation there.
  Mentions: "提及",
  "Posts that mention {asset} and spot ETF flows. For signed-in members.":
    "提及 {asset} 的帖子和现货 ETF 资金流。面向已登录会员。",
  "Spot ETFs": "现货 ETF",
  "Spot ETF flows: {n}, newest first": "现货 ETF 资金流：{n}，最新在前",
  "Spot ETF flows are open to every signed-in member. Posts from market accounts need any active grant: Insights, API or an eligible capital band.":
    "现货 ETF 资金流面向所有已登录会员开放。市场账户的帖子需要任一有效授权：Insights、API 或符合条件的资金档位。",
  "Loading mentions…": "正在加载提及…",
  "For members": "会员专享",
  "Mentions are for signed-in members.": "提及功能面向已登录的会员。",
  "Log in to your member account, then open mentions.": "请登录会员账户，然后打开提及。",
  "Create a free account": "免费注册",
  "Log in": "登录",
  "Mentions need an active paid plan.": "提及功能需要有效的付费方案。",
  "Membership upgrades": "会员升级",
  "Mentions are unavailable right now. Try again shortly.": "提及暂不可用，请稍后重试。",
  "No mentions of this asset in the last {days} days.": "过去 {days} 天内没有提及该资产的帖子。",
  "Show mentions on the chart": "在图表上显示提及",
  "Mentions: {n}, newest first": "提及：{n}，最新在前",
  "Mentions of {asset}": "提及 {asset} 的帖子",
  "Show this mention on the chart": "在图表上显示这条提及",
  "View post": "查看帖子",
  "Thai premium": "泰国市场溢价",
  "The premium compares Bitkub’s midpoint with Coinbase USDT/USD × interbank USD/THB, before fees.":
    "溢价按 Bitkub 买卖中间价与 Coinbase USDT/USD 乘以银行间 USD/THB 汇率的结果比较计算，未计手续费。",
  "Waiting for fresh quotes.": "正在等待最新报价。",
  // Dates on the axes and in the hover readouts; the month names are marked in web/slot-chart.ts.
  Jan: "1月",
  Feb: "2月",
  Mar: "3月",
  Apr: "4月",
  May: "5月",
  Jun: "6月",
  Jul: "7月",
  Aug: "8月",
  Sep: "9月",
  Oct: "10月",
  Nov: "11月",
  Dec: "12月",
  "{month} {day}": "{month}{day}日",
  "{month} {day} {time} {zone}": "{month}{day}日 {time} {zone}",

  // web/slot-chart.ts: the hover readouts of the CVD and longs-vs-shorts charts.
  "{low} – {high} ({pct} from the mark)": "{low} – {high}（距标记价格 {pct}）",
  "longs liquidate here: {usd} ({n})": "此处多头强平：{usd}（{n}）",
  "shorts liquidate here: {usd} ({n})": "此处空头强平：{usd}（{n}）",
  "{n} position": "{n} 个仓位",
  "no whale liquidates here": "此处没有巨鲸强平",
  "{usd} of longs liquidate between here and the mark": "从此处到标记价格之间，多头强平 {usd}",
  "{usd} of shorts liquidate between the mark and here": "从标记价格到此处之间，空头强平 {usd}",
  Cursor: "光标",
  cursor: "光标",
  bar: "柱",
  cross: "十字线",
  "Light up the bar under the pointer": "高亮指针所在的柱",
  "Dashed crosshair at the pointer, with the value there on each axis":
    "在指针处显示虚线十字线，并在两侧坐标轴上标出该处数值",
  "no flow recorded": "没有记录到成交流",
  "close {price}": "收盘 {price}",
  "close {price} ({pct} since start)": "收盘 {price}（较窗口起点 {pct}）",
  "bought {usd}": "主动买入 {usd}",
  "sold {usd}": "主动卖出 {usd}",
  "net {net}": "净额 {net}",
  "net {net} ({pct} of volume)": "净额 {net}（占成交量 {pct}）",
  "nothing force-closed": "没有强制平仓",
  "longs closed {usd}": "多头爆仓 {usd}",
  "shorts closed {usd}": "空头爆仓 {usd}",
  "longs − shorts {diff}": "多头 − 空头 {diff}",
  even: "持平",
  "longs heavier, {pct}%": "多头更重，{pct}%",
  "shorts heavier, {pct}%": "空头更重，{pct}%",
  "{n} liquidation": "{n} 笔爆仓",
  "{n} liquidations": "{n} 笔爆仓",
  "{when} (still filling)": "{when}（仍在累计中）",

  // web/cvd.ts: the chart.
  "{asset} · cumulative volume delta · {n}-hour bars, {zone}":
    "{asset} · 累计成交量差 · 每根柱 {n} 小时，{zone}",
  "{asset} · cumulative volume delta · {n}-minute bars, {zone}":
    "{asset} · 累计成交量差 · 每根柱 {n} 分钟，{zone}",
  "{asset} futures taker CVD, last {window}: {cvd}. Market buyers {bought} vs sellers {sold}.":
    "{asset} 最近 {window} 的合约主动成交 CVD：{cvd}。市价买方 {bought}，市价卖方 {sold}。",
  "{asset}, last {window}: futures CVD {futures}, spot CVD {spot}, delta {delta}.":
    "{asset} 最近 {window}：合约 CVD {futures}，现货 CVD {spot}，Delta {delta}。",
  "Last {window}": "最近 {window}",
  "Loading {interval} bars…": "正在加载 {interval} 柱…",
  "Loading {asset}…": "正在加载 {asset}…",
  "Not available yet: there is not enough history for {interval} bars":
    "暂不可用：历史数据不足以绘制 {interval} 柱",
  "Not available yet": "暂不可用",
  Price: "价格",
  "Net buy": "净买入",
  "Net sell": "净卖出",
  "hover or tap a bar to read it": "悬停或点击柱形查看数值",
  "{asset} bars; arrow keys read one at a time": "{asset} 柱形图；用方向键逐根查看",
  "{asset} price and cumulative volume delta over the last {window}":
    "{asset} 最近 {window} 的价格与累计成交量差",
  "{asset} net taker flow per bar": "{asset} 每根柱的主动成交净额",

  // web/cvd.ts: tiles, controls and the screener table.
  Volume: "成交量",
  CVD: "CVD",
  "CVD / volume": "CVD / 成交量",
  Change: "涨跌幅",
  "CVD breadth": "CVD 广度",
  "of {n} assets with net taker buying": "{n} 个资产中主动净买入的占比",
  "Bullish divergences": "看涨背离",
  "price down ≥{price}%, takers net buying ≥{flow}% of volume":
    "价格下跌 ≥{price}%，主动净买入 ≥ 成交量的 {flow}%",
  "Bearish divergences": "看跌背离",
  "price up ≥{price}%, takers net selling ≥{flow}% of volume":
    "价格上涨 ≥{price}%，主动净卖出 ≥ 成交量的 {flow}%",
  "Top CVD flows": "CVD 最大流向",
  "largest net buy / net sell": "最大净买入 / 净卖出",
  Window: "时间窗口",
  "bullish div": "看涨背离",
  "bearish div": "看跌背离",
  "Search symbol": "搜索代码",
  Find: "查找",
  "Pick an asset to chart": "选择要绘制的资产",
  "{n} assets": "{n} 个资产",
  "No asset matches.": "没有匹配的资产。",
  "No taker flow has been collected in the last {window}. Collection polls each venue every five minutes; a new deployment backfills about a week within its first hour.":
    "最近 {window} 内没有采集到主动成交数据。采集器每五分钟轮询一次各交易所；新部署会在第一个小时内回填约一周的数据。",
  Asset: "资产",
  "Reference market's first close to last close in the window":
    "参考市场在窗口内从首个收盘价到最后一个收盘价的变化",
  "Taker buys less taker sells, in dollars, summed over the polled venues":
    "主动买入减去主动卖出（美元），在被采集的交易所间加总",
  "CVD as a share of the window's taker volume": "CVD 占窗口内主动成交量的比例",
  "Taker buys plus taker sells, in dollars": "主动买入加主动卖出（美元）",
  "Polled venues with flow for this asset": "该资产有成交数据的被采集交易所数量",
  Venues: "交易所",
  "Price and flow disagreeing by more than the divergence thresholds in the tiles":
    "价格与成交流方向相反，且超过背离卡片中所列的阈值",
  Signal: "信号",
  "No live market lists {asset}, so there is no flow to chart.":
    "没有在线市场上架 {asset}，因此没有可绘制的成交流。",
  "Newest bucket {age}.": "最新时段：{age}。",
  "The venues that publish statistics release each 5-minute bucket after it closes, so the newest bar holds only the live tapes for a few minutes.":
    "发布统计数据的交易所在每个 5 分钟时段结束后才发布该时段数据，因此最新一根柱在几分钟内只包含实时成交统计。",

  // web/cvd.ts: the page.
  "taker buys": "主动买入",
  "taker sells": "主动卖出",
  "The asset button beside the intervals opens the screener: every polled asset's taker flow over the window. Pick one to chart it, find a ticker in its box, or sort by a heading. Change is the busiest polled market's first to last close in the window. History is uneven by venue: Binance, Aster, Gate and Bitget publish weeks of it and OKX five days, while every other venue, spot books other than Binance's included, is counted from its live trades since 28 October 2026, so older bars sum fewer venues.":
    "时间间隔旁的资产按钮会打开筛选器：每个被采集资产在窗口内的主动成交流。选择一个即可绘制其图表，也可以在搜索框中查找代码，或点击列标题排序。涨跌幅为成交最活跃的被采集市场在窗口内从首个收盘价到最后一个收盘价的变化。各交易所的历史数据长短不一：Binance、Aster、Gate 和 Bitget 提供数周，OKX 提供五天；其他所有交易所（包括 Binance 以外的现货订单簿）自 2026 年 10 月 28 日起根据实时成交统计，因此较早的柱加总的交易所较少。",

  // web/funding-chart.ts
  "The funding chart is unavailable right now. The backtest below is unaffected.":
    "资金费率图表暂时无法显示。下方的回测不受影响。",
  "No stored funding for this window yet.": "此时间窗口内尚无已存储的资金费率。",
  Spread: "价差",
  "Funding by exchange, annualized · hourly": "各交易所资金费率（年化）· 每小时",
  "Funding by exchange, annualized · daily": "各交易所资金费率（年化）· 每日",
  "Funding APR by exchange over the window": "时间窗口内各交易所的资金费率年化",
  "Hover the chart to read every visible line at one moment.":
    "将鼠标悬停在图表上，可查看同一时刻每条可见曲线的数值。",
  "Signed log scale, so ordinary rates keep room beside extreme ones. Each line holds a rate until that exchange's next settlement; a break is time with no recorded funding, not a zero.":
    "采用带符号的对数刻度，使普通费率与极端费率都能清晰显示。每条曲线在该交易所下一次结算前保持当前费率；曲线中断表示该时段没有记录到资金费率，而不是零。",

  // web/sentiment.ts
  "No readings yet in this window.": "此时间窗口内尚无读数。",
  "Fear & greed: {score}, {label}": "恐惧与贪婪：{score}，{label}",
  "Fear and greed score reaches {score} ({label})": "恐惧与贪婪指数达到 {score}（{label}）",
  "{n} readings, every 30 minutes · {age} to now": "{n} 个读数，每 30 分钟一次 · 从{age}至今",
  "no data in window": "窗口内无数据",
  "Fear &amp; greed · updated {ago}": "恐惧与贪婪 · {ago}更新",
  "Fear &amp; greed": "恐惧与贪婪",
  component: "指标",
  reading: "读数",
  "percentile (30d, greed direction)": "百分位（30 天，贪婪方向）",
  "funding (OI-weighted APR)": "资金费率（按持仓量加权的年化）",
  "open interest": "持仓量",
  "liquidation skew (24h)": "爆仓偏向（24 小时）",
  "{pct} long-heavy": "{pct} 偏多头",
  "taker flow (24h)": "主动成交流（24 小时）",
  "{pct} net buy": "{pct} 净买入",
  "Score is the mean of four components, each a percentile rank against this book's own trailing 30-day history — not a fixed scale, so the same raw number reads differently in a quiet stretch than a volatile one. <b>Funding</b> and <b>open interest</b> run high-is-greedy (crowded, levered longs paying to hold). <b>Liquidation skew</b> is inverted before averaging: a book where longs are being forced out is fear, however unusual that reading looks against its own history. <b>Taker flow</b> is net aggressive buying over aggressive selling, last 24h. Computed every 30 minutes by the collector (belyjelli/profitlock-worker, <code>collector rank-eval</code>'s sibling <code>market sentiment</code> job); coverage for liquidations and taker flow is not venue-complete, so this is a proxy, not a market-wide guarantee.":
    "得分为四个指标的平均值，每个指标都是相对本市场自身过去 30 天历史的百分位排名 — 不是固定刻度，因此同样的原始数值在平静期和波动期的读数不同。<b>资金费率</b>和<b>持仓量</b>越高越贪婪（拥挤的杠杆多头在付费持仓）。<b>爆仓偏向</b>在平均之前先取反：多头被强制平仓的市场代表恐惧，无论这个读数相对其自身历史看起来多么反常。<b>主动成交流</b>为最近 24 小时主动买入超出主动卖出的净额。由采集器每 30 分钟计算一次（belyjelli/profitlock-worker，<code>collector rank-eval</code> 的同级任务 <code>market sentiment</code>）；爆仓和主动成交流的数据并未覆盖所有交易所，因此这只是一个代理指标，而非全市场的保证。",
  "A funding-market fear and greed score: OI-weighted funding, open interest, liquidation skew and taker flow, each ranked against its own 30-day history.":
    "资金费率市场的恐惧与贪婪指数：按持仓量加权的资金费率、持仓量、爆仓偏向和主动成交流，各自与其过去 30 天的历史进行排名。",
  "{month} {day} {time}–{end} {zone}": "{month}{day}日 {time}–{end} {zone}",
  "close, {market}": "收盘价，{market}",
  "open {open} · high {high} · low {low} · close {close}":
    "开 {open} · 高 {high} · 低 {low} · 收 {close}",
  "volume {usd}": "成交额 {usd}",
  "large taker buys {usd} ({n})": "大额主动买入 {usd}（{n} 笔）",
  "large taker sells {usd} ({n})": "大额主动卖出 {usd}（{n} 笔）",
  "no candle": "无 K 线",
  "{month} {day} {hours} {zone}": "{month}{day}日 {hours} {zone}",
  "{hours} {zone}": "{hours} {zone}",

  // web/kchart.ts: the trading chart on /cvd.
  "Loading older bars…": "正在加载更早的 K 线…",
  "Nothing older: taker flow is kept for {days} days.":
    "没有更早的数据：主动成交数据保留 {days} 天。",
  "Older bars did not load. Drag again to retry.": "更早的 K 线未能加载，再拖动一次可重试。",
  "drag to look back · wheel or pinch to zoom · hover a candle to read it":
    "拖动查看历史 · 滚轮或双指缩放 · 悬停 K 线查看数值",
  "Futures CVD": "合约 CVD",
  "Spot CVD": "现货 CVD",
  "Delta buy": "Delta 净买入",
  "Delta sell": "Delta 净卖出",
  "{asset} delta per bar, spot and futures net taker flow summed":
    "{asset} 每根柱的 Delta，即现货与合约主动成交净额之和",
  "No taker flow for {asset} in the last {window}. Only the ~500 assets deepest on {venues} are polled; pick one from the asset list above.":
    "最近 {window} 内没有 {asset} 的主动成交数据。只采集在 {venues} 上持仓量最大的约 500 个资产；请从上方的资产列表中选择一个。",
  "Price with cumulative volume delta under it: spot and futures taker buying against taker selling, their combined delta per bar, and where price and order flow disagree.":
    "价格及其下方的累计成交量差：现货与合约的主动买入与主动卖出对比、每根柱的合并 Delta，以及价格与订单流方向相反之处。",
  "Price, with cumulative volume delta (CVD) under it: {buys} less {sells}, in dollars, summed over every exchange we collect that lists the asset, with its USDT, USDC and USD markets counted as one. Futures CVD adds up the perpetuals on <b>{futures}</b>; spot CVD the spot books on <b>{spot}</b>. It covers the ~500 assets deepest by open interest and every commodity, index and currency pair, in 5-minute buckets. A divergence marks a window where price and flow pointed opposite ways; it describes what happened, not what happens next.":
    "价格，下方为累计成交量差（CVD）：{buys}减去{sells}，单位为美元，加总我们采集的所有上市该资产的交易所，其 USDT、USDC 和 USD 市场合并计算。合约 CVD 加总 <b>{futures}</b> 的永续合约；现货 CVD 加总 <b>{spot}</b> 的现货订单簿。覆盖持仓量最大的约 500 个资产以及所有商品、指数和货币对，粒度为 5 分钟。背离表示该时间窗口内价格与成交流方向相反；它描述的是已经发生的情况，而不是对后市的预测。",
  "Each key above the chart says how many venues its line sums for this asset; hover it for their names. Spot covers crypto and stocks: a stock's spot books are its tokenized shares (xStocks, Ondo and the like) on the collected exchanges, counted only while they trade at the stock's own price. Commodities and indices show futures only. Spot and futures each have a pane, because their sizes differ by an order of magnitude on most assets. The histogram under them is the delta: each bar's spot and futures net summed.":
    "图表上方的每个图例会显示其线条为该资产加总了多少个交易所；将鼠标悬停其上可查看名称。现货涵盖加密资产和股票：股票的现货订单簿是其在已采集交易所上的代币化股票（xStocks、Ondo 等），仅在其价格与该股票自身价格一致时计入。商品和指数只显示合约。现货与合约各占一个面板，因为在大多数资产上两者的规模相差一个数量级。下方的柱状图为 Delta：每根柱的现货净额与合约净额之和。",
  "Price is the busiest polled market's own candle. Each pane has its own scale, so where lines cross means nothing. Drag to look back, wheel or pinch to zoom, and hover a candle to read it in the box beside it; on a phone, tap.":
    "价格为成交最活跃的被采集市场自身的 K 线。每个面板有各自的刻度，因此线条在哪里交叉没有任何含义。拖动可回看历史，滚轮或双指缩放，将鼠标悬停在 K 线上即可在旁边的信息框中读取数值；在手机上请点击。",
  "futures net {net}": "合约净额 {net}",
  "spot net {net}": "现货净额 {net}",
  "delta {net}": "Delta {net}",
  "delta {net} ({pct} of volume)": "Delta {net}（占成交量 {pct}）",
  "CVD futures {futures}, spot {spot}": "CVD 合约 {futures}，现货 {spot}",
  Open: "开盘",
  High: "最高",
  Low: "最低",
  Futures: "合约",
  "Spot (Binance)": "现货（Binance）",
  // The Chart page's fund-flow dropdown (web/fund-flow.ts).
  "No spot book for this asset on the collected exchanges.":
    "已采集的交易所中没有该资产的现货盘口。",
  "No futures flow for this asset yet.": "该资产暂无合约资金流。",
  Time: "时间",
  "Taker buys in the window, in dollars": "窗口内主动买入额（美元）",
  "Inflow ($)": "流入（$）",
  "Taker sells in the window, in dollars": "窗口内主动卖出额（美元）",
  "Outflow ($)": "流出（$）",
  "Inflow less outflow": "流入减流出",
  "Net inflow ($)": "净流入（$）",
  "Net inflow against the window of the same length before it": "与前一个同长度窗口的净流入相比",
  "Net inflow change": "净流入变化",
  "Net inflow as a share of the asset's market cap": "净流入占该资产市值的比例",
  "F/M cap ratio": "资金/市值比",
  "Spot fund": "现货资金",
  "Spot books on {venues}": "{venues} 的现货盘口",
  "{count} venues": "{count} 个交易所",
  "Futures fund": "合约资金",
  "Perpetuals on {venues}": "{venues} 的永续合约",
  "Fund flow": "资金流向",
  "Inflow is taker buying and outflow taker selling, summed over each window back from the newest bucket every venue has published. Net inflow change compares the net with the window of the same length before it. F/M cap ratio is the net as a share of the asset's market cap (CoinGecko). A dash means the history does not reach back that far yet.":
    "流入为主动买入，流出为主动卖出，从所有交易所都已发布的最新时段往回累计每个窗口。净流入变化是与前一个同长度窗口的净流入相比。资金/市值比是净流入占该资产市值（CoinGecko）的比例。短横线表示历史数据尚不够长。",
  "Up to": "截至",

  // web/cvd.ts: the Detail view, the charted asset's own figures in place of the chart.
  "{ratio} of {volume} taker volume, {venues}": "占 {volume} 主动成交量的 {ratio}，{venues}",
  "Bullish divergence": "看涨背离",
  "Bearish divergence": "看跌背离",
  "No divergence": "无背离",
  "price {change}, futures flow {ratio} of volume; a flag needs both past {price}% and {flow}%":
    "价格 {change}，合约净流量占成交量 {ratio}；价格和流量需分别超过 {price}% 与 {flow}% 才标记",
  "{venue} spot": "{venue} 现货",
  "largest net buy and net sell by exchange": "按交易所的最大净买入和净卖出",
  "{n} markets, 24h volume {volume}": "{n} 个市场，24 小时成交量 {volume}",
  "weighted by open interest; {low} to {high} across markets":
    "按持仓量加权；各市场 {low} 至 {high}",
  "Market cap": "市值",
  "CoinGecko's, read hourly; crypto only": "来自 CoinGecko，每小时读取；仅限加密资产",
  "{interval} bars": "{interval} 柱",
  "Signal by window": "各时间窗口信号",
  "More on {asset}:": "{asset} 的更多页面：",
  "By exchange": "按交易所",
  "Back to the chart": "返回图表",
  "{asset}'s flow by window and by exchange, with its open interest and funding":
    "{asset} 按时间窗口和交易所的资金流，以及持仓量和资金费率",
  Detail: "详情",
  "Detail, beside Fund flow, puts the asset's own figures where the chart and the market's tiles are, over the same window: its futures and spot CVD, whether it diverged, the exchanges that bought and sold it most, its open interest, funding and market cap; then its signal over every interval's span, and its flow exchange by exchange. Chart brings the chart back.":
    "「资金流向」旁的「详情」会在图表和全市场卡片的位置，显示该资产在同一时间窗口内自己的数据：合约与现货 CVD、是否出现背离、买入和卖出最多的交易所、持仓量、资金费率和市值；其下是它在每个周期跨度上的信号，以及按交易所拆分的资金流。点「图表」即可回到图表。",
  // The Chart page's spot ETF flow pins (web/kchart.ts).
  "Spot ETF net inflow": "现货 ETF 净流入",
  "Spot ETF net outflow": "现货 ETF 净流出",
  "Counted: {funds}. Not read: {missing}, whose issuers block automated reads.":
    "已计入：{funds}。未读取：{missing}，其发行商阻止自动读取。",
  "pins: spot ETF net flow per trade day, at the 4 pm New York NAV":
    "图钉：每个交易日的现货 ETF 净流量，按纽约下午 4 点的净值计",
  "{date}, 4 pm New York close": "{date}，纽约下午 4 点收盘",
  "Not reported yet: {funds}": "尚未公布：{funds}",
  "Spot ETF net inflow so far": "现货 ETF 目前净流入",
  "Spot ETF net outflow so far": "现货 ETF 目前净流出",
  "{n} of {total} funds reported": "已公布 {n}/{total} 只基金",
  "{asset} chart: price and CVD": "{asset} 图表：价格与 CVD",
  "{asset} price with cumulative volume delta under it: spot and futures taker buying against taker selling across exchanges, and where price and order flow disagree.":
    "{asset} 价格及其下方的累计成交量差（CVD）：各交易所现货与合约的主动买入对比主动卖出，以及价格与订单流背离之处。",
  "{asset} · interbank rate · {n}-hour bars, {zone}":
    "{asset} · 银行间汇率 · 每根柱 {n} 小时，{zone}",
  "{asset} · interbank rate · {n}-minute bars, {zone}":
    "{asset} · 银行间汇率 · 每根柱 {n} 分钟，{zone}",
  "Last {window}: {from} to {to}": "最近 {window}：{from} 至 {to}",
  "No exchange trades {asset}, so it has no taker flow to sum: this is its interbank rate, quoted every five minutes. Last quote {age}.":
    "没有交易所交易 {asset}，因此没有可累计的主动成交流：这是它的银行间汇率，每五分钟报价一次。最新报价：{age}。",
  "interbank rate": "银行间汇率",
  "{asset} interbank rate over the last {window}": "{asset} 最近 {window} 的银行间汇率",
  "No exchange trades it: its interbank rate, with no taker flow":
    "没有交易所交易：仅有银行间汇率，无主动成交流",
  "rate only": "仅汇率",
  "{asset} chart: interbank rate": "{asset} 图表：银行间汇率",
  "{asset} interbank rate, quoted every five minutes. No exchange trades it, so it has no taker flow or CVD.":
    "{asset} 银行间汇率，每五分钟报价一次。没有交易所交易它，因此没有主动成交流或 CVD。",
  "A currency pair that no exchange trades, USD/CNY and USD/HKD among them, is listed with its interbank rate instead: quoted every five minutes, with no taker flow, so its row has no CVD and its chart is the rate alone.":
    "没有交易所交易的货币对（包括美元/人民币和美元/港元）改以银行间汇率列出：每五分钟报价一次，没有主动成交流，因此其行没有 CVD，图表只显示汇率。",
  "its interbank rate, quoted every five minutes": "其银行间汇率，每五分钟报价一次",
  "No exchange trades {asset}, so it has no taker flow to sum: this is its interbank rate, worked out from {first} and {second}, each quoted every five minutes. Older quote {age}.":
    "没有交易所交易 {asset}，因此没有可累计的主动成交流：这是它的银行间汇率，由 {first} 与 {second} 推算，两者均每五分钟报价一次。较旧的报价：{age}。",
  Currency: "货币",
  "quoted {age}": "报价于 {age}",
  Rate: "汇率",
  "bid {bid} · ask {ask}": "买价 {bid} · 卖价 {ask}",
  "spread {bps} bps": "点差 {bps} 个基点",
  "now {pct} of the way from the low to the high": "现处于从低点到高点的 {pct}",
  "24h range": "24 小时区间",
  "from the last quote that long ago": "相对于当时的最后一次报价",
  "Peg band": "联系汇率区间",
  "The HKMA buys Hong Kong dollars at {high} and sells them at {low}: now {pct} of the way to the weak side.":
    "香港金管局在 {high} 买入港元、在 {low} 卖出港元：目前处于弱方兑换保证的 {pct}。",
  "{price} in the band from {low} to {high}": "{price} 位于 {low} 至 {high} 的区间内",
  Peg: "挂钩汇率",
  "The UAE central bank holds the dirham at {peg} to the dollar: now {bps} bps from it.":
    "阿联酋央行将迪拉姆固定在 1 美元兑 {peg}：目前偏离 {bps} 个基点。",
  "No exchange trades it, so it is the product of two dollar rates, each quoted every five minutes.":
    "没有交易所交易它，因此它由两个美元汇率相乘得出，两者均每五分钟报价一次。",
  "Worked out from": "推算自",
  "The interbank rate, quoted every five minutes and held to the other sources.":
    "银行间汇率，每五分钟报价一次，并与其他来源核对。",
  Pair: "货币对",
  "Related pairs": "相关货币对",
  "Every other pair of {codes} on the site, priced from the same dollar rates, the biggest 24-hour move first.":
    "本站 {codes} 的所有其他货币对，由同样的美元汇率计算，按 24 小时变动幅度从大到小排列。",
  traded: "有交易",
  "Crypto fear and greed index from funding and liquidations":
    "加密货币恐惧与贪婪指数：基于资金费率与爆仓",
};
