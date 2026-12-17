import { describe, expect, test } from "bun:test";
import type { DefiMarketRiskRow, DefiPoolRow, DefiYields } from "../app/data";
import {
  bestDefiForAsset,
  defiApyCell,
  defiAssetForSymbol,
  defiPanel,
  defiRiskCell,
  defiSymbolsForAsset,
  topDefiPool,
} from "./defi";

function pool(over: Partial<DefiPoolRow>): DefiPoolRow {
  return {
    protocol_id: "lido",
    protocol_name: "Lido",
    category: "liquid_staking",
    chain: "ethereum",
    pool_id: "p",
    kind: "liquid_staking",
    symbol: "STETH",
    pool_meta: null,
    stablecoin: false,
    apy_base: 0.0233,
    apy_reward: null,
    apy_total: 0.0233,
    borrow_apy: null,
    utilization: null,
    tvl_usd: 1_000_000_000,
    liquidity_usd: null,
    supply_usd: null,
    borrow_usd: null,
    source: "defillama:yields",
    observed_at: new Date(0),
    fetched_at: new Date(0),
    ...over,
  };
}

describe("DeFi ticker matching", () => {
  test("wrapped and staked symbols group under the ticker readers know", () => {
    expect(defiAssetForSymbol("wstETH")).toBe("ETH");
    expect(defiAssetForSymbol("WBTC")).toBe("BTC");
    expect(defiAssetForSymbol("sUSDS")).toBe("USDS");
    expect(defiAssetForSymbol("EIGEN")).toBe("EIGEN");
    expect(defiSymbolsForAsset("ETH")).toEqual(
      expect.arrayContaining(["ETH", "WETH", "STETH", "WSTETH", "WEETH"]),
    );
    expect(defiSymbolsForAsset("USD")).toEqual(
      expect.arrayContaining(["USDC", "USDT", "DAI", "USDS", "USDE", "SUSDE"]),
    );
  });

  test("the best APY for a ticker is the highest among its mapped pools", () => {
    const pools = [
      pool({ pool_id: "a", symbol: "STETH", apy_total: 0.0233, tvl_usd: 13e9 }),
      pool({
        pool_id: "b",
        protocol_id: "aave",
        protocol_name: "Aave",
        symbol: "WETH",
        apy_total: 0.041,
        tvl_usd: 2e9,
      }),
      pool({ pool_id: "c", symbol: "WBTC", apy_total: 0.5 }),
    ];
    expect(bestDefiForAsset(pools, "ETH")?.protocol_name).toBe("Aave");
    expect(bestDefiForAsset(pools, "BTC")?.protocol_name).toBe("Lido");
    expect(bestDefiForAsset(pools, "SOL")).toBeNull();
    expect(topDefiPool(pools, "lido")?.pool_id).toBe("a");
    expect(defiApyCell(pools, "ETH")).toContain("<b>4.10%</b>");
    expect(defiApyCell(pools, "SOL")).toContain("–");
  });

  test("the panel shows the asset's pools, lending liquidation risk and every protocol", () => {
    const risk: DefiMarketRiskRow = {
      protocol_id: "morpho",
      protocol_name: "Morpho",
      chain: "ethereum",
      market_id: "m1",
      kind: "lending_market",
      name: "wstETH/USDC",
      collateral_symbol: "wstETH",
      loan_symbol: "USDC",
      collateral_price_usd: 3500,
      loan_price_usd: 1,
      max_ltv: 0.86,
      liquidation_threshold: 0.86,
      liquidation_bonus: null,
      lltv: 0.86,
      supply_usd: 500e6,
      borrow_usd: 400e6,
      collateral_usd: 520e6,
      available_liquidity_usd: 100e6,
      utilization: 0.8,
      supply_apy: 0.04,
      borrow_apy: 0.06,
      projected_liquidation_price_usd: 3080,
      liquidation_distance_pct: -0.12,
      source: "morpho:graphql",
      observed_at: new Date(0),
      fetched_at: new Date(0),
    };
    const yields: DefiYields = {
      risk: [risk],
      protocols: [
        {
          id: "lido",
          name: "Lido",
          category: "liquid_staking",
          chain: "ethereum",
          homepage: "https://stake.lido.fi",
          source: "defillama+lido",
          tvl_usd: 13e9,
          apy: 0.0233,
          fetched_at: new Date(0),
        },
        {
          id: "eigencloud",
          name: "EigenCloud",
          category: "restaking",
          chain: "ethereum",
          homepage: "https://www.eigencloud.xyz",
          source: "defillama",
          tvl_usd: 2.9e9,
          apy: null,
          fetched_at: new Date(0),
        },
      ],
      pools: [pool({ symbol: "STETH", apy_total: 0.0233 })],
    };
    const html = defiPanel({ yields, asset: "ETH", now: 60_000 });
    expect(html).toContain("data-defi-yields");
    expect(html).toContain("DeFi yields on ETH");
    expect(html).toContain("STETH");
    expect(html).toContain("2.33%");
    expect(html).toContain("EigenCloud");
    expect(html).toContain("Lending liquidation risk on ETH");
    expect(html).toContain("wstETH/USDC");
    expect(html).toContain("$3.1k");
    expect(html).toContain("−12.0%");
    // No yield series for EigenCloud: a dash, not 0.00%.
    expect(html).toMatch(/EigenCloud<\/a><\/td>.*?<td class="num"><b>–<\/b><\/td>/);
    expect(defiPanel({ yields: null, asset: "ETH", now: 0 })).toContain(
      "The DeFi yields could not be read right now.",
    );
    expect(defiRiskCell([risk], "ETH")).toContain("−12.0%");
    expect(defiRiskCell([risk], "SOL")).toContain("–");
  });
});
