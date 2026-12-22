import type { GraphicsQuality } from "./graphics-preferences";
import type { RendererActiveMode } from "./renderer-backend";

export interface BackendLook {
  sceneLight: boolean;
  startingQuality: GraphicsQuality;
  highRacePixelRatio: number | null;
}

export const BACKEND_LOOKS = {
  webgpu: { sceneLight: true, startingQuality: "high", highRacePixelRatio: 2 },
  "webgl2-fallback": { sceneLight: false, startingQuality: "balanced", highRacePixelRatio: null },
} as const satisfies Record<RendererActiveMode, BackendLook>;
