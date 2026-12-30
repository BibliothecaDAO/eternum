import { REALM_SKIN_FAMILIES } from "@bibliothecadao/eternum";
import { type AspectId, RealmLevels } from "@bibliothecadao/types";

import { REALM_PATHS, realmModelIndex } from "@/three/structures/realm-design";

import { realmCastle } from "./land-set";

export interface ShownCastle {
  code: number;
  aspect: AspectId | null;
  rank: RealmLevels;
}

export const SHOWN_CASTLE_ORDER = 10;
const HOME_CASTLE = realmCastle("home");

export const castleModelPath = (castle: ShownCastle | null): string => {
  if (!castle) return HOME_CASTLE;
  const { code, aspect, rank } = castle;
  if (code === REALM_SKIN_FAMILIES.BASE_REALM_SKIN && rank === RealmLevels.Kingdom) return HOME_CASTLE;
  return REALM_PATHS[realmModelIndex(rank, code === REALM_SKIN_FAMILIES.WONDER_REALM_SKIN, aspect, code)]!;
};
