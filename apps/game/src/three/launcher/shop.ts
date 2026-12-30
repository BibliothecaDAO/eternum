import type { Pose } from "./camera-pose";
import type { Spot } from "./grounds";
import type { PlaceScreen } from "./place";

const SHORT_PHONE = 700;

export const beforeTheStall = ([x, z]: Spot, { phone, height }: PlaceScreen): Pose => {
  if (!phone) return { target: [x + 3, 1.15, z + 0.1], distance: 13.5, tilt: 58, turn: 16, fov: 24 };
  const short = height < SHORT_PHONE;
  return { target: [x + 0.1, short ? -2.7 : -3.45, z], distance: short ? 24 : 29, tilt: 70, turn: 14, fov: 24 };
};
