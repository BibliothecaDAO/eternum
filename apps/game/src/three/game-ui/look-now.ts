import { getGameModeId } from "@/config/game-modes";
import { type HudLook, hudLook } from "@/three/ui/hud-look";
import { HUD_QUERIES } from "@/tokens";

export const lookNow = (): HudLook => hudLook(getGameModeId(), !window.matchMedia(HUD_QUERIES.desktop).matches);
