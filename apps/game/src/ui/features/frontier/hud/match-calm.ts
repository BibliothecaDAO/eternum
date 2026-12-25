import { useEffect, useState } from "react";

import { areAnyFiguresHeld, useFightHoldStore } from "@/three/combat/fight-hold";
import { useUIStore } from "@/hooks/store/use-ui-store";

import { isVictoryBurstPlaying, useVictoryBurstPlaying } from "../sites/victory-burst";

export const LONGEST_WAIT_FOR_CALM_MS = 10_000;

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

export const useIsCalmOrWaitedFor = (waits: boolean): boolean => {
  const isCalm = useIsMatchCalm();
  const [isWaitOver, setIsWaitOver] = useState(false);
  useEffect(() => {
    if (!waits) return;
    const limit = setTimeout(() => setIsWaitOver(true), LONGEST_WAIT_FOR_CALM_MS);
    return () => {
      clearTimeout(limit);
      setIsWaitOver(false);
    };
  }, [waits]);
  return isCalm || isWaitOver;
};
