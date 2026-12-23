import { expect, it } from "vitest";

import { cutInNine, cutRendered, renderedBox, type TilePiece, tileFor, type UiTile } from "./ui-tile";

const tile = (given: Partial<UiTile> = {}): UiTile => ({
  key: "oak",
  size: 60,
  cut: 20,
  out: 4,
  draw: () => {},
  ...given,
});
const row = (pieces: readonly TilePiece[], index: number) =>
  pieces.slice(index * 3, index * 3 + 3).map(({ x, width, source }) => [x, width, source.left, source.width]);

it("keeps a tile's corners whole and stretches only what is between them", () => {
  const pieces = cutInNine({ x: 100, y: 10, width: 300, height: 90 }, tile(), 1);
  expect(pieces).toHaveLength(9);
  const across = [
    [100, 24, 0, 24],
    [124, 252, 24, 20],
    [376, 24, 44, 24],
  ];
  expect([row(pieces, 0), row(pieces, 2)]).toEqual([across, across]);
  expect(pieces.map(({ y, height, source }) => [y, height, source.top, source.height])[4]).toEqual([34, 42, 24, 20]);
});

it("shares what room there is between the corners of a plate too small for them", () => {
  const pieces = cutInNine({ x: 0, y: 0, width: 30, height: 20 }, tile(), 1);
  expect(pieces.map(({ x, y, width, height, source }) => [x, y, width, height, source.left, source.top])).toEqual([
    [0, 0, 15, 10, 0, 0],
    [15, 0, 15, 10, 44, 0],
    [0, 10, 15, 10, 0, 44],
    [15, 10, 15, 10, 44, 44],
  ]);
});

it("takes the small tile only under the height that asks for it", () => {
  const thin = tile({ key: "thin" });
  const carved = tile({ small: { under: 56, tile: thin } });
  expect([tileFor(carved, 55).key, tileFor(carved, 56).key]).toEqual(["thin", "oak"]);
});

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
  const nine = { tops: [60, 40] as const, pixels: 2 };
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
