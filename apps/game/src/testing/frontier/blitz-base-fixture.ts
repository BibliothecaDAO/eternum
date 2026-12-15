import { getBlockTimestamp, getBuildingCount, setBuildingCount } from "@bibliothecadao/eternum";
import type { NativeFactStore } from "@bibliothecadao/eternum/game-client";
import {
  BUILDINGS_CENTER,
  BuildingType,
  getProducedResource,
  ResourcesIds,
  RESOURCE_PRECISION_BIGINT,
  TileOccupier,
} from "@bibliothecadao/types";

import release from "../../../../../contracts/l3/world-native/schema/blitz-release-definition.json";
import { PLAYER } from "./fixture-game";

export const BASE_REALM_ID = 7;
const STOCK_ID = 90;

export type StandingBuilding = [BuildingType, number, number];

const CASTLE: StandingBuilding = [BuildingType.ResourceLabor, BUILDINGS_CENTER[0], BUILDINGS_CENTER[1]];

export const TWO_FARMS_AND_A_MINE: StandingBuilding[] = [
  [BuildingType.ResourceWheat, 11, 10],
  [BuildingType.ResourceWheat, 9, 10],
  [BuildingType.ResourceColdIron, 10, 11],
];

export const RAISED_MINES: StandingBuilding[] = [
  ...TWO_FARMS_AND_A_MINE,
  [BuildingType.ResourceColdIron, 12, 10],
  [BuildingType.ResourceAdamantine, 8, 10],
  [BuildingType.ResourceWood, 12, 11],
  [BuildingType.ResourceIronwood, 8, 11],
  [BuildingType.ResourceDragonhide, 10, 12],
];

export const AN_ARMY_LINE: StandingBuilding[] = [
  [BuildingType.ResourceKnightT1, 11, 10],
  [BuildingType.ResourceKnightT2, 9, 10],
  [BuildingType.ResourceKnightT2, 10, 11],
];

const packedCounts = (buildings: BuildingType[]) => {
  const [packed_counts_1, packed_counts_2, packed_counts_3] = buildings.reduce<bigint[]>(
    (packed, building) => setBuildingCount(building, packed, getBuildingCount(building, packed) + 1),
    [0n, 0n, 0n],
  );
  return { packed_counts_1, packed_counts_2, packed_counts_3 };
};

export interface BlitzBase {
  level: number;
  buildings: StandingBuilding[];
  orders?: Partial<Record<ResourcesIds, number>>;
}

export const installBlitzBase = (
  store: NativeFactStore,
  stock: Partial<Record<ResourcesIds, number>>,
  { level, buildings, orders = {} }: BlitzBase = {
    level: 0,
    buildings: TWO_FARMS_AND_A_MINE,
  },
): void => {
  const { rules, resources, structures, troops } = release.definition;
  const realm = store.require("Structure", { game_id: 1, entity_id: BASE_REALM_ID });
  store.applyFacts([
    { model: "Structure", key: "0x7", value: { ...realm, base: { ...realm.base, level } } },
    { model: "SliceRules", key: "0x100", value: { ...rules, game_id: 1 } },
    { model: "StaminaTierRules", key: "0x101", value: { ...troops.stamina_tiers, game_id: 1 } },
    { model: "ArmySlotRules", key: "0x102", value: { ...troops.army_slots, game_id: 1 } },
    ...structures.buildings.map(({ category, rule }) => ({
      model: "BuildingRule",
      key: `0x6${category}`,
      value: { ...rule, category, game_id: 1 },
    })),
    ...resources.resources.map((rule) => ({
      model: "ResourceRule",
      key: `0x5${rule.resource_type}`,
      value: { ...rule, game_id: 1 },
    })),
    ...resources.production.map(({ resource_type, recipe }) => ({
      model: "ProductionRecipe",
      key: store.wireKeyOf("ProductionRecipe", { game_id: 1, resource_type }) ?? `0xe5${resource_type}`,
      value: { ...recipe, resource_type, game_id: 1 },
    })),
    ...Object.entries(orders).map(([troop, left]) => {
      const building_count = buildings.filter(([building]) => getProducedResource(building) === Number(troop)).length;
      const { realm_rate } = resources.resources.find((rule) => rule.resource_type === Number(troop))!;
      return {
        model: "ResourceProduction",
        key: `0xe4${troop}`,
        value: {
          game_id: 1,
          entity_id: STOCK_ID,
          resource_type: Number(troop),
          remainder: 0,
          building_count,
          production_rate: String(BigInt(realm_rate) * BigInt(building_count)),
          output_amount_left: String(BigInt(left) * RESOURCE_PRECISION_BIGINT),
          last_settled_at: getBlockTimestamp().currentBlockTimestamp,
        },
      };
    }),
    {
      model: "TileOccupancy",
      key: "0xb8",
      value: {
        game_id: 1,
        alt: false,
        col: 30,
        row: 30,
        entity_id: BASE_REALM_ID,
        category: TileOccupier.RealmRegularLevel1,
        is_structure: true,
      },
    },
    { model: "PlayerStock", key: "0xe0", value: { game_id: 1, player: PLAYER, entity_id: STOCK_ID } },
    {
      model: "ResourceWeight",
      key: "0xe1",
      value: { game_id: 1, entity_id: STOCK_ID, capacity: "18446744073709551615", weight: "0" },
    },
    ...Object.entries(stock).map(([resource, amount]) => ({
      model: "ResourceBalance",
      key: `0xe2${resource}`,
      value: {
        game_id: 1,
        entity_id: STOCK_ID,
        resource_type: Number(resource),
        balance: String(BigInt(amount) * RESOURCE_PRECISION_BIGINT),
      },
    })),
    {
      model: "StructureBuildings",
      key: "0xb7",
      value: {
        game_id: 1,
        entity_id: BASE_REALM_ID,
        ...packedCounts([CASTLE, ...buildings].map(([building]) => building)),
        population: { current: 0, max: 0 },
      },
    },
    ...[CASTLE, ...buildings].map(([category, inner_col, inner_row], index) => ({
      model: "Building",
      key: `0xe3${index}`,
      value: {
        game_id: 1,
        structure_id: BASE_REALM_ID,
        inner_col,
        inner_row,
        category,
        paused: false,
        labor_paid: "0",
      },
    })),
  ] as never);
};
