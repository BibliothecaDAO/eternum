import { expect, it } from "vitest";

import { cutInNine, repeated, type TilePiece, tileFor, type UiTile } from "./ui-tile";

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

it("repeats a grain without stretching it, its last piece cut at the edge", () => {
  const pieces = repeated({ x: 5, y: 0, width: 250, height: 80 }, 100);
  expect(pieces.map(({ x, width, height, source }) => [x, width, height, source.width, source.height])).toEqual([
    [5, 100, 80, 100, 80],
    [105, 100, 80, 100, 80],
    [205, 50, 80, 50, 80],
  ]);
});

it("takes the small tile only under the height that asks for it", () => {
  const thin = tile({ key: "thin" });
  const carved = tile({ small: { under: 56, tile: thin } });
  expect([tileFor(carved, 55).key, tileFor(carved, 56).key]).toEqual(["thin", "oak"]);
});
