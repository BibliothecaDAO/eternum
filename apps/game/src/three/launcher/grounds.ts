import { NEUTRAL_BIOME_CLIMATE } from "@bibliothecadao/eternum";
import { BiomeType } from "@bibliothecadao/types";

import type { TerrainPageRequest } from "@/three/terrain/terrain-types";
import { latticeHexAt, latticeToWorld } from "@/three/utils/hex-lattice";
import { fromRenderHex } from "@/three/world-origin";

import { HOME_ISLES, type HomeIsles, isIsleClear, outOfIsle, outOfLongIsle, RACE_ISLES } from "./home-isles";

export type Spot = readonly [x: number, z: number];

export const STANDS = { keep: [0, 0], ship: [-6, -3], tower: [6, -14] } as const;
type Stand = keyof typeof STANDS;
export type Hex = (typeof STANDS)[Stand];

interface Shape {
  bounds: { col: readonly [number, number]; row: readonly [number, number] };
  biomeAt(x: number, z: number): BiomeType | null;
}
interface Ground {
  shape: ShapeName;
  taken: readonly Stand[];
  clear(x: number, z: number): boolean;
}

const wobble = (x: number, z: number) => Math.sin(x * 0.55 + z * 0.2) * 1.1 + Math.cos(z * 0.5 - x * 0.18) * 1.1;
const reach = (x: number, z: number, cx: number, cz: number) => Math.hypot(x - cx, z - cz) + wobble(x, z) * 0.7;

export const inlandAt = (x: number, z: number) => x + z * 0.12 + wobble(x, z) * 0.8;

const coast = (meadow: number): Shape => ({
  bounds: { col: [-26, 26], row: [-26, 22] },
  biomeAt(x, z) {
    const west = inlandAt(x, z);
    if (west < -15) return BiomeType.DeepOcean;
    if (west < -9.9) return BiomeType.Ocean;
    if (west < -8.4) return BiomeType.Beach;
    if (reach(x, z, 0, 1.5) < meadow) return BiomeType.Grassland;
    return z < -14 ? BiomeType.Taiga : BiomeType.TemperateDeciduousForest;
  },
});

const homeIsles = (isles: HomeIsles, race: Parameters<typeof outOfLongIsle>[2], bounds: Shape["bounds"]) => {
  const names = Object.keys(isles) as (keyof HomeIsles)[];
  const out = (x: number, z: number, name: keyof HomeIsles) => outOfIsle(x, z, isles[name]) + wobble(x, z) * 0.35;
  return {
    bounds,
    isles,
    isleAt(worldX: number, worldZ: number) {
      const { col, row } = latticeHexAt(worldX, worldZ);
      const { x, z } = latticeToWorld(col, row);
      return names.find((name) => out(x, z, name) < 0) ?? null;
    },
    biomeAt(x: number, z: number) {
      const outOfRace = outOfLongIsle(x, z, race) + wobble(x, z) * 0.2;
      const nearest = Math.min(outOfRace, ...names.map((name) => out(x, z, name)));
      if (nearest >= 0) return nearest > 4 ? BiomeType.DeepOcean : BiomeType.Ocean;
      if (out(x, z, "spire") < 0) return BiomeType.Scorched;
      if (out(x, z, "shop") < 0) return nearest > -0.7 ? BiomeType.Beach : BiomeType.SubtropicalDesert;
      if (out(x, z, "season") < 0 || outOfRace < 0) return BiomeType.Snow;
      return nearest > -0.9 ? BiomeType.Beach : BiomeType.Grassland;
    },
  };
};

const SHAPES = {
  "home-desktop": homeIsles(HOME_ISLES.desktop, RACE_ISLES.desktop, { col: [-44, 44], row: [-44, 26] }),
  "home-phone": homeIsles(HOME_ISLES.phone, RACE_ISLES.phone, { col: [-34, 34], row: [-44, 30] }),
  kingdom: coast(9.4),
  "first-stones": coast(8.6),
  "open-sea": { bounds: { col: [-60, 60], row: [-48, 20] }, biomeAt: () => BiomeType.DeepOcean },
} satisfies Record<string, Shape>;

export type ShapeName = keyof typeof SHAPES;

const beforeTheKeep = (x: number, z: number) => Math.hypot(x, z - 1) < 8;

export const GROUNDS = {
  "home-desktop": {
    shape: "home-desktop",
    taken: [],
    clear: (x, z) => isIsleClear(x, z, HOME_ISLES.desktop, RACE_ISLES.desktop),
  },
  "home-phone": {
    shape: "home-phone",
    taken: [],
    clear: (x, z) => isIsleClear(x, z, HOME_ISLES.phone, RACE_ISLES.phone),
  },
  kingdom: { shape: "kingdom", taken: ["keep", "ship", "tower"], clear: beforeTheKeep },
  campfire: { shape: "kingdom", taken: ["keep", "ship", "tower"], clear: (x, z) => Math.hypot(x, z - 3) < 11 },
  "first-stones": { shape: "first-stones", taken: ["keep", "ship"], clear: (x, z) => Math.hypot(x, z - 1) < 7 },
  "open-sea": { shape: "open-sea", taken: [], clear: () => true },
} satisfies Record<string, Ground>;

export type GroundName = keyof typeof GROUNDS;

export const islandsFor = (ground: GroundName) => {
  const shape = SHAPES[GROUNDS[ground].shape];
  return "isleAt" in shape ? shape : undefined;
};

const CLIMATE = { ...NEUTRAL_BIOME_CLIMATE, elevation_seed: 137, moisture_seed: 991 };

const GROUND_SUBDIVISIONS = 3;

export function groundRequest(name: GroundName): TerrainPageRequest {
  const { shape, taken, clear }: Ground = GROUNDS[name];
  const { bounds, biomeAt }: Shape = SHAPES[shape];
  const occupied = new Set(taken.map((stand) => STANDS[stand].join(":")));
  const cells: TerrainPageRequest["cells"][number][] = [];
  for (let row = bounds.row[0]; row <= bounds.row[1]; row++)
    for (let col = bounds.col[0]; col <= bounds.col[1]; col++) {
      const { x, z } = latticeToWorld(col, row);
      const biome = biomeAt(x, z);
      cells.push({
        ...fromRenderHex(col, row),
        biome,
        previewBiome: biome ?? BiomeType.Taiga,
        occupied: occupied.has(`${col}:${row}`) || clear(x, z),
      });
    }
  return {
    cells,
    halo: [],
    climate: CLIMATE,
    mapCenter: 0,
    pageKey: `launcher-${name}`,
    roadSegments: [],
    settlementAnchors: [],
    subdivisions: GROUND_SUBDIVISIONS,
  };
}
