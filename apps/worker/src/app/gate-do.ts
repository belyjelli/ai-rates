import { DurableObject } from "cloudflare:workers";

/**
 * A strict request counter for the agent gate. The Workers rate-limiting binding is deliberately
 * approximate — each location keeps a local count and syncs in the background, so a burst can pass
 * well over the configured limit (measured 2026-12-14: 80 requests in six seconds, none refused).
 * That is fine for a blunt scraper filter but useless for a funnel: the prompt only appears when a
 * caller is actually over.
 *
 * One instance, serialized by the Durable Object, so counts are exact and shared by every Cloudflare
 * location. The map is in memory on purpose: an evicted instance forgets a few in-flight windows,
 * which is the same failure mode as the platform limiter and cheaper than a write per request.
 */
export interface GateCounter {
  check(key: string, limit: number, windowMs: number): Promise<boolean>;
}

interface Window {
  count: number;
  reset: number;
}

export class GateDO extends DurableObject<Env> {
  private readonly windows = new Map<string, Window>();

  async check(key: string, limit: number, windowMs: number): Promise<boolean> {
    const now = Date.now();
    if (this.windows.size > 50_000) {
      for (const [name, window] of this.windows) if (window.reset <= now) this.windows.delete(name);
    }
    let window = this.windows.get(key);
    if (!window || window.reset <= now) {
      window = { count: 0, reset: now + windowMs };
      this.windows.set(key, window);
    }
    window.count += 1;
    return window.count <= limit;
  }
}

/** The single instance every location asks, named once so all callers share the counters. */
export function gate(env: Env): GateCounter {
  const namespace = (env as Env & { GATE: DurableObjectNamespace }).GATE;
  return namespace.get(namespace.idFromName("gate")) as unknown as GateCounter;
}
