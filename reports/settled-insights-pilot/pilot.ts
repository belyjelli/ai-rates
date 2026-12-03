// Run with Bun. All paths and the historical sample window are fixed for reproducibility.
import { backtestPair, type BacktestSettlement } from "../../packages/core/src/backtest";
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { join } from "node:path";

const dir = import.meta.dir;
const day = 86400000;
const start = Date.parse("2026-11-03T00:00:00Z");
const end = start + 30 * day;
const venues = ["Binance", "Bybit", "OKX"] as const;
function quantile(sorted: number[], q: number) {
  if (!sorted.length) return null;
  const pos = (sorted.length - 1) * q;
  return sorted[Math.floor(pos)] + (pos % 1) * (sorted[Math.ceil(pos)] - sorted[Math.floor(pos)]);
}
const sources: Record<string, string> = {};
const series: {name: string, values: (number | null)[]}[] = [];
const outcomes = [];
for (const asset of ["BTC", "ETH"]) {
  const daysByVenue = new Map<string, Map<number, BacktestSettlement[]>>();
  for (const venue of venues) {
    const url = {
      Binance: `https://fapi.binance.com/fapi/v1/fundingRate?symbol=${asset}USDT&startTime=${start}&endTime=${end - 1}&limit=1000`,
      Bybit: `https://api.bybit.com/v5/market/funding/history?category=linear&symbol=${asset}USDT&startTime=${start}&endTime=${end - 1}&limit=200`,
      OKX: `https://www.okx.com/api/v5/public/funding-rate-history?instId=${asset}-USDT-SWAP&after=${end}&limit=100`,
    }[venue];
    const key = asset + "-" + venue;
    sources[key] = url;
    const file = join(dir, key + ".json");
    const raw = existsSync(file) ? readFileSync(file,"utf8") : execFileSync("curl",["-q","-fsS","--retry","2","--max-time","20",url],{encoding:"utf8"});
    const payload = JSON.parse(raw);
    const rows = venue === "OKX" ? payload.data : venue === "Bybit" ? payload.result?.list : payload;
    if (!Array.isArray(rows) || !rows.length) throw Error("No history: " + key);
    const days = new Map<number, BacktestSettlement[]>();
    for (const row of rows) {
      const ts = Number(row.fundingTime ?? row.fundingRateTimestamp);
      if (!Number.isFinite(ts)) throw Error("Bad timestamp: " + key);
      if (ts < start || ts >= end) continue;
      const rateText = venue === "OKX" ? row.realizedRate : row.fundingRate;
      if (typeof rateText !== "string" || !rateText.trim() || !Number.isFinite(Number(rateText))) throw Error("Bad rate: " + key);
      const idx = Math.floor((ts-start)/day);
      const entries = days.get(idx) ?? [];
      entries.push({settledAt:ts,rate:Number(rateText),basisHours:8});
      days.set(idx,entries);
    }
    if (!days.size) throw Error("No overlapping days: " + key);
    writeFileSync(file,raw);
    daysByVenue.set(venue,days);
  }
  // Preselected direction for each venue combination, irrespective of observed rates.
  for (const [i,long] of venues.entries()) for (const short of venues.slice(i+1)) {
    const values = Array.from({length:30},(_,d) => {
      const fromMs = start + d*day;
      const legs = [long,short].map(venueId => ({
        venueId, venueSymbol: asset, settlements: [...(daysByVenue.get(venueId)?.get(d) ?? [])].sort((a,b)=>a.settledAt-b.settledAt)
      }));
      // Pilot universe has eight-hour funding. Require each expected slot once on both legs.
      if (!legs.every(l=>l.settlements.length===3 && l.settlements.every((s,k)=>Math.abs(s.settledAt-fromMs-k*day/3)<60000))) return null;
      return backtestPair({long:legs[0], short:legs[1],sizeUsd:10000,fees:{longTakerBps:5,shortTakerBps:5},fromMs,toMs:fromMs+day}).netAfterCostsUsd;
    });
    const name = asset+" long "+long+" / short "+short;
    const sorted = values.filter((n): n is number => n!==null).sort((a,b)=>a-b);
    outcomes.push({name,completeDays:sorted.length,positiveDays:sorted.filter(n=>n>0).length,p10:quantile(sorted,0.1),p50:quantile(sorted,0.5),p90:quantile(sorted,0.9)});
    series.push({name,values});
  }
}
const output = {start:new Date(start).toISOString(),endExclusive:new Date(end).toISOString(),sizeUsdPerLeg:10000,takerFeeBpsPerFill:5,holdingPeriod:"one UTC day", sources, outcomes,series};
writeFileSync(join(dir,"sample.json"),JSON.stringify(output,null,2)+"\n");
console.table(outcomes);
