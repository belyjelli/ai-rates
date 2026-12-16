import { expect, test } from "bun:test";
import { routeLocale } from "../web/locale-path";
import { comparison, settledCard } from "../web/settled-insights";
import { handleInsights, type Study } from "./settled-insights";

const row = {
  asset: "BTC",
  long: ["binance", "BTCUSDT"],
  short: ["bybit", "BTCUSDT"],
  observed_on: ["binance", "BTCUSDT"],
  forward_hours: 8,
  observed_hours: 45,
  liquidated_side: "long",
  threshold_usd: 5000,
  fees_usd: 20,
  high_hours: 7,
  other_hours: 21,
  high_median_net_usd: -18,
  other_median_net_usd: -24,
} satisfies Study["rows"][number];
const study: Study = {
  version: 1,
  snapshot: "a".repeat(64),
  from_epoch: 0,
  until_epoch: 172800,
  observation: "hour",
  quantile: 0.75,
  fee_bps_per_fill: { binance: 5, bybit: 5 },
  size_usd_per_leg: 10000,
  rows: [row, { ...row, forward_hours: 24, high_hours: 0, high_median_net_usd: null }],
};
const pass = "P".repeat(43);
const api = { authorization: `Bearer plk_live_${pass}` };
const web = { "x-live-pass": pass };
function call(path: string, headers: Record<string, string>, allowed: boolean, onRead = () => {}) {
  return handleInsights(new Request(`https://airrates.net${path}`, { headers }), {
    locale: "en",
    read: async (hash, apiAccess) => {
      expect(hash).toMatch(/^[a-f0-9]{64}$/);
      expect(apiAccess).toBe(path.startsWith("/v1/"));
      if (!allowed) return null;
      onRead();
      return study;
    },
    limit: async () => true,
  });
}

test("public and denied requests cannot read the premium artifact", async () => {
  const denied = () => {
    throw Error("premature paid read");
  };
  for (const [url, headers, status] of [
    ["/insights", {}, 200],
    ["/insights", web, 403],
    ["/v1/insights", web, 401],
    ["/v1/insights", api, 403],
  ] as const) {
    let reads = 0;
    const res = await call(url, headers as Record<string, string>, false, () => {
      reads++;
      denied();
    });
    expect(res?.status).toBe(status);
    expect(reads).toBe(0);
    expect(await res?.text()).not.toContain(study.snapshot);
    expect(res?.headers.get("cache-control")).toContain("no-store");
  }
});
test("same snapshot and fee assumptions reach paid HTML, JSON and CSV", async () => {
  const html = await (await call("/insights", web, true))?.text();
  expect(html).toContain(study.snapshot);
  expect(html).toContain("-$18.0000");
  expect(html).toContain("—");
  expect(await (await call("/v1/insights", api, true))?.json()).toEqual(study);
  const csv = await (await call("/v1/insights?format=csv", api, true))?.text();
  expect(csv?.trim().split("\r\n")).toHaveLength(3);
  expect(csv).toContain(study.snapshot);
  const scaled = comparison(
    study,
    new URLSearchParams("size=20000&longFee=1&shortFee=2&position=close"),
  );
  expect(scaled).toContain("-$2.0000");
  expect(scaled).toContain("-$14.0000");
  expect(scaled).toContain("$12.0000");
});
test("public projection is isolated and pilot remains distinctly dated", async () => {
  expect(settledCard()).toContain("-$20.4017");
  expect(settledCard()).toContain("Archived daily study");
  expect(settledCard(undefined, "ETH")).not.toContain("-$20.4017");
  expect(routeLocale(new Request("https://airrates.net/zh/insights"))?.kind).toBe("localized");
  expect(routeLocale(new Request("https://airrates.net/ru/insights"))?.kind).toBe("redirect");
});

test("published hourly snapshot renders its public preview and comparison link", () => {
  const html = settledCard({ ...study, rows: [{ ...study.rows[0]!, forward_hours: 24 }] }, "BTC");
  expect(html).toContain("Hourly study");
  expect(html).toContain("Following 24 hours");
  expect(html).toContain("/insights?asset=BTC&amp;side=long");
  expect(html).toContain("-$18.0000");
});
