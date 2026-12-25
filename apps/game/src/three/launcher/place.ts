import type { Scene } from "three";

import type { Lens } from "@/three/map-finish";
import type { PipelineCompiler } from "@/three/pipeline-compiler";

import type { Pose } from "./camera-pose";
import type { Offset, Opening } from "./travel";

export interface PlaceScreen {
  width: number;
  height: number;
  phone: boolean;
  headInset?: number;
  footInset?: number;
}

export const wholeScreenOf = ({ headInset = 0, footInset = 0, ...clear }: PlaceScreen): PlaceScreen => ({
  ...clear,
  height: clear.height + headInset + footInset,
});

export interface Place {
  readonly scene: Scene;
  stand(screen: PlaceScreen): Pose;
  opening?(screen: PlaceScreen): Opening;
  arrivesFrom?: Offset;
  lens?(pose: Pose): Lens;
  shown(): void;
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

export interface PlaceFiles<Built extends Place = Place> {
  readonly staysOnAPhone?: "always" | "within the budget";
  load(): Promise<void>;
  forget(): void;
  build(building: PlaceBuilding): Promise<Built>;
}
