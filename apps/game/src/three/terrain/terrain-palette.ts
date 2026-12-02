import { BiomeType } from "@bibliothecadao/types/terrain";
import { Color } from "three/src/math/Color.js";

export interface TerrainBiomeDescriptor {
  foliage: number;
  label: string;
  primary: string;
  roughness: number;
  secondary: string;
  shore: number;
  snow: number;
  stone: number;
}

export const TERRAIN_BIOME_ORDER = Object.freeze([
  BiomeType.DeepOcean,
  BiomeType.Ocean,
  BiomeType.Beach,
  BiomeType.Scorched,
  BiomeType.Bare,
  BiomeType.Tundra,
  BiomeType.Snow,
  BiomeType.TemperateDesert,
  BiomeType.Shrubland,
  BiomeType.Taiga,
  BiomeType.Grassland,
  BiomeType.TemperateDeciduousForest,
  BiomeType.TemperateRainForest,
  BiomeType.SubtropicalDesert,
  BiomeType.TropicalSeasonalForest,
  BiomeType.TropicalRainForest,
] as const);

interface TerrainBiomeTones {
  shadow: Color;
  body: Color;
  light: Color;
}

const TERRAIN_BIOME_GROUND_TONES = {
  [BiomeType.Underground]: ["#262021", "#393131", "#4d4444"],
  [BiomeType.None]: ["#232724", "#303530", "#3f4640"],
  [BiomeType.DeepOcean]: ["#172c4b", "#214670", "#2f5c8c"],
  [BiomeType.Ocean]: ["#206777", "#368995", "#4fa6b0"],
  [BiomeType.Beach]: ["#d6b986", "#f0dcae", "#fbf0d2"],
  [BiomeType.Scorched]: ["#332b2b", "#4a403e", "#645653"],
  [BiomeType.Bare]: ["#5d6066", "#8e9197", "#c3c5c9"],
  [BiomeType.Tundra]: ["#8d8a70", "#a8a587", "#c2bfa1"],
  [BiomeType.Snow]: ["#c9d6e6", "#e8eef4", "#f8fbff"],
  [BiomeType.TemperateDesert]: ["#a8693f", "#c98a5c", "#deab80"],
  [BiomeType.Shrubland]: ["#8a9a55", "#a9b56b", "#c6cf87"],
  [BiomeType.Taiga]: ["#45776a", "#5b8f7c", "#79a892"],
  [BiomeType.Grassland]: ["#5d9a45", "#7fb655", "#a5cf6c"],
  [BiomeType.TemperateDeciduousForest]: ["#47823f", "#5f9f52", "#7fb868"],
  [BiomeType.TemperateRainForest]: ["#2d7557", "#3f8f6a", "#5caa82"],
  [BiomeType.SubtropicalDesert]: ["#c68a4c", "#e8bb7a", "#f7dba6"],
  [BiomeType.TropicalSeasonalForest]: ["#74953b", "#8fb04a", "#abc765"],
  [BiomeType.TropicalRainForest]: ["#2a7f3e", "#3a9a4d", "#58b865"],
} satisfies Record<BiomeType, [shadow: string, body: string, light: string]>;

export const TERRAIN_BIOME_DESCRIPTORS: Readonly<Record<BiomeType, TerrainBiomeDescriptor>> = Object.freeze({
  [BiomeType.Underground]: descriptor(BiomeType.Underground, "Ethereal", 0.92, 0, 0.82, 0, 0),
  [BiomeType.None]: descriptor(BiomeType.None, "Unknown", 1, 0, 0, 0, 0),
  [BiomeType.DeepOcean]: descriptor(BiomeType.DeepOcean, "Deep Ocean", 0.34, 0, 0, 0, 0),
  [BiomeType.Ocean]: descriptor(BiomeType.Ocean, "Ocean", 0.3, 0, 0, 0, 0),
  [BiomeType.Beach]: descriptor(BiomeType.Beach, "Beach", 0.82, 0.04, 0.06, 0, 1),
  [BiomeType.Scorched]: descriptor(BiomeType.Scorched, "Scorched", 0.96, 0.01, 0.9, 0, 0),
  [BiomeType.Bare]: descriptor(BiomeType.Bare, "Bare", 0.92, 0.01, 0.82, 0, 0),
  [BiomeType.Tundra]: descriptor(BiomeType.Tundra, "Tundra", 0.95, 0.08, 0.48, 0.3, 0),
  [BiomeType.Snow]: descriptor(BiomeType.Snow, "Snow", 0.94, 0.02, 0.2, 1, 0),
  [BiomeType.TemperateDesert]: descriptor(BiomeType.TemperateDesert, "Temperate Desert", 0.9, 0.08, 0.3, 0, 0),
  [BiomeType.Shrubland]: descriptor(BiomeType.Shrubland, "Shrubland", 0.96, 0.38, 0.22, 0, 0),
  [BiomeType.Taiga]: descriptor(BiomeType.Taiga, "Taiga", 0.98, 0.72, 0.3, 0.2, 0),
  [BiomeType.Grassland]: descriptor(BiomeType.Grassland, "Grassland", 1, 0.32, 0.08, 0, 0),
  [BiomeType.TemperateDeciduousForest]: descriptor(
    BiomeType.TemperateDeciduousForest,
    "Deciduous Forest",
    1,
    0.82,
    0.12,
    0,
    0,
  ),
  [BiomeType.TemperateRainForest]: descriptor(
    BiomeType.TemperateRainForest,
    "Temperate Rain Forest",
    0.98,
    0.9,
    0.16,
    0,
    0,
  ),
  [BiomeType.SubtropicalDesert]: descriptor(BiomeType.SubtropicalDesert, "Subtropical Desert", 0.88, 0.05, 0.2, 0, 0),
  [BiomeType.TropicalSeasonalForest]: descriptor(
    BiomeType.TropicalSeasonalForest,
    "Tropical Seasonal Forest",
    0.98,
    0.78,
    0.08,
    0,
    0,
  ),
  [BiomeType.TropicalRainForest]: descriptor(BiomeType.TropicalRainForest, "Tropical Rain Forest", 0.96, 1, 0.1, 0, 0),
});

function descriptor(
  biome: BiomeType,
  label: string,
  roughness: number,
  foliage: number,
  stone: number,
  snow: number,
  shore: number,
): TerrainBiomeDescriptor {
  const [secondary, primary] = TERRAIN_BIOME_GROUND_TONES[biome];
  return { foliage, label, primary, roughness, secondary, shore, snow, stone };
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
  const [shadow, body, light] = TERRAIN_BIOME_GROUND_TONES[biome];
  return { shadow: new Color(shadow), body: new Color(body), light: new Color(light) };
}
