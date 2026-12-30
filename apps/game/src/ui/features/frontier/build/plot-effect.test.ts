import { researchedFact } from "../research/research-fixture";
import { nativeResearchConstants as research, type NativeFactStore } from "@bibliothecadao/eternum/game-client";
import { BuildingType, ResourcesIds } from "@bibliothecadao/types";
import { expect, it } from "vitest";

import { realmBoard } from "./build-fixture";
import { readPlotEffect, readStanding } from "./plot-effect";

const NOW = 350;
const stand = (store: NativeFactStore, col: number, row: number, category: BuildingType) =>
  store.applyFacts([
    {
      model: "Building",
      key: `0xb${col}${row}`,
      value: {
        game_id: 1,
        structure_id: "7",
        inner_col: col,
        inner_row: row,
        category,
        paused: false,
        labor_paid: "0",
      },
    },
  ] as never);
const farmRate = (store: NativeFactStore) =>
  Number(store.require("ResourceRule", { game_id: 1, resource_type: ResourcesIds.Wheat }).realm_rate) / 1e9;

it("shows a Pond what it gives a Farm beside it and lights that Farm", () => {
  const { store, realm } = realmBoard(2);
  stand(store, 12, 10, BuildingType.ResourceWheat);
  const { ghost, makes, figures } = readPlotEffect(
    store,
    realm,
    { col: 11, row: 10, category: BuildingType.Pond },
    NOW,
  )!;
  expect(makes).toBeUndefined();
  expect(ghost.helped).toEqual([{ col: 12, row: 10 }]);
  expect(figures).toEqual([
    { resource: ResourcesIds.Wheat, perSecond: expect.closeTo(farmRate(store) * 0.2, 5), said: "+20%" },
  ]);
});

it("keeps neighboring farm output unchanged when placing a Workshop", () => {
  const { store, realm } = realmBoard(2);
  stand(store, 12, 10, BuildingType.Pond);
  stand(store, 13, 10, BuildingType.ResourceWheat);
  stand(store, 12, 11, BuildingType.Armory);
  const { ghost, makes, figures } = readPlotEffect(
    store,
    realm,
    { col: 11, row: 10, category: BuildingType.ResourceLabor },
    NOW,
  )!;
  expect(makes?.resource).toBe(ResourcesIds.Labor);
  expect(figures.map(({ resource }) => resource)).toEqual([ResourcesIds.Labor]);
  expect(ghost.helped).toEqual([]);
});

it("tells a standing place its strength now", () => {
  const { store, realm } = realmBoard(2);
  stand(store, 11, 10, BuildingType.Tavern);
  stand(store, 12, 10, BuildingType.ResourceLabor);
  const { strengthBps } = readStanding(store, realm, { col: 11, row: 10, category: BuildingType.Tavern });
  expect(strengthBps).toBe(2000);
});

it("shows both Ponds as a share of base output even after Fields research", () => {
  const { store, realm } = realmBoard(2);
  stand(store, 11, 10, BuildingType.Pond);
  stand(store, 13, 10, BuildingType.Pond);
  store.applyFacts([researchedFact(research.FIELDS_RESEARCH, 1)] as never);
  expect(readStanding(store, realm, { col: 12, row: 10, category: BuildingType.ResourceWheat }).placesShare).toBe(0.4);
});
