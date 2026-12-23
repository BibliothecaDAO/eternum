export const RISES_SECONDS = 0.15;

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
