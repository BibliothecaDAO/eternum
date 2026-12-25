import { useUIStore } from "@/hooks/store/use-ui-store";

import { isVictoryBurstPlaying, useVictoryBurstPlaying } from "../sites/victory-burst";

type Picks = Pick<ReturnType<typeof useUIStore.getState>, "entityActions" | "selectedHex">;

const nothingPicked = ({ entityActions, selectedHex }: Picks): boolean =>
  entityActions.selectedEntityId === null && selectedHex === null;

export const isMatchCalm = (): boolean => nothingPicked(useUIStore.getState()) && !isVictoryBurstPlaying();

export const useIsMatchCalm = (): boolean => {
  const isUnpicked = useUIStore(nothingPicked);
  const isFightTold = !useVictoryBurstPlaying();
  return isUnpicked && isFightTold;
};
