import { expect, test } from "bun:test";
import type postgres from "postgres";
import { createDataSource } from "./data";

test("recent cascades use the membership connection when supplied", async () => {
  const reads: string[] = [];
  const membership = ((parts: TemplateStringsArray) => {
    reads.push(parts.join("?"));
    return Promise.resolve([]);
  }) as unknown as postgres.Sql;
  const data = createDataSource(
    () => {
      throw new Error("market connection should not be used");
    },
    () => membership,
  );
  expect(await data.recentCascades(24)).toEqual([]);
  expect(reads).toHaveLength(1);
  expect(reads[0]).toContain("members.liquidation_cascades");
});
