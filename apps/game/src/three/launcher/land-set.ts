import { NEUTRAL_BIOME_CLIMATE } from "@bibliothecadao/eternum";
import { BiomeType, type TroopType } from "@bibliothecadao/types";
import type { Object3D, Vector3 } from "three";

import type { FrontierSpecies } from "@/three/structures/frontier-beast";
import type { SpireLayerVariant } from "@/three/structures/spire-layer";
import type { TerrainPageRequest } from "@/three/terrain/terrain-types";

import { latticeToWorld } from "@/three/utils/hex-lattice";
import { fromRenderHex } from "@/three/world-origin";

import type { MoodName } from "./moods";

type Hex = readonly [col: number, row: number];
export type Spot = readonly [x: number, z: number];

interface Standing {
  hex: Hex;
  nudge?: Spot;
  lift?: number;
  yaw?: number;
  scale?: number;
}
export interface Piece extends Standing {
  path: string;
  building?: true;
  order?: number;
}
export interface Troop extends Standing {
  id: number;
  category: TroopType;
  color: string;
}

export interface Stage {
  add(object: Object3D): void;
  each(update: (delta: number) => void): void;
  heightAt(x: number, z: number): number;
  toSun: Vector3;
  emblemUrl: string;
  phone: boolean;
  breathe(): Promise<void>;
}

export interface LandSet {
  key: string;
  mood: MoodName;
  bounds: { col: readonly [number, number]; row: readonly [number, number] };
  heart?: Spot;
  open?: (x: number, z: number) => number;
  biomeAt(x: number, z: number): BiomeType | null;
  clear?: (x: number, z: number) => boolean;
  pieces: readonly Piece[];
  troops: readonly Troop[];
  towers: readonly (Standing & { progress: number })[];
  spires: readonly (Standing & { layer: SpireLayerVariant })[];
  light?: { at: readonly [number, number, number]; tint: string; power: number; reach: number };
  beasts?: readonly (Standing & { species: FrontierSpecies })[];
  dress(stage: Stage): Promise<void>;
}

export const wobble = (x: number, z: number) => Math.sin(x * 0.55 + z * 0.2) * 1.1 + Math.cos(z * 0.5 - x * 0.18) * 1.1;
export const reach = (x: number, z: number, cx: number, cz: number) => Math.hypot(x - cx, z - cz) + wobble(x, z) * 0.7;

export const realmBuilding = (family: string, tier: number) => `procedural:realm-building:${family}:${tier}`;
export const realmSupport = (name: string) => `procedural:realm-support:${name}`;
export const realmCastle = (level: number) => `procedural:base-realm:${level}`;

const CLIMATE = { ...NEUTRAL_BIOME_CLIMATE, elevation_seed: 137, moisture_seed: 991 };

export function landTerrain(set: LandSet): TerrainPageRequest {
  const standing = [...set.pieces, ...set.troops, ...set.towers, ...set.spires];
  const occupied = new Set(standing.map(({ hex }) => hex.join(":")));
  const { col, row } = set.bounds;
  const cells: TerrainPageRequest["cells"][number][] = [];
  for (let r = row[0]; r <= row[1]; r++)
    for (let c = col[0]; c <= col[1]; c++) {
      const { x, z } = latticeToWorld(c, r);
      const biome = set.biomeAt(x, z);
      cells.push({
        ...fromRenderHex(c, r),
        biome,
        previewBiome: biome ?? BiomeType.Taiga,
        occupied: occupied.has(`${c}:${r}`) || Boolean(set.clear?.(x, z)),
      });
    }
  return {
    cells,
    halo: [],
    climate: CLIMATE,
    mapCenter: 0,
    pageKey: set.key,
    roadSegments: [],
    settlementAnchors: [],
    subdivisions: 3,
  };
}
