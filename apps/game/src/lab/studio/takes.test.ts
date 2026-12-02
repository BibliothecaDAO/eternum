import { PerspectiveCamera, Vector3 } from "three";
import { expect, it } from "vitest";

import { HAZE_PAST_FOCUS } from "@/three/debug/lab-haze";
import { findNearestTerrainHex, terrainHexToWorld } from "@/three/terrain/terrain-coordinates";

import { cameraPosition, pathDuration, poseAt, type StudioPose } from "./camera-path";
import { STUDIO_PLACES, isOnLand } from "./fixture";
import { STUDIO_TRIGGERS } from "./stage";
import { STUDIO_FRAMES, STUDIO_TAKES, takePath, type StudioFrame } from "./takes";

const places = {
  realm: [1, 0, 1],
  hyperstructure: [9, 0, 2],
  king: [1, 0, 6],
  explorerFrom: [2, 0, 3],
  explorerTo: [26, 0, 3],
  faceOff: [36, 0, 24],
  spire: [24, 0, 12],
  attacker: [5, 0, 8],
  defender: [6, 0, 8],
  firstCastle: [0, 0, 14],
  lastCastle: [14, 0, 14],
  firstBuilding: [-8, 0, 16],
  lastBuilding: [16, 0, 16],
  columnFrom: [0, 0, 12],
  columnTo: [16, 0, 12],
  banner: [20, 0, 4],
} satisfies Record<string, [number, number, number]>;

it.each(Object.entries(STUDIO_TAKES))(
  "the %s take cues only moments the studio plays, from a whole first pose",
  (_, take) => {
    const path = take.path(places);
    for (const cue of path.cues ?? []) expect(STUDIO_TRIGGERS).toContain(cue.trigger);
    expect(path.keys[0]).toMatchObject({ t: 0, distance: expect.any(Number), tilt: expect.any(Number) });
  },
);

const TAKE_NAMES = Object.keys(STUDIO_TAKES) as (keyof typeof STUDIO_TAKES)[];
const SCREEN = [-1, -0.5, 0, 0.5, 1];

const standAt = ({ col, row }: { col: number; row: number }): [number, number, number] => {
  const { x, z } = terrainHexToWorld(col, row);
  return [x, 0, z];
};
const standing = {
  realm: standAt(STUDIO_PLACES.realm),
  hyperstructure: standAt(STUDIO_PLACES.hyperstructure),
  king: standAt(STUDIO_PLACES.king),
  explorerFrom: standAt(STUDIO_PLACES.explorerFrom),
  explorerTo: standAt(STUDIO_PLACES.explorerTo),
  faceOff: standAt(STUDIO_PLACES.faceOff),
  spire: standAt(STUDIO_PLACES.spire),
  attacker: standAt(STUDIO_PLACES.attacker),
  defender: standAt(STUDIO_PLACES.defender),
  firstCastle: standAt(STUDIO_PLACES.firstCastle),
  lastCastle: standAt(STUDIO_PLACES.lastCastle),
  firstBuilding: standAt(STUDIO_PLACES.firstBuilding),
  lastBuilding: standAt(STUDIO_PLACES.lastBuilding),
  columnFrom: standAt(STUDIO_PLACES.columnFrom),
  columnTo: standAt(STUDIO_PLACES.columnTo),
  banner: standAt(STUDIO_PLACES.banner),
};

function groundSeen(pose: StudioPose, aspect: number): { x: number; z: number; distance: number }[] {
  const eye = new Vector3(...cameraPosition(pose));
  const camera = new PerspectiveCamera(pose.fov, aspect, 0.1, 400);
  camera.position.copy(eye);
  camera.lookAt(...pose.target);
  camera.updateMatrixWorld();
  return SCREEN.flatMap((x) => SCREEN.map((y) => new Vector3(x, y, 0.5).unproject(camera).sub(eye).normalize()))
    .filter((ray) => ray.y < 0)
    .map((ray) => ({ ray, distance: -eye.y / ray.y }))
    .map(({ ray, distance }) => ({ x: eye.x + ray.x * distance, z: eye.z + ray.z * distance, distance }));
}

it.each(TAKE_NAMES.flatMap((name) => (Object.keys(STUDIO_FRAMES) as StudioFrame[]).map((frame) => ({ name, frame }))))(
  "the $name take in $frame never shows the land's edge before the haze has covered it",
  ({ name, frame }) => {
    const path = takePath(STUDIO_TAKES[name], standing, frame);
    const { width, height } = STUDIO_FRAMES[frame];
    const start: StudioPose = { target: [0, 0, 0], distance: 10, tilt: 50, turn: 0, fov: 38 };
    const seconds = pathDuration(path);
    const bare = Array.from({ length: 49 }, (_, index) => poseAt(path, (seconds * index) / 48, start)).flatMap((pose) =>
      groundSeen(pose, width / height).filter(
        (seen) =>
          seen.distance < pose.distance + HAZE_PAST_FOCUS.to && !isOnLand(findNearestTerrainHex(seen.x, seen.z)),
      ),
    );
    expect(bare).toEqual([]);
  },
);
