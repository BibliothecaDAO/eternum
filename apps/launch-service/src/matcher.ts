import { DurableObject } from "cloudflare:workers";
import { blitzQueueOf } from "./blitz-wiring";
import { decodeLaunchEnv } from "./env";

export class Matcher extends DurableObject<Record<string, unknown>> {
  async wake(at: number): Promise<void> {
    const alarm = await this.ctx.storage.getAlarm();
    await this.ctx.storage.setAlarm(alarm === null ? at : Math.min(alarm, at));
  }

  override async alarm(): Promise<void> {
    const next = await blitzQueueOf(decodeLaunchEnv(this.env)).runPass(Date.now());
    if (next !== null) await this.ctx.storage.setAlarm(next);
  }
}
