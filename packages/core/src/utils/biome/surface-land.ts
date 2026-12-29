import { BiomeIdToType, BiomeType } from "@bibliothecadao/types/terrain";
import { nativeSurfaceLand } from "../../../../../contracts/l3/world-native/schema/balance.gen";
import { FixedTrait } from "./fixed-point";
import { noise as exactNoise } from "./simplex-noise";
import { noiseFloat } from "./simplex-noise-float";
import { Vec3 } from "./vec3";

type Place = { col: number; row: number };
type Steps = { east: number; northEast: number };
export type SurfaceDay = { number: number; centre: Place };
type SurfaceSeeds = { elevation_seed?: number; moisture_seed?: number };
type SurfaceClimate = { elevation: number; moisture: number; warmth: number };

const { numbers: SURFACE, kinds: DAY_KINDS, steps: LAND_STEPS } = nativeSurfaceLand;
const WHOLE = 10_000;
const REACH = 30;
const HEIGHT_UNIT = WHOLE * REACH;
const WARMTH_STEP = 300;
const HEIGHT_WAVE_TILES = 24;
const RAIN_WAVE_TILES = 16;

export const SURFACE_WARMTH_STEPS = [...new Set(LAND_STEPS.map(({ cooler_than }) => cooler_than / WHOLE))].filter(
  (warmth) => warmth < 1,
);

const DRAW_PRIME = 2_147_483_647n;
const COLD_SIDE = 4n;
const COAST_SIDE = 5n;
const KIND_ORDER = 6n;
const COAST_TURNS = [1, 2, 4, 5] as const;

const draw = (day: number, purpose: bigint): number => {
  const first = (BigInt(day) * 48_271n + purpose * 69_621n + 1n) % DRAW_PRIME;
  const second = (first * first + 40_692n) % DRAW_PRIME;
  return Number((second * second + purpose + 7n) % DRAW_PRIME);
};

const kindsOfBlock = (block: number): number[] => {
  const left = [0, 1, 2, 3];
  let rest = draw(block, KIND_ORDER) % 24;
  return [6, 2, 1, 1].map((ways) => {
    const [kind] = left.splice(Math.floor(rest / ways), 1);
    rest %= ways;
    return kind!;
  });
};

export const surfaceKindOn = (day: number): number => {
  const block = Math.floor(day / 4);
  const place = day % 4;
  const kinds = kindsOfBlock(block);
  const opensOnYesterday = place < 2 && kinds[0] === kindsOfBlock(block - 1)[3];
  return kinds[opensOnYesterday ? 1 - place : place]!;
};

const lean = (row: number): number => {
  const pair = Math.floor(row / 2);
  return pair + Math.min(1, row - 2 * pair);
};

const stepsFrom = (centre: Place, { col, row }: Place): Steps => ({
  east: col - centre.col - lean(row) + lean(centre.row),
  northEast: row - centre.row,
});

const placeAt = (centre: Place, { east, northEast }: Steps): Place => {
  const row = centre.row + northEast;
  return { col: centre.col - lean(centre.row) + east + lean(row), row };
};

const towards = (side: number, { east, northEast }: Steps): number => {
  const along = [2 * east + northEast, east + 2 * northEast, northEast - east][side % 3]!;
  return Math.max(-REACH, Math.min(REACH, side < 3 ? along : -along));
};

const realmLift = ({ east, northEast }: Steps): number => {
  const fromRealm = Math.max(Math.abs(east), Math.abs(northEast), Math.abs(east + northEast));
  return SURFACE.realm_lift * Math.max(0, SURFACE.realm_reach - fromRealm);
};

type Wave = (place: Place, seed: number, tiles: number) => number;

const exactWave: Wave = ({ col, row }, seed, tiles) => {
  const at = (coordinate: number) =>
    FixedTrait.fromInt(BigInt(coordinate + seed)).div(FixedTrait.fromInt(BigInt(tiles)));
  const raised = exactNoise(Vec3.new(at(col), FixedTrait.ZERO, at(row))).add(FixedTrait.ONE);
  return Number((raised.value * BigInt(WHOLE / 2)) >> 64n);
};

const smoothWave: Wave = ({ col, row }, seed, tiles) =>
  ((noiseFloat((col + seed) / tiles, 0, (row + seed) / tiles) + 1) * WHOLE) / 2;

const surfaceOf = ({ number, centre }: SurfaceDay, seeds: SurfaceSeeds, wave: Wave) => {
  const kind = DAY_KINDS[surfaceKindOn(number)]!;
  const coldSide = draw(number, COLD_SIDE) % 6;
  const coastSide = (coldSide + COAST_TURNS[draw(number, COAST_SIDE) % 4]!) % 6;
  const waveAt = (steps: Steps, seed: number, tiles: number) => wave(placeAt(centre, steps), seed, tiles);
  const groundAt = (steps: Steps): number => {
    const coast = towards(coastSide, steps);
    return (
      REACH * (waveAt(steps, seeds.elevation_seed ?? 0, HEIGHT_WAVE_TILES) + SURFACE.ground) -
      kind.sea * coast -
      SURFACE.shore_drop * Math.max(0, coast - SURFACE.shore_from)
    );
  };
  const heightAt = (steps: Steps): number => groundAt(steps) + realmLift(steps);
  const isWater = (height: number) => height < SURFACE.ocean * REACH;
  return {
    groundAt,
    isWater,
    isBesideWater: ({ east, northEast }: Steps): boolean => {
      const [x, y] = [
        [2, 0],
        [0, 2],
        [-2, 2],
      ][coastSide % 3] as [number, number];
      return (
        isWater(heightAt({ east: east + x, northEast: northEast + y })) ||
        isWater(heightAt({ east: east - x, northEast: northEast - y }))
      );
    },
    warmthAt: (steps: Steps, ground: number): number =>
      WARMTH_STEP * kind.warmth -
      10 * kind.cooling * towards(coldSide, steps) -
      7 * Math.max(0, ground - HEIGHT_UNIT / 2),
    wetnessAt: (steps: Steps): number =>
      REACH * kind.wetness +
      kind.rain * towards(coastSide, steps) +
      18 * (waveAt(steps, seeds.moisture_seed ?? 0, RAIN_WAVE_TILES) - WHOLE / 2),
  };
};

const grownLand = (warmth: number, wetness: number): BiomeType => {
  const step = LAND_STEPS.find(
    ({ cooler_than, drier_than }) => warmth < cooler_than * WARMTH_STEP && wetness < drier_than * REACH,
  );
  if (!step) throw new Error("A land step for every climate");
  return BiomeIdToType[step.land]!;
};

const share = (value: number, unit: number): number => Math.min(1, Math.max(0, value / unit));

const climateOf = (height: number, warmth: number, wetness: number): SurfaceClimate => ({
  elevation: share(height, HEIGHT_UNIT),
  moisture: share(wetness, HEIGHT_UNIT),
  warmth: share(warmth, WARMTH_STEP * WHOLE),
});

export const surfaceLandAt = (
  place: Place,
  day: SurfaceDay,
  seeds: SurfaceSeeds,
): SurfaceClimate & { biome: BiomeType } => {
  const surface = surfaceOf(day, seeds, exactWave);
  const steps = stepsFrom(day.centre, place);
  const ground = surface.groundAt(steps);
  const height = ground + realmLift(steps);
  const warmth = surface.warmthAt(steps, ground);
  const wetness = surface.wetnessAt(steps);
  const landHere = (): BiomeType => {
    if (height < SURFACE.deep_ocean * REACH) return BiomeType.DeepOcean;
    if (surface.isWater(height)) return BiomeType.Ocean;
    if (height < SURFACE.beach * REACH && surface.isBesideWater(steps)) return BiomeType.Beach;
    return grownLand(warmth, wetness);
  };
  return { biome: landHere(), ...climateOf(height, warmth, wetness) };
};

export const surfaceFieldAt = (place: Place, day: SurfaceDay, seeds: SurfaceSeeds): SurfaceClimate => {
  const surface = surfaceOf(day, seeds, smoothWave);
  const steps = stepsFrom(day.centre, place);
  const ground = surface.groundAt(steps);
  return climateOf(ground + realmLift(steps), surface.warmthAt(steps, ground), surface.wetnessAt(steps));
};
