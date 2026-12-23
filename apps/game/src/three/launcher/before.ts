import type { Pose } from "./camera-pose";
import { gateLand } from "./gate-land";
import { landPlace } from "./land";

const POSES = {
  desktop: { target: [0, 1.7, -2], distance: 12.5, tilt: 80, turn: 9, fov: 52 },
  phone: { target: [0, 1.9, -2], distance: 13.5, tilt: 80, turn: 6, fov: 58 },
} as const satisfies Record<string, Pose>;

export const beforePlace = landPlace(gateLand(true), ({ phone }) => POSES[phone ? "phone" : "desktop"]);
