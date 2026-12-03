import { expect, test } from "bun:test";
import { settledExport } from "./settled-export";

const env = { SETTLED_EXPORT_TOKEN: "fixture" } as Env & { SETTLED_EXPORT_TOKEN: string };
const request = (start: number, token = "fixture") =>
  new Request(
    `https://example.test/internal/settled-export?venue=binance&symbol=BTCUSDT&start=${start}&end=${start + 3600}`,
    { method: "POST", headers: { Authorization: `Bearer ${token}` } },
  );
test("disabled, unauthorized, unfinished and busy exports acquire no database connection", async () => {
  const fail = async () => {
    throw new Error("unexpected pressure check");
  };
  expect((await settledExport(request(3600), {} as Env, fail)).status).toBe(404);
  expect((await settledExport(request(3600, "other"), env, fail)).status).toBe(404);
  expect((await settledExport(request(Math.floor(Date.now() / 1000)), env, fail)).status).toBe(400);
  expect((await settledExport(request(3600), env, async () => true)).status).toBe(503);
});
