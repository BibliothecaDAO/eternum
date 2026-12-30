import { createContext, useContext } from "react";
import type { HudMode } from "@/tokens";
import type { GameModeId } from "@/config/game-modes";

export type HudKind = "frontier" | "blitz" | "shared" | "none";

export type HudFrame = Extract<HudKind, "frontier" | "blitz">;

export const hudFor = (mode: GameModeId, frontierRulesKnown: boolean): HudKind => {
  if (mode === "frontier") return frontierRulesKnown ? "frontier" : "none";
  return mode === "blitz" ? "blitz" : "shared";
};

export const HudFrameContext = createContext<HudFrame>("frontier");

export const useHudFrame = (): HudFrame => useContext(HudFrameContext);

/** The age a game's HUD wears (tokens.ts HUD_MODES). */
export const hudModeOf = (mode: GameModeId): HudMode => mode;
