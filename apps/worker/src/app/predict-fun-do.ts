import { DurableObject } from "cloudflare:workers";
import { type PredictMarketLeader, readPredictMarketLeader } from "./predict-fun";

const REFRESH_MS = 5 * 60_000;
const STORAGE_KEY = "predict-leader-v1";

interface LeaderState {
  nextReadAt: number;
  market: PredictMarketLeader | null;
}

/** Shared public market reads for the homepage across Worker locations. */
export class PredictFunDO extends DurableObject<Env> {
  private inFlight: Promise<PredictMarketLeader | null> | undefined;

  async marketLeader(): Promise<PredictMarketLeader | null> {
    const apiKey = this.env.PREDICT_FUN_API_KEY;
    if (!apiKey) return null;
    this.inFlight ??= this.refresh(apiKey).finally(() => {
      this.inFlight = undefined;
    });
    return this.inFlight;
  }

  private async refresh(apiKey: string): Promise<PredictMarketLeader | null> {
    const held = await this.ctx.storage.get<LeaderState>(STORAGE_KEY);
    const now = Date.now();
    if (held && now < held.nextReadAt) return held.market;

    let nextReadAt = now + REFRESH_MS;
    await this.ctx.storage.put<LeaderState>(STORAGE_KEY, {
      nextReadAt,
      market: held?.market ?? null,
    });
    const market = await readPredictMarketLeader(apiKey, (until) => {
      nextReadAt = Math.max(nextReadAt, until);
    }).catch((error: unknown) => {
      console.error(
        `Predict.fun market read unavailable: ${error instanceof Error ? error.message : String(error)}`,
      );
      return null;
    });
    await this.ctx.storage.put<LeaderState>(STORAGE_KEY, {
      nextReadAt,
      market: market ?? held?.market ?? null,
    });
    return market ?? held?.market ?? null;
  }
}
