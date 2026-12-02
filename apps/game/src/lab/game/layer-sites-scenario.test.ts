import { StructureType } from "@bibliothecadao/types";
import { expect, it } from "vitest";

import { chainOf } from "@/testing/frontier/facts";
import { layerBiomeAt, type PersonalLayer } from "@/three/terrain/layer-biomes";
import { layerSitesScenario } from "./layer-sites-scenario";

it("sets a Rift, a Camp and an army on one biome in the Veil and the Hollow, each on an open tile", () => {
  const scenario = layerSitesScenario(0.5);
  const chain = chainOf(scenario);
  const climate = chain.require("SliceRules", { game_id: 1 }).biome_climate_config;
  for (const [depth, layer] of [
    [1, 1],
    [2, 2],
  ] as const) {
    const models = [950, 951].map((offset) => BigInt(offset + depth * 10));
    const rift = chain.require("ExpeditionSite", { game_id: 1, entity_id: models[0]! });
    const camp = chain.require("ExpeditionSite", { game_id: 1, entity_id: models[1]! });
    const army = chain.entityOccupancy(1, 980 + depth)!;
    expect([rift.category, camp.category]).toEqual([StructureType.Rift, StructureType.Camp]);
    const biomes = [rift, camp, army].map(({ col, row }) => layerBiomeAt(layer as PersonalLayer, col, row, climate));
    expect(new Set(biomes).size).toBe(1);
    for (const { col, row } of [rift, camp, army])
      expect(chain.get("TileOpt", { game_id: 1, alt: false, col, row })).toBeDefined();
  }
});
