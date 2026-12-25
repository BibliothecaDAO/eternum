import { useFightHoldStore } from "@/three/combat/fight-hold";
import { useRef } from "react";

export const useIsOwnFightShown = (): boolean => useFightHoldStore(({ presses }) => presses.some(({ isOwn }) => isOwn));

export const useAsBeforeTheBlow = <T>(now: T): T => {
  const isFightShown = useIsOwnFightShown();
  const before = useRef(now);
  if (!isFightShown) before.current = now;
  return before.current;
};
