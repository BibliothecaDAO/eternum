import type { Pose } from "./camera-walk";
import { gateLand } from "./gate-land";
import { landPlace } from "./land";

const POSES = {
  desktop: { target: [0, 3.1, -2], distance: 13.5, tilt: 82, turn: 12, fov: 54 },
  phone: { target: [0, 2.2, -2], distance: 14, tilt: 79, turn: 9, fov: 60 },
} as const satisfies Record<string, Pose>;
const LOW: Pose = { target: [0.2, 1.4, 3.5], distance: 8, tilt: 82, turn: 24, fov: 52 };
const THROUGH: Pose = { target: [0, 2.2, -5], distance: 3.2, tilt: 88, turn: 0, fov: 64 };

export const gatePlace = landPlace(gateLand(false), ({ phone }) => POSES[phone ? "phone" : "desktop"], {
  arriveFrom: () => ({ pose: LOW, seconds: 3 }),
  leaveTo: () => ({ pose: THROUGH, seconds: 1.4 }),
});
