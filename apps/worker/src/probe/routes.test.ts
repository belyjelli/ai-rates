import { expect, test } from "bun:test";
import { handleProbe } from "./routes";

// The test tsconfig deliberately omits the Worker globals (they conflict with Bun/DOM). routes.ts
// needs only these two for the unauthenticated path exercised here.
declare global {
  type Env = {
    ADMIN_USER?: string;
    ADMIN_PASSWORD?: string;
    PROBE: {
      idFromName(name: string): unknown;
      get(
        id: unknown,
        options?: unknown,
      ): {
        claimCooldown(key: string, milliseconds: number): Promise<boolean>;
        schedule(name: string): Promise<boolean>;
        latest(): Promise<null>;
      };
    };
  };
  type DurableObjectLocationHint = string;
}

const env = {
  ADMIN_USER: "admin",
  ADMIN_PASSWORD: "a-12-char-password",
} as unknown as Env;

const call = (headers: Record<string, string> = {}) =>
  handleProbe(new Request("https://airrates.test/v1/probe/run", { method: "POST", headers }), env);

test("the manual probe run refuses an unauthenticated caller", async () => {
  const response = await call();
  expect(response?.status).toBe(401);
  expect(response?.headers.get("www-authenticate")).toContain("Basic");
});

test("the manual probe run refuses a wrong password", async () => {
  const response = await call({ authorization: `Basic ${btoa("admin:wrong")}` });
  expect(response?.status).toBe(401);
});

test("the manual probe run fails closed when admin credentials are absent", async () => {
  const response = await handleProbe(
    new Request("https://airrates.test/v1/probe/run", { method: "POST" }),
    {} as unknown as Env,
  );
  expect(response?.status).toBe(401);
});
