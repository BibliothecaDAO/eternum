import type { HexPosition } from "@bibliothecadao/types";
import type { PerspectiveCamera, Scene, Vector3 } from "three";
import type { TerrainSurface } from "../terrain/terrain-surface";

export interface VisitView {
  view(camera: PerspectiveCamera): { position: Vector3; target: Vector3 };
  frame?(camera: PerspectiveCamera): void;
  step?(reduced: boolean): void;
  dispose(): void;
}

interface RealmVisit {
  start(scene: Scene, surface: TerrainSurface, ponds: readonly HexPosition[]): VisitView;
  leave(): void;
}

export let visiting: RealmVisit | null = null;

export function visitRealm(visit: RealmVisit) {
  visiting = visit;
  return () => {
    if (visiting === visit) visiting = null;
  };
}
