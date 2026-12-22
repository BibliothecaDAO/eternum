import { barePlace } from "./bare-place";

export const homePlace = barePlace({
  sky: 0x8a6a58,
  ground: 0x4b5a34,
  blocks: [
    { at: [0, -4], size: [4, 5, 4] },
    { at: [-3, -3], size: [1.6, 7, 1.6] },
    { at: [3, -3], size: [1.6, 7, 1.6] },
  ],
  rest: { target: [0, 2.5, -2], distance: 17, tilt: 76, turn: 18, fov: 40 },
  from: { target: [0, 3, -4], distance: 34, tilt: 83, turn: 34, fov: 50 },
  to: { target: [0, 1, 2], distance: 6, tilt: 70, turn: 22, fov: 40 },
});
