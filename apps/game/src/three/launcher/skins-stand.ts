import type { Pose } from "./camera-pose";
import { HOME_ISLES } from "./home-isles";
import type { PlaceScreen } from "./place";

export type SkinsSight = "castle" | "army";

interface Lens {
  tilt: number;
  fov: number;
  least: number;
  across: number;
  keepsCastleWhole: boolean;
}

interface SkinsFrame {
  head: number;
  farFeet: number;
  sights: Readonly<Record<SkinsSight, Lens>>;
}

export const SKINS_FRAMES = {
  desktop: {
    head: 44,
    farFeet: 4.9,
    sights: {
      castle: { tilt: 60, fov: 16.6, least: 40, across: 0.3, keepsCastleWhole: true },
      army: { tilt: 66, fov: 16.6, least: 21.5, across: 0.3, keepsCastleWhole: false },
    },
  },
  phone: {
    head: 84,
    farFeet: 5.5,
    sights: {
      castle: { tilt: 62, fov: 24, least: 33, across: 0, keepsCastleWhole: true },
      army: { tilt: 56, fov: 24, least: 30, across: -0.1, keepsCastleWhole: true },
    },
  },
} as const satisfies Record<"desktop" | "phone", SkinsFrame>;

interface Framed {
  castleHeight: number;
  castleZ: number;
  keptClear: number;
  leftInset: number;
}

const PERSPECTIVE_ROOM = 1.05;
const radians = (degrees: number): number => (degrees * Math.PI) / 180;

export const poseFraming = (
  { head, farFeet, sights }: SkinsFrame,
  sight: SkinsSight,
  { castleHeight, castleZ, keptClear, leftInset }: Framed,
  { height }: PlaceScreen,
): Pose => {
  const { tilt, fov, least, across, keepsCastleWhole } = sights[sight];
  const [lean, rise] = [Math.cos(radians(tilt)), Math.sin(radians(tilt))];
  const seenAtOne = 2 * Math.tan(radians(fov) / 2);
  const foot = height - keptClear;
  const tall = (farFeet - castleZ) * lean + castleHeight * rise;
  const whole = (tall * PERSPECTIVE_ROOM * height) / (foot - head) / seenAtOne;
  const distance = keepsCastleWhole ? Math.max(least, whole) : least;
  const below = (foot / height - 0.5) * seenAtOne;
  const x = across - (leftInset / 2 / height) * seenAtOne * distance;
  const z = farFeet - (below * distance) / (lean + below * rise);
  if (!leftInset) return { target: [x, 0, z], distance, tilt, turn: 0, fov };
  const [, centre] = HOME_ISLES.phone.castle;
  const turn = 45;
  const cosine = Math.cos(radians(turn));
  const sine = Math.sin(radians(turn));
  const offset = z - centre;
  return {
    target: [x * cosine + offset * sine, 0, centre + offset * cosine - x * sine],
    distance,
    tilt,
    turn,
    fov,
  };
};
