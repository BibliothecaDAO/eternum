import { gameRegistryRow } from "../../../../../../../packages/core/src/test-support/game-registry";
import { NATIVE_RELEASES } from "../../../../../../../deploy/release/native-release";
import { configManager, setBlockTimestampSource, setBuildingCount } from "@bibliothecadao/eternum";
import { NativeFactStore } from "@bibliothecadao/eternum/game-client";
import { BuildingType, RESOURCE_PRECISION, StructureType, RESOURCE_PRECISION_BIGINT } from "@bibliothecadao/types";
import release from "../../../../../../../contracts/l3/world-native/schema/release-definition.json";

const DEPLOY_SLOT_KEY = "0x9";

const set = (key: string, model: string, value: Record<string, unknown>) => ({ model, key, value });
const realm = {
  game_id: 1,
  entity_id: 7,
  owner: "0x111",
  base: {
    category: StructureType.Realm,
    level: 0,
    created_at: "0x1",
    troop_max_guard_count: 0,
    troop_max_explorer_count: 0,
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
};

/**
 * A Frontier day on the realm board, day 0 (seed 1 opens with a 3-unit day, [100, 400) at t=350): the realm owns 420
 * T1 knights and 1,000 wheat, each knight takes two wheat to deploy, and one of its three slots holds an army.
 */
const twoBarracks = () => {
  const [packed_counts_1, packed_counts_2, packed_counts_3] = setBuildingCount(
    BuildingType.ResourceKnightT1,
    [0n, 0n, 0n],
    2,
  ).map(String);
  return {
    game_id: 1,
    entity_id: 7,
    packed_counts_1,
    packed_counts_2,
    packed_counts_3,
    population: { current: 0, max: 0 },
  };
};

export const frontierDay = () => {
  const store = new NativeFactStore();
  store.applyFacts([
    set("0x100", "SliceRules", {
      ...release.definition.rules,
      game_id: 1,
      day_unit_seconds: 100,
      troop_stamina_config: {
        ...release.definition.rules.troop_stamina_config,
        stamina_initial: 150,
        stamina_knight_max: 150,
        stamina_paladin_max: 150,
        stamina_archer_max: 150,
      },
    }),
    set("0x101", "StaminaTierRules", { ...release.definition.troops.stamina_tiers, game_id: 1 }),
    set("0x102", "ArmySlotRules", { ...release.definition.troops.army_slots, game_id: 1 }),
  ] as never);
  store.setSnapshot({ gameId: 1, complete: true, actor: "0x111", timestamp: 350 });
  store.applyFacts([
    set("0x2", "SettlementRules", {
      game_id: 1,
      registration_start: 1,
      registration_limit: 2,
      spacing: 10,
      mode: "Single",
    }),
    set("0x9", "UpgradeLimits", { game_id: 1, realm_max: 3, village_max: 3 }),
    set("0x3", "GameRegistry", gameRegistryRow()),
    set("0x1ab0", "GameRelease", {
      game_id: 1,
      release_id: NATIVE_RELEASES.frontier.release,
      created_release_id: NATIVE_RELEASES.frontier.release,
    }),
    set("0x7", "Structure", realm),
    set("0xb7", "StructureBuildings", twoBarracks()),
    ...release.definition.resources.resources.map((rule) =>
      set(`0x5${rule.resource_type}`, "ResourceRule", { ...rule, game_id: 1 }),
    ),
    set("0x6", "ResourceWeight", { game_id: 1, entity_id: 7, capacity: "100000000000000", weight: "0" }),
    set("0x8", "ResourceBalance", {
      game_id: 1,
      entity_id: 7,
      resource_type: 26,
      balance: String(420n * RESOURCE_PRECISION_BIGINT),
    }),
    set("0xa", "BoardRules", {
      game_id: 1,
      demolition_refund_bps: 5000,
      workshop_rate: "0",
      output_step_bps: 2500,
      storage_step_bps: 5000,
      ration_step: "0",
      troop_store_deploys: 2,
      settlement_resource_cap: 6000,
      city_resource_cap: 18000,
      kingdom_resource_cap: 40000,
      empire_resource_cap: 80000,
    }),
    // Nothing trained yet: armies start at common.
    set("0xd", "RealmKnowledge", { game_id: 1, structure_id: 7, learned: "0" }),
    set("0xb", "ProductionRecipe", {
      game_id: 1,
      resource_type: 26,
      simple_output: String(RESOURCE_PRECISION),
      simple_inputs: [{ resource_type: 35, amount: String(2n * RESOURCE_PRECISION_BIGINT) }],
      complex_output: "0",
      complex_inputs: [],
    }),
    set("0xc", "ResourceBalance", {
      game_id: 1,
      entity_id: 7,
      resource_type: 35,
      balance: String(1000n * RESOURCE_PRECISION_BIGINT),
    }),
    set(DEPLOY_SLOT_KEY, "TroopSlot", {
      game_id: 1,
      structure_id: 7,
      category: 0,
      slot: 0,
      explorer_id: 70,
      stamina: { amount: "30", settled_at: "360", remainder: 0 },
    }),
  ] as never);
  setBlockTimestampSource(() => 350);
  configManager.setActiveGame(1);
  configManager.setStore(store);
  return { store, row: store.require("Structure", { game_id: 1, entity_id: 7 }) };
};
