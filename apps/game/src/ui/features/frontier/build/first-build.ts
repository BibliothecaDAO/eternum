import { configManager, getBuildingQuantity } from "@bibliothecadao/eternum";
import type { NativeFactStore } from "@bibliothecadao/eternum/game-client";
import { BuildingType } from "@bibliothecadao/types";

/** The building a realm raises first: the Barracks. */
export const FIRST_BUILD = BuildingType.ResourceKnightT1;
export const FIRST_BUILD_MODELS = ["StructureBuildings"] as const;

export const lacksFirstBuild = (store: NativeFactStore, realmId: number): boolean | undefined => {
  const keys = { game_id: configManager.getActiveGameId(), entity_id: realmId };
  if (store.get("StructureBuildings", keys)) return getBuildingQuantity(realmId, FIRST_BUILD, store) === 0;
  return store.absenceKnown("StructureBuildings", keys).known ? true : undefined;
};

export function disclosedBuildOptions<Option extends { category: BuildingType; standing: unknown }>(
  options: Option[] | undefined,
  listOpen: boolean,
): Option[] | undefined {
  if (listOpen || !options) return options;
  const barracks = options.find(({ category }) => category === FIRST_BUILD);
  return barracks?.standing === "open" ? [barracks] : options;
}
