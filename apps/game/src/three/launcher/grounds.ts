import { NEUTRAL_BIOME_CLIMATE } from "@bibliothecadao/eternum";
import { BiomeType } from "@bibliothecadao/types";

import type { TerrainPageRequest } from "@/three/terrain/terrain-types";
import { latticeToWorld } from "@/three/utils/hex-lattice";
import { fromRenderHex } from "@/three/world-origin";

import { HOME_ISLES, type HomeIsles, isIsleClear, outOfIsle } from "./home-isles";
import { type Island, ISLAND_PORTS, type Port } from "./island-ports";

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

const WARDROBE_LANE = 7;
export const WARDROBE_TURN = 22;
const isBeforeTheCastle = (x: number, z: number): boolean => {
  const turn = (WARDROBE_TURN * Math.PI) / 180;
  return (
    x * Math.sin(turn) + z * Math.cos(turn) > 0 && Math.abs(x * Math.cos(turn) - z * Math.sin(turn)) < WARDROBE_LANE
  );
};

const outOf = (x: number, z: number, { at, size }: Port) =>
  Math.hypot(x - at[0], z - at[1]) + wobble(x, z) * 0.45 - size;

const islands = (ports: Record<Island, Port>): Shape => ({
  bounds: { col: [-60, 60], row: [-48, 20] },
  biomeAt(x, z) {
    const frontier = outOf(x, z, ports.frontier);
    const blitz = outOf(x, z, ports.blitz);
    const eternum = outOf(x, z, ports.eternum);
    if (frontier < 0)
      return frontier > -0.9
        ? BiomeType.Beach
        : z < ports.frontier.at[1] - 1.2
          ? BiomeType.Snow
          : x < ports.frontier.at[0] + 0.6
            ? BiomeType.Taiga
            : BiomeType.Grassland;
    if (blitz < 0)
      return blitz > -0.9 ? BiomeType.Beach : blitz < -2.5 ? BiomeType.Scorched : BiomeType.TemperateDesert;
    if (eternum < 0) return eternum > -1 ? BiomeType.Beach : BiomeType.TemperateDeciduousForest;
    return Math.min(frontier, blitz, eternum) < 2.4 ? BiomeType.Ocean : BiomeType.DeepOcean;
  },
});

export const GATE_SPIRE = [0, -6.5] as const satisfies Spot;
const shore = (x: number, z: number) => 19 + Math.sin(x * 0.2) * 3 + wobble(x, z) * 0.6 + z;

const homeIsles = ({ castle, spire, shop, season }: HomeIsles, bounds: Shape["bounds"]): Shape => ({
  bounds,
  biomeAt(x, z) {
    const out = (isle: HomeIsles[keyof HomeIsles]) => outOfIsle(x, z, isle) + wobble(x, z) * 0.35;
    const nearest = Math.min(...[castle, spire, shop, season].map(out));
    if (nearest >= 0) return nearest > 4 ? BiomeType.DeepOcean : BiomeType.Ocean;
    if (out(spire) < 0) return BiomeType.Scorched;
    if (out(shop) < 0) return out(shop) > -0.7 ? BiomeType.Beach : BiomeType.SubtropicalDesert;
    if (out(season) < 0) return BiomeType.Snow;
    return out(castle) > -0.9 ? BiomeType.Beach : BiomeType.Grassland;
  },
});

const SHAPES = {
  "home-desktop": homeIsles(HOME_ISLES.desktop, { col: [-44, 44], row: [-44, 26] }),
  "home-phone": homeIsles(HOME_ISLES.phone, { col: [-34, 34], row: [-44, 30] }),
  kingdom: coast(9.4),
  "first-stones": coast(8.6),
  "islands-phone": islands(ISLAND_PORTS.phone),
  "islands-desktop": islands(ISLAND_PORTS.desktop),
  gate: {
    bounds: { col: [-24, 24], row: [-26, 20] },
    biomeAt(x, z) {
      if (z > 8.6 + Math.abs(x) * 0.12 + Math.sin(x) * 0.5) return Math.abs(x) < 3 ? BiomeType.Tundra : BiomeType.Taiga;
      if (reach(x, z, GATE_SPIRE[0], GATE_SPIRE[1]) < 3.6) return BiomeType.Tundra;
      if (Math.abs(x) < 2.2 && z > -5) return BiomeType.Tundra;
      return null;
    },
  },
  shop: {
    bounds: { col: [-26, 26], row: [-36, 14] },
    biomeAt(x, z) {
      const land = shore(x, z);
      if (land < 0) return land > -1.6 ? BiomeType.Beach : BiomeType.TemperateDeciduousForest;
      return land < 3 ? BiomeType.Ocean : BiomeType.DeepOcean;
    },
  },
  hall: { bounds: { col: [-6, 6], row: [-6, 6] }, biomeAt: () => BiomeType.Grassland },
} satisfies Record<string, Shape>;

export type ShapeName = keyof typeof SHAPES;

const beforeTheKeep = (x: number, z: number) => Math.hypot(x, z - 1) < 8;

export const GROUNDS = {
  "home-desktop": { shape: "home-desktop", taken: [], clear: (x, z) => isIsleClear(x, z, HOME_ISLES.desktop) },
  "home-phone": { shape: "home-phone", taken: [], clear: (x, z) => isIsleClear(x, z, HOME_ISLES.phone) },
  kingdom: { shape: "kingdom", taken: ["keep", "ship", "tower"], clear: beforeTheKeep },
  campfire: { shape: "kingdom", taken: ["keep", "ship", "tower"], clear: (x, z) => Math.hypot(x, z - 3) < 11 },
  wardrobe: {
    shape: "kingdom",
    taken: ["keep", "tower"],
    clear: (x, z) => isBeforeTheCastle(x, z) || beforeTheKeep(x, z),
  },
  "first-stones": { shape: "first-stones", taken: ["keep", "ship"], clear: (x, z) => Math.hypot(x, z - 1) < 7 },
  "islands-phone": {
    shape: "islands-phone",
    taken: ["keep"],
    clear: (x, z) => outOf(x, z, ISLAND_PORTS.phone.blitz) < 0,
  },
  "islands-desktop": {
    shape: "islands-desktop",
    taken: ["keep"],
    clear: (x, z) => outOf(x, z, ISLAND_PORTS.desktop.blitz) < 0,
  },
  gate: {
    shape: "gate",
    taken: ["keep"],
    clear: (x, z) => Math.abs(x) < 3.4 || Math.hypot(x - GATE_SPIRE[0], z - GATE_SPIRE[1]) < 5,
  },
  shop: { shape: "shop", taken: ["keep"], clear: () => false },
  hall: { shape: "hall", taken: [], clear: () => true },
} satisfies Record<string, Ground>;

export type GroundName = keyof typeof GROUNDS;

const CLIMATE = { ...NEUTRAL_BIOME_CLIMATE, elevation_seed: 137, moisture_seed: 991 };

export const GROUND_SUBDIVISIONS = 3;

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
