import type { Pose } from "./camera-pose";
import { gateLand } from "./gate-land";
import { landPlace } from "./land";

const POSES = {
  desktop: { target: [0, 3.1, -2], distance: 13.5, tilt: 82, turn: 12, fov: 54 },
  phone: { target: [0, 2.2, -2], distance: 14, tilt: 79, turn: 9, fov: 60 },
} as const satisfies Record<string, Pose>;

export const gatePlace = landPlace(gateLand(false), ({ phone }) => POSES[phone ? "phone" : "desktop"]);
