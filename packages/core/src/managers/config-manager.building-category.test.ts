import { describe, expect, it, vi } from "vitest";
import {
  BiomeType,
  BuildingType,
  CapacityConfig,
  TickIds,
  TROOP_TIERS,
  TroopType,
  ResourcesIds,
  RESOURCE_PRECISION_BIGINT,
} from "@bibliothecadao/types";
import { hash } from "starknet";
import blitz from "../../../../config/generated/blitz.madara.json";
import frontier from "../../../../config/generated/frontier.madara.json";
import { NativeFactStore } from "../client/native-fact-store";
import { mapCenter } from "../utils/map-center";
import { ClientConfigManager } from "./config-manager";
import { gameRegistryRow } from "../test-support/game-registry";
import release from "../../../../contracts/l3/world-native/schema/release-definition.json";
import blitzRelease from "../../../../contracts/l3/world-native/schema/blitz-release-definition.json";
import { nativeFamilyConstants, nativeRuleConstants } from "../../../../contracts/l3/world-native/schema/balance.gen";

type PresetBuildings = {
  configuration: { buildings: Record<"simpleBuildingCost" | "complexBuildingCosts", Record<string, unknown[]>> };
};

function fixture(gameId = 54) {
  const store = new NativeFactStore();
  const manager = new ClientConfigManager();
  manager.setActiveGame(gameId);
  const write = (model: string, keys: number[], value: Record<string, unknown>) =>
    store.applyFacts([{ model, key: hash.computePoseidonHashOnElements(keys), value }]);
  write("SliceRules", [gameId], { ...release.definition.rules, game_id: gameId });
  write("GameRegistry", [gameId], gameRegistryRow({ game_id: gameId }));
  manager.setStore(store);
  return { manager, store, write };
}

describe("native immutable configuration", () => {
  it("reads building costs and capacity from the active game's rule", () => {
    const { manager, write } = fixture();
    for (const gameId of [54, 55])
      write("BuildingRule", [gameId, BuildingType.WorkersHut], {
        game_id: gameId,
        category: BuildingType.WorkersHut,
        population_cost: gameId === 54 ? 5 : 99,
        capacity_grant: 12,
        simple_cost: [],
        complex_cost: [],
      });
    expect(manager.getBuildingCategoryConfig(BuildingType.WorkersHut)).toEqual({
      population_cost: 5,
      capacity_grant: 12,
    });
  });

  it.each([
    ["the labor to place it", [{ resource_type: ResourcesIds.Labor, amount: 150n * RESOURCE_PRECISION_BIGINT }], []],
    [
      "the essence to raise it",
      [],
      [{ resource_type: ResourcesIds.Essence, amount: 300n * RESOURCE_PRECISION_BIGINT }],
    ],
  ])("prices a building by the one cost its rule holds: %s", (_, simple_cost, complex_cost) => {
    const { manager, write } = fixture();
    write("BuildingRule", [54, BuildingType.ResourceColdIron], {
      game_id: 54,
      category: BuildingType.ResourceColdIron,
      population_cost: 0,
      capacity_grant: 0,
      simple_cost,
      complex_cost,
    });
    const [{ resource_type, amount }] = [...simple_cost, ...complex_cost];
    expect(manager.getBuildingCosts(BuildingType.ResourceColdIron)).toEqual([
      { resource: resource_type, amount: Number(amount / RESOURCE_PRECISION_BIGINT) },
    ]);
  });

  it.each([
    ["frontier", frontier],
    ["blitz", blitz],
  ])("finds in the %s preset no building with two costs", (_, preset) => {
    const { simpleBuildingCost, complexBuildingCosts } = (preset as never as PresetBuildings).configuration.buildings;
    const both = Object.keys(complexBuildingCosts).filter(
      (category) => complexBuildingCosts[category].length > 0 && (simpleBuildingCost[category] ?? []).length > 0,
    );
    expect(both).toEqual([]);
  });

  it.each([
    ["frontier", release, [true, false, false]],
    ["blitz", blitzRelease, [true, true, true]],
  ] as const)("sizes a %s army by its castle's deployment cap and its tier", (_, preset, deploys) => {
    const { manager, write } = fixture();
    write("SliceRules", [54], { ...preset.definition.rules, game_id: 54 });
    for (const level of [0, 1, 2, 3])
      expect(TROOP_TIERS.map((tier) => manager.getMaxArmySize(level, tier))).toEqual(
        deploys.map((deployed) => (deployed ? manager.getDeploymentCap(level) : 0)),
      );
  });

  it("throws for absent building rules instead of granting zero-cost population", () => {
    const { manager } = fixture();
    expect(() => manager.getBuildingCategoryConfig(BuildingType.WorkersHut)).toThrow("not synchronized");
  });

  it("answers every keyed lookup for the rows the chain requires, relics' empty ones included", () => {
    const { manager, write } = fixture();
    // The chain configures exactly 58 resource rules and recipes and 40 building rules; relics carry zero rows.
    const isRelic = (resource: number) => (resource >= 39 && resource <= 56) || resource === 58;
    for (const rule of release.definition.resources.resources)
      write("ResourceRule", [54, rule.resource_type], { ...rule, game_id: 54 });
    for (let resource = 1; resource <= 58; resource++)
      write("ProductionRecipe", [54, resource], {
        game_id: 54,
        resource_type: resource,
        simple_output: 0n,
        complex_output: isRelic(resource) ? 0n : RESOURCE_PRECISION_BIGINT,
        simple_inputs: [],
        complex_inputs: isRelic(resource) ? [] : [{ resource_type: 1, amount: RESOURCE_PRECISION_BIGINT }],
      });
    for (let category = 1; category <= 40; category++)
      write("BuildingRule", [54, category], {
        game_id: 54,
        category,
        population_cost: 0,
        capacity_grant: 0,
        simple_cost: [],
        complex_cost: [],
      });
    for (let resource = 1; resource <= 58; resource++) {
      expect(manager.getRecipeInputs(resource, false)).toBeDefined();
      expect(manager.getRecipeOutput(resource, true)).toBeTypeOf("number");
    }
    for (let category = 1; category <= 40; category++)
      expect(manager.getBuildingCosts(category as BuildingType)).toEqual([]);
  });

  it("refuses a keyed rule the game does not define: loud in dev, unknown in production", () => {
    const { manager } = fixture();
    expect(() => manager.getRecipeOutput(23, true)).toThrow("This game defines no production recipe");
    vi.stubEnv("NODE_ENV", "production");
    try {
      expect(manager.getRecipeOutput(23, true)).toBeUndefined();
      expect(manager.getBuildingCosts(BuildingType.WorkersHut)).toBeUndefined();
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("charges a march its step less the game's bonus on the troop's strong land, and more on its weak land", () => {
    const { manager, write } = fixture();
    const stamina = {
      ...release.definition.rules.troop_stamina_config,
      stamina_travel_stamina_cost: 15,
      stamina_bonus_value: 5,
    };
    write("SliceRules", [54], { ...release.definition.rules, game_id: 54, troop_stamina_config: stamina });
    write("GameRegistry", [54], gameRegistryRow({ game_id: 54, family: nativeFamilyConstants.BLITZ }));
    expect(manager.getTravelStaminaCost(BiomeType.Grassland, TroopType.Paladin)).toBe(10);
    expect(manager.getTravelStaminaCost(BiomeType.Grassland, TroopType.Knight)).toBe(15);
    expect(manager.getTravelStaminaCost(BiomeType.Grassland, TroopType.Archer)).toBe(20);
    expect(manager.getTravelStaminaCost(BiomeType.Taiga, TroopType.Knight)).toBe(10);
    expect(manager.getTravelStaminaCost(BiomeType.Ocean, TroopType.Knight)).toBe(20);
    expect(manager.getMinTravelStaminaCost()).toBe(10);
    write("GameRegistry", [54], gameRegistryRow({ game_id: 54, family: nativeFamilyConstants.FRONTIER }));
    for (const troop of [TroopType.Knight, TroopType.Paladin, TroopType.Archer])
      for (const biome of [BiomeType.Grassland, BiomeType.Taiga, BiomeType.Ocean])
        expect(manager.getTravelStaminaCost(biome, troop), `${troop} on ${biome}`).toBe(15);
  });

  it("refuses an unknown biome by name", () => {
    const { manager } = fixture();
    expect(manager.getBiomeCombatBonus(TroopType.Knight, BiomeType.Underground)).toBe(1);
    expect(() => manager.getBiomeCombatBonus(TroopType.Knight, "Swamp" as BiomeType)).toThrow("No land for Swamp");
  });

  it("reads tick and capacity values directly from the native rules", () => {
    const { manager } = fixture();
    expect(manager.getTick(TickIds.Armies)).toBe(Number(release.definition.rules.tick_config.armies_tick_in_seconds));
    expect(manager.getTick(TickIds.Delivery)).toBe(
      Number(release.definition.rules.tick_config.delivery_tick_in_seconds),
    );
    expect(manager.getCapacityConfigKg(CapacityConfig.Donkey)).toBe(
      Number(release.definition.rules.capacity_config.donkey_capacity) / 1000,
    );
    expect(manager.getCapacityConfigKg(CapacityConfig.None)).toBe(0);
  });

  it("reads each castle level's army slots from the troop limits and refuses a level the game has none for", () => {
    const { manager } = fixture();
    const limits = release.definition.rules.troop_limit_config;
    expect([0, 1, 2, 3].map((level) => manager.getArmySlots(level))).toEqual([
      limits.settlement_armies,
      limits.city_armies,
      limits.kingdom_armies,
      limits.empire_armies,
    ]);
    expect(() => manager.getArmySlots(4)).toThrow("Unknown army level 4");
  });

  it("finds the game's rules once however many map cells ask for the centre, and again when a fact changes", () => {
    const { manager, store, write } = fixture();
    const find = vi.spyOn(store, "require");
    const rules = release.definition.rules;

    write("SliceRules", [54], { ...rules, game_id: 54, map_center_offset: 1000 });
    expect(new Set(Array.from({ length: 500 }, () => manager.getMapCenter()))).toEqual(new Set([mapCenter(1000)]));
    expect(find).toHaveBeenCalledTimes(1);

    write("SliceRules", [54], { ...rules, game_id: 54, map_center_offset: 2000 });
    expect(manager.getMapCenter()).toBe(mapCenter(2000));
  });

  it("clears the previous game's rules before another game's snapshot", () => {
    const { manager, store } = fixture();
    manager.setActiveGame(55);
    expect(() => manager.getTick(TickIds.Armies)).toThrow("not synchronized");
    expect(() => manager.setStore(store)).toThrow("not synchronized");
  });

  it("recovers only when Herald restores the missing rule", () => {
    const { manager, store, write } = fixture();
    store.applyFacts([{ model: "SliceRules", key: hash.computePoseidonHashOnElements([54]), value: null }]);
    expect(() => manager.getTick(TickIds.Armies)).toThrow("not synchronized");
    write("SliceRules", [54], { ...release.definition.rules, game_id: 54 });
    expect(manager.getTick(TickIds.Armies)).toBe(Number(release.definition.rules.tick_config.armies_tick_in_seconds));
  });

  it("pays reveals from strength and depth only in a game with reveal supplies", () => {
    const { manager, write } = fixture();
    const base = release.definition.rules.mode_rules & ~nativeRuleConstants.REVEAL_SUPPLIES;
    write("SliceRules", [54], { ...release.definition.rules, game_id: 54, mode_rules: base });
    expect(manager.paysRevealSupplies()).toBe(false);
    write("SliceRules", [54], {
      ...release.definition.rules,
      game_id: 54,
      mode_rules: base | nativeRuleConstants.REVEAL_SUPPLIES,
    });
    expect(manager.paysRevealSupplies()).toBe(true);
  });

  it("reads whether terrain changes combat from the game's damage rule", () => {
    const { manager, write } = fixture();
    expect(release.definition.rules.troop_damage_config.damage_biome_bonus_num).toBe(0);
    expect(manager.hasBiomeCombatEffects()).toBe(false);
    expect(manager.getBiomeCombatBonus(TroopType.Knight, BiomeType.Beach)).toBe(1);

    const terrain = { ...release.definition.rules.troop_damage_config, damage_biome_bonus_num: 3000 };
    write("SliceRules", [54], { ...release.definition.rules, game_id: 54, troop_damage_config: terrain });
    write("GameRegistry", [54], gameRegistryRow({ game_id: 54, family: nativeFamilyConstants.BLITZ }));
    expect(manager.hasBiomeCombatEffects()).toBe(true);
    expect(manager.getBiomeCombatBonus(TroopType.Knight, BiomeType.Beach)).toBe(0.7);
  });
});
