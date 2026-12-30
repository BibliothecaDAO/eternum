import { type Pose, wideEnough } from "./camera-pose";
import type { PlaceScreen } from "./place";
import type { Spot } from "./grounds";

type Isle = readonly [x: number, z: number, size: number];
export type HomeIsles = Readonly<Record<"castle" | "spire" | "shop" | "season", Isle>>;

export const HOME_ISLES = {
  desktop: { castle: [0.3, 0.6, 5.5], spire: [-7.4, -5.6, 3], shop: [-8.6, 4.6, 1.8], season: [8.2, -6.4, 2.7] },
  phone: { castle: [0, 1.4, 4.5], spire: [-3.5, -7.9, 2.9], shop: [-2.4, 9.2, 1.9], season: [4.1, -7.6, 2.5] },
} as const satisfies Record<"desktop" | "phone", HomeIsles>;

const VIEWS = {
  desktop: { pose: { target: [0, 0.9, -0.7], distance: 60, tilt: 56, turn: 0, fov: 16.6 }, seenWhole: 1.6 },
  phone: { pose: { target: [0.1, 0.4, -0.5], distance: 70, tilt: 53, turn: 0, fov: 24 }, seenWhole: 0.44 },
} as const;

const ACROSS: Pose = { target: [-1.5, 0.4, -0.5], distance: 55, tilt: 50, turn: 90, fov: 24 };

export const looksAcross = (isles: HomeIsles, screen: PlaceScreen) =>
  isles === HOME_ISLES.phone && screen.width > screen.height;

export const homeStand =
  (name: keyof typeof HOME_ISLES) =>
  (screen: PlaceScreen): Pose =>
    looksAcross(HOME_ISLES[name], screen)
      ? wideEnough(ACROSS, 1.1, screen)
      : wideEnough(VIEWS[name].pose, VIEWS[name].seenWhole, screen);

export const spotOf = ([x, z]: readonly [number, number, number]): Spot => [x, z];

export const beside = ([x, z]: readonly [number, number, ...number[]], [right, near]: Spot): Spot => [
  x + right,
  z + near,
];

type LongIsle = readonly [x: number, z: number, size: number, along: number];

export const RACE_ISLES = {
  desktop: [34, -6.4, 2.3, 4.2],
  phone: [24, -7.6, 1.9, 3.15],
} as const satisfies Record<"desktop" | "phone", LongIsle>;

export const SPIRE_STOP = "spire";

export const TOWER_DESIGN = 124;

const BARE_SHORE = 1.5;

export const outOfIsle = (x: number, z: number, [atX, atZ, size]: Isle): number => Math.hypot(x - atX, z - atZ) - size;

export const outOfLongIsle = (x: number, z: number, [atX, atZ, size, along]: LongIsle): number =>
  Math.hypot(Math.max(0, Math.abs(x - atX) - along), z - atZ) - size;

export const isIsleClear = (x: number, z: number, { castle, ...others }: HomeIsles, race: LongIsle): boolean =>
  outOfLongIsle(x, z, race) < 1 ||
  Math.hypot(x - castle[0], (z - castle[1]) * 0.9) < castle[2] - BARE_SHORE ||
  Object.values(others).some((isle) => outOfIsle(x, z, isle) < 1);
