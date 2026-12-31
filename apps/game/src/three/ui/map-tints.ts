import { configManager, DEEP_DEPTH, expeditionCenter, type ExpeditionRules } from "@bibliothecadao/eternum";
import type { MapLayer } from "@bibliothecadao/types";

import { groundColor } from "@/three/managers/biome-colors";
import { DEEP_LAND_TONES, type DeepBoard, deepLandAt } from "@/three/terrain/deep-lands";
import { LAYER_BIOME_LOOKS, layerBiomeAt } from "@/three/terrain/layer-biomes";
import { MAP_GROUND_LINE, MIST_HEX, seatSide, SIDE_HEX, type Side } from "@/tokens";

import design from "../constants/kit/look.json";
import { colorOf, type UiColor } from "./ui-node";

export const ownerTint = (owner: Side | { seat: number | null }): UiColor =>
  colorOf(typeof owner === "string" ? SIDE_HEX[owner] : seatSide(owner.seat).colour);

interface GroundTile {
  col: number;
  row: number;
  biome?: number;
}

const UNKNOWN_GROUND = design.map.unknown;

interface GroundMap {
  rules: Pick<ExpeditionRules, "spacing">;
  deep: DeepBoard | null;
}

const groundIn = (layer: MapLayer, { col, row, biome }: GroundTile, { rules, deep }: GroundMap): string => {
  if (layer === 0) return groundColor(biome);
  if (layer === DEEP_DEPTH) return deep ? DEEP_LAND_TONES[deepLandAt({ col, row }, deep)].body : UNKNOWN_GROUND;
  const climate = { ...configManager.getBiomeClimateConfig(), layerCentre: expeditionCenter(rules, { col, row }) };
  return LAYER_BIOME_LOOKS[layerBiomeAt(layer, col, row, climate)].tones[1];
};

export const groundTint = (layer: MapLayer, tile: GroundTile, map: GroundMap, strength: number): UiColor =>
  colorOf(groundIn(layer, tile, map), strength);

export const DARK_GROUND = colorOf(design.map.darkGround);
export const DARK_MIST = colorOf(design.map.darkMist);
export const DARK_LINE = colorOf(design.map.darkLine);
export const GROUND_LINE = colorOf(MAP_GROUND_LINE);
export const UNEXPLORED_GROUND = colorOf(UNKNOWN_GROUND, 0.86);
export const UNEXPLORED_LINE = colorOf(design.map.unexploredLine, 0.75);
export const RING_LINE = colorOf(MIST_HEX.light);
export const RING_FILL = colorOf(MIST_HEX.light, 0);
