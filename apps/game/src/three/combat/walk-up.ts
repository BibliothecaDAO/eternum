import type { Vector3 } from "three";

import type { FightMotion } from "./fight-motion";

export interface OwnPace {
  readonly clip: string;
  readonly unitsPerSecond: number;
}

export interface WalkUp {
  clip: string;
  rate: number;
  way: number;
  seconds: number;
}

export const TURN_SECONDS = 0.12;
export const STANDS_BEFORE_FOE = 0.88;
const WALKS_WITHIN_SECONDS = 0.8;

export function walkUpTo(from: Readonly<Vector3>, foe: Readonly<Vector3>, pace: OwnPace | undefined): WalkUp | null {
  const way = Math.hypot(foe.x - from.x, foe.z - from.z) - STANDS_BEFORE_FOE;
  if (!pace || way <= 0) return null;
  const rate = Math.max(1, way / (pace.unitsPerSecond * WALKS_WITHIN_SECONDS));
  return { clip: pace.clip, rate, way, seconds: way / (pace.unitsPerSecond * rate) };
}

export const goToFoe = (motion: FightMotion, { way, seconds }: WalkUp, arrived: () => void): void =>
  motion.go([{ forward: way, seconds }], arrived);

export const goHome = (motion: FightMotion, { seconds }: WalkUp, arrived: () => void): void =>
  motion.go(
    [
      { heading: Math.PI, seconds: TURN_SECONDS },
      { forward: 0, seconds },
      { heading: 0, seconds: TURN_SECONDS },
    ],
    arrived,
  );
