import { nativeRingConstants } from "@bibliothecadao/eternum/game-client";
import { HEX_HORIZONTAL_SPACING, HEX_VERTICAL_SPACING } from "../utils/hex-lattice";

const { RING_COUNT, RING_WIDTH_STEPS } = nativeRingConstants;
const SIDES = [
  [1, 0],
  [0, 1],
  [-1, 1],
  [-1, 0],
  [0, -1],
  [1, -1],
] as const;
type Tile = readonly [q: number, r: number];

const beside = ([q, r]: Tile, side: number): Tile => {
  const [sideQ, sideR] = SIDES[(side + 6) % 6];
  return [q + sideQ, r + sideR];
};
const stepsFromCentre = ([q, r]: Tile) => Math.max(Math.abs(q), Math.abs(r), Math.abs(q + r));
const middleOfTile = ([q, r]: Tile) => ({ x: (q + r / 2) * HEX_HORIZONTAL_SPACING, y: r * HEX_VERTICAL_SPACING });

function tilesAtSteps(steps: number): Tile[] {
  const across = Array.from({ length: steps * 2 + 1 }, (_, index) => index - steps);
  return across.flatMap((q) => across.map((r): Tile => [q, r])).filter((tile) => stepsFromCentre(tile) === steps);
}

function lineCorner(tile: Tile, side: number, nextSide: number, outside: (tile: Tile) => boolean) {
  const inner = middleOfTile(tile);
  const outer = middleOfTile(beside(tile, side));
  const third = middleOfTile(beside(tile, nextSide));
  const on = { x: (inner.x + outer.x + third.x) / 3, y: (inner.y + outer.y + third.y) / 3 };
  const [a, b] = outside(beside(tile, nextSide)) ? [on, inner] : [outer, on];
  const at = (across: number) => ({ x: on.x + (a.x - b.x) * across, y: on.y + (a.y - b.y) * across });
  return { on, at };
}

function* ringEdges() {
  for (let ring = 1; ring <= RING_COUNT; ring++) {
    const lastSteps = ring * RING_WIDTH_STEPS;
    const outside = (tile: Tile) => stepsFromCentre(tile) > lastSteps;
    for (const tile of tilesAtSteps(lastSteps)) {
      for (let side = 0; side < 6; side++) {
        if (!outside(beside(tile, side))) continue;
        const from = lineCorner(tile, side, side - 1, outside);
        const to = lineCorner(tile, side, side + 1, outside);
        yield { ring, center: middleOfTile(tile), from, to, dark: ring === RING_COUNT };
      }
    }
  }
}

export const MAP_RING_EDGES = Array.from(ringEdges());
