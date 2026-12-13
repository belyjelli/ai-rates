/**
 * Russian for the chart pages and their readouts: web/cvd.ts, web/kchart.ts, web/sentiment.ts,
 * web/funding-chart.ts and web/slot-chart.ts (web/rail.ts has no words of its own). Glossary and
 * style: ./index.ts.
 *
 * Terms: cumulative volume delta кумулятивная дельта объёма (CVD left as written), taker flow поток
 * тейкеров, net нетто, bar бар, candle свеча, divergence дивергенция, crosshair перекрестие, window
 * окно. Dates put the day first, as Russian does ("16 окт"), with short genitive month names.
 *
 * Keys shared with the liquidations part (months, dates, "Window", the hover hints) carry the same
 * translation there, which i18n.test.ts holds.
 */

import type { Catalog } from "../../i18n";

export const charts: Catalog = {
  // The mentions panel of the Chart page (web/mentions.ts). Keys shared with the liquidations part
  // carry the same translation there.
  Mentions: "Упоминания",
  "Posts that mention {asset} and spot ETF flows. For signed-in members.":
    "Записи, в которых упоминается {asset}, и потоки спотовых ETF, с отметками на его графике. Для вошедших участников.",
  "Spot ETFs": "Спотовые ETF",
  "Spot ETF flows: {n}, newest first": "Потоки спотовых ETF: {n}, сначала новые",
  "Spot ETF flows are open to every signed-in member. Posts from market accounts need any active grant: Insights, API or an eligible capital band.":
    "Потоки спотовых ETF доступны каждому вошедшему участнику. Для записей рыночных аккаунтов нужен любой активный доступ: Insights, API или подходящий капитальный уровень.",
  "Loading mentions…": "Загружаем упоминания…",
  "For members": "Для участников",
  "Mentions are for signed-in members.": "Упоминания доступны вошедшим участникам.",
  "Log in to your member account, then open mentions.":
    "Войдите в аккаунт участника, затем откройте упоминания.",
  "Create a free account": "Создать бесплатный аккаунт",
  "Log in": "Войдите",
  "Mentions need an active paid plan.": "Для упоминаний нужен активный платный тариф.",
  "Membership upgrades": "Платные тарифы членства",
  "Mentions are unavailable right now. Try again shortly.":
    "Упоминания временно недоступны. Повторите попытку позже.",
  "No mentions of this asset in the last {days} days.":
    "За последние {days} дн. упоминаний этого актива нет.",
  "Show mentions on the chart": "Показывать упоминания на графике",
  "Mentions: {n}, newest first": "Упоминаний: {n}, сначала новые",
  "Mentions of {asset}": "Упоминания {asset}",
  "Show this mention on the chart": "Показать это упоминание на графике",
  "View post": "Открыть пост",
  "Thai premium": "Премия в Таиланде",
  "The premium compares Bitkub’s midpoint with Coinbase USDT/USD × interbank USD/THB, before fees.":
    "Премия рассчитывается сравнением средней цены между лучшими заявками на Bitkub с произведением курса USDT/USD на Coinbase и межбанковского курса USD/THB, без учёта комиссий.",
  "Waiting for fresh quotes.": "Ожидаются свежие котировки.",
  // Dates on the axes and in the hover readouts; the month names are marked in web/slot-chart.ts.
  Jan: "янв",
  Feb: "фев",
  Mar: "мар",
  Apr: "апр",
  May: "мая",
  Jun: "июн",
  Jul: "июл",
  Aug: "авг",
  Sep: "сен",
  Oct: "окт",
  Nov: "ноя",
  Dec: "дек",
  "{month} {day}": "{day} {month}",
  "{month} {day} {time} {zone}": "{day} {month} {time} {zone}",

  // web/slot-chart.ts: the hover readouts of the CVD and longs-vs-shorts charts.
  "{low} – {high} ({pct} from the mark)": "{low} – {high} ({pct} от цены маркировки)",
  "longs liquidate here: {usd} ({n})": "здесь ликвидируются лонги: {usd} ({n})",
  "shorts liquidate here: {usd} ({n})": "здесь ликвидируются шорты: {usd} ({n})",
  "{n} position": "{n} позиция",
  "no whale liquidates here": "здесь не ликвидируется ни один кит",
  "{usd} of longs liquidate between here and the mark":
    "между этим уровнем и ценой маркировки ликвидируется лонгов на {usd}",
  "{usd} of shorts liquidate between the mark and here":
    "между ценой маркировки и этим уровнем ликвидируется шортов на {usd}",
  Cursor: "Курсор",
  cursor: "курсор",
  bar: "бар",
  cross: "кросс",
  "Light up the bar under the pointer": "Подсвечивать бар под указателем",
  "Dashed crosshair at the pointer, with the value there on each axis":
    "Пунктирное перекрестие у указателя со значениями на обеих осях",
  "no flow recorded": "поток не записан",
  "close {price}": "закрытие {price}",
  "close {price} ({pct} since start)": "закрытие {price} ({pct} с начала окна)",
  "bought {usd}": "куплено {usd}",
  "sold {usd}": "продано {usd}",
  "net {net}": "нетто {net}",
  "net {net} ({pct} of volume)": "нетто {net} ({pct} объёма)",
  "nothing force-closed": "принудительных закрытий нет",
  "longs closed {usd}": "ликвидации лонгов {usd}",
  "shorts closed {usd}": "ликвидации шортов {usd}",
  "longs − shorts {diff}": "лонги − шорты {diff}",
  even: "поровну",
  "longs heavier, {pct}%": "перевес лонгов, {pct}%",
  "shorts heavier, {pct}%": "перевес шортов, {pct}%",
  "{n} liquidation": "{n} ликвидация",
  "{n} liquidations": "ликвидаций: {n}",
  "{when} (still filling)": "{when} (ещё набирается)",

  // web/cvd.ts: the chart.
  "{asset} · cumulative volume delta · {n}-hour bars, {zone}":
    "{asset} · кумулятивная дельта объёма · бары по {n} ч, {zone}",
  "{asset} · cumulative volume delta · {n}-minute bars, {zone}":
    "{asset} · кумулятивная дельта объёма · бары по {n} мин, {zone}",
  "{asset} futures taker CVD, last {window}: {cvd}. Market buyers {bought} vs sellers {sold}.":
    "CVD тейкеров фьючерсов по {asset} за {window}: {cvd}. Рыночные покупатели {bought}, продавцы {sold}.",
  "{asset}, last {window}: futures CVD {futures}, spot CVD {spot}, delta {delta}.":
    "{asset} за {window}: CVD фьючерсов {futures}, CVD спота {spot}, дельта {delta}.",
  "Last {window}": "За {window}",
  "Loading {interval} bars…": "Загрузка баров {interval}…",
  "Loading {asset}…": "Загрузка {asset}…",
  "Not available yet: there is not enough history for {interval} bars":
    "Пока недоступно: истории не хватает для баров {interval}",
  "Not available yet": "Пока недоступно",
  Price: "Цена",
  "Net buy": "Нетто-покупки",
  "Net sell": "Нетто-продажи",
  "hover or tap a bar to read it": "наведите или нажмите на бар, чтобы увидеть значение",
  "{asset} bars; arrow keys read one at a time": "Бары {asset}; стрелки читают по одному",
  "{asset} price and cumulative volume delta over the last {window}":
    "Цена {asset} и кумулятивная дельта объёма за {window}",
  "{asset} net taker flow per bar": "Нетто-поток тейкеров {asset} по барам",

  // web/cvd.ts: tiles, controls and the screener table.
  Volume: "Объём",
  CVD: "CVD",
  "CVD / volume": "CVD / объём",
  Change: "Изменение",
  "CVD breadth": "Ширина CVD",
  "of {n} assets with net taker buying": "активов с нетто-покупками тейкеров (всего: {n})",
  "Bullish divergences": "Бычьи дивергенции",
  "price down ≥{price}%, takers net buying ≥{flow}% of volume":
    "цена упала на ≥{price}%, нетто-покупки тейкеров ≥{flow}% объёма",
  "Bearish divergences": "Медвежьи дивергенции",
  "price up ≥{price}%, takers net selling ≥{flow}% of volume":
    "цена выросла на ≥{price}%, нетто-продажи тейкеров ≥{flow}% объёма",
  "Top CVD flows": "Крупнейшие потоки CVD",
  "largest net buy / net sell": "крупнейшие нетто-покупки / нетто-продажи",
  Window: "Период",
  "bullish div": "бычья див.",
  "bearish div": "медвежья див.",
  "Search symbol": "Поиск тикера",
  Find: "Найти",
  "Pick an asset to chart": "Выберите актив для графика",
  "{n} assets": "активов: {n}",
  "No asset matches.": "Нет подходящих активов.",
  "No taker flow has been collected in the last {window}. Collection polls each venue every five minutes; a new deployment backfills about a week within its first hour.":
    "За {window} поток тейкеров не собран. Сборщик опрашивает каждую биржу раз в пять минут; новое развёртывание за первый час догружает около недели истории.",
  Asset: "Актив",
  "Reference market's first close to last close in the window":
    "От первого до последнего закрытия опорного рынка в окне",
  "Taker buys less taker sells, in dollars, summed over the polled venues":
    "Покупки тейкеров минус продажи тейкеров в долларах, сумма по опрашиваемым биржам",
  "CVD as a share of the window's taker volume": "CVD как доля объёма тейкеров за окно",
  "Taker buys plus taker sells, in dollars": "Покупки плюс продажи тейкеров в долларах",
  "Polled venues with flow for this asset": "Опрашиваемые биржи с потоком по этому активу",
  Venues: "Биржи",
  "Price and flow disagreeing by more than the divergence thresholds in the tiles":
    "Цена и поток расходятся сильнее порогов дивергенции, указанных в плашках",
  Signal: "Сигнал",
  "No live market lists {asset}, so there is no flow to chart.":
    "Ни один действующий рынок не торгует {asset}, поэтому потока для графика нет.",
  "Newest bucket {age}.": "Последний интервал — {age}.",
  "The venues that publish statistics release each 5-minute bucket after it closes, so the newest bar holds only the live tapes for a few minutes.":
    "Биржи, публикующие статистику, выпускают каждый 5-минутный интервал после его закрытия, поэтому несколько минут последний бар содержит только живые ленты сделок.",

  // web/cvd.ts: the page.
  "taker buys": "покупки тейкеров",
  "taker sells": "продажи тейкеров",
  "The asset button beside the intervals opens the screener: every polled asset's taker flow over the window. Pick one to chart it, find a ticker in its box, or sort by a heading. Change is the busiest polled market's first to last close in the window. History is uneven by venue: Binance, Aster, Gate and Bitget publish weeks of it and OKX five days, while every other venue, spot books other than Binance's included, is counted from its live trades since 28 October 2026, so older bars sum fewer venues.":
    "Кнопка актива рядом с интервалами открывает скринер: поток тейкеров за окно по каждому опрашиваемому активу. Выберите актив, чтобы построить его график, найдите тикер в поле поиска или отсортируйте по заголовку. Изменение — от первого до последнего закрытия самого активного из опрашиваемых рынков в окне. Глубина истории у бирж разная: Binance, Aster, Gate и Bitget публикуют её за несколько недель, OKX — за пять дней, а все остальные биржи, включая спотовые книги кроме Binance, считаются по живым сделкам с 28 октября 2026 года, поэтому старые бары суммируют меньше бирж.",

  // web/funding-chart.ts
  "The funding chart is unavailable right now. The backtest below is unaffected.":
    "График фандинга сейчас недоступен. Бэктест ниже работает как обычно.",
  "No stored funding for this window yet.": "Для этого окна сохранённого фандинга пока нет.",
  Spread: "Спред",
  "Funding by exchange, annualized · hourly": "Фандинг по биржам, годовых · по часам",
  "Funding by exchange, annualized · daily": "Фандинг по биржам, годовых · по дням",
  "Funding APR by exchange over the window": "Фандинг (APR) по биржам за окно",
  "Hover the chart to read every visible line at one moment.":
    "Наведите на график, чтобы прочитать все видимые линии в один момент.",
  "Signed log scale, so ordinary rates keep room beside extreme ones. Each line holds a rate until that exchange's next settlement; a break is time with no recorded funding, not a zero.":
    "Логарифмическая шкала со знаком, чтобы обычным ставкам хватало места рядом с экстремальными. Каждая линия держит ставку до следующей выплаты на своей бирже; разрыв — время без записанного фандинга, а не ноль.",

  // web/sentiment.ts
  "No readings yet in this window.": "В этом окне пока нет показаний.",
  "Fear & greed: {score}, {label}": "Страх и жадность: {score}, {label}",
  "Fear and greed score reaches {score} ({label})":
    "Индекс страха и жадности достигает {score} ({label})",
  "{n} readings, every 30 minutes · {age} to now":
    "показаний: {n}, раз в 30 минут · первое — {age}",
  "No data in window": "нет данных в окне",
  "Fear &amp; greed · updated {ago}": "Страх и жадность · обновлено {ago}",
  "Fear &amp; greed": "Страх и жадность",
  component: "компонент",
  reading: "значение",
  "percentile (30d, greed direction)": "перцентиль (30 д, в сторону жадности)",
  "funding (OI-weighted APR)": "фандинг (APR, взвешенный по OI)",
  "open interest": "открытый интерес",
  "liquidation skew (24h)": "перекос ликвидаций (24 ч)",
  "{pct} long-heavy": "{pct} с перевесом лонгов",
  "taker flow (24h)": "поток тейкеров (24 ч)",
  "{pct} net buy": "{pct} нетто-покупки",
  "Score is the mean of four components, each a percentile rank against this book's own trailing 30-day history — not a fixed scale, so the same raw number reads differently in a quiet stretch than a volatile one. <b>Funding</b> and <b>open interest</b> run high-is-greedy (crowded, levered longs paying to hold). <b>Liquidation skew</b> is inverted before averaging: a book where longs are being forced out is fear, however unusual that reading looks against its own history. <b>Taker flow</b> is net aggressive buying over aggressive selling, last 24h. Computed every 30 minutes by the collector (belyjelli/profitlock-worker, <code>collector rank-eval</code>'s sibling <code>market sentiment</code> job); coverage for liquidations and taker flow is not venue-complete, so this is a proxy, not a market-wide guarantee.":
    "Индекс — среднее четырёх компонентов, каждый из которых — перцентильный ранг относительно собственной истории этого рынка за последние 30 дней. Это не фиксированная шкала, поэтому одно и то же исходное число в спокойный период читается иначе, чем в волатильный. Для <b>фандинга</b> и <b>открытого интереса</b> чем выше, тем больше жадности (скученные лонги с плечом платят за удержание позиции). <b>Перекос ликвидаций</b> перед усреднением инвертируется: рынок, где лонги принудительно выбивает, — это страх, как бы необычно ни выглядело это значение на фоне собственной истории. <b>Поток тейкеров</b> — перевес агрессивных покупок над агрессивными продажами за последние 24 ч. Считается сборщиком каждые 30 минут (belyjelli/profitlock-worker, задача <code>market sentiment</code>, соседняя с <code>collector rank-eval</code>); ликвидации и поток тейкеров собираются не со всех бирж, поэтому это приближённый показатель, а не гарантия по всему рынку.",
  "A funding-market fear and greed score: OI-weighted funding, open interest, liquidation skew and taker flow, each ranked against its own 30-day history.":
    "Индекс страха и жадности рынка фандинга: фандинг, взвешенный по OI, открытый интерес, перекос ликвидаций и поток тейкеров, каждый ранжирован относительно своей истории за 30 дней.",
  "{month} {day} {time}–{end} {zone}": "{day} {month} {time}–{end} {zone}",
  "close, {market}": "закрытие, {market}",
  "open {open} · high {high} · low {low} · close {close}":
    "откр. {open} · макс. {high} · мин. {low} · закр. {close}",
  "volume {usd}": "объём {usd}",
  "large taker buys {usd} ({n})": "крупные покупки тейкеров {usd} ({n})",
  "large taker sells {usd} ({n})": "крупные продажи тейкеров {usd} ({n})",
  "no candle": "нет свечи",
  "{month} {day} {hours} {zone}": "{day} {month} {hours} {zone}",
  "{hours} {zone}": "{hours} {zone}",

  // web/kchart.ts: the trading chart on /cvd.
  "Loading older bars…": "Загрузка более ранних баров…",
  "Nothing older: taker flow is kept for {days} days.":
    "Раньше ничего нет: поток тейкеров хранится {days} дн.",
  "Older bars did not load. Drag again to retry.":
    "Более ранние бары не загрузились. Потяните ещё раз, чтобы повторить.",
  "Drag to look back · wheel or pinch to zoom · hover a candle to read it":
    "тяните, чтобы смотреть назад · колесо или щипок — масштаб · наведите на свечу, чтобы прочитать",
  "Futures CVD": "CVD фьючерсов",
  "Spot CVD": "CVD спота",
  "Delta buy": "Дельта: покупки",
  "Delta sell": "Дельта: продажи",
  "{asset} delta per bar, spot and futures net taker flow summed":
    "Дельта {asset} по барам: сумма нетто-потоков тейкеров спота и фьючерсов",
  "No taker flow for {asset} in the last {window}. Only the ~500 assets deepest on {venues} are polled; pick one from the asset list above.":
    "За {window} потока тейкеров по {asset} нет. Опрашиваются только ~500 самых ликвидных активов на {venues}; выберите актив из списка выше.",
  "Price with cumulative volume delta under it: spot and futures taker buying against taker selling, their combined delta per bar, and where price and order flow disagree.":
    "Цена и под ней кумулятивная дельта объёма: покупки тейкеров против продаж на споте и фьючерсах, их общая дельта по барам и места, где цена и поток ордеров расходятся.",
  "Price, with cumulative volume delta (CVD) under it: {buys} less {sells}, in dollars, summed over every exchange we collect that lists the asset, with its USDT, USDC and USD markets counted as one. Futures CVD adds up the perpetuals on <b>{futures}</b>; spot CVD the spot books on <b>{spot}</b>. It covers the ~500 assets deepest by open interest and every commodity, index and currency pair, in 5-minute buckets. A divergence marks a window where price and flow pointed opposite ways; it describes what happened, not what happens next.":
    "Цена, а под ней кумулятивная дельта объёма (CVD): {buys} минус {sells}, в долларах, по всем собираемым биржам, где торгуется актив, причём его рынки в USDT, USDC и USD считаются одним. CVD фьючерсов складывает бессрочные фьючерсы на <b>{futures}</b>; CVD спота — спотовые книги на <b>{spot}</b>. Охвачены ~500 активов с наибольшим открытым интересом и все товары, индексы и валютные пары, с шагом 5 минут. Дивергенция отмечает окно, в котором цена и поток шли в разные стороны; она описывает то, что произошло, а не то, что будет дальше.",
  "Each key above the chart says how many venues its line sums for this asset; hover it for their names. Spot covers crypto and stocks: a stock's spot books are its tokenized shares (xStocks, Ondo and the like) on the collected exchanges, counted only while they trade at the stock's own price. Commodities and indices show futures only. Spot and futures each have a pane, because their sizes differ by an order of magnitude on most assets. The histogram under them is the delta: each bar's spot and futures net summed.":
    "Каждая подпись над графиком показывает, сколько бирж суммирует её линия для этого актива; наведите на неё, чтобы увидеть их названия. Спот есть у криптоактивов и акций: спотовые книги акции — её токенизированные акции (xStocks, Ondo и подобные) на собираемых биржах, и они учитываются, только пока торгуются по цене самой акции. Для товаров и индексов показаны только фьючерсы. У спота и фьючерсов по отдельной панели, потому что на большинстве активов их объёмы различаются на порядок. Гистограмма под ними — дельта: сумма нетто спота и фьючерсов за каждый бар.",
  "Price is the busiest polled market's own candle. Each pane has its own scale, so where lines cross means nothing. Drag to look back, wheel or pinch to zoom, and hover a candle to read it in the box beside it; on a phone, tap.":
    "Цена — собственные свечи самого активного из опрашиваемых рынков. У каждой панели своя шкала, поэтому пересечение линий ничего не значит. Перетащите, чтобы заглянуть в прошлое, колесом или щипком меняйте масштаб, наведите на свечу, чтобы прочитать её в окне рядом; на телефоне нажмите.",
  "futures net {net}": "нетто фьючерсов {net}",
  "spot net {net}": "нетто спота {net}",
  "delta {net}": "дельта {net}",
  "delta {net} ({pct} of volume)": "дельта {net} ({pct} объёма)",
  "CVD futures {futures}, spot {spot}": "CVD: фьючерсы {futures}, спот {spot}",
  Open: "Открытие",
  High: "Максимум",
  Low: "Минимум",
  Futures: "Фьючерсы",
  "Spot (Binance)": "Спот (Binance)",
  // The Chart page's fund-flow dropdown (web/fund-flow.ts).
  "No spot book for this asset on the collected exchanges.":
    "Ни на одной из собираемых бирж нет спотового стакана по этому активу.",
  "No futures flow for this asset yet.": "По этому активу пока нет потока фьючерсов.",
  Time: "Время",
  "Taker buys in the window, in dollars": "Покупки тейкеров за окно, в долларах",
  "Inflow ($)": "Приток ($)",
  "Taker sells in the window, in dollars": "Продажи тейкеров за окно, в долларах",
  "Outflow ($)": "Отток ($)",
  "Inflow less outflow": "Приток минус отток",
  "Net inflow ($)": "Чистый приток ($)",
  "Net inflow against the window of the same length before it":
    "Чистый приток против предыдущего окна той же длины",
  "Net inflow change": "Изменение чистого притока",
  "Net inflow as a share of the asset's market cap":
    "Чистый приток как доля рыночной капитализации актива",
  "F/M cap ratio": "Поток/капитализация",
  "Spot fund": "Спотовые средства",
  "Spot books on {venues}": "Спотовые стаканы на {venues}",
  "{count} venues": "бирж: {count}",
  "Futures fund": "Фьючерсные средства",
  "Perpetuals on {venues}": "Бессрочные фьючерсы на {venues}",
  "Fund flow": "Денежный поток",
  "Inflow is taker buying and outflow taker selling, summed over each window back from the newest bucket every venue has published. Net inflow change compares the net with the window of the same length before it. F/M cap ratio is the net as a share of the asset's market cap (CoinGecko). A dash means the history does not reach back that far yet.":
    "Приток — покупки тейкеров, отток — продажи тейкеров, суммированные за каждое окно назад от последнего интервала, опубликованного всеми биржами. Изменение чистого притока сравнивает его с предыдущим окном той же длины. Поток/капитализация — чистый приток как доля рыночной капитализации актива (CoinGecko). Прочерк значит, что история ещё не дотягивается до этого окна.",
  "Up to": "По состоянию на",

  // web/cvd.ts: the Detail view, the charted asset's own figures in place of the chart.
  "{ratio} of {volume} taker volume, {venues}": "{ratio} от объёма тейкеров {volume}, {venues}",
  "Bullish divergence": "Бычья дивергенция",
  "Bearish divergence": "Медвежья дивергенция",
  "No divergence": "Нет дивергенции",
  "price {change}, futures flow {ratio} of volume; a flag needs both past {price}% and {flow}%":
    "цена {change}, поток фьючерсов {ratio} объёма; флаг ставится, когда превышены и {price}%, и {flow}%",
  "{venue} spot": "{venue} спот",
  "largest net buy and net sell by exchange": "крупнейшие нетто-покупки и нетто-продажи по биржам",
  "{n} markets, 24h volume {volume}": "рынков: {n}, объём за 24 ч {volume}",
  "weighted by open interest; {low} to {high} across markets":
    "взвешено по открытому интересу; от {low} до {high} по рынкам",
  "Market cap": "Капитализация",
  "CoinGecko's, read hourly; crypto only": "по данным CoinGecko, раз в час; только криптовалюты",
  "{interval} bars": "бары {interval}",
  "Signal by window": "Сигнал по периодам",
  "More on {asset}:": "Ещё о {asset}:",
  "By exchange": "По биржам",
  "Back to the chart": "Назад к графику",
  "{asset}'s flow by window and by exchange, with its open interest and funding":
    "Потоки {asset} по периодам и биржам, открытый интерес и фандинг",
  Detail: "Детали",
  "Detail, beside Fund flow, puts the asset's own figures where the chart and the market's tiles are, over the same window: its futures and spot CVD, whether it diverged, the exchanges that bought and sold it most, its open interest, funding and market cap; then its signal over every interval's span, and its flow exchange by exchange. Chart brings the chart back.":
    "Кнопка «Детали» рядом с кнопкой «Денежный поток» показывает на месте графика и плиток рынка собственные цифры актива за тот же период: CVD фьючерсов и спота, была ли дивергенция, биржи с крупнейшими нетто-покупками и нетто-продажами, открытый интерес, фандинг и капитализацию; ниже — сигнал по периоду каждого интервала и поток по биржам. «График» возвращает график.",
  // The Chart page's spot ETF flow pins (web/kchart.ts).
  "Spot ETF net inflow": "Чистый приток в спотовые ETF",
  "Spot ETF net outflow": "Чистый отток из спотовых ETF",
  "Counted: {funds}. Not read: {missing}, whose issuers block automated reads.":
    "Учтены: {funds}. Не читаются: {missing} — их эмитенты блокируют автоматическое чтение.",
  "pins: spot ETF net flow per trade day, at the 4 pm New York NAV":
    "метки: чистый поток спотовых ETF за торговый день, по NAV на 16:00 Нью-Йорка",
  "{date}, 4 pm New York close": "{date}, закрытие в 16:00 по Нью-Йорку",
  "Not reported yet: {funds}": "Ещё не опубликовали: {funds}",
  "Spot ETF net inflow so far": "Чистый приток в спотовые ETF на данный момент",
  "Spot ETF net outflow so far": "Чистый отток из спотовых ETF на данный момент",
  "{n} of {total} funds reported": "отчитались {n} из {total} фондов",
  "{asset} chart: price and CVD": "График {asset}: цена и CVD",
  "{asset} price with cumulative volume delta under it: spot and futures taker buying against taker selling across exchanges, and where price and order flow disagree.":
    "Цена {asset} с кумулятивной дельтой объёма (CVD) под ней: покупки и продажи тейкеров на споте и фьючерсах всех бирж и места, где цена и поток ордеров расходятся.",
  "{asset} · interbank rate · {n}-hour bars, {zone}":
    "{asset} · межбанковский курс · бары по {n} ч, {zone}",
  "{asset} · interbank rate · {n}-minute bars, {zone}":
    "{asset} · межбанковский курс · бары по {n} мин, {zone}",
  "Last {window}: {from} to {to}": "За {window}: с {from} до {to}",
  "No exchange trades {asset}, so it has no taker flow to sum: this is its interbank rate, quoted every five minutes. Last quote {age}.":
    "{asset} не торгуется ни на одной бирже, поэтому суммировать нечего: это его межбанковский курс с котировкой каждые пять минут. Последняя котировка — {age}.",
  "interbank rate": "межбанковский курс",
  "{asset} interbank rate over the last {window}": "Межбанковский курс {asset} за {window}",
  "No exchange trades it: its interbank rate, with no taker flow":
    "Не торгуется на биржах: только межбанковский курс, без потока тейкеров",
  "rate only": "только курс",
  "{asset} chart: interbank rate": "График {asset}: межбанковский курс",
  "{asset} interbank rate, quoted every five minutes. No exchange trades it, so it has no taker flow or CVD.":
    "Межбанковский курс {asset} с котировкой каждые пять минут. На биржах не торгуется, поэтому нет ни потока тейкеров, ни CVD.",
  "A currency pair that no exchange trades, USD/CNY and USD/HKD among them, is listed with its interbank rate instead: quoted every five minutes, with no taker flow, so its row has no CVD and its chart is the rate alone.":
    "Валютная пара, которой не торгует ни одна биржа (в том числе USD/CNY и USD/HKD), показана по межбанковскому курсу: котировка каждые пять минут, потока тейкеров нет, поэтому в её строке нет CVD, а график — только курс.",
  "its interbank rate, quoted every five minutes":
    "межбанковский курс с котировкой каждые пять минут",
  "No exchange trades {asset}, so it has no taker flow to sum: this is its interbank rate, worked out from {first} and {second}, each quoted every five minutes. Older quote {age}.":
    "{asset} не торгуется ни на одной бирже, поэтому суммировать нечего: это его межбанковский курс, рассчитанный из {first} и {second}, каждый с котировкой каждые пять минут. Более старая котировка — {age}.",
  Currency: "Валюта",
  "quoted {age}": "котировка {age}",
  Rate: "Курс",
  "bid {bid} · ask {ask}": "бид {bid} · аск {ask}",
  "spread {bps} bps": "спред {bps} б.п.",
  "now {pct} of the way from the low to the high": "сейчас на {pct} пути от минимума к максимуму",
  "24h range": "Диапазон за 24 ч",
  "from the last quote that long ago": "от последней котировки на тот момент",
  "Peg band": "Коридор привязки",
  "The HKMA buys Hong Kong dollars at {high} and sells them at {low}: now {pct} of the way to the weak side.":
    "HKMA покупает гонконгские доллары по {high} и продаёт по {low}: сейчас {pct} пути к слабой границе.",
  "{price} in the band from {low} to {high}": "{price} в коридоре от {low} до {high}",
  Peg: "Привязка",
  "The UAE central bank holds the dirham at {peg} to the dollar: now {bps} bps from it.":
    "Центробанк ОАЭ держит дирхам на уровне {peg} за доллар: сейчас отклонение {bps} б.п.",
  "No exchange trades it, so it is the product of two dollar rates, each quoted every five minutes.":
    "На биржах не торгуется, поэтому это произведение двух долларовых курсов, каждый с котировкой каждые пять минут.",
  "Worked out from": "Рассчитан из",
  "The interbank rate, quoted every five minutes and held to the other sources.":
    "Межбанковский курс, котировка каждые пять минут, сверяется с другими источниками.",
  Pair: "Пара",
  "Related pairs": "Связанные пары",
  "Every other pair of {codes} on the site, priced from the same dollar rates, the biggest 24-hour move first.":
    "Все остальные пары {codes} на сайте, из тех же долларовых курсов, по убыванию изменения за 24 часа.",
  traded: "торгуется",
  "Crypto fear and greed index from funding and liquidations":
    "Индекс страха и жадности криптовалют по фандингу и ликвидациям",
};
