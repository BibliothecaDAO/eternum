import { getGameModeId } from "@/config/game-modes";
import type { HudLook } from "@/three/ui/hud-look";
import { HUD_QUERIES } from "@/tokens";

import { matchLook } from "./match-look";

export const lookNow = (): HudLook =>
  matchLook(
    getGameModeId(),
    !window.matchMedia(HUD_QUERIES.desktop).matches && !window.matchMedia(HUD_QUERIES.tablet).matches,
  );
