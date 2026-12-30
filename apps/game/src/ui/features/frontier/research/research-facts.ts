import { type ChainTick, useTickSelection } from "@/hooks/helpers/use-native-facts";
import { keepLastReading } from "@/hooks/helpers/kept-reading";
import { knownAmount } from "@/ui/utils/utils";
import {
  DEEP_PAYOUT_MODELS,
  doctrineTroopOf,
  isPlace,
  storeHolds,
  outputResearchOf,
  type PlaceRules,
  getBalance,
  readResearchRow,
  RESEARCH_ROWS,
  researchLevel,
  type ResearchRow,
} from "@bibliothecadao/eternum";
import {
  nativeResearchConstants as research,
  safeInteger,
  type NativeFactStore,
  type NativeRows,
} from "@bibliothecadao/eternum/game-client";
import { BuildingType, RESOURCE_PRECISION, ResourcesIds } from "@bibliothecadao/types";
import { buildingOutput } from "@/ui/shared/lib/building-output";
import { useCallback } from "react";

import { canResearchNow, readResearchTree, type RealmResearchFacts, type TreeNode } from "./research-tree";

export const RESEARCH_MODELS = [
  ...DEEP_PAYOUT_MODELS,
  "RealmResearch",
  "ResearchRules",
  "SliceRules",
  "Structure",
  "ResourceRule",
  "ProductionRecipe",
  "BoardRules",
  "NatureRules",
  "ResourceBalance",
  "ResourceProduction",
] as const;

export const buildingResearch = (category: BuildingType, rules: PlaceRules) => {
  if (category === research.PASTURE) return undefined;
  if (storeHolds(category)) return research.PACK_LOAD_RESEARCH;
  if (isPlace(rules, category)) return research.ARCHITECTURE_RESEARCH;
  return outputResearchOf(category);
};

export const useResearchTree = (realm: NativeRows["Structure"] | null): { nodes: TreeNode[] } | undefined => {
  const select = useCallback(
    (store: NativeFactStore, { defaultTick }: ChainTick) =>
      realm ? readRealmResearchTree(store, realm, defaultTick) : undefined,
    [realm],
  );
  return useTickSelection(RESEARCH_MODELS, select);
};

export const useResearchReady = (realm: NativeRows["Structure"] | null): boolean => {
  const select = useCallback(
    (store: NativeFactStore, { defaultTick }: ChainTick) =>
      realm ? canResearchNow(readRealmResearchTree(store, realm, defaultTick)?.nodes) : false,
    [realm],
  );
  return useTickSelection(RESEARCH_MODELS, select);
};

export const readRealmResearchTree = keepLastReading(
  (store: NativeFactStore, realm: NativeRows["Structure"], tick: number): { nodes: TreeNode[] } | undefined => {
    const essence = getBalance(safeInteger(realm.entity_id), ResourcesIds.Essence, tick, store, realm.game_id).balance;
    return readTreeHolding(store, realm, essence === undefined ? undefined : Math.floor(knownAmount(essence)!));
  },
);

const readTreeHolding = keepLastReading((store, realm: NativeRows["Structure"], essence: number | undefined) => {
  const facts = readResearchFacts(store, realm, essence);
  return facts && { nodes: readResearchTree(facts) };
});

const readResearchFacts = (
  store: NativeFactStore,
  realm: NativeRows["Structure"],
  essence: number | undefined,
): RealmResearchFacts | undefined => {
  const board = store.get("BoardRules", { game_id: realm.game_id });
  const rows = readRows(store, realm);
  if (essence === undefined || !board || !rows) return undefined;
  const recipe = store.require("ProductionRecipe", { game_id: realm.game_id, resource_type: ResourcesIds.Knight });
  const wheat = recipe.simple_inputs.find((input) => input.resource_type === ResourcesIds.Wheat);
  if (!wheat || recipe.simple_output === 0n) throw new Error("Missing troop wheat recipe");
  const rules = store.require("ResearchRules", { game_id: realm.game_id });
  return {
    castleLevel: realm.base.level,
    essence,
    level: (row) => rows.get(row)!.level,
    rule: (row) => rows.get(row)!.rule,
    board: {
      storageStepBps: board.storage_step_bps,
      supportBps: store.require("NatureRules", { game_id: realm.game_id }).gains[0]!.gain_bps,
      outputStepBps: board.output_step_bps,
      rationStep: Number(board.ration_step) / RESOURCE_PRECISION,
      wheatPerTroop: Number(wheat.amount) / Number(recipe.simple_output),
      troopsPerMinute:
        buildingOutput(store, realm, BuildingType.ResourceKnightT1, { level: 0, collectionBps: 0, placeGains: [] })
          .base * 60,
      staminaBar: store.require("SliceRules", { game_id: realm.game_id }).troop_stamina_config.stamina_knight_max,
      doctrineStepBps: rules.doctrine_step_bps,
      homecomingStepBps: rules.homecoming_step_bps,
    },
    raisedTroop: doctrineTroopOf(store, realm.game_id, realm.entity_id),
  };
};

function readRows(store: NativeFactStore, realm: NativeRows["Structure"]) {
  const rows = new Map<number, { level: number; rule: ResearchRow }>();
  for (const row of RESEARCH_ROWS) {
    const level = researchLevel(store, realm.game_id, realm.entity_id, row);
    const rule = readResearchRow(store, realm.game_id, row);
    if (level === undefined || rule === undefined) return undefined;
    rows.set(row, { level, rule });
  }
  return rows;
}
