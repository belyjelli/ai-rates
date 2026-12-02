import { DurableObject } from "cloudflare:workers";
import { type PredictSnapshot, type PredictSource, readPredictSnapshot } from "./predict-fun";

const REFRESH_MS = 20_000;
const STORAGE_KEY = "predict-read-v1";

interface ReadState {
  nextReadAt: number;
  snapshot: PredictSnapshot | null;
}

/** A single upstream budget and snapshot for all assets, clients, and Worker locations. */
export class PredictFunDO extends DurableObject<Env> implements PredictSource {
  private inFlight: Promise<PredictSnapshot | null> | undefined;
  private state: ReadState | undefined;

  async read(): Promise<PredictSnapshot | null> {
    const apiKey = this.env.PREDICT_FUN_API_KEY;
    if (!apiKey) return null;
    this.inFlight ??= this.refresh(apiKey).finally(() => {
      this.inFlight = undefined;
    });
    return this.inFlight;
  }

  private async refresh(apiKey: string): Promise<PredictSnapshot | null> {
    this.state ??= (await this.ctx.storage.get<ReadState>(STORAGE_KEY)) ?? {
      nextReadAt: 0,
      snapshot: null,
    };
    const now = Date.now();
    if (now < this.state.nextReadAt) {
      const { snapshot } = this.state;
      return snapshot && now - snapshot.observedMs < REFRESH_MS ? snapshot : null;
    }

    // Reserve this pass before fetching so restarting the object cannot reset its quota.
    let nextReadAt = now + REFRESH_MS;
    await this.ctx.storage.put(STORAGE_KEY, { nextReadAt, snapshot: null });
    const snapshot = await readPredictSnapshot(apiKey, (until) => {
      nextReadAt = Math.max(nextReadAt, until);
    }).catch((error: unknown) => {
      console.error(
        `Predict.fun snapshot unavailable: ${error instanceof Error ? error.message : String(error)}`,
      );
      return null;
    });
    const state = { nextReadAt, snapshot };
    await this.ctx.storage.put(STORAGE_KEY, state);
    this.state = state;
    return snapshot;
  }
}
