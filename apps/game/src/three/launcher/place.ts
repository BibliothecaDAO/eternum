import type { Scene } from "three";

import type { Lens } from "@/three/map-finish";
import type { PipelineCompiler } from "@/three/pipeline-compiler";

import type { Pose } from "./camera-walk";

export interface PlaceScreen {
  width: number;
  height: number;
  phone: boolean;
}

export interface PlaceMove {
  pose: Pose;
  seconds: number;
}

export interface Place {
  readonly scene: Scene;
  stand(screen: PlaceScreen): Pose;
  arriveFrom?(screen: PlaceScreen): PlaceMove;
  leaveTo?(screen: PlaceScreen): PlaceMove;
  lens?(pose: Pose): Lens;
  show?(): void;
  hide?(): void;
  advance(seconds: number, pose: Pose): void;
  dispose(): void;
}

export interface PlaceBuilding {
  compile: PipelineCompiler;
  screen(): PlaceScreen;
  emblemUrl: string;
  breathe(): Promise<void>;
  isWanted(): boolean;
}

export interface PlaceFiles<Built extends Place = Place> {
  load(): Promise<void>;
  build(building: PlaceBuilding): Promise<Built>;
}
