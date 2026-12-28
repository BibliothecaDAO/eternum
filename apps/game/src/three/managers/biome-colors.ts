import { BiomeIdToType, BiomeType } from "@bibliothecadao/types";

export const BIOME_GROUND_TONES = {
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

export const requireBiomeColor = (biome: BiomeType): string => BIOME_GROUND_TONES[biome][1];

const UNKNOWN_GROUND = "#4b5563";

export const groundColor = (biomeId: number | undefined): string => {
  const biome = resolveBiomeTypeFromId(biomeId);
  return biome ? requireBiomeColor(biome) : UNKNOWN_GROUND;
};
