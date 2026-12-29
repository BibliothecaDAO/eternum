import { NEUTRAL_BIOME_CLIMATE } from "@bibliothecadao/eternum";
import { nativeRingConstants } from "@bibliothecadao/eternum/game-client";
import { getHexesWithinRadius, getNeighborHexes } from "@bibliothecadao/types";
import { expect, it } from "vitest";
import release from "../../../../../contracts/l3/world-native/schema/release-definition.json";
import { LAYER_BIOMES, layerBiomeAt } from "./layer-biomes";

it.each([1, 2] as const)(
  "leads through every land on layer %i without isolated tiles or skipped neighbours",
  (layer) => {
    const { spacing } = release.definition.settlement;
    const reach = nativeRingConstants.RING_COUNT * nativeRingConstants.RING_WIDTH_STEPS;
    const family = LAYER_BIOMES[layer];
    const layouts = new Set<string>();
    for (let day = 0; day < 12; day++) {
      const col = spacing / 2,
        row = (day * 4 + layer + 0.5) * spacing;
      const climate = { ...NEUTRAL_BIOME_CLIMATE, elevation_seed: day, moisture_seed: day };
      const index = ({ col, row }: { col: number; row: number }) =>
        family.findIndex((name) => name === layerBiomeAt(layer, col, row, climate));
      const walk = Array.from({ length: reach + 1 }, (_, i) => index({ col: col + reach - i, row }));
      expect([...new Set(walk)]).toEqual(family.map((_, i) => i));
      const tiles = [{ col, row }, ...getHexesWithinRadius(col, row, reach)];
      const layout = tiles.map(index);
      layouts.add(layout.join(""));
      const stray = tiles.find((tile, i) => {
        const around = getNeighborHexes(tile.col, tile.row).map(index);
        return !around.includes(layout[i]!) || around.some((b) => Math.abs(b - layout[i]!) > 1);
      });
      expect(stray).toBeUndefined();
    }
    expect(layouts.size).toBe(12);
  },
);
