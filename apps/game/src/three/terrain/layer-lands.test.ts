import { NEUTRAL_BIOME_CLIMATE } from "@bibliothecadao/eternum";
import { layerBiomeAt } from "./layer-biomes";
import { describe, expect, it } from "vitest";

import { nonEmpty } from "@/testing/non-empty";
import { crackLands, distanceInSteps, gladeLands, landSeed, stepsFrom } from "./layer-lands";

const NEIGHBOURS = [
  [1, 0],
  [0, 1],
  [-1, 1],
  [-1, 0],
  [0, -1],
  [1, -1],
] as const;
const RADIUS = 18;
const DAYS = [1, 2, 3, 4, 5, 6];
const tiles = Array.from({ length: 2 * RADIUS + 1 }, (_, q) => q - RADIUS)
  .flatMap((q, _, all) => all.map((r) => ({ q, r })))
  .filter((steps) => distanceInSteps(steps) <= RADIUS);
const mapOf = (lands: typeof gladeLands, day: number) => {
  const landAt = lands(landSeed(300_000, 100_000 + day * 800_000));
  return { landAt, drawn: tiles.map(landAt) };
};

describe.each([
  ["Veil", gladeLands],
  ["Hollow", crackLands],
] as const)("the lands of the %s", (_, lands) => {
  it.each(DAYS)("hold all four lands and leave no tile alone on day %i", (day) => {
    const { landAt, drawn } = mapOf(lands, day);
    expect([...new Set(drawn)].sort()).toEqual([0, 1, 2, 3]);
    for (const [at, { q, r }] of nonEmpty(tiles.entries()))
      expect(NEIGHBOURS.some(([dq, dr]) => landAt({ q: q + dq, r: r + dr }) === drawn[at])).toBe(true);
  });

  it("are the same each time a day is drawn and new the next day", () => {
    expect(mapOf(lands, 1).drawn).toEqual(mapOf(lands, 1).drawn);
    const [first, second] = [mapOf(lands, 1).drawn, mapOf(lands, 2).drawn];
    expect(first.filter((land, at) => land === second[at]).length / tiles.length).toBeLessThan(0.5);
  });

  it("go on in the Dark, past the last ring", () => {
    const { landAt } = mapOf(lands, 1);
    expect(new Set(tiles.map(({ q, r }) => landAt({ q: q + 36, r }))).size).toBeGreaterThanOrEqual(3);
  });
});

it("opens the Veil on open pink ground and the Hollow on meltwater", () => {
  for (const day of nonEmpty(DAYS)) {
    const layerCentre = { col: 300_000, row: 100_000 + day * 800_000 };
    const climate = { ...NEUTRAL_BIOME_CLIMATE, layerCentre };
    expect(layerBiomeAt(1, layerCentre.col, layerCentre.row, climate)).toBe("bloomvault");
    expect(layerBiomeAt(2, layerCentre.col, layerCentre.row, climate)).toBe("lantern-drift");
  }
});

it("counts steps from a centre on an odd or an even row alike", () => {
  for (const centre of [
    { col: 50, row: 50 },
    { col: 50, row: 51 },
  ]) {
    expect(stepsFrom(centre, centre)).toEqual({ q: 0, r: 0 });
    expect(distanceInSteps(stepsFrom(centre, { col: centre.col, row: centre.row + 1 }))).toBe(1);
    expect(distanceInSteps(stepsFrom(centre, { col: centre.col - 2, row: centre.row }))).toBe(2);
  }
});
