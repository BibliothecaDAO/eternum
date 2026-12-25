import { useFightHoldStore } from "@/three/combat/fight-hold";
import { useRef } from "react";

export const useAsBeforeTheBlow = <T>(now: T): T => {
  const isFightShown = useFightHoldStore(({ presses }) => presses.length > 0);
  const before = useRef(now);
  if (!isFightShown) before.current = now;
  return before.current;
};
