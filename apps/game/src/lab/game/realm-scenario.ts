import { buildingOpensAtLevel, setBuildingCount } from "@bibliothecadao/eternum";
import {
  BUILDINGS_CENTER,
  BuildingType,
  Direction,
  getNeighborHexes,
  RESOURCE_PRECISION,
  ResourcesIds,
  RESOURCE_PRECISION_BIGINT,
} from "@bibliothecadao/types";

import type { LabFact, LabScenario } from "@/testing/frontier/facts";
import { wire } from "@/testing/frontier/facts";
import { frontierSeasonOnePreset } from "../../../../../config/source/frontier/season-one";
import { raceScenario } from "./race-scenario";
import { seasonOneResearchPrices } from "@/testing/frontier/season-one-research";
import { balancesPaid, spireScenario } from "./spire-scenario";

/**
 * The first ring's six plots, each with a building Frontier raises (frontier/build/building-names.ts), as a Settlement
 * fills them before it is raised.
 */
const FIRST_RING = [
  BuildingType.ResourceKnightT1,
  BuildingType.ResourceWheat,
  BuildingType.ResourceLabor,
  BuildingType.ResourceKnightT1,
  BuildingType.ResourceWheat,
  BuildingType.SupplyYard,
];

/** Each castle level's price in labor, which the castle card reads (the HUD fixture's wheat price is none it takes). */
const levelPrice = (level: number) => BigInt(level * 3_000) * RESOURCE_PRECISION_BIGINT;
/** Labor for every level up to an Empire (3,000 + 6,000 + 9,000), so each board size can be walked in the realm view. */
const LABOR_HELD = 18_000n * RESOURCE_PRECISION_BIGINT;

/**
 * The spire's game with realm 7 a full Settlement: its six first-ring plots built and the labor to raise it to an Empire. The chain
 * answers LevelUp as construction.cairo's level_up applies it, the price paid and the realm one level up, so a raised
 * realm's new ring can be seen in the realm view (/lab/game?scenario=realm, the Realm place, then the castle).
 */
export const realmScenario = (): LabScenario => {
  const spire = spireScenario();
  const buildings = spire.store.require("StructureBuildings", { game_id: 1, entity_id: 7 });
  spire.store.applyFacts([
    ...firstRingBuilt(),
    ...castlePriced(),
    {
      model: "StructureBuildings",
      key: spire.store.wireKeyOf("StructureBuildings", { game_id: 1, entity_id: 7 })!,
      value: { ...buildings, ...packedCounts([BuildingType.ResourceLabor, ...FIRST_RING]) },
    },
  ] as never);
  return {
    ...spire,
    answer: (command, chain, now) =>
      command.kind === "LevelUp" ? raiseRealm(chain) : spire.answer(command, chain, now),
  };
};

const OPENED_PLOTS = [Direction.SOUTH_WEST];

export const uniqueBuiltScenario = (): LabScenario => {
  const realm = realmScenario();
  const opened = new Set(OPENED_PLOTS.map((direction) => FIRST_RING_DIRECTIONS.indexOf(direction)));
  const buildings = realm.store.require("StructureBuildings", { game_id: 1, entity_id: 7 });
  const structure = realm.store.require("Structure", { game_id: 1, entity_id: 7 });
  realm.store.applyFacts([
    {
      model: "Structure",
      key: realm.store.wireKeyOf("Structure", structure)!,
      value: wire({ ...structure, base: { ...structure.base, level: buildingOpensAtLevel(BuildingType.SupplyYard) } }),
    },
    ...[...opened].map((index) => ({ model: "Building", key: `0x1ab8${index}`, value: null })),
    {
      model: "StructureBuildings",
      key: realm.store.wireKeyOf("StructureBuildings", { game_id: 1, entity_id: 7 })!,
      value: wire({
        ...buildings,
        ...packedCounts([BuildingType.ResourceLabor, ...FIRST_RING.filter((_, index) => !opened.has(index))]),
      }),
    },
  ] as never);
  return realm;
};

const FIRST_RING_DIRECTIONS = getNeighborHexes(BUILDINGS_CENTER[0], BUILDINGS_CENTER[1]).map(
  ({ direction }) => direction,
);

export const packedCounts = (standing: readonly BuildingType[]) => {
  const counts = standing.reduce<bigint[]>(
    (packed, category) => setBuildingCount(category, packed, standing.filter((item) => item === category).length),
    [0n, 0n, 0n],
  );
  return { packed_counts_1: counts[0]!, packed_counts_2: counts[1]!, packed_counts_3: counts[2]! };
};

/** The castle's levels priced in labor alone, as the castle card reads them, and labor for realm 7 up to an Empire. */
export const castlePriced = (): LabFact[] => [
  ...castleRecipes(),
  {
    model: "ResourceBalance",
    key: "0x1ab90",
    value: { game_id: 1, entity_id: 7, resource_type: ResourcesIds.Labor, balance: String(LABOR_HELD) },
  },
];

const castleRecipes = (): LabFact[] =>
  [1, 2, 3].map((level) => ({
    model: "UpgradeRecipe",
    key: `0xc${level}`,
    value: { game_id: 1, level, costs: [{ resource_type: ResourcesIds.Labor, amount: String(levelPrice(level)) }] },
  }));

const firstRingBuilt = (): LabFact[] => [
  {
    model: "Building",
    key: "0x1ab86",
    value: {
      game_id: 1,
      structure_id: "7",
      inner_col: BUILDINGS_CENTER[0],
      inner_row: BUILDINGS_CENTER[1],
      category: BuildingType.ResourceLabor,
      paused: false,
      labor_paid: "0",
    },
  },
  ...getNeighborHexes(BUILDINGS_CENTER[0], BUILDINGS_CENTER[1]).map(({ col, row }, index) => ({
    model: "Building",
    key: `0x1ab8${index}`,
    value: {
      game_id: 1,
      structure_id: "7",
      inner_col: col,
      inner_row: row,
      category: FIRST_RING[index],
      paused: false,
      labor_paid: "0",
    },
  })),
];

export const withBarracks = (scenario: LabScenario): LabScenario => {
  const keys = { game_id: 1, entity_id: 7 };
  const buildings = scenario.store.require("StructureBuildings", keys);
  const [plot] = getNeighborHexes(BUILDINGS_CENTER[0], BUILDINGS_CENTER[1]);
  const [packed_counts_1, packed_counts_2, packed_counts_3] = setBuildingCount(
    BuildingType.ResourceKnightT1,
    [buildings.packed_counts_1, buildings.packed_counts_2, buildings.packed_counts_3],
    1,
  );
  scenario.store.applyFacts([
    {
      model: "Building",
      key: "0x1ab90",
      value: {
        game_id: 1,
        structure_id: "7",
        inner_col: plot!.col,
        inner_row: plot!.row,
        category: BuildingType.ResourceKnightT1,
        paused: false,
        labor_paid: "0",
      },
    },
    {
      model: "StructureBuildings",
      key: scenario.store.wireKeyOf("StructureBuildings", keys)!,
      value: wire({ ...buildings, packed_counts_1, packed_counts_2, packed_counts_3 }),
    },
  ] as never);
  return scenario;
};

/** The realm one level up, its labor less that level's price, each row under the key the chain holds it by. */
const raiseRealm = (chain: LabScenario["store"]): LabFact[] => {
  const [realmKey, realm] = [...chain.entries("Structure")].find(([, row]) => row.entity_id === 7n)!;
  const wire = JSON.parse(JSON.stringify(realm, (_, field) => (typeof field === "bigint" ? field.toString() : field)));
  return [
    { model: "Structure", key: realmKey, value: { ...wire, base: { ...wire.base, level: realm.base.level + 1 } } },
    ...balancesPaid(chain, 7n, [{ resource: ResourcesIds.Labor, amount: levelPrice(realm.base.level + 1) }]),
  ];
};

const REALM_WORLD_STANDING = [BuildingType.ResourceLabor, BuildingType.ResourceWheat, BuildingType.ResourceKnightT1];

export const realmWorldScenario = (): LabScenario => {
  const race = raceScenario();
  const buildings = race.store.require("StructureBuildings", { game_id: 1, entity_id: 7 });
  const plots = getNeighborHexes(BUILDINGS_CENTER[0], BUILDINGS_CENTER[1]).slice(0, REALM_WORLD_STANDING.length);
  const balanceFact = (resourceType: ResourcesIds, amount: bigint, fallbackKey: string): LabFact => ({
    model: "ResourceBalance",
    key:
      race.store.wireKeyOf("ResourceBalance", { game_id: 1, entity_id: 7, resource_type: resourceType }) ?? fallbackKey,
    value: {
      game_id: 1,
      entity_id: 7,
      resource_type: resourceType,
      balance: String(amount * RESOURCE_PRECISION_BIGINT),
    },
  });
  const knightRecipe = race.store.require("ProductionRecipe", { game_id: 1, resource_type: ResourcesIds.Knight });
  const troopRecipeFact = (resourceType: ResourcesIds, fallbackKey: string): LabFact => ({
    model: "ProductionRecipe",
    key: race.store.wireKeyOf("ProductionRecipe", { game_id: 1, resource_type: resourceType }) ?? fallbackKey,
    value: wire({ ...knightRecipe, resource_type: resourceType }),
  });
  const board = race.store.require("BoardRules", { game_id: 1 });
  const workshopRate = BigInt(Math.round(frontierSeasonOnePreset.board.workshopRate * RESOURCE_PRECISION));
  const realmRate = (resourceType: ResourcesIds) =>
    race.store.require("ResourceRule", { game_id: 1, resource_type: resourceType }).realm_rate;
  const productionFact = (
    resourceType: ResourcesIds,
    rate: bigint,
    buildingCount: number,
    fallbackKey: string,
  ): LabFact => ({
    model: "ResourceProduction",
    key:
      race.store.wireKeyOf("ResourceProduction", { game_id: 1, entity_id: 7, resource_type: resourceType }) ??
      fallbackKey,
    value: wire({
      remainder: 0,
      game_id: 1,
      entity_id: 7,
      resource_type: resourceType,
      building_count: buildingCount,
      production_rate: rate,
      output_amount_left: (1n << 128n) - 1n,
      last_settled_at: race.startsAt,
    }),
  });
  race.store.applyFacts([
    ...plots.map(({ col, row }, index) => ({
      model: "Building",
      key: `0x1ac8${index}`,
      value: {
        game_id: 1,
        structure_id: "7",
        inner_col: col,
        inner_row: row,
        category: REALM_WORLD_STANDING[index],
        paused: false,
        labor_paid: "0",
      },
    })),
    ...castleRecipes(),
    ...seasonOneResearchPrices(race.store),
    troopRecipeFact(ResourcesIds.Archer, "0x1ac95"),
    troopRecipeFact(ResourcesIds.Paladin, "0x1ac96"),
    {
      model: "BoardRules",
      key: race.store.wireKeyOf("BoardRules", { game_id: 1 })!,
      value: wire({ ...board, workshop_rate: workshopRate }),
    },
    productionFact(ResourcesIds.Labor, workshopRate * 2n + realmRate(ResourcesIds.Labor), 3, "0x1ac9a"),
    productionFact(ResourcesIds.Wheat, realmRate(ResourcesIds.Wheat), 1, "0x1ac9b"),
    productionFact(ResourcesIds.Knight, realmRate(ResourcesIds.Knight), 1, "0x1ac9c"),
    productionFact(ResourcesIds.Archer, realmRate(ResourcesIds.Archer), 1, "0x1ac9d"),
    productionFact(ResourcesIds.Paladin, realmRate(ResourcesIds.Paladin), 1, "0x1ac9e"),
    balanceFact(ResourcesIds.Labor, 3_400n, "0x1ac90"),
    balanceFact(ResourcesIds.Wheat, 1_900n, "0x1ac91"),
    balanceFact(ResourcesIds.Essence, 420n, "0x1ac92"),
    balanceFact(ResourcesIds.Knight, 1_200n, "0x1ac97"),
    balanceFact(ResourcesIds.Archer, 900n, "0x1ac98"),
    balanceFact(ResourcesIds.Paladin, 400n, "0x1ac99"),
    {
      model: "StructureBuildings",
      key: race.store.wireKeyOf("StructureBuildings", { game_id: 1, entity_id: 7 })!,
      value: {
        ...buildings,
        ...packedCounts([BuildingType.ResourceLabor, ...REALM_WORLD_STANDING]),
        population: { ...buildings.population, current: REALM_WORLD_STANDING.length },
      },
    },
  ] as never);
  return {
    ...race,
    answer: (command, chain, now) =>
      command.kind === "LevelUp" ? raiseRealm(chain) : race.answer(command, chain, now),
  };
};
