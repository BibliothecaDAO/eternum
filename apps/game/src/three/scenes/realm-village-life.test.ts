import { afterEach, expect, it } from "vitest";
import { setBlockTimestampSource, TileManager } from "@bibliothecadao/eternum";
import type { SystemCalls } from "@bibliothecadao/types";
import { BUILDINGS_CENTER, BuildingType, ResourcesIds, RESOURCE_PRECISION_BIGINT } from "@bibliothecadao/types";

import { realmBoard } from "@/ui/features/frontier/build/build-fixture";
import { readVillageLife } from "./realm-village-life";

afterEach(() => setBlockTimestampSource(null));

const NOW = 350;
const plot = { game_id: 1, structure_id: "7", inner_row: 10 };

const lifeWith = (facts: { model: string; key: string; value: Record<string, unknown> }[]) => {
  const { store, realm } = realmBoard();
  store.applyFacts(facts as never);
  const tiles = TileManager.forStructure(store, {} as SystemCalls, 7);
  return { store, life: readVillageLife(store, realm, tiles.existingBuildings(), NOW) };
};

const building = (inner_col: number, category: BuildingType, paused = false) => ({
  model: "Building",
  key: `0xb${inner_col}`,
  value: { ...plot, inner_col, category, paused, labor_paid: "0" },
});

it("lists each building off the castle with its side, its pause and what the places beside it give", () => {
  const { store, life } = lifeWith([
    building(BUILDINGS_CENTER[0], BuildingType.ResourceLabor),
    building(11, BuildingType.ResourceWheat, true),
    building(12, BuildingType.Pond),
    { model: "BuildingFacing", key: "0xf11", value: { ...plot, inner_col: 11, facing: 4 } },
  ]);
  const { gains } = store.require("NatureRules", { game_id: 1 });
  const boost = gains.find(
    ({ place, building: raised }) => place === BuildingType.Pond && raised === BuildingType.ResourceWheat,
  )!.gain_bps;
  expect(life.plots.toSorted((one, other) => one.col - other.col)).toEqual([
    {
      col: 11,
      row: 10,
      category: BuildingType.ResourceWheat,
      facing: 4,
      paused: true,
      boost,
      affinity: 0,
      fill: 0,
      pets: [],
      full: false,
    },
    {
      col: 12,
      row: 10,
      category: BuildingType.Pond,
      facing: 0,
      paused: false,
      boost: 0,
      affinity: 0,
      fill: 0,
      pets: [],
      full: false,
    },
  ]);
  expect(life.cart).toBe(false);
});

it("says a store is full on the building that holds it, never on the farm that fills it", () => {
  const { life } = lifeWith([
    building(11, BuildingType.ResourceWheat),
    building(12, BuildingType.WheatStore),
    building(9, BuildingType.ResourceKnightT1),
    {
      model: "ResourceBalance",
      key: "0x79",
      value: {
        game_id: 1,
        entity_id: 7,
        resource_type: ResourcesIds.Wheat,
        balance: String(10_000_000n * RESOURCE_PRECISION_BIGINT),
      },
    },
  ]);
  const full = Object.fromEntries(life.plots.map((standing) => [standing.category, standing.full]));
  expect(full).toEqual({
    [BuildingType.ResourceWheat]: false,
    [BuildingType.WheatStore]: true,
    [BuildingType.ResourceKnightT1]: false,
  });
});
