import { afterEach, expect, it, vi } from "vitest";
import { createPaintedTexture } from "./painted-texture";

afterEach(() => vi.unstubAllGlobals());

const stubCanvas = (context: object | null) => {
  const asked: unknown[][] = [];
  vi.stubGlobal("document", {
    createElement: () => ({
      getContext: (...args: unknown[]) => {
        asked.push(args);
        return context;
      },
    }),
  });
  return asked;
};

it("paints a texture of the size asked on a canvas the CPU draws", () => {
  const context = { fillRect: () => {} };
  const asked = stubCanvas(context);
  const painted = createPaintedTexture(256, 512, "Probe banner");
  expect(asked).toEqual([["2d", { willReadFrequently: true }]]);
  expect(painted.context).toBe(context);
  expect(painted.texture.image).toMatchObject({ width: 256, height: 512 });
  expect(painted.texture.name).toBe("Probe banner");
});

it("refuses a canvas the browser cannot paint", () => {
  stubCanvas(null);
  expect(() => createPaintedTexture(64, 64, "Probe banner")).toThrow("Probe banner canvas is unavailable");
});
