import type { AspectId } from "@bibliothecadao/types";

import type { TowerSide } from "./towers-to-come";

export interface RaceTowerEntry {
  aspectId: AspectId;
  height: number;
  finished: boolean;
  toCome: TowerSide | null;
}

export const ASPECT_HYPERSTRUCTURE_SEEDS = {
  1: 1,
  2: 2,
  3: 4,
  4: 23,
} as const satisfies Record<AspectId, number>;

export const leaderIn = <Raised extends Pick<RaceTowerEntry, "aspectId" | "height">>(
  entries: readonly Raised[],
): Raised | null => {
  const [first, second] = entries.toSorted((one, other) => other.height - one.height);
  return first && first.height > 0 && first.height !== second?.height ? first : null;
};
