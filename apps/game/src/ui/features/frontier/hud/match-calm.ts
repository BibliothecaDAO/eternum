import { areAnyFiguresHeld, useFightHoldStore } from "@/three/combat/fight-hold";
import { useUIStore } from "@/hooks/store/use-ui-store";

import { isVictoryBurstPlaying, useVictoryBurstPlaying } from "../sites/victory-burst";

type Picks = Pick<ReturnType<typeof useUIStore.getState>, "entityActions" | "selectedHex">;

const nothingPicked = ({ entityActions, selectedHex }: Picks): boolean =>
  entityActions.selectedEntityId === null && selectedHex === null;

export const isMatchCalm = (): boolean =>
  nothingPicked(useUIStore.getState()) && !isVictoryBurstPlaying() && !areAnyFiguresHeld();

export const useIsMatchCalm = (): boolean => {
  const isUnpicked = useUIStore(nothingPicked);
  const isVictoryTold = useVictoryBurstPlaying();
  const doArmiesFight = useFightHoldStore(areAnyFiguresHeld);
  return isUnpicked && !isVictoryTold && !doArmiesFight;
};
