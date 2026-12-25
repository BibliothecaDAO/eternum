import { useFightHoldStore } from "@/three/combat/fight-hold";
import { useRef } from "react";

type Holds = Pick<ReturnType<typeof useFightHoldStore.getState>, "presses">;

const holdsAnOwnFight = ({ presses }: Holds): boolean => presses.some(({ isOwn }) => isOwn);

export const isOwnFightShown = (): boolean => holdsAnOwnFight(useFightHoldStore.getState());

export const useIsOwnFightShown = (): boolean => useFightHoldStore(holdsAnOwnFight);

export const useAsBeforeTheBlow = <T>(now: T): T => {
  const isFightShown = useIsOwnFightShown();
  const before = useRef(now);
  if (!isFightShown) before.current = now;
  return before.current;
};
