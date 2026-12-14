import { describe, expect, test } from "bun:test";
import { withoutReservedParams, withoutTracking } from "./tracking-params";

describe("the page cache ignores campaign tags and click ids", () => {
  test("they come off and the rest of the query stays as it was sent", () => {
    const plain = (s: string) => withoutTracking(new URL(s))?.toString() ?? null;
    expect(plain("https://airrates.net/liquidations?utm_source=x&utm_medium=social")).toBe(
      "https://airrates.net/liquidations",
    );
    expect(plain("https://airrates.net/chart?asset=BTC/USDT&fbclid=IwAR0abc&window=4h")).toBe(
      "https://airrates.net/chart?asset=BTC/USDT&window=4h",
    );
    expect(plain("https://airrates.net/rates?UTM_Campaign=launch&gclid=1&_gl=2")).toBe(
      "https://airrates.net/rates",
    );
    expect(plain("https://airrates.net/chart/BTC?rc=ABCDEF123456")).toBe(
      "https://airrates.net/chart/BTC",
    );
  });

  test("an address without them, and one with only ref, is left alone", () => {
    expect(withoutTracking(new URL("https://airrates.net/liquidations?window=24h"))).toBeNull();
    expect(withoutTracking(new URL("https://airrates.net/?ref=x"))).toBeNull();
    expect(withoutTracking(new URL("https://airrates.net/"))).toBeNull();
  });
});

describe("the page cache refuses internal cache-key parameters from clients", () => {
  test("reserved double-underscore params are stripped, even percent-encoded", () => {
    const clean = (s: string) => withoutReservedParams(new URL(s))?.toString() ?? null;
    expect(clean("https://airrates.net/liquidations?panel=winners&__member=1")).toBe(
      "https://airrates.net/liquidations?panel=winners",
    );
    expect(clean("https://airrates.net/rates?__lang=zh&__cta=SG")).toBe(
      "https://airrates.net/rates",
    );
    expect(clean("https://airrates.net/liquidations?panel=whales&%5F%5Flive=1")).toBe(
      "https://airrates.net/liquidations?panel=whales",
    );
  });

  test("ordinary query parameters stay byte for byte, and normal URLs are left alone", () => {
    expect(
      withoutReservedParams(
        new URL("https://airrates.net/chart?asset=BTC/USDT&__lang=zh&window=4h"),
      )?.toString(),
    ).toBe("https://airrates.net/chart?asset=BTC/USDT&window=4h");
    expect(
      withoutReservedParams(new URL("https://airrates.net/liquidations?panel=whales")),
    ).toBeNull();
    expect(withoutReservedParams(new URL("https://airrates.net/"))).toBeNull();
  });
});
