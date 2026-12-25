import type { ID } from "@bibliothecadao/types";

import { followHolds, holdUntilLanding, isHeld, useLandingHolds } from "./landing-hold";

const FIGHT = "fight:";
const RELEASE_AFTER_MS = 5_000;

const targetOf = (id: ID): string => `${FIGHT}${id}`;
const awaitingBlow = new Map<string, (() => void)[]>();

export const holdFightFigures = (fighters: readonly ID[]): void => {
  for (const target of fighters.map(targetOf)) {
    const release = holdUntilLanding(target);
    awaitingBlow.set(target, [...(awaitingBlow.get(target) ?? []), release]);
    setTimeout(() => {
      release();
      awaitingBlow.set(
        target,
        (awaitingBlow.get(target) ?? []).filter((each) => each !== release),
      );
    }, RELEASE_AFTER_MS);
  }
};

export const takeFightHold = (fighter: ID): (() => void) => awaitingBlow.get(targetOf(fighter))?.shift() ?? (() => {});

export const areFightFiguresHeld = (fighter: ID): boolean => isHeld(targetOf(fighter));

export const followFightHolds = followHolds;

export const useFightHeld = (): ((fighter: ID) => boolean) => {
  const holds = useLandingHolds();
  return (fighter) => (holds[targetOf(fighter)] ?? 0) > 0;
};

export const useFightRuns = (): boolean =>
  Object.entries(useLandingHolds()).some(([target, count]) => count > 0 && target.startsWith(FIGHT));
