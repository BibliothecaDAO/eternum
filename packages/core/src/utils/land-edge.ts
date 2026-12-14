import { type BiomeType, BiomeTypeToId, type TroopType, troopTypeIndex } from "@bibliothecadao/types";
import { nativeBlitzLands } from "../../../../contracts/l3/world-native/schema/balance.gen";

export type LandEdge = "strong" | "weak";

export const landEdge = (troop: TroopType, biome: BiomeType): LandEdge | null => {
  const land = nativeBlitzLands.LAND_OF_BIOME[BiomeTypeToId[biome]];
  if (land === undefined) throw new Error(`No land for ${biome}`);
  if (land === 0) return null;
  const index = troopTypeIndex(troop);
  if (nativeBlitzLands.STRONG_TROOP_OF_LAND[land - 1] === index) return "strong";
  if (nativeBlitzLands.WEAK_TROOP_OF_LAND[land - 1] === index) return "weak";
  return null;
};
