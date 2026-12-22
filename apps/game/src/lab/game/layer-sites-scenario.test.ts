import { StructureType } from "@bibliothecadao/types";
import { expect, it } from "vitest";

import { chainOf } from "@/testing/frontier/facts";
import { layerBiomeAt, type PersonalLayer } from "@/three/terrain/layer-biomes";
import { layerSitesScenario } from "./layer-sites-scenario";

it("sets the Veil's beast, the Hollow's three stragglers and an army on one biome of their layer, each on an open tile", () => {
  const scenario = layerSitesScenario(0.5);
  const chain = chainOf(scenario);
  const climate = chain.require("SliceRules", { game_id: 1 }).biome_climate_config;
  for (const [depth, layer, guards] of [
    [1, 1, ["Knight"]],
    [2, 2, ["Paladin", "Knight", "Archer"]],
  ] as const) {
    const ids = guards.map((_, index) => BigInt(950 + depth * 10 + index));
    const sites = ids.map((entity_id) => chain.require("ExpeditionSite", { game_id: 1, entity_id }));
    const standing = ids.map((structure_id) => chain.require("Guard", { game_id: 1, structure_id, slot: 0 }).troops);
    const army = chain.entityOccupancy(1, 980 + depth)!;
    expect(sites.map(({ category }) => category)).toEqual(guards.map(() => StructureType.Beasts));
    expect(standing.map(({ category }) => category)).toEqual(guards);
    const biomes = [...sites, army].map(({ col, row }) => layerBiomeAt(layer as PersonalLayer, col, row, climate));
    expect(new Set(biomes).size).toBe(1);
    for (const { col, row } of [...sites, army])
      expect(chain.get("TileOpt", { game_id: 1, alt: false, col, row })).toBeDefined();
  }
});
