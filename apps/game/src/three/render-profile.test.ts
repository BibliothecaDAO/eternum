import { expect, it } from "vitest";

import { BACKEND_LOOKS } from "@/three/backend-looks";
import { GRAPHICS_QUALITIES } from "./graphics-preferences";
import { createRenderProfile, settledRenderProfile, settleGraphics } from "./render-profile";
import { runRendererAnimationTick } from "./renderer-animation-runtime";

it("settles a first visit at High where the chosen renderer is WebGPU, and at Balanced on WebGL2", () => {
  expect(
    settleGraphics({ look: BACKEND_LOOKS["webgl2-fallback"], compilesShadersSynchronously: true, isPhone: true })
      .profile,
  ).toEqual(createRenderProfile("balanced", true));
  expect(settledRenderProfile()).toEqual(createRenderProfile("balanced", true));
  expect(
    settleGraphics({ look: BACKEND_LOOKS["webgl2-fallback"], compilesShadersSynchronously: false, isPhone: false })
      .profile,
  ).toEqual(createRenderProfile("balanced", true));
  expect(
    settleGraphics({ look: BACKEND_LOOKS.webgpu, compilesShadersSynchronously: false, isPhone: true }).profile,
  ).toEqual(createRenderProfile("high", true));
});

it("draws High as today's picture at 60 fps, Balanced as the old Balanced (ratio 1, 512 shadows), and Low as Balanced at 30 fps", () => {
  expect(createRenderProfile("high", true)).toMatchObject({
    maxFps: 60,
    visuals: { pixelRatio: 1.25, shadowMapSize: 1024, shadows: true },
  });
  expect(createRenderProfile("balanced", true)).toMatchObject({
    maxFps: 60,
    visuals: { pixelRatio: 1, shadowMapSize: 512, shadows: true },
  });
  expect(createRenderProfile("low", true)).toMatchObject({
    maxFps: 30,
    visuals: { pixelRatio: 1, shadowMapSize: 512, shadows: true },
  });
});

it("leaves shadows to their own switch at every level", () => {
  for (const quality of GRAPHICS_QUALITIES) {
    expect(createRenderProfile(quality, false).visuals.shadows).toBe(false);
    expect(createRenderProfile(quality, true).visuals.shadows).toBe(true);
  }
});

it("asks no more of the device at a lower level", () => {
  const [low, balanced, high] = GRAPHICS_QUALITIES.map((quality) => createRenderProfile(quality, true).visuals);
  expect(low.pixelRatio).toBeLessThanOrEqual(balanced.pixelRatio);
  expect(balanced.pixelRatio).toBeLessThanOrEqual(high.pixelRatio);
  expect(low.shadowMapSize).toBeLessThanOrEqual(balanced.shadowMapSize);
});

const framesDrawnInOneSecond = (displayHz: number, targetFPS: number): number => {
  let drawn = 0;
  let timing = { lastTime: 0, lastFrameTime: 0 };
  for (let refresh = 0; refresh <= displayHz; refresh += 1) {
    const now = 1_000 + (refresh * 1_000) / displayHz;
    timing = runRendererAnimationTick({
      ...timing,
      getCurrentTime: () => now,
      getCycleProgress: () => 0,
      isDestroyed: false,
      isLabelRuntimeReady: true,
      renderFrame: () => ((drawn += 1), true),
      requestNextFrame: () => {},
      targetFPS,
    });
  }
  return drawn;
};

it.each([60, 120, 165, 240])("draws High and Balanced at 60 on a %i Hz display, and Low at 30", (displayHz) => {
  const drawn = Object.fromEntries(
    GRAPHICS_QUALITIES.map((quality) => [
      quality,
      framesDrawnInOneSecond(displayHz, createRenderProfile(quality, true).maxFps),
    ]),
  );
  expect(drawn).toEqual({ low: 30, balanced: 60, high: 60 });
});
