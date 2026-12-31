import { BiomeType } from "@bibliothecadao/types/terrain";
import { Color } from "three/src/math/Color.js";

import { BIOME_GROUND_TONES } from "./biome-ground-tones";

export const FRESH_WATER = { shore: "#a5f2c9", shelf: "#36c5ac", deep: "#086c72" };

export interface TerrainBiomeDescriptor {
  foliage: number;
  primary: string;
  roughness: number;
  secondary: string;
  shore: number;
  snow: number;
  stone: number;
}

interface TerrainBiomeTones {
  shadow: Color;
  body: Color;
  light: Color;
}

export const TERRAIN_BIOME_DESCRIPTORS = Object.freeze({
  [BiomeType.Underground]: descriptor(BiomeType.Underground, 0.92, 0, 0.82, 0, 0),
  [BiomeType.None]: descriptor(BiomeType.None, 1, 0, 0, 0, 0),
  [BiomeType.DeepOcean]: descriptor(BiomeType.DeepOcean, 0.34, 0, 0, 0, 0),
  [BiomeType.Ocean]: descriptor(BiomeType.Ocean, 0.3, 0, 0, 0, 0),
  [BiomeType.Beach]: descriptor(BiomeType.Beach, 0.82, 0.04, 0.06, 0, 1),
  [BiomeType.Scorched]: descriptor(BiomeType.Scorched, 0.96, 0.01, 0.9, 0, 0),
  [BiomeType.Bare]: descriptor(BiomeType.Bare, 0.92, 0.01, 0.82, 0, 0),
  [BiomeType.Tundra]: descriptor(BiomeType.Tundra, 0.95, 0.08, 0.48, 0.3, 0),
  [BiomeType.Snow]: descriptor(BiomeType.Snow, 0.94, 0.02, 0.2, 1, 0),
  [BiomeType.TemperateDesert]: descriptor(BiomeType.TemperateDesert, 0.9, 0.08, 0.3, 0, 0),
  [BiomeType.Shrubland]: descriptor(BiomeType.Shrubland, 0.96, 0.38, 0.22, 0, 0),
  [BiomeType.Taiga]: descriptor(BiomeType.Taiga, 0.98, 0.72, 0.3, 0.2, 0),
  [BiomeType.Grassland]: descriptor(BiomeType.Grassland, 1, 0.32, 0.08, 0, 0),
  [BiomeType.TemperateDeciduousForest]: descriptor(BiomeType.TemperateDeciduousForest, 1, 0.82, 0.12, 0, 0),
  [BiomeType.TemperateRainForest]: descriptor(BiomeType.TemperateRainForest, 0.98, 0.9, 0.16, 0, 0),
  [BiomeType.SubtropicalDesert]: descriptor(BiomeType.SubtropicalDesert, 0.88, 0.05, 0.2, 0, 0),
  [BiomeType.TropicalSeasonalForest]: descriptor(BiomeType.TropicalSeasonalForest, 0.98, 0.78, 0.08, 0, 0),
  [BiomeType.TropicalRainForest]: descriptor(BiomeType.TropicalRainForest, 0.96, 1, 0.1, 0, 0),
} satisfies Record<BiomeType, TerrainBiomeDescriptor>);

function descriptor(
  biome: BiomeType,
  roughness: number,
  foliage: number,
  stone: number,
  snow: number,
  shore: number,
): TerrainBiomeDescriptor {
  const [secondary, primary] = BIOME_GROUND_TONES[biome];
  return { foliage, primary, roughness, secondary, shore, snow, stone };
}

export const TERRAIN_GROUNDS = Object.freeze([
  "water",
  "sand",
  "snow",
  "tundra",
  "rock",
  "ash",
  "grass",
  "forest",
  "ethereal",
] as const);
export type TerrainGround = (typeof TERRAIN_GROUNDS)[number];

export const TERRAIN_BIOME_GROUNDS = Object.freeze({
  [BiomeType.Underground]: "ethereal",
  [BiomeType.None]: "grass",
  [BiomeType.DeepOcean]: "water",
  [BiomeType.Ocean]: "water",
  [BiomeType.Beach]: "sand",
  [BiomeType.Scorched]: "ash",
  [BiomeType.Bare]: "rock",
  [BiomeType.Tundra]: "tundra",
  [BiomeType.Snow]: "snow",
  [BiomeType.TemperateDesert]: "sand",
  [BiomeType.Shrubland]: "grass",
  [BiomeType.Taiga]: "forest",
  [BiomeType.Grassland]: "grass",
  [BiomeType.TemperateDeciduousForest]: "forest",
  [BiomeType.TemperateRainForest]: "forest",
  [BiomeType.SubtropicalDesert]: "sand",
  [BiomeType.TropicalSeasonalForest]: "forest",
  [BiomeType.TropicalRainForest]: "forest",
} satisfies Record<BiomeType, TerrainGround>);

const GROUND_BASES = {
  water: "#2b6b80",
  sand: "#e6d3a3",
  snow: "#f1f5f9",
  tundra: "#b0a68a",
  rock: "#9aa0a6",
  ash: "#4d4741",
  grass: "#6fa03a",
  forest: "#2f5d34",
  ethereal: "#393131",
} satisfies Record<TerrainGround, string>;
const BIOME_TINT_SHARE = 0.3;

export function terrainBiomePaint(biome: BiomeType, tone: "primary" | "secondary"): Color {
  const base = new Color(GROUND_BASES[TERRAIN_BIOME_GROUNDS[biome]]);
  return base.lerp(new Color(TERRAIN_BIOME_DESCRIPTORS[biome][tone]), BIOME_TINT_SHARE);
}

export function terrainBiomeTones(biome: BiomeType): TerrainBiomeTones {
  const [shadow, body, light] = BIOME_GROUND_TONES[biome];
  return { shadow: new Color(shadow), body: new Color(body), light: new Color(light) };
}
