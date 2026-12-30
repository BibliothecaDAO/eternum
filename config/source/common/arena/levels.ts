import { RealmLevels } from "../../../../packages/types/src/constants";
import type { ConfigPatch } from "../merge-config";

export const arenaRealmLevelConfig: ConfigPatch = {
  realmUpgradeCosts: { [RealmLevels.Settlement]: [] },
  villageMaxLevel: 1,
};
