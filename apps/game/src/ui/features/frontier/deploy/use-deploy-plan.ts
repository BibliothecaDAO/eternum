import { STAMINA_MODELS } from "@bibliothecadao/eternum/troop-stamina";
import { type ChainTick, useTickSelection } from "@/hooks/helpers/use-native-facts";
import type { NativeFactStore, NativeRows } from "@bibliothecadao/eternum/game-client";
import type { TroopType } from "@bibliothecadao/types";
import { useCallback } from "react";

import { useExpeditionRules } from "../frontier-home";
import { readDeployPlan } from "./deploy-plan";

const DEPLOY_MODELS = [
  ...STAMINA_MODELS,
  "ArmyProgress",
  "ExplorerTroops",
  "RealmResearch",
  "ResourceBalance",
  "ResourceProduction",
  "Structure",
  "StructureBuildings",
  "StructureBuildingsMore",
  "Pet",
  "PetRules",
  "TileOccupancy",
] as const;

/**
 * The realm's deploy today, as the Deploy sheet and the dock's open slots both read it: one reading of the open slots
 * and the bar each starts an army on. Undefined while any of it is unknown.
 */
export const useDeployPlan = (realm: NativeRows["Structure"] | null | undefined, selected?: TroopType) =>
  useDeployReading(realm, wholePlan, selected);

export const useOpenSlots = (realm: NativeRows["Structure"] | null) => useDeployReading(realm, openSlotsOf);

type DeployPlan = ReturnType<typeof readDeployPlan>;

const wholePlan = (plan: DeployPlan) => plan;

const openSlotsOf = (plan: DeployPlan) => plan?.open;

const useDeployReading = <T>(
  realm: NativeRows["Structure"] | null | undefined,
  read: (plan: DeployPlan) => T,
  selected?: TroopType,
) => {
  const rules = useExpeditionRules();
  const select = useCallback(
    (store: NativeFactStore, { defaultTick, blockTimestamp: now }: ChainTick) =>
      read(realm && rules ? readDeployPlan(store, realm, { now, defaultTick }, selected) : undefined),
    [realm, rules, read, selected],
  );
  return useTickSelection(DEPLOY_MODELS, select);
};
