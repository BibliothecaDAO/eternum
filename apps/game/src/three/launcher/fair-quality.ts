import type { GraphicsQuality } from "@/three/graphics-preferences";

const SETTLING_FRAMES = 60;
const WATCHED_FRAMES = 120;
const HITCHES_LEFT_OUT = 12;

const STEP_DOWN: Record<GraphicsQuality, { below: number; to: GraphicsQuality } | null> = {
  high: { below: 50, to: "balanced" },
  balanced: { below: 35, to: "low" },
  low: null,
};

export type FairQuality = { kept: GraphicsQuality } | { next: GraphicsQuality };

export class FramePace {
  private seen = 0;
  private times: number[] = [];

  watch(seconds: number, quality: GraphicsQuality): FairQuality | null {
    const step = STEP_DOWN[quality];
    if (!step) return { kept: quality };
    this.seen += 1;
    if (this.seen <= SETTLING_FRAMES) return null;
    this.times.push(seconds);
    if (this.times.length < WATCHED_FRAMES) return null;
    const pace = framesPerSecond(this.times);
    this.restart();
    return pace < step.below ? { next: step.to } : { kept: quality };
  }

  restart(): void {
    this.seen = 0;
    this.times = [];
  }
}

function framesPerSecond(times: readonly number[]): number {
  const steady = times.toSorted((a, b) => a - b).slice(0, -HITCHES_LEFT_OUT);
  return steady.length / steady.reduce((sum, time) => sum + time, 0);
}
