import { NEUTRAL_BIOME_CLIMATE } from "@bibliothecadao/eternum";
import { BiomeType } from "@bibliothecadao/types/terrain";
import { float, vec2 } from "three/tsl";
import { describe, expect, it } from "vitest";

import { nonEmpty } from "@/testing/non-empty";
import { evaluateTsl } from "@/testing/terrain/tsl-evaluate";
import { TERRAIN_HEX_HORIZONTAL_SPACING } from "./terrain-coordinates";
import { prepareTerrainPage } from "./terrain-page-builder";
import { standsOnLand, SHORE_ANSWERS } from "./terrain-shore";
import { isTerrainWaterBiome } from "./terrain-water";
import { farthestWave, foamOf, waveLateness, wash } from "./terrain-water-node";

const COAST_BIOMES = Object.values(BiomeType).filter(
  (biome) => biome !== BiomeType.None && biome !== BiomeType.Underground && !isTerrainWaterBiome(biome),
);
const HALF_A_HEX = TERRAIN_HEX_HORIZONTAL_SPACING / 2;
const PLACES = [
  [0.4, 0.9],
  [7.3, -2.1],
  [-15.2, 11.6],
] as const;
const MOMENTS = Array.from({ length: 80 }, (_, at) => at * 0.25);

const washAt = (biome: BiomeType, [x, z]: readonly [number, number], inland: number, seconds: number) => {
  const { reach, foam, driesIn } = SHORE_ANSWERS[biome];
  const shore = { inland: float(inland), reach: float(reach), foam: float(foam), driesIn: float(driesIn) };
  const { depth, wet } = wash(vec2(x, z), shore, float(seconds), waveLateness(vec2(x, z)));
  return { depth: evaluateTsl(depth)[0]!, wet: evaluateTsl(wet)[0]! };
};
const frontAt = (biome: BiomeType, place: readonly [number, number], seconds: number) =>
  washAt(biome, place, 0, seconds).depth;

describe("the water on a shore", () => {
  it.each(COAST_BIOMES)("comes onto %s and goes back, and stays in the outer half of the tile", (biome) => {
    const fronts = PLACES.flatMap((place) => MOMENTS.map((seconds) => frontAt(biome, place, seconds)));
    expect(Math.max(...fronts)).toBeGreaterThan(0.05);
    expect(Math.max(...fronts)).toBeLessThan(HALF_A_HEX / 2);
    expect(Math.min(...fronts)).toBeCloseTo(0, 5);
  });

  it("skips only dry ground or a fully soaked bed without foam", () => {
    const at = vec2(...PLACES[0]);
    const pixel = { across: vec2(0.01, 0), down: vec2(0, 0.01) };
    for (const pond of [false, true]) {
      const reach = float(pond ? 0.008 : SHORE_ANSWERS[BiomeType.Grassland].reach);
      const limit = evaluateTsl(farthestWave(reach))[0]!;
      const skipped = new Set<number>();
      for (const inland of [limit, -0.02, -0.06, -0.3, -0.59]) {
        const shore = { inland: float(inland), reach, driesIn: float(1), foam: float(1), pond: float(Number(pond)) };
        for (const seconds of nonEmpty(MOMENTS.slice(0, 26))) {
          const time = float(seconds);
          const run = wash(at, shore, time, float(0));
          if (inland === limit) {
            expect(evaluateTsl(run.wet)).toEqual([0]);
            expect(evaluateTsl(run.depth)[0]).toBeLessThanOrEqual(0);
          } else if (evaluateTsl(run.submerged)[0]) {
            skipped.add(inland);
            expect(evaluateTsl(run.wet)).toEqual([1]);
            expect(evaluateTsl(foamOf({ at, time, shore, run, pixel }))).toEqual([0]);
          }
        }
      }
      expect([...skipped]).toEqual(pond ? [-0.06, -0.3, -0.59] : [-0.3, -0.59]);
    }
  });

  it("flows without a jump", () => {
    const step = 0.02;
    const fronts = Array.from({ length: 700 }, (_, at) => frontAt(BiomeType.Beach, PLACES[0], at * step));
    const leaps = fronts.slice(1).map((front, at) => Math.abs(front - fronts[at]!));
    expect(Math.max(...nonEmpty(leaps))).toBeLessThan(0.012);
  });

  it("does not come in along the whole coast at once, nor twice the same way", () => {
    const [here, there] = [PLACES[0], PLACES[2]].map((place) =>
      MOMENTS.map((seconds) => frontAt(BiomeType.Beach, place, seconds)),
    );
    const apart = here!.map((front, at) => Math.abs(front - there![at]!));
    expect(Math.max(...apart)).toBeGreaterThan(0.1);

    const heights = [0, 1, 2, 3, 4, 5].map((wave) =>
      Math.max(...Array.from({ length: 66 }, (_, at) => frontAt(BiomeType.Beach, PLACES[0], wave * 6.5 + at * 0.1))),
    );
    expect(Math.max(...heights) - Math.min(...heights)).toBeGreaterThan(0.03);
  });

  it("leaves the ground wet, which then dries slowly", () => {
    const at = 0.08;
    const step = 0.05;
    const moments = Array.from({ length: 400 }, (_, index) => washAt(BiomeType.Beach, PLACES[0], at, index * step));
    const left = moments.findIndex(({ depth }, index) => index > 0 && depth <= 0 && moments[index - 1]!.depth > 0);
    expect(left).toBeGreaterThan(0);
    expect(moments[left]!.wet).toBeGreaterThan(0.9);
    const uncovered = moments.slice(1).map(({ depth, wet }, index) => ({ depth, change: wet - moments[index]!.wet }));
    const jumps = uncovered.filter(({ depth }) => depth < 0).map(({ change }) => Math.abs(change));
    expect(Math.max(...nonEmpty(jumps))).toBeLessThan(0.05);
  });
});

it.each(COAST_BIOMES)("roots nothing in the sea beside %s, and hangs nothing over it", (biome) => {
  const biomeAt = (col: number) => (col % 3 === 0 ? BiomeType.Ocean : biome);
  const cells = Array.from({ length: 12 }, (_, col) => Array.from({ length: 12 }, (_, row) => ({ col, row })))
    .flat()
    .map((hex) => ({ ...hex, biome: biomeAt(hex.col), previewBiome: biomeAt(hex.col), occupied: false }));
  const sea = new Set(cells.filter((each) => each.biome === BiomeType.Ocean).map(({ col, row }) => `${col}:${row}`));
  const page = prepareTerrainPage({
    cells,
    climate: NEUTRAL_BIOME_CLIMATE,
    halo: [],
    mapCenter: 0,
    pageKey: "coast",
    roadSegments: [],
    settlementAnchors: [],
    strictBiomeParity: false,
  });
  for (const { worldX: x, worldZ: z } of nonEmpty(page.propInstances)) {
    expect(standsOnLand({ x, z }, (col, row) => sea.has(`${col}:${row}`))).toBe(true);
  }
});

it("leaves the rounded corners of a single island bare", () => {
  const sea = (col: number, row: number) => col !== 0 || row !== 0;
  expect(standsOnLand({ x: 0, z: 0.73 }, sea, 0.05)).toBe(false);
  expect(standsOnLand({ x: 0, z: 0.35 }, sea, 0.05)).toBe(true);
});
