import type { GraphicsDevice, GraphicsPreferences } from "@/three/graphics-preferences";
import { createRenderProfile } from "@/three/render-profile";
import { resolveRendererTargetPixelRatio } from "@/three/renderer-display-runtime";

export interface RaceDisplay {
  maxFps: number;
  seasonMovesAtRest: boolean;
  pixelRatio: number;
  shadowMapSize: number;
  shadows: boolean;
}

export function raceDisplay(
  device: GraphicsDevice,
  { quality, shadows }: GraphicsPreferences,
  devicePixelRatio: number,
): RaceDisplay {
  const { maxFps, visuals } = createRenderProfile(quality, shadows);
  const cap = (quality === "high" && device.look.highRacePixelRatio) || visuals.pixelRatio;
  return {
    maxFps,
    seasonMovesAtRest: device.look.seasonMovesAtRest,
    pixelRatio: resolveRendererTargetPixelRatio({ devicePixelRatio, cap }),
    shadowMapSize: visuals.shadowMapSize,
    shadows,
  };
}
