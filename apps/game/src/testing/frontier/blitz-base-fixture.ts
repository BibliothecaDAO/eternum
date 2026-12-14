import { getBuildingCount, setBuildingCount } from "@bibliothecadao/eternum";
import type { NativeFactStore } from "@bibliothecadao/eternum/game-client";
import { BuildingType, ResourcesIds, RESOURCE_PRECISION_BIGINT } from "@bibliothecadao/types";

import release from "../../../../../contracts/l3/world-native/schema/blitz-release-definition.json";
import { PLAYER } from "./fixture-game";

export const BASE_REALM_ID = 7;
const STOCK_ID = 90;

const TWO_FARMS_AND_A_MINE: [BuildingType, number, number][] = [
  [BuildingType.ResourceWheat, 11, 10],
  [BuildingType.ResourceWheat, 9, 10],
  [BuildingType.ResourceCopper, 10, 11],
];

const packedCounts = (buildings: BuildingType[]) => {
  const [packed_counts_1, packed_counts_2, packed_counts_3] = buildings.reduce<bigint[]>(
    (packed, building) => setBuildingCount(building, packed, getBuildingCount(building, packed) + 1),
    [0n, 0n, 0n],
  );
  return { packed_counts_1, packed_counts_2, packed_counts_3 };
};

export const installBlitzBase = (store: NativeFactStore, stock: Partial<Record<ResourcesIds, number>>): void => {
  const { rules, resources, structures } = release.definition;
  store.applyFacts([
    { model: "SliceRules", key: "0x100", value: { ...rules, game_id: 1 } },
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
        ...packedCounts(TWO_FARMS_AND_A_MINE.map(([building]) => building)),
        population: { current: 0, max: 0 },
      },
    },
    ...TWO_FARMS_AND_A_MINE.map(([category, inner_col, inner_row], index) => ({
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
