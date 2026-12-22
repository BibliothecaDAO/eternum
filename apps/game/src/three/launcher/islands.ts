import { barePlace } from "./bare-place";

export const islandsPlace = barePlace({
  sky: 0x7f9fb5,
  ground: 0x1f4a5e,
  blocks: [
    { at: [-7, 0], size: [5, 1.2, 5] },
    { at: [0, -7], size: [5, 2.2, 5] },
    { at: [8, -1], size: [5, 1.6, 5] },
  ],
  rest: { target: [0, 0, -2], distance: 26, tilt: 58, turn: 0, fov: 40 },
  from: { target: [0, 0, -2], distance: 44, tilt: 50, turn: -24, fov: 40 },
  to: { target: [-7, 1, 0], distance: 9, tilt: 58, turn: 0, fov: 40 },
});
