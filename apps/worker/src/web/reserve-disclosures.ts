import { tr } from "./i18n";

// Dated reference snapshots. They are shown alongside the grade and never passed to the scorer.
const coinbase = {
  asOf: "2026-09-30",
  valueUsd: "$376.6B",
  url: "https://www.sec.gov/Archives/edgar/data/1679788/000167978826000122/coin-20260930.htm",
};

const kraken = {
  asOf: "2026-09-30",
  ratios: [
    ["BTC", "103.2%"],
    ["ETH", "100.7%"],
    ["SOL", "101.7%"],
    ["XRP", "102.7%"],
    ["ADA", "100.9%"],
    ["USDC", "105%+"],
    ["USDT", "105%+"],
    ["USDG", "103.9%"],
  ] as const,
  url: "https://www.kraken.com/proof-of-reserves",
};

export function reserveDisclosureId(venueId: string): string | undefined {
  if (venueId === "coinbase" || venueId === "kraken") return `reserve-disclosure-${venueId}`;
}

export function reserveDisclosure(venueId: string): string {
  const id = reserveDisclosureId(venueId);
  if (!id) return "";
  if (venueId === "coinbase") {
    return `<section id="${id}"><h3 class="cvd-h2">${tr("Coinbase custody disclosure")}</h3>
<p class="notes">${tr(
      "Coinbase Global reported {value} in crypto and payment stablecoins held or managed for customers as of {date}. This figure covers the company’s custody services and is shown for reference.",
      { value: coinbase.valueUsd, date: coinbase.asOf },
    )} <a href="${coinbase.url}">${tr("Coinbase SEC filing")}</a></p></section>`;
  }
  const ratios = kraken.ratios
    .map(([asset, ratio]) => `<span>${asset} <b>${ratio}</b></span>`)
    .join("");
  return `<section id="${id}"><h3 class="cvd-h2">${tr("Kraken proof of reserves")}</h3>
<p class="notes">${tr("Kraken reported these reserve ratios for covered assets as of {date}.", { date: kraken.asOf })} <a href="${kraken.url}">${tr("Kraken’s reserve report")}</a></p>
<div class="facts">${ratios}</div></section>`;
}
