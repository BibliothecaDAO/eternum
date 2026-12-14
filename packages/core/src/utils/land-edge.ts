import { type BiomeType, BiomeTypeToId, type TroopType, troopTypeIndex } from "@bibliothecadao/types";
import type { blitzLands } from "../../../../config/source/blitz/balance";
import { nativeBlitzLands } from "../../../../contracts/l3/world-native/schema/balance.gen";

export type LandEdge = "strong" | "weak";

const LAND_KINDS = ["forest", "open", "snowAndShore"] as const satisfies readonly (keyof typeof blitzLands)[];
export type Land = (typeof LAND_KINDS)[number];

const landNumberOf = (biome: BiomeType): number => {
  const land = nativeBlitzLands.LAND_OF_BIOME[BiomeTypeToId[biome]];
  if (land === undefined) throw new Error(`No land for ${biome}`);
  return land;
};

export const landOf = (biome: BiomeType): Land | null => {
  const land = landNumberOf(biome);
  if (land === 0) return null;
  const kind = LAND_KINDS[land - 1];
  if (kind === undefined) throw new Error(`Land ${land} of ${biome} has no kind`);
  return kind;
};

export const landEdge = (troop: TroopType, biome: BiomeType): LandEdge | null => {
  const land = landNumberOf(biome);
  if (land === 0) return null;
  const index = troopTypeIndex(troop);
  if (nativeBlitzLands.STRONG_TROOP_OF_LAND[land - 1] === index) return "strong";
  if (nativeBlitzLands.WEAK_TROOP_OF_LAND[land - 1] === index) return "weak";
  return null;
};
