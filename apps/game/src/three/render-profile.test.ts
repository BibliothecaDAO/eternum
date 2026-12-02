import { afterEach, expect, it, vi } from "vitest";

import { GRAPHICS_QUALITIES } from "./graphics-preferences";
import { compilesShadersSynchronously, createRenderProfile } from "./render-profile";

afterEach(() => vi.unstubAllGlobals());

const canvasWhoseWebGl2 = (extensions: string[] | null) => {
  const lost = vi.fn();
  const context =
    extensions &&
    ({
      getExtension: (name: string) =>
        name === "WEBGL_lose_context" ? { loseContext: lost } : extensions.includes(name) ? {} : null,
    } as unknown as WebGL2RenderingContext);
  const canvas = { getContext: (kind: string) => (kind === "webgl2" ? context : null) } as unknown as HTMLCanvasElement;
  return { canvas, lost };
};

it("reads a device as compiling shaders one at a time only where its WebGL2 lacks parallel compile, and frees its probe", () => {
  vi.stubGlobal("WebGL2RenderingContext", class {});
  const mali = canvasWhoseWebGl2([]);
  const desktop = canvasWhoseWebGl2(["KHR_parallel_shader_compile"]);

  expect(compilesShadersSynchronously(() => mali.canvas)).toBe(true);
  expect(compilesShadersSynchronously(() => desktop.canvas)).toBe(false);
  expect(compilesShadersSynchronously(() => canvasWhoseWebGl2(null).canvas)).toBe(false);
  expect([mali.lost, desktop.lost].map((lose) => lose.mock.calls.length)).toEqual([1, 1]);
});

it("draws High as today's picture, Balanced as the old Balanced (ratio 1, 512 shadows), and Low at 30 fps without the post chain", () => {
  expect(createRenderProfile("high", true)).toMatchObject({
    maxFps: null,
    visuals: { pixelRatio: 1.25, postProcessing: true, shadowMapSize: 1024, shadows: true },
  });
  expect(createRenderProfile("balanced", true)).toMatchObject({
    maxFps: null,
    visuals: { pixelRatio: 1, postProcessing: true, shadowMapSize: 512, shadows: true },
  });
  expect(createRenderProfile("low", true)).toMatchObject({
    maxFps: 30,
    visuals: { pixelRatio: 1, postProcessing: false, shadows: true },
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
