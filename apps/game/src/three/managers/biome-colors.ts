import { BiomeIdToType, BiomeType } from "@bibliothecadao/types";

const BIOME_COLORS: Record<BiomeType | "Empty", string> = {
  Underground: "#393131",
  None: "#000000",
  DeepOcean: "#4a6b63",
  Ocean: "#657d71",
  Beach: "#d7b485",
  Scorched: "#393131",
  Bare: "#d1ae7f",
  Tundra: "#cfd4d4",
  Snow: "#cfd4d4",
  TemperateDesert: "#ad6c44",
  Shrubland: "#c1aa7f",
  Taiga: "#292d23",
  Grassland: "#6f7338",
  TemperateDeciduousForest: "#6f7338",
  TemperateRainForest: "#6f573e",
  SubtropicalDesert: "#926338",
  TropicalSeasonalForest: "#897049",
  TropicalRainForest: "#8a714a",
  Empty: "#000000",
};

export function resolveBiomeTypeFromId(biomeId: number | undefined): BiomeType | null {
  if (biomeId === undefined) return null;
  const biome = BiomeIdToType[biomeId];
  return biome && biome !== BiomeType.None ? biome : null;
}

export function requireBiomeTypeFromId(biomeId: number): BiomeType {
  const biome = resolveBiomeTypeFromId(biomeId);
  if (!biome) throw new Error(`Unknown explored-tile biome id ${biomeId}`);
  return biome;
}

export function requireBiomeColor(biome: BiomeType): string {
  const color = BIOME_COLORS[biome];
  if (!color) throw new Error(`Missing biome color for ${biome}`);
  return color;
}

const UNKNOWN_GROUND = "#4b5563";

export const groundColor = (biomeId: number | undefined): string => {
  const biome = resolveBiomeTypeFromId(biomeId);
  return biome ? requireBiomeColor(biome) : UNKNOWN_GROUND;
};
