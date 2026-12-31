import { type HudLook, hudLook } from "@/three/ui/hud-look";
import { HUD_QUERIES, type HudMode } from "@/tokens";

import { matchScaleFor } from "./hud-scale";

const LEAST_ON_THE_SCREEN = 12;

const leastLetterNow = (): number =>
  window.matchMedia(HUD_QUERIES.desktop).matches
    ? Math.ceil(LEAST_ON_THE_SCREEN / matchScaleFor(window.innerWidth, window.innerHeight))
    : 0;

export const matchLook = (mode: HudMode, phone: boolean): HudLook => hudLook(mode, phone, leastLetterNow());
