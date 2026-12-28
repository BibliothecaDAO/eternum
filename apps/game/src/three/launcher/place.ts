import type { Object3D, Scene, Texture } from "three";

import { HUD_QUERIES } from "@/tokens";
import type { Lens } from "@/three/map-finish";
import type { PipelineCompiler } from "@/three/pipeline-compiler";

import type { Stops } from "./camera-flight";
import type { Pose } from "./camera-pose";
import type { Things } from "./things";
import type { Arrival } from "./travel";

export interface PlaceScreen {
  width: number;
  height: number;
  phone: boolean;
  headInset?: number;
  footInset?: number;
}

export const placeScreen = (): PlaceScreen => ({
  width: window.innerWidth,
  height: window.innerHeight,
  phone: !window.matchMedia(HUD_QUERIES.desktop).matches,
});

export const wholeScreenOf = ({ headInset = 0, footInset = 0, ...clear }: PlaceScreen): PlaceScreen => ({
  ...clear,
  height: clear.height + headInset + footInset,
});

export interface LandStops extends Stops {
  readonly toRaise: readonly string[];
  raise(stop: string, breathe: () => Promise<void>): Promise<Object3D | null>;
  drawUnseen(stop: string, draw: (pose: Pose) => void): void;
}

export interface PlaceGate {
  readonly isPictured: boolean;
  readonly isThrough: boolean;
  readonly isTurning: boolean;
  show(behind: Texture | null): void;
  enter(): void;
}

export interface Place {
  readonly scene: Scene;
  readonly gate?: PlaceGate;
  readonly things?: Things;
  readonly stops?: LandStops;
  stand(screen: PlaceScreen): Pose;
  lens?(pose: Pose): Lens;
  shown(): void;
  whole?(): Promise<void>;
  rested?(): void;
  advance(seconds: number, pose: Pose): void;
  dispose(): void;
}

export interface PlaceBuilding {
  compile: PipelineCompiler;
  screen(): PlaceScreen;
  emblemUrl: string;
  breathe(): Promise<void>;
  isWanted(): boolean;
  built(share: number): void;
}

export interface PlaceDoor {
  stop: string;
  comesOut: Arrival;
}

export interface PlaceFiles<Built extends Place = Place> {
  readonly staysOnAPhone?: "always" | "within the budget";
  readonly door?: PlaceDoor;
  load(): Promise<void>;
  forget(): void;
  build(building: PlaceBuilding): Promise<Built>;
}
