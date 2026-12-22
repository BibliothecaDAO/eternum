import { PerspectiveCamera, Vector3 } from "three";

import { type Pose, setCameraToPose } from "./camera-walk";
import type { PlaceScreen } from "./place";

export type Island = "frontier" | "blitz" | "eternum";
export interface Port {
  at: readonly [x: number, z: number];
  size: number;
}

export const ISLAND_PORTS: Record<"desktop" | "phone", Record<Island, Port>> = {
  desktop: {
    frontier: { at: [-6.4, -4.4], size: 5.2 },
    blitz: { at: [7.2, -5], size: 5.2 },
    eternum: { at: [0.6, -30], size: 6.4 },
  },
  phone: {
    frontier: { at: [-0.2, 1.6], size: 4.5 },
    blitz: { at: [4, -15], size: 4.8 },
    eternum: { at: [-5, -32], size: 5.4 },
  },
};
export const ISLAND_POSES = {
  desktop: { target: [0.4, 1.1, -3], distance: 20.5, tilt: 76, turn: 0, fov: 42 },
  phone: { target: [0.2, 0, -4], distance: 29, tilt: 60, turn: 0, fov: 48 },
} as const satisfies Record<string, Pose>;

const SIGN_EDGE = { phone: 100, desktop: 130, top: 110, foot: 130 } as const;

export function islandSignAt(island: Island, { width, height, phone }: PlaceScreen): readonly [x: number, y: number] {
  const size = phone ? "phone" : "desktop";
  const { at, size: reach } = ISLAND_PORTS[size][island];
  const camera = new PerspectiveCamera(ISLAND_POSES[size].fov, width / height, 0.1, 500);
  setCameraToPose(camera, ISLAND_POSES[size]);
  camera.updateMatrixWorld();
  const { x, y } = new Vector3(at[0], 0, at[1] + reach + 0.5).project(camera);
  const within = (value: number, least: number, most: number) => Math.min(most, Math.max(least, value));
  return [
    within(((x + 1) / 2) * width, SIGN_EDGE[size], width - SIGN_EDGE[size]),
    within(((1 - y) / 2) * height, SIGN_EDGE.top, height - SIGN_EDGE.foot),
  ];
}
