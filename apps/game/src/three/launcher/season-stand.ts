import type { AspectId } from "@bibliothecadao/types";
import { PerspectiveCamera, Vector3 } from "three";

import { type Pose, setCameraToPose } from "./camera-pose";
import type { PlaceScreen } from "./place";

export interface TowersRoom {
  head: number;
  foot: number;
  left: number;
  right: number;
}

type Point = readonly [x: number, y: number, z: number];

export interface TowerSpan {
  aspectId: AspectId;
  head: Point;
  left: Point;
  right: Point;
  foot: Point;
}

const TRIES = 16;
const AIR_BELOW = { desktop: 0.5, phone: 1 } as const;
const NEAR_ENOUGH = 0.4;
const radians = (degrees: number): number => (degrees * Math.PI) / 180;

const boundsOf = (spans: readonly TowerSpan[], pose: Pose, { width, height }: PlaceScreen) => {
  const camera = new PerspectiveCamera(pose.fov, width / height, 0.1, 600);
  setCameraToPose(camera, pose);
  camera.updateMatrixWorld();
  const seen = spans
    .flatMap(({ head, left, right, foot }) => [head, left, right, foot])
    .map((point) => new Vector3(...point).project(camera))
    .map(({ x, y }) => ({ x: ((x + 1) / 2) * width, y: ((1 - y) / 2) * height }));
  const across = seen.map(({ x }) => x);
  const down = seen.map(({ y }) => y);
  return {
    left: Math.min(...across),
    right: Math.max(...across),
    head: Math.min(...down),
    foot: Math.max(...down),
  };
};

const movedBy = (pose: Pose, right: number, up: number): Pose => {
  const pitch = radians(90 - pose.tilt);
  const [x, y, z] = pose.target;
  return { ...pose, target: [x + right, y + up * Math.cos(pitch), z - up * Math.sin(pitch)] };
};

export function towersInSight(spans: readonly TowerSpan[], from: Pose, screen: PlaceScreen, room: TowersRoom): Pose {
  let pose = from;
  for (let tried = 0; tried < TRIES; tried += 1) {
    const seen = boundsOf(spans, pose, screen);
    const closer = Math.max(
      (seen.right - seen.left) / (room.right - room.left),
      (seen.foot - seen.head) / (room.foot - room.head),
    );
    pose = { ...pose, distance: pose.distance * closer };
    const next = boundsOf(spans, pose, screen);
    const unit = (2 * pose.distance * Math.tan(radians(pose.fov / 2))) / screen.height;
    const across = (next.left + next.right - room.left - room.right) / 2;
    const spare = room.foot - room.head - (next.foot - next.head);
    const down = next.foot - room.foot + spare * AIR_BELOW[screen.phone ? "phone" : "desktop"];
    pose = movedBy(pose, across * unit, -down * unit);
    if (Math.abs(closer - 1) < 0.002 && Math.abs(across) < NEAR_ENOUGH && Math.abs(down) < NEAR_ENOUGH) break;
  }
  return pose;
}
