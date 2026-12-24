import { expect, it } from "vitest";

import { cutRendered, renderedBox, shownScale } from "./ui-tile";

it("stands a rendered plate's face on its button, keeps both ends whole and stretches only the middle", () => {
  const picture = { width: 1000, height: 380 };
  const plate = { url: "stone", face: { left: 50, top: 90, width: 900, height: 200 }, ends: [100, 60] as const };
  const box = renderedBox({ x: 20, y: 10, width: 600, height: 100 }, plate, picture);
  expect(box).toEqual({ x: -5, y: -35, width: 650, height: 190 });
  const pieces = cutRendered(box, plate, picture, { width: 500, height: 190 });
  expect(pieces.map(({ x, width, height, source }) => [x, width, height, source.left, source.width])).toEqual([
    [-5, 75, 190, 0, 75],
    [70, 520, 190, 75, 370],
    [590, 55, 190, 445, 55],
  ]);
});

it("keeps a rendered panel's four corners at their own size, whatever the panel's", () => {
  const picture = { width: 440, height: 440 };
  const nine = { tops: [60, 40] as const, pixels: 2, rim: 3 };
  const face = { left: 20, top: 20, width: 400, height: 400 };
  const panel = { url: "oak", face, ends: [60, 60] as const, nine };
  const cornersAt = (width: number, height: number) => {
    const box = renderedBox({ x: 0, y: 0, width, height }, panel, picture);
    expect(box).toEqual({ x: -10, y: -10, width: width + 20, height: height + 20 });
    const pieces = cutRendered(box, panel, picture, { width: 220, height: 220 });
    expect(pieces).toHaveLength(9);
    return [0, 2, 6, 8].map((at) => [pieces[at]!.width, pieces[at]!.height]);
  };
  const corners = [
    [40, 40],
    [40, 40],
    [40, 30],
    [40, 30],
  ];
  expect(cornersAt(300, 200)).toEqual(corners);
  expect(cornersAt(900, 700)).toEqual(corners);
});

it("shortens the straight sides of a panel lower than its ends, at one scale and its corners whole", () => {
  const picture = { width: 440, height: 440 };
  const face = { left: 20, top: 20, width: 400, height: 400 };
  const nine = { tops: [100, 100] as const, pixels: 2, rim: 3, corner: 40 };
  const panel = { url: "oak", face, ends: [60, 60] as const, nine };
  const heights = [99, 90, 60];
  expect(heights.map((height) => shownScale({ width: 200, height }, panel))).toEqual([0.5, 0.5, 0.5]);
  const box = renderedBox({ x: 0, y: 0, width: 200, height: 60 }, panel, picture);
  const pieces = cutRendered(box, panel, picture, { width: 220, height: 220 });
  expect(pieces.map(({ y, height, source }) => [y, height, source.top, source.height])).toEqual([
    ...Array(3).fill([-10, 40, 0, 40]),
    ...Array(3).fill([30, 40, 180, 40]),
  ]);
  expect(shownScale({ width: 200, height: 20 }, panel)).toBe(0.25);
});

it("draws a panel too small for its corners smaller as a whole, never with crushed corners", () => {
  const picture = { width: 440, height: 440 };
  const face = { left: 20, top: 20, width: 400, height: 400 };
  const panel = { url: "oak", face, ends: [60, 60] as const, nine: { tops: [60, 60] as const, pixels: 2, rim: 3 } };
  const box = renderedBox({ x: 0, y: 0, width: 200, height: 30 }, panel, picture);
  expect(box).toEqual({ x: -5, y: -5, width: 210, height: 40 });
  const pieces = cutRendered(box, panel, picture, { width: 110, height: 110 });
  expect(pieces.map(({ width, height }) => [width, height])).toEqual([
    [20, 20],
    [170, 20],
    [20, 20],
    [20, 20],
    [170, 20],
    [20, 20],
  ]);
});
