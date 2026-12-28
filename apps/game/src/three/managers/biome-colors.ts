import { BiomeIdToType, BiomeType } from "@bibliothecadao/types";

import { BIOME_GROUND_TONES } from "../terrain/biome-ground-tones";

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
