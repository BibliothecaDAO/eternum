import type { Pose } from "./camera-pose";
import { WARDROBE_TURN } from "./grounds";
import type { PlaceScreen } from "./place";

export const SKINS_POSES = {
  desktop: { target: [0.2, 0.95, 0], distance: 12.6, tilt: 73, turn: 24, fov: 42 },
  phone: { target: [0, 0.2, 0], distance: 15.6, tilt: 76, turn: WARDROBE_TURN, fov: 50 },
} as const satisfies Record<string, Pose>;

const HEAD = 72;
const CLEAR_OF_PANEL = 14;
const SIDE_ROOM = 0.92;
const NEAREST = { desktop: 12.6, phone: 11 };
const FRONT_DROP = 0.34;
const PERSPECTIVE_ROOM = 1.14;

export interface CastleSize {
  height: number;
  width: number;
}

export function poseAbovePanel(
  { height, width }: CastleSize,
  ground: number,
  panelHeight: number,
  screen: PlaceScreen,
): Pose {
  const size = screen.phone ? "phone" : "desktop";
  const pose = SKINS_POSES[size];
  const seen = 2 * Math.tan((pose.fov * Math.PI) / 360);
  const foot = (screen.height - panelHeight - CLEAR_OF_PANEL) / screen.height;
  const front = (width / 2) * FRONT_DROP;
  const forHeight = ((height + front) * PERSPECTIVE_ROOM) / ((foot - HEAD / screen.height) * seen);
  const forWidth = (width * screen.height) / (screen.width * SIDE_ROOM * seen);
  const distance = Math.max(NEAREST[size], forHeight, forWidth + width / 2);
  const below = front + (0.5 - foot) * seen * distance;
  const rise = Math.cos((pose.tilt * Math.PI) / 180) * distance + Math.max(0, below);
  return {
    ...pose,
    distance,
    tilt: (Math.acos(rise / distance) * 180) / Math.PI,
    target: [pose.target[0], ground - below, 0],
  };
}
