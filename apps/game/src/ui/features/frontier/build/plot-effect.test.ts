import type { NativeFactStore } from "@bibliothecadao/eternum/game-client";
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
    { resource: ResourcesIds.Wheat, perSecond: expect.closeTo(farmRate(store) * 0.05, 5), said: "+5%" },
  ]);
});

it("edges a Tavern green to the castle and a Farm, red to another Tavern", () => {
  const { store, realm } = realmBoard(2);
  stand(store, 12, 10, BuildingType.ResourceWheat);
  const tavern = { col: 11, row: 10, category: BuildingType.Tavern };
  const alone = readPlotEffect(store, realm, tavern, NOW)!;
  expect(alone.ghost.edges).toHaveLength(2);
  expect(alone.ghost.edges).toEqual(
    expect.arrayContaining([
      { beside: { col: 10, row: 10 }, liked: true },
      { beside: { col: 12, row: 10 }, liked: true },
    ]),
  );
  stand(store, 12, 10, BuildingType.Tavern);
  const crowded = readPlotEffect(store, realm, tavern, NOW)!;
  expect(crowded.ghost.edges).toContainEqual({ beside: { col: 12, row: 10 }, liked: false });
});

it("shows a Workshop the wheat it costs when the Pond beside it dislikes it", () => {
  const { store, realm } = realmBoard(2);
  stand(store, 12, 10, BuildingType.Pond);
  stand(store, 13, 10, BuildingType.ResourceWheat);
  stand(store, 12, 11, BuildingType.Garden);
  const { ghost, makes, figures } = readPlotEffect(
    store,
    realm,
    { col: 11, row: 10, category: BuildingType.ResourceLabor },
    NOW,
  )!;
  expect(makes?.resource).toBe(ResourcesIds.Labor);
  expect(figures.find(({ resource }) => resource === ResourcesIds.Wheat)!.perSecond).toBeLessThan(0);
  expect(ghost.helped).toEqual([]);
});

it("tells a standing place its strength now", () => {
  const { store, realm } = realmBoard(2);
  stand(store, 11, 10, BuildingType.Tavern);
  stand(store, 12, 10, BuildingType.ResourceLabor);
  const { strengthBps } = readStanding(store, realm, { col: 11, row: 10, category: BuildingType.Tavern }, NOW);
  expect(strengthBps).toBe(700);
});

it("counts the fish kept in a Pond in its strength, each size by the chain's own rule", () => {
  const { store, realm } = realmBoard(2);
  const pond = { col: 11, row: 10, category: BuildingType.Pond };
  stand(store, pond.col, pond.row, pond.category);
  const strength = () => readStanding(store, realm, pond, NOW).strengthBps;
  const keep = (species: readonly number[]) =>
    store.applyFacts([
      {
        model: "PondFish",
        key: "0xf15",
        value: {
          game_id: 1,
          structure_id: "7",
          inner_col: pond.col,
          inner_row: pond.row,
          fish: String(species.reduce((held, kind, room) => held | (BigInt(kind) << BigInt(room * 16)), 0n)),
        },
      },
    ] as never);
  const [small, deep, rare] = store.require("FishRules", { game_id: 1 }).strengths_bps;
  const empty = strength();
  keep([1, 4, 1, 1]);
  expect(strength() - empty).toBe(4 * small!);
  keep([4, 0, 5, 12]);
  expect(strength() - empty).toBe(small! + deep! + rare!);
});
