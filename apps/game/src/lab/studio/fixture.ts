import { NEUTRAL_BIOME_CLIMATE } from "@bibliothecadao/eternum";
import { BiomeType, StructureType } from "@bibliothecadao/types";

import { terrainNeighborCoordinates } from "@/three/terrain/terrain-coordinates";
import type { TerrainCellInput, TerrainPageRequest } from "@/three/terrain/terrain-types";

type Hex = { col: number; row: number };

interface LandExtent {
  colFrom: number;
  rowFrom: number;
  columns: number;
  rows: number;
}
const OPEN_LAND: LandExtent = { colFrom: -8, rowFrom: -12, columns: 34, rows: 30 };
const FOGGED_LAND: LandExtent = { colFrom: 0, rowFrom: 0, columns: 24, rows: 18 };

export const isOnOpenLand = ({ col, row }: Hex): boolean =>
  col >= OPEN_LAND.colFrom &&
  col < OPEN_LAND.colFrom + OPEN_LAND.columns &&
  row >= OPEN_LAND.rowFrom &&
  row < OPEN_LAND.rowFrom + OPEN_LAND.rows;
const EXPLORE_STEPS = 3;

/**
 * The studio's set: one stretch of land holding a subject for each shot, apart enough that a close camera on one
 * leaves the others out of frame. The south-west corner lies under fog, with an explorer on its edge.
 */
export const STUDIO_PLACES = (() => {
  const exploreStart = { col: 5, row: 11 };
  const exploreRoute = walkSouth(exploreStart, EXPLORE_STEPS);
  const realm = { col: 7, row: 5 };
  return {
    realm,
    guards: terrainNeighborCoordinates(realm.col, realm.row),
    hyperstructure: { col: 17, row: 6 },
    attacker: { col: 13, row: 12 },
    // The hex beside the attacker, east of it on the same row.
    defender: { col: 14, row: 12 },
    exploreStart,
    exploreRoute,
  };
})();

export type StudioPlace = Exclude<keyof typeof STUDIO_PLACES, "exploreRoute" | "guards">;

/** The set's terrain with the first `revealed` steps of the explorer's route uncovered. */
export function createStudioTerrainRequest(revealed: number | null): TerrainPageRequest {
  const fogged = revealed !== null;
  const land = fogged ? FOGGED_LAND : OPEN_LAND;
  const uncovered = new Set(STUDIO_PLACES.exploreRoute.slice(0, revealed ?? 0).map(hexKey));
  const occupied = new Set([STUDIO_PLACES.realm, STUDIO_PLACES.hyperstructure].map(hexKey));
  const cells: TerrainCellInput[] = Array.from({ length: land.columns * land.rows }, (_, index) => {
    const hex = { col: land.colFrom + (index % land.columns), row: land.rowFrom + Math.floor(index / land.columns) };
    const biome = studioBiomeAt(hex);
    const explored = !fogged || !isUnderFog(hex) || uncovered.has(hexKey(hex));
    return {
      ...hex,
      biome: explored ? biome : null,
      previewBiome: biome,
      explored,
      occupied: occupied.has(hexKey(hex)),
    };
  });
  return {
    cells,
    climate: { ...NEUTRAL_BIOME_CLIMATE, elevation_seed: 137, moisture_seed: 991 },
    halo: [],
    mapCenter: 0,
    pageKey: `lab-studio:${revealed ?? "open"}`,
    roadSegments: [],
    settlementAnchors: [
      { ...STUDIO_PLACES.realm, level: 1, structureId: "studio-realm", structureType: StructureType.Realm },
    ],
    strictBiomeParity: false,
    subdivisions: 3,
  };
}

export const STUDIO_EXPLORE_STEPS = EXPLORE_STEPS;

function isUnderFog({ col, row }: Hex): boolean {
  if (col === STUDIO_PLACES.exploreStart.col && row === STUDIO_PLACES.exploreStart.row) return false;
  return row >= 12 + Math.sin(col * 0.9) * 0.6 && col <= 10 + Math.sin(row * 0.7);
}

export function studioBiomeAt({ col, row }: Hex): BiomeType {
  const x = col + Math.sin(row * 0.61) * 1.1;
  const y = row + Math.sin(col * 0.47) * 0.9;
  if (Math.hypot(x - 7, y - 5) < 3.6) return BiomeType.Grassland;
  if (Math.hypot(x - 17, y - 6) < 2.4) return BiomeType.TemperateDesert;
  if (x > 19 || y < 2) return BiomeType.Taiga;
  if (Math.hypot(x - 13.5, y - 12) < 4.5) return BiomeType.Grassland;
  return BiomeType.TemperateDeciduousForest;
}

function walkSouth(start: Hex, steps: number): Hex[] {
  const route: Hex[] = [];
  let current = start;
  for (let step = 0; step < steps; step += 1) {
    current = terrainNeighborCoordinates(current.col, current.row)
      .filter((hex) => hex.row === current.row + 1)
      .toSorted((a, b) => a.col - b.col)[0];
    route.push(current);
  }
  return route;
}

const hexKey = ({ col, row }: Hex) => `${col}:${row}`;
