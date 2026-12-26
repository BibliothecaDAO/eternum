import type { TroopSkin, TroopType } from "@bibliothecadao/types";
import type { Object3D, Vector3 } from "three";

import type { FrontierSpecies } from "@/three/structures/frontier-beast";
import type { SpireLayerVariant } from "@/three/structures/spire-layer";
import type { TerrainPropView } from "@/three/terrain/terrain-prop-view";

import type { GroundName, Hex, Spot } from "./grounds";
import type { StopView } from "./camera-flight";
import type { FrontLight } from "./front-light";
import type { MoodName } from "./moods";
import type { PlaceScreen } from "./place";
import type { ThingName } from "./things";

interface Standing {
  thing?: ThingName;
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
  skin?: TroopSkin;
}

export interface Stage {
  add(object: Object3D, thing?: ThingName): void;
  each(update: (delta: number) => void): void;
  seen(look: (view: TerrainPropView) => void): void;
  heightAt(x: number, z: number): number;
  toSun: Vector3;
  emblemUrl: string;
  phone: boolean;
  lightModels: boolean;
  breathe(): Promise<void>;
}

export interface StopStage extends Stage {
  overAll(object: Object3D): void;
}

export interface Furniture {
  pieces?: readonly Piece[];
  towers?: readonly (Fronted & Standing & { progress: number; design?: number })[];
  spires?: readonly (Fronted & Standing & { layer: SpireLayerVariant; bareGround?: true })[];
  dress?(stage: StopStage): Promise<void>;
}

export interface LandStop extends Furniture {
  view(screen: PlaceScreen): StopView;
  mood?: MoodName;
  hidesTheRest?: true;
}

export interface LandSet extends Required<Omit<Furniture, "dress">> {
  ground: GroundName;
  mood: MoodName;
  stops?: Readonly<Record<string, LandStop>>;
  heart?: Spot;
  open?: (x: number, z: number) => number;
  troops: readonly Troop[];
  troopScale?: number;
  light?: { at: readonly [number, number, number]; tint: string; power: number; reach: number };
  beasts?: readonly (Standing & { species: FrontierSpecies })[];
  dress(stage: Stage): Promise<void>;
}

export interface Fronted {
  front?: FrontLight & { from: readonly [right: number, up: number, near: number] };
}

export const realmBuilding = (family: string, tier: number) => `procedural:realm-building:${family}:${tier}`;
export const realmSupport = (name: string) => `procedural:realm-support:${name}`;
export const realmCastle = (standing: number | "home") => `procedural:base-realm:${standing}`;
