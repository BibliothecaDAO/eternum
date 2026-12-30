import { BiomeType, getNeighborHexes } from "@bibliothecadao/types";
import { describe, expect, it, vi } from "vitest";
import { nativeSurfaceLand } from "../../../../../contracts/l3/world-native/schema/balance.gen";
import { Biome, NEUTRAL_BIOME_CLIMATE, type BiomeClimateConfig } from "./biome";
import { surfaceKindOn } from "./surface-land";

vi.setConfig({ testTimeout: 30_000 });

const FIRST_DAY = nativeSurfaceLand.numbers.first_day;
const ROWS_A_DAY = 800_000;
const centreOn = (number: number) => ({ col: 100_000, row: (number - FIRST_DAY) * ROWS_A_DAY + 100_000 });
const climateOn = (number: number): BiomeClimateConfig => ({
  ...NEUTRAL_BIOME_CLIMATE,
  elevation_seed: number,
  moisture_seed: number,
  day: { number, centre: centreOn(number) },
});

const surface = (() => {
  const centre = centreOn(FIRST_DAY);
  const rings = [[centre]];
  const seen = new Set([`${centre.col},${centre.row}`]);
  for (let ring = 1; ring <= 15; ring += 1) {
    const next = rings[ring - 1]!.flatMap(({ col, row }) => getNeighborHexes(col, row)).filter(({ col, row }) => {
      const key = `${col},${row}`;
      return !seen.has(key) && seen.add(key);
    });
    rings.push(next.map(({ col, row }) => ({ col, row })));
  }
  return rings.flat();
})();

const landOn = (number: number) => {
  const climate = climateOn(number);
  const rowsOn = centreOn(number).row - centreOn(FIRST_DAY).row;
  return new Map(surface.map(({ col, row }) => [`${col},${row}`, Biome.getBiome(col, row + rowsOn, climate)]));
};
const days = Array.from({ length: 48 }, (_, index) => landOn(FIRST_DAY + index));
const COLD_LANDS = [BiomeType.Snow, BiomeType.Tundra, BiomeType.Taiga, BiomeType.Bare];
const realmLandByKind = () => {
  const lands: BiomeType[][] = [[], [], [], []];
  for (let day = 0; day < 1_000; day += 1)
    for (let player = 0; player < 6; player += 1) {
      const number = FIRST_DAY + day;
      const centre = { col: 100_000 + player * 6_007, row: 100_015 + day * 31 };
      const climate = { ...climateOn(number), day: { number, centre } };
      lands[surfaceKindOn(number)]!.push(Biome.getBiome(centre.col, centre.row, climate));
    }
  return lands;
};
const surfaceLandByKind = () => {
  const lands: BiomeType[][] = [[], [], [], []];
  for (let day = 0; day < 400; day += 1)
    lands[surfaceKindOn(FIRST_DAY + day)]!.push(...landOn(FIRST_DAY + day).values());
  return lands;
};
const shareOf = (lands: BiomeType[], wanted: BiomeType[]) =>
  lands.filter((land) => wanted.includes(land)).length / lands.length;
const isSea = (land: BiomeType | undefined) => land === BiomeType.Ocean || land === BiomeType.DeepOcean;

describe("the Surface's land by kind of day", () => {
  it("holds all four kinds every four days and never one twice in a row", () => {
    const kinds = Array.from({ length: 4_000 }, (_, index) => surfaceKindOn(FIRST_DAY - (FIRST_DAY % 4) + index));
    expect(kinds.filter((kind, index) => kind === kinds[index - 1])).toEqual([]);
    for (let block = 0; block < kinds.length; block += 4)
      expect(kinds.slice(block, block + 4).toSorted()).toEqual([0, 1, 2, 3]);
  });

  it("has four lands and some sea each day, and no sea on or beside the Realm", () => {
    for (const day of days) {
      const counts = new Map<BiomeType, number>();
      for (const land of day.values()) counts.set(land, (counts.get(land) ?? 0) + 1);
      const lands = [...counts].filter(([land, tiles]) => !isSea(land) && land !== BiomeType.Beach && tiles >= 15);
      expect(lands.length).toBeGreaterThanOrEqual(4);
      expect([...day.values()].some(isSea)).toBe(true);
      expect(surface.slice(0, 7).some(({ col, row }) => isSea(day.get(`${col},${row}`)))).toBe(false);
    }
  });

  it("leaves the Realm's own ground cold on a cold day, and seldom on a dry or a wet coast", () => {
    const [coldNorth, dryCoast, woodland, wetCoast] = realmLandByKind();
    expect(shareOf(coldNorth!, COLD_LANDS)).toBeGreaterThan(0.85);
    expect(shareOf(dryCoast!, COLD_LANDS)).toBeLessThan(0.1);
    expect(shareOf(woodland!, COLD_LANDS)).toBeLessThan(0.45);
    expect(shareOf(woodland!, [BiomeType.Snow, BiomeType.Bare])).toBeLessThan(0.02);
    expect(shareOf(wetCoast!, COLD_LANDS)).toBeLessThan(0.1);
  });

  it("keeps cold land under a tenth of the whole Surface on a dry and a wet coast", () => {
    const [coldNorth, dryCoast, , wetCoast] = surfaceLandByKind();
    expect(shareOf(coldNorth!, COLD_LANDS)).toBeGreaterThan(0.5);
    expect(shareOf(dryCoast!, COLD_LANDS)).toBeLessThan(0.1);
    expect(shareOf(wetCoast!, COLD_LANDS)).toBeLessThan(0.1);
  });

  it("grows sand only within two steps of water", () => {
    const inner = surface.slice(0, 1 + 3 * 13 * 14);
    const dry = days.flatMap((day) =>
      inner.filter(({ col, row }) => {
        if (day.get(`${col},${row}`) !== BiomeType.Beach) return false;
        const near = getNeighborHexes(col, row).flatMap((hex) => [hex, ...getNeighborHexes(hex.col, hex.row)]);
        return !near.some((hex) => isSea(day.get(`${hex.col},${hex.row}`)));
      }),
    );
    expect(dry).toEqual([]);
  });

  it("draws two days of one kind differently", () => {
    const shared = days.flatMap((day, index) =>
      days
        .slice(index + 1)
        .filter((_, later) => surfaceKindOn(FIRST_DAY + index) === surfaceKindOn(FIRST_DAY + index + 1 + later))
        .map((other) => [...day].filter(([place, land]) => other.get(place) === land).length / surface.length),
    );
    expect(Math.max(...shared)).toBeLessThan(0.6);
  });

  it("gives the ground between tiles the height, warmth and wetness of the tiles", () => {
    const climate = climateOn(FIRST_DAY);
    for (const { col, row } of surface) {
      const tile = Biome.sampleEnvironment(col, row, climate);
      const ground = Biome.sampleField(col, row, climate);
      expect(ground.elevation).toBeCloseTo(tile.elevation, 3);
      expect(ground.moisture).toBeCloseTo(tile.moisture, 3);
      expect(ground.warmth).toBeCloseTo(tile.warmth!, 3);
    }
  });
});
