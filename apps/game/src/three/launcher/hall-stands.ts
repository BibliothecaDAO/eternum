import type { AchievementPlace } from "@bibliothecadao/eternum/game-client";
import { PerspectiveCamera, Vector3 } from "three";

import { type Pose, setCameraToPose } from "./camera-pose";
import { TABLE } from "./hall-seasons";
import { type PlaceScreen, wholeScreenOf } from "./place";

export interface TrophyStand {
  at: readonly [x: number, z: number];
  floor: number;
  tall: number;
}

type HallSize = "desktop" | "phone";
export type HallThing = AchievementPlace | "seasons";
export type HallView = HallThing | "panel" | null;

export const HALL_LIFT = 60;
export const PLINTH = 0.86;
export const DAIS = 0.5;

type StandPair = readonly [left: TrophyStand, right: TrophyStand];

const pair = (x: number, z: number, floor: number, tall: number, left = x): StandPair => [
  { at: [-left, z], floor, tall },
  { at: [x, z], floor, tall },
];

const standsOf = (
  [surface, dark]: StandPair,
  [veil, hollow]: StandPair,
  [deep, rivals]: StandPair,
  realm: TrophyStand,
  seasons: TrophyStand,
): Record<HallThing, TrophyStand> => ({ realm, surface, dark, veil, hollow, deep, rivals, seasons });

export const HALL_STANDS: Record<HallSize, Record<HallThing, TrophyStand>> = {
  desktop: standsOf(
    pair(3.45, 1.5, 0, 1.95),
    pair(3, -2, 0.3, 1.95, 3.25),
    pair(1.85, -5.4, 1.7, 2.3),
    { at: [0, -8.3], floor: 2.3, tall: 3.5 },
    { at: [0, -1.75], floor: 0.3, tall: 1.8 },
  ),
  phone: standsOf(
    pair(1.25, 3, 0, 1.5),
    pair(1.5, -0.9, 1, 1.5),
    pair(1.85, -5.2, 2.2, 2),
    { at: [0, -8.8], floor: 3.4, tall: 2.9 },
    { at: [0, -0.9], floor: 1, tall: 1.4 },
  ),
};

export const STANDING_PLACES = (Object.keys(HALL_STANDS.desktop) as HallThing[]).filter((thing) => thing !== "seasons");

const sizeOf = ({ phone }: PlaceScreen): HallSize => (phone ? "phone" : "desktop");

const WHOLE: Record<HallSize, Pose> = {
  desktop: { target: [0, HALL_LIFT + 2.75, -4], distance: 13.6, tilt: 83, turn: 0, fov: 46 },
  phone: { target: [0, HALL_LIFT + 2, -3], distance: 15, tilt: 69, turn: 0, fov: 58 },
};
const BESIDE_PANEL: Record<HallSize, Pose> = {
  desktop: { target: [-2.9, HALL_LIFT + 2.9, -5], distance: 13.2, tilt: 84, turn: 8, fov: 46 },
  phone: WHOLE.phone,
};
const CLOSE: Record<HallSize, { away: number; tilt: number; turn: number; fov: number; right: number; down: number }> =
  {
    desktop: { away: 2.5, tilt: 84, turn: 36, fov: 40, right: 0.5, down: 0.02 },
    phone: { away: 3.9, tilt: 80, turn: 25, fov: 68, right: 0, down: 0.93 },
  };

export const SEASONS_SCALE: Record<HallSize, number> = { desktop: 1.05, phone: 0.8 };

const footOf = (thing: HallThing, size: HallSize): number => {
  if (thing === "seasons") return TABLE * SEASONS_SCALE[size];
  return thing === "realm" ? DAIS : PLINTH;
};

const INSIDE_THE_DOOR = 1.25;

export const hallEntrance = (screen: PlaceScreen): Pose => {
  const whole = WHOLE[sizeOf(screen)];
  return { ...whole, distance: whole.distance * INSIDE_THE_DOOR };
};

export const hallPose = (view: HallView, screen: PlaceScreen): Pose => {
  const size = sizeOf(screen);
  if (view === null) return WHOLE[size];
  if (view === "panel") return BESIDE_PANEL[size];
  const { at, floor, tall } = HALL_STANDS[size][view];
  const { away, tilt, turn, fov, right, down } = CLOSE[size];
  const [x, z] = at;
  const facing = -Math.sign(x) * turn;
  const radians = (facing * Math.PI) / 180;
  const middle = HALL_LIFT + floor + footOf(view, size) + tall * 0.42;
  return {
    target: [x - Math.cos(radians) * right * tall, middle - down * tall, z + Math.sin(radians) * right * tall],
    distance: away * tall,
    tilt,
    turn: facing,
    fov,
  };
};

const signHeight = (z: number, phone: boolean): number => {
  if (phone) return z < -3 ? 0.95 : 0.5;
  return z > 1 ? 0.2 : 0.5;
};

export type SpotOnScreen = readonly [x: number, y: number];

const seenAt = (spot: Vector3, pose: Pose, screen: PlaceScreen): SpotOnScreen => {
  const { width, height } = wholeScreenOf(screen);
  const camera = new PerspectiveCamera(pose.fov, width / height, 0.1, 500);
  setCameraToPose(camera, pose);
  camera.updateMatrixWorld();
  const { x, y } = spot.project(camera);
  return [((x + 1) / 2) * width, ((1 - y) / 2) * height - (screen.headInset ?? 0)];
};

export const signAt = (thing: HallThing, pose: Pose, screen: PlaceScreen): SpotOnScreen => {
  const size = sizeOf(screen);
  const [x] = HALL_STANDS[size][thing].at;
  const inLineWith = thing === "seasons" ? "veil" : thing;
  const { at, floor } = HALL_STANDS[size][inLineWith];
  const z = at[1];
  const up = HALL_LIFT + floor + footOf(inLineWith, size) * signHeight(z, screen.phone);
  return seenAt(new Vector3(x, up, z + 0.75), pose, screen);
};

const CORNER_OF_FIGURE = { out: 0.2, up: 1 } as const;

export const cornerAt = (thing: HallThing, pose: Pose, screen: PlaceScreen): SpotOnScreen => {
  const size = sizeOf(screen);
  const { at, floor, tall } = HALL_STANDS[size][thing];
  const [x, z] = at;
  const { out, up } = CORNER_OF_FIGURE;
  return seenAt(new Vector3(x + tall * out, HALL_LIFT + floor + footOf(thing, size) + tall * up, z), pose, screen);
};
