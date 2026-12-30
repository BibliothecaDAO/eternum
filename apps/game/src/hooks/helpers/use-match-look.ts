import { useSyncExternalStore } from "react";

import { matchLook } from "@/three/game-ui/match-look";
import type { HudLook } from "@/three/ui/hud-look";
import type { HudMode } from "@/tokens";

const followWindow = (changed: () => void): (() => void) => {
  window.addEventListener("resize", changed);
  return () => window.removeEventListener("resize", changed);
};

export const useMatchLook = (mode: HudMode, phone: boolean): HudLook => {
  const read = () => matchLook(mode, phone);
  return useSyncExternalStore(followWindow, read, read);
};
