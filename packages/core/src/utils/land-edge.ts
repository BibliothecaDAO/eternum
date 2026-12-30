import { type BiomeType, BiomeTypeToId, type TroopType, troopTypeIndex } from "@bibliothecadao/types";
import type { blitzLands } from "../../../../config/source/blitz/balance";
import { nativeFamilyConstants, nativeLands } from "../../../../contracts/l3/world-native/schema/balance.gen";

export type LandEdge = "strong" | "weak";

const LAND_KINDS = ["forest", "open", "snowAndShore"] as const satisfies readonly (keyof typeof blitzLands)[];
export type Land = (typeof LAND_KINDS)[number];

type LandTable = (typeof nativeLands)[keyof typeof nativeLands];

const LANDS_OF_FAMILY: Record<number, LandTable> = {
  [nativeFamilyConstants.FRONTIER]: nativeLands.frontier,
  [nativeFamilyConstants.BLITZ]: nativeLands.blitz,
};

const landsOf = (family: number): LandTable => {
  const lands = LANDS_OF_FAMILY[family];
  if (!lands) throw new Error(`No land table for game family ${family}`);
  return lands;
};

const landNumberOf = (lands: LandTable, biome: BiomeType): number => {
  const land = lands.LAND_OF_BIOME[BiomeTypeToId[biome]];
  if (land === undefined) throw new Error(`No land for ${biome}`);
  return land;
};

export const landOf = (biome: BiomeType, family: number): Land | null => {
  const land = landNumberOf(landsOf(family), biome);
  if (land === 0) return null;
  const kind = LAND_KINDS[land - 1];
  if (kind === undefined) throw new Error(`Land ${land} of ${biome} has no kind`);
  return kind;
};

export const landEdge = (troop: TroopType, biome: BiomeType, family: number): LandEdge | null => {
  const lands = landsOf(family);
  const land = landNumberOf(lands, biome);
  if (land === 0) return null;
  const index = troopTypeIndex(troop);
  if (lands.STRONG_TROOP_OF_LAND[land - 1] === index) return "strong";
  if (lands.WEAK_TROOP_OF_LAND[land - 1] === index) return "weak";
  return null;
};
