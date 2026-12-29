import { configManager, DEEP_DEPTH, expeditionCenter, type ExpeditionRules } from "@bibliothecadao/eternum";
import type { MapLayer } from "@bibliothecadao/types";

import { groundColor } from "@/three/managers/biome-colors";
import DEEP_PALETTE from "@/three/terrain/deep-palette.json";
import { LAYER_BIOME_LOOKS, layerBiomeAt } from "@/three/terrain/layer-biomes";
import { MAP_GROUND_LINE, MIST_HEX, seatSide, SIDE_HEX, type Side } from "@/tokens";

import { colorOf, type UiColor } from "./ui-node";

export const ownerTint = (owner: Side | { seat: number | null }): UiColor =>
  colorOf(typeof owner === "string" ? SIDE_HEX[owner] : seatSide(owner.seat).colour);

interface GroundTile {
  col: number;
  row: number;
  biome?: number;
}

type MapRules = Pick<ExpeditionRules, "spacing">;

const groundIn = (layer: MapLayer, { col, row, biome }: GroundTile, rules: MapRules): string => {
  if (layer === 0) return groundColor(biome);
  if (layer === DEEP_DEPTH) return DEEP_PALETTE.road;
  const climate = { ...configManager.getBiomeClimateConfig(), layerCentre: expeditionCenter(rules, { col, row }) };
  return LAYER_BIOME_LOOKS[layerBiomeAt(layer, col, row, climate)].tones[1];
};

export const groundTint = (layer: MapLayer, tile: GroundTile, rules: MapRules, strength: number): UiColor =>
  colorOf(groundIn(layer, tile, rules), strength);

export const GROUND_LINE = colorOf(MAP_GROUND_LINE);
export const UNEXPLORED_GROUND = colorOf("#30204d", 0.86);
export const UNEXPLORED_LINE = colorOf("#775796", 0.75);
export const RING_LINE = colorOf(MIST_HEX.light);
export const RING_FILL = colorOf(MIST_HEX.light, 0);
