import type { GraphicsDevice, GraphicsPreferences } from "@/three/graphics-preferences";
import { createRenderProfile } from "@/three/render-profile";
import { resolveRendererTargetPixelRatio } from "@/three/renderer-display-runtime";

export interface RaceDisplay {
  maxFps: number;
  pixelRatio: number;
  shadowMapSize: number;
  shadows: boolean;
}

const FULL_WEBGPU_PIXEL_RATIO_CAP = 2;

export function raceDisplay(
  device: GraphicsDevice,
  { quality, shadows }: GraphicsPreferences,
  devicePixelRatio: number,
): RaceDisplay {
  const { maxFps, visuals } = createRenderProfile(quality, shadows);
  const cap = device.drawsWithWebGpu && quality === "high" ? FULL_WEBGPU_PIXEL_RATIO_CAP : visuals.pixelRatio;
  return {
    maxFps,
    pixelRatio: resolveRendererTargetPixelRatio({ devicePixelRatio, cap }),
    shadowMapSize: visuals.shadowMapSize,
    shadows,
  };
}
