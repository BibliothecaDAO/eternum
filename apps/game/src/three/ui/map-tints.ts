import { configManager, DEEP_DEPTH } from "@bibliothecadao/eternum";
import { getHexDistance, type MapLayer } from "@bibliothecadao/types";

import { groundColor } from "@/three/managers/biome-colors";
import { deepFloorTint, DEEP_FLOOR } from "@/three/terrain/deep-floor-material";
import { worldHexAt } from "@/three/world-origin";
import { FELT_CENTER } from "@/ui/config";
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

const groundIn = (layer: MapLayer, { col, row, biome }: GroundTile): string => {
  if (layer === 0) return groundColor(biome);
  if (layer === DEEP_DEPTH) {
    const { x, y } = DEEP_FLOOR.center.value;
    const origin = worldHexAt(x, y);
    const offset = FELT_CENTER();
    return deepFloorTint(getHexDistance({ col: col - offset, row: row - offset }, origin), DEEP_FLOOR);
  }
  return LAYER_BIOME_LOOKS[layerBiomeAt(layer, col, row, configManager.getBiomeClimateConfig())].tones[1];
};

export const groundTint = (layer: MapLayer, tile: GroundTile, strength: number): UiColor =>
  colorOf(groundIn(layer, tile), strength);

export const GROUND_LINE = colorOf(MAP_GROUND_LINE);
export const UNEXPLORED_GROUND = colorOf("#30204d", 0.86);
export const UNEXPLORED_LINE = colorOf("#775796", 0.75);
export const RING_LINE = colorOf(MIST_HEX.surface.light);
export const RING_FILL = colorOf(MIST_HEX.surface.light, 0);
