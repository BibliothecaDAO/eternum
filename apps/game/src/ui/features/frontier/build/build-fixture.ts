import { placeRulesFacts } from "@/ui/features/frontier/build/nature-rules-fixture";
import { gameRegistryRow } from "../../../../../../../packages/core/src/test-support/game-registry";
import { GAME_FAMILIES } from "../../../../../../../config/source/common/native-preset-modes";
import { NATIVE_RELEASES } from "../../../../../../../deploy/release/native-release";
import { configManager, setBlockTimestampSource } from "@bibliothecadao/eternum";
import { NativeFactStore } from "@bibliothecadao/eternum/game-client";
import {
  type BuildingType,
  ResourcesIds,
  StructureType,
  TileOccupier,
  RESOURCE_PRECISION_BIGINT,
} from "@bibliothecadao/types";
import release from "../../../../../../../contracts/l3/world-native/schema/release-definition.json";

const STORES = release.definition.structures.board.Some;

const set = (key: string, model: string, value: Record<string, unknown>) => ({ model, key, value });
export const HOUR = 3600;

/**
 * A Frontier realm holding 1,000 labor and growing 300 wheat an hour with no barracks yet, on a board whose workshop
 * makes 50 labor an hour.
 */
export const realmBoard = (level = 0) => {
  const store = new NativeFactStore();
  store.applyFacts([
    set("0x100", "SliceRules", { ...release.definition.rules, game_id: 1, day_unit_seconds: 0 }),
  ] as never);
  store.setSnapshot({ gameId: 1, complete: true, actor: "0x111", timestamp: 350 });
  store.applyFacts([
    set("0x3", "GameRegistry", gameRegistryRow({ family: GAME_FAMILIES.blitz })),
    set("0x1ab0", "GameRelease", {
      game_id: 1,
      release_id: NATIVE_RELEASES.frontier.release,
      created_release_id: NATIVE_RELEASES.frontier.release,
    }),
    ...release.definition.resources.resources.map((rule) =>
      set(`0x5${rule.resource_type}`, "ResourceRule", { ...rule, game_id: 1 }),
    ),
    ...release.definition.structures.buildings.map(({ category, rule }) =>
      set(`0x6${category}`, "BuildingRule", { ...rule, category, game_id: 1 }),
    ),
    set("0x7a", "UpgradeRecipe", { game_id: 1, level: 1, costs: release.definition.structures.upgrades[0]!.costs }),
    ...placeRulesFacts(),
    set("0x70", "BoardRules", {
      game_id: 1,
      demolition_refund_bps: 0,
      workshop_rate: String((50n * RESOURCE_PRECISION_BIGINT) / BigInt(HOUR)),
      output_step_bps: 2500,
      storage_step_bps: STORES.storage_step_bps,
      ration_step: String(RESOURCE_PRECISION_BIGINT / 4n),
      troop_store_deploys: STORES.troop_store_deploys,
      settlement_resource_cap: STORES.settlement_resource_cap,
      city_resource_cap: STORES.city_resource_cap,
      kingdom_resource_cap: STORES.kingdom_resource_cap,
      empire_resource_cap: STORES.empire_resource_cap,
    }),
    set("0x71", "ProductionRecipe", {
      game_id: 1,
      resource_type: ResourcesIds.Knight,
      simple_output: "1",
      complex_output: "1",
      simple_inputs: [{ resource_type: ResourcesIds.Wheat, amount: "2" }],
      complex_inputs: [],
    }),
    set("0x7", "Structure", {
      game_id: 1,
      entity_id: 7,
      owner: "0x111",
      base: {
        category: StructureType.Realm,
        level,
        created_at: "0x1",
        troop_max_guard_count: 0,
        troop_max_explorer_count: 3,
        starting_troops_granted: false,
      },
      resources_packed: "0x0",
      metadata: {
        realm_id: 1,
        village_realm: 0,
        mine_kind: 0,
        deepest_depth: 0,
        has_wonder: false,
        order: 0,
      },
    }),
    set("0x72", "StructureBuildings", {
      game_id: 1,
      entity_id: 7,
      packed_counts_1: "0",
      packed_counts_2: "0",
      packed_counts_3: "0",
      population: { current: 0, max: 6 },
    }),
    set("0x73", "ResourceWeight", { game_id: 1, entity_id: 7, capacity: "100000000000000", weight: "0" }),
    set("0x74", "ResourceProduction", {
      remainder: 0,

      game_id: 1,
      entity_id: 7,
      resource_type: ResourcesIds.Wheat,
      building_count: 1,
      production_rate: String((300n * RESOURCE_PRECISION_BIGINT) / BigInt(HOUR)),
      output_amount_left: "0",
      last_settled_at: 1,
    }),
    set("0x76", "TileOccupancy", {
      game_id: 1,
      alt: false,
      col: 30,
      row: 30,
      entity_id: 7,
      category: TileOccupier.RealmRegularLevel1,
      is_structure: true,
    }),
    set("0x75", "ResourceBalance", {
      game_id: 1,
      entity_id: 7,
      resource_type: ResourcesIds.Labor,
      balance: String(1000n * RESOURCE_PRECISION_BIGINT),
    }),
  ] as never);
  setBlockTimestampSource(() => 350);
  configManager.setActiveGame(1);
  configManager.setStore(store);
  return { store, realm: store.require("Structure", { game_id: 1, entity_id: 7 }) };
};

export const buildingCounts = (counts: Partial<Record<BuildingType, number>>) => {
  const packed = Object.entries(counts).reduce(
    (word, [category, count]) => word | (BigInt(count) << BigInt((Number(category) - 1) * 8)),
    0n,
  );
  const word = (index: number) => String((packed >> BigInt(128 * index)) & ((1n << 128n) - 1n));
  return { packed_counts_1: word(0), packed_counts_2: word(1), packed_counts_3: word(2) };
};
