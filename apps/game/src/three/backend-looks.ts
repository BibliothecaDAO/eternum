import type { GraphicsQuality } from "./graphics-preferences";
import type { RendererActiveMode } from "./renderer-backend";

export interface BackendLook {
  sceneLight: boolean;
  startingQuality: GraphicsQuality;
  highRacePixelRatio: number | null;
  raceMovesAtRest: boolean;
}

export const BACKEND_LOOKS = {
  webgpu: { sceneLight: true, startingQuality: "high", highRacePixelRatio: 2, raceMovesAtRest: true },
  "webgl2-fallback": {
    sceneLight: false,
    startingQuality: "balanced",
    highRacePixelRatio: null,
    raceMovesAtRest: false,
  },
} as const satisfies Record<RendererActiveMode, BackendLook>;
