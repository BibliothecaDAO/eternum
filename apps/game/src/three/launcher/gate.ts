import { barePlace } from "./bare-place";

export const gatePlace = barePlace({
  sky: 0x9a8a72,
  ground: 0x3c4a2e,
  blocks: [
    { at: [-3, 0], size: [2, 7, 2] },
    { at: [3, 0], size: [2, 7, 2] },
    { at: [0, 0], size: [8, 1.6, 2], lift: 7 },
  ],
  rest: { target: [0, 3.4, 0], distance: 15, tilt: 82, turn: 6, fov: 44 },
  from: { target: [0, 1.6, 4], distance: 9, tilt: 84, turn: 24, fov: 52 },
  to: { target: [0, 2.4, -6], distance: 3.4, tilt: 88, turn: 0, fov: 64 },
});
