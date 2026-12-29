import { BiomeType } from "@bibliothecadao/types/terrain";

import {
  findNearestTerrainHex,
  TERRAIN_HEX_HORIZONTAL_SPACING,
  terrainHexToWorld,
  terrainNeighborCoordinates,
  type TerrainWorldCoordinate,
} from "./terrain-coordinates";

export const BORDER = { sway: 0.22, blend: 0.32 } as const;
export const WOBBLE = { octaves: 4, strength: 0.45 } as const;
export const WOBBLE_LIMIT = WOBBLE.strength * (2 - 2 ** (1 - WOBBLE.octaves));
export const BORDER_SWAYS_AT_MOST = BORDER.sway * WOBBLE_LIMIT;
export const SHORE_DRIFT = 0.2;

interface ShoreAnswer {
  reach: number;
  foam: number;
  shine: number;
  driesIn: number;
  soaked: readonly [red: number, green: number, blue: number];
}

export const NEVER_SOAKED: ShoreAnswer = { reach: 0, foam: 0, shine: 0, driesIn: 1, soaked: [1, 1, 1] };

export const SHORE_ANSWERS: Record<BiomeType, ShoreAnswer> = {
  [BiomeType.None]: NEVER_SOAKED,
  [BiomeType.Underground]: NEVER_SOAKED,
  [BiomeType.Ocean]: NEVER_SOAKED,
  [BiomeType.DeepOcean]: NEVER_SOAKED,
  [BiomeType.Beach]: { reach: 0.36, foam: 0.95, shine: 1, driesIn: 1, soaked: [0.62, 0.56, 0.5] },
  [BiomeType.SubtropicalDesert]: { reach: 0.32, foam: 0.85, shine: 0.8, driesIn: 0.8, soaked: [0.66, 0.55, 0.46] },
  [BiomeType.TemperateDesert]: { reach: 0.24, foam: 0.75, shine: 0.6, driesIn: 0.8, soaked: [0.6, 0.5, 0.46] },
  [BiomeType.Grassland]: { reach: 0.2, foam: 0.55, shine: 0.35, driesIn: 1, soaked: [0.56, 0.66, 0.5] },
  [BiomeType.Shrubland]: { reach: 0.2, foam: 0.55, shine: 0.3, driesIn: 0.9, soaked: [0.58, 0.6, 0.46] },
  [BiomeType.TemperateDeciduousForest]: { reach: 0.16, foam: 0.5, shine: 0.35, driesIn: 1, soaked: [0.5, 0.52, 0.42] },
  [BiomeType.TemperateRainForest]: { reach: 0.16, foam: 0.45, shine: 0.45, driesIn: 1, soaked: [0.5, 0.58, 0.52] },
  [BiomeType.TropicalSeasonalForest]: { reach: 0.18, foam: 0.5, shine: 0.35, driesIn: 0.9, soaked: [0.54, 0.56, 0.4] },
  [BiomeType.TropicalRainForest]: { reach: 0.16, foam: 0.45, shine: 0.5, driesIn: 1, soaked: [0.48, 0.58, 0.44] },
  [BiomeType.Taiga]: { reach: 0.16, foam: 0.5, shine: 0.35, driesIn: 1, soaked: [0.52, 0.58, 0.56] },
  [BiomeType.Tundra]: { reach: 0.2, foam: 0.6, shine: 0.5, driesIn: 0.9, soaked: [0.6, 0.6, 0.58] },
  [BiomeType.Snow]: { reach: 0.22, foam: 0.7, shine: 1, driesIn: 1, soaked: [0.6, 0.8, 0.95] },
  [BiomeType.Bare]: { reach: 0.14, foam: 1, shine: 0.9, driesIn: 0.6, soaked: [0.46, 0.46, 0.5] },
  [BiomeType.Scorched]: { reach: 0.14, foam: 0.9, shine: 0.8, driesIn: 0.5, soaked: [0.42, 0.42, 0.48] },
};

function coastWeight(distance: number) {
  const x = Math.max(0, Math.min(1, 1 - distance / TERRAIN_HEX_HORIZONTAL_SPACING));
  return x * x * (3 - 2 * x);
}

export function standsOnLand(
  { x, z }: TerrainWorldCoordinate,
  isSea: (col: number, row: number) => boolean,
  radius = 0,
  owner = findNearestTerrainHex(x, z),
): boolean {
  if (isSea(owner.col, owner.row)) return false;
  const center = terrainHexToWorld(owner.col, owner.row);
  let coastal = false;
  let inland = coastWeight(Math.hypot(x - center.x, z - center.z) + radius);
  for (const { col, row } of terrainNeighborCoordinates(owner.col, owner.row)) {
    if (!isSea(col, row)) continue;
    coastal = true;
    const sea = terrainHexToWorld(col, row);
    inland -= coastWeight(Math.hypot(x - sea.x, z - sea.z) - radius);
  }
  return !coastal || inland > SHORE_DRIFT;
}

export function distanceToSea(
  { x, z }: TerrainWorldCoordinate,
  isSea: (col: number, row: number) => boolean,
  owner = findNearestTerrainHex(x, z),
): number {
  if (isSea(owner.col, owner.row)) return 0;
  const center = terrainHexToWorld(owner.col, owner.row);
  const toShores = terrainNeighborCoordinates(owner.col, owner.row)
    .filter(({ col, row }) => isSea(col, row))
    .map(({ col, row }) => {
      const sea = terrainHexToWorld(col, row);
      const [dx, dz] = [sea.x - center.x, sea.z - center.z];
      const spacing = Math.hypot(dx, dz);
      return spacing / 2 - ((x - center.x) * dx + (z - center.z) * dz) / spacing;
    });
  return Math.min(Number.POSITIVE_INFINITY, ...toShores);
}
