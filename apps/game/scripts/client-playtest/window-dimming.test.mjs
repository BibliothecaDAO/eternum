import sharp from "sharp";
import { expect, it } from "vitest";

import { brightnessLeftBehind } from "./window-dimming.mjs";

const PAGE = { width: 40, height: 80 };
const WINDOW = { left: 4, top: 20, right: 36, bottom: 80 };

const shotOf = async (around, scale = 1) => {
  const [width, height] = [PAGE.width * scale, PAGE.height * scale];
  const inside = sharp({
    create: {
      width: (WINDOW.right - WINDOW.left) * scale,
      height: (WINDOW.bottom - WINDOW.top) * scale,
      channels: 3,
      background: "white",
    },
  });
  return sharp({ create: { width, height, channels: 3, background: { r: around, g: around, b: around } } })
    .composite([{ input: await inside.png().toBuffer(), left: WINDOW.left * scale, top: WINDOW.top * scale }])
    .png()
    .toBuffer();
};

it.each([1, 2])("reads how much of the page's light is left around a window, at pixel ratio %i", async (scale) => {
  const bare = await shotOf(200, scale);
  expect(await brightnessLeftBehind(await shotOf(80, scale), bare, WINDOW, PAGE)).toBe(0.4);
  expect(await brightnessLeftBehind(bare, bare, WINDOW, PAGE)).toBe(1);
});

it("reads nothing where the window leaves no page to see", async () => {
  const shot = await shotOf(200);
  const whole = { left: 0, top: 0, right: PAGE.width, bottom: PAGE.height };
  expect(await brightnessLeftBehind(shot, shot, whole, PAGE)).toBeNull();
});
