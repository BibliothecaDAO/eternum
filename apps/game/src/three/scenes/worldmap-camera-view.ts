import type { Camera } from "three";
import type { HexPosition } from "@bibliothecadao/types";

import { worldOrigin } from "../world-origin";

/** A point of the ground, in drawn world units: around the floating origin the view carries. */
export type GroundPoint = { x: number; z: number };

/**
 * Where the world map's camera looks: the point on the ground, around the floating origin it was drawn about, and how
 * far the camera stands from it (its zoom).
 */
export interface CameraView {
  origin: HexPosition;
  target: GroundPoint;
  distance: number;
  screenReach?: (x: number, z: number) => number;
}

let latest: CameraView | null = null;
const listeners = new Set<(view: CameraView) => void>();

function cameraFootprint(camera: Camera) {
  camera.updateMatrixWorld();
  const m = camera.projectionMatrix.clone().multiply(camera.matrixWorldInverse).elements;
  return (x: number, z: number) => {
    const w = m[3] * x + m[11] * z + m[15];
    if (w <= 0) return Infinity;
    const across = m[0] * x + m[8] * z + m[12];
    const up = m[1] * x + m[9] * z + m[13];
    return Math.max(Math.abs(across), Math.abs(up)) / w;
  };
}

/**
 * The world map tells where its camera looks, and from how far, each time the camera changes, before that frame draws: whoever follows the
 * camera (the minimap) draws it in the same frame.
 */
export const publishCameraView = (target: GroundPoint, distance: number, camera?: Camera): void => {
  latest = {
    origin: worldOrigin(),
    target: { x: target.x, z: target.z },
    distance,
    screenReach: camera && cameraFootprint(camera),
  };
  for (const listener of listeners) listener(latest);
};

/** The world map is gone: no camera to follow until the next one draws, so a new game never shows the last one's place. */
export const forgetCameraView = (): void => {
  latest = null;
};

/** Where the camera looked last; null before the world map first draws. */
export const readCameraView = (): CameraView | null => latest;

export const subscribeCameraView = (listener: (view: CameraView) => void): (() => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};
