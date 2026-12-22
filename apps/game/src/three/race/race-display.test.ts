import { describe, expect, it } from "vitest";

import { BACKEND_LOOKS } from "@/three/backend-looks";
import { readGraphicsPreferences } from "@/three/graphics-preferences";
import { raceDisplay } from "./race-display";

const FULL_WEBGPU = { look: BACKEND_LOOKS.webgpu, compilesShadersSynchronously: false, isPhone: false };
const WEAK_PHONE = { look: BACKEND_LOOKS["webgl2-fallback"], compilesShadersSynchronously: true, isPhone: true };

describe("raceDisplay", () => {
  it("draws at the screen's sharpness up to two on a device with full WebGPU", () => {
    expect(raceDisplay(FULL_WEBGPU, readGraphicsPreferences(null, FULL_WEBGPU), 3)).toEqual({
      maxFps: 60,
      seasonMovesAtRest: true,
      pixelRatio: 2,
      shadowMapSize: 1024,
      shadows: true,
    });
  });

  it("draws a weak phone at the game's own ratio and shadow", () => {
    expect(raceDisplay(WEAK_PHONE, readGraphicsPreferences(null, WEAK_PHONE), 3)).toEqual({
      maxFps: 60,
      seasonMovesAtRest: false,
      pixelRatio: 1,
      shadowMapSize: 512,
      shadows: true,
    });
  });

  it("follows the player's lower quality and shadows off, on full WebGPU too", () => {
    expect(raceDisplay(FULL_WEBGPU, { quality: "low", shadows: false }, 3)).toEqual({
      maxFps: 30,
      seasonMovesAtRest: true,
      pixelRatio: 1,
      shadowMapSize: 512,
      shadows: false,
    });
  });
});
