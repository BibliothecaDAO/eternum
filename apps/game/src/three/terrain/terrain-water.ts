import { BiomeType } from "@bibliothecadao/types/terrain";

export function isTerrainWaterBiome(biome: BiomeType | null): biome is BiomeType.Ocean | BiomeType.DeepOcean {
  return biome === BiomeType.DeepOcean || biome === BiomeType.Ocean;
}
