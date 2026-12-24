import { PerspectiveCamera, Vector3 } from "three";

import { type RaceLook, raceStand } from "@/three/race/aspect-race-world";
import { HYPERSTRUCTURE_HEIGHT } from "@/three/structures/hyperstructure-design";
import { latticeToWorld } from "@/three/utils/hex-lattice";

import { type Pose, setCameraToPose } from "./camera-pose";
import type { PlaceScreen } from "./place";

export interface TowersRoom {
  head: number;
  foot: number;
  betweenRows: number;
}

const BEFORE_THE_TOWER = 1.05;
const CROWN_BEHIND_THE_TOWER = 0.25;
const STEEPEST = 70;
const TRIES = 12;
const NEAR_ENOUGH = 0.5;
const radians = (degrees: number): number => (degrees * Math.PI) / 180;

const seenAt = ({ distance, fov }: Pose): number => 2 * distance * Math.tan(radians(fov / 2));

const raisedBy = (pose: Pose, share: number): Pose => {
  const pitch = radians(90 - pose.tilt);
  const rise = share * seenAt(pose);
  const [x, y, z] = pose.target;
  return { ...pose, target: [x, y + rise * Math.cos(pitch), z - rise * Math.sin(pitch)] };
};

const towerRows = (look: RaceLook, grounds: readonly number[], pose: Pose, { width, height }: PlaceScreen) => {
  const camera = new PerspectiveCamera(pose.fov, width / height, 0.1, 200);
  setCameraToPose(camera, pose);
  camera.updateMatrixWorld();
  const rowOnPage = (x: number, y: number, z: number) => ((1 - new Vector3(x, y, z).project(camera).y) / 2) * height;
  const towers = look.towers.map(({ col, row }, index) => {
    const { x, z } = latticeToWorld(col, row);
    const ground = grounds[index] ?? 0;
    return {
      row,
      head: rowOnPage(x, ground + HYPERSTRUCTURE_HEIGHT, z - CROWN_BEHIND_THE_TOWER),
      foot: rowOnPage(x, ground, z + BEFORE_THE_TOWER),
    };
  });
  const [farthest, nearest] = [look.towers[0]!.row, look.towers.at(-1)!.row];
  const farRow = towers.filter(({ row }) => row === farthest);
  const nearRow = towers.filter(({ row }) => row === nearest);
  return {
    head: Math.min(...farRow.map(({ head }) => head)),
    foot: Math.max(...nearRow.map(({ foot }) => foot)),
    between: Math.min(...nearRow.map(({ head }) => head)) - Math.max(...farRow.map(({ foot }) => foot)),
  };
};

export function towersInSight(
  look: RaceLook,
  grounds: readonly number[],
  screen: PlaceScreen,
  { head, foot, betweenRows }: TowersRoom,
): Pose {
  const rest = raceStand(look, screen.width / screen.height);
  const atRest = towerRows(look, grounds, rest, screen);
  if (atRest.head >= head && atRest.foot <= foot && atRest.between >= betweenRows) return rest;
  for (let pitch = look.pitchDegrees; ; pitch += 1) {
    const pose = fittedAt({ ...rest, tilt: 90 - pitch }, look, grounds, screen, { head, foot });
    if (pitch >= STEEPEST || towerRows(look, grounds, pose, screen).between >= betweenRows) return pose;
  }
}

function fittedAt(
  from: Pose,
  look: RaceLook,
  grounds: readonly number[],
  screen: PlaceScreen,
  { head, foot }: Pick<TowersRoom, "head" | "foot">,
): Pose {
  let pose = from;
  for (let tried = 0; tried < TRIES; tried += 1) {
    const rows = towerRows(look, grounds, pose, screen);
    if (Math.abs(rows.head - head) < NEAR_ENOUGH && Math.abs(rows.foot - foot) < NEAR_ENOUGH) break;
    pose = {
      ...pose,
      distance: Math.max(from.distance, (pose.distance * (rows.foot - rows.head)) / (foot - head)),
    };
    const nearer = towerRows(look, grounds, pose, screen);
    pose = raisedBy(pose, (nearer.head + nearer.foot - head - foot) / 2 / -screen.height);
  }
  return pose;
}
