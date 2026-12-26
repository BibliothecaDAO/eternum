import type { Pose } from "./camera-pose";
import type { PlaceScreen } from "./place";

const SHORT_PHONE = 700;
const AT_THE_STALL = {
  desktop: { target: [-5.6, 1.15, 4.7], distance: 13.5, tilt: 58, turn: 16, fov: 24 },
  phone: { target: [-2.3, -3.45, 9.2], distance: 29, tilt: 70, turn: 14, fov: 24 },
  shortPhone: { target: [-2.3, -2.7, 9.2], distance: 24, tilt: 70, turn: 14, fov: 24 },
} as const satisfies Record<string, Pose>;

export const beforeTheStall = ({ phone, height }: PlaceScreen): Pose => {
  if (!phone) return AT_THE_STALL.desktop;
  return height < SHORT_PHONE ? AT_THE_STALL.shortPhone : AT_THE_STALL.phone;
};
