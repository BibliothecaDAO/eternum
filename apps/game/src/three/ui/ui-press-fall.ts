export const RISES_SECONDS = 0.15;
const LIGHTS_SECONDS = 0.1;

const secondsNow = (): number => performance.now() / 1000;

export class UiPressFall {
  private readonly letGoAt = new Map<string, number>();

  constructor(private readonly wantsStill: () => boolean) {}

  letGo(id: string): void {
    if (!this.wantsStill()) this.letGoAt.set(id, secondsNow());
  }

  depthOf(id: string, isHeld: boolean): number {
    if (isHeld) return 1;
    const since = this.letGoAt.get(id);
    if (since === undefined || this.wantsStill()) return 0;
    const left = 1 - Math.min(1, (secondsNow() - since) / RISES_SECONDS);
    return left * left;
  }

  settle(): boolean {
    const wasRising = this.letGoAt.size > 0;
    for (const [id, since] of this.letGoAt) if (secondsNow() - since >= RISES_SECONDS) this.letGoAt.delete(id);
    return wasRising;
  }
}

export class UiPointedRise {
  private readonly lights = new Map<string, { from: number; to: number; at: number }>();

  constructor(private readonly wantsStill: () => boolean) {}

  point(before: string | null, now: string | null): void {
    for (const [id, to] of [
      [before, 0],
      [now, 1],
    ] as const)
      if (id !== null) this.lights.set(id, { from: this.levelOf(id, 1 - to), to, at: secondsNow() });
  }

  levelOf(id: string, unknown: number): number {
    const light = this.lights.get(id);
    if (!light) return unknown;
    if (this.wantsStill()) return light.to;
    return light.from + (light.to - light.from) * Math.min(1, (secondsNow() - light.at) / LIGHTS_SECONDS);
  }

  settle(): boolean {
    const wasLighting = this.lights.size > 0;
    for (const [id, { at }] of this.lights) if (secondsNow() - at >= LIGHTS_SECONDS) this.lights.delete(id);
    return wasLighting;
  }
}
