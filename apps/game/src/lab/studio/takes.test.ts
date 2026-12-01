import { PerspectiveCamera, Vector3 } from "three";
import { expect, it } from "vitest";

import { HAZE_PAST_FOCUS } from "@/three/debug/lab-haze";
import { findNearestTerrainHex, terrainHexToWorld } from "@/three/terrain/terrain-coordinates";

import { cameraPosition, pathDuration, poseAt, type StudioPose } from "./camera-path";
import { STUDIO_PLACES, isOnOpenLand } from "./fixture";
import { STUDIO_TRIGGERS } from "./stage";
import { STUDIO_FRAMES, STUDIO_TAKES, takePath, type StudioFrame } from "./takes";

const places = {
  realm: [1, 0, 1],
  hyperstructure: [9, 0, 2],
  attacker: [5, 0, 8],
  defender: [6, 0, 8],
  exploreStart: [0, 0, 7],
} satisfies Record<string, [number, number, number]>;

it.each(Object.entries(STUDIO_TAKES))(
  "the %s take cues only moments the studio plays, from a whole first pose",
  (_, take) => {
    const path = take.path(places);
    for (const cue of path.cues ?? []) expect(STUDIO_TRIGGERS).toContain(cue.trigger);
    expect(path.keys[0]).toMatchObject({ t: 0, distance: expect.any(Number), tilt: expect.any(Number) });
  },
);

it("explores as many hexes as the explorer's route holds", () => {
  const explores = STUDIO_TAKES.explore.path(places).cues.filter((cue) => cue.trigger === "explore");
  expect(explores).toHaveLength(STUDIO_PLACES.exploreRoute.length);
});

it("walks the explorer one hex at a time, each into the row south of the last", () => {
  let from = STUDIO_PLACES.exploreStart;
  for (const hex of STUDIO_PLACES.exploreRoute) {
    expect(hex.row).toBe(from.row + 1);
    expect(Math.abs(hex.col - from.col)).toBeLessThanOrEqual(1);
    from = hex;
  }
});

const FINISHED_TAKES = ["realm-tiers"] as const;
const SCREEN = [-1, -0.5, 0, 0.5, 1];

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

it.each(
  FINISHED_TAKES.flatMap((name) => (Object.keys(STUDIO_FRAMES) as StudioFrame[]).map((frame) => ({ name, frame }))),
)("the $name take in $frame never shows the land's edge before the haze has covered it", ({ name, frame }) => {
  const { x, z } = terrainHexToWorld(STUDIO_PLACES.realm.col, STUDIO_PLACES.realm.row);
  const path = takePath(STUDIO_TAKES[name], { ...places, realm: [x, 0, z] }, frame);
  const { width, height } = STUDIO_FRAMES[frame];
  const start = { target: [x, 0, z], distance: 10, tilt: 50, turn: 0, fov: 38 } as StudioPose;
  const seconds = pathDuration(path);
  const bare = Array.from({ length: 49 }, (_, index) => poseAt(path, (seconds * index) / 48, start)).flatMap((pose) =>
    groundSeen(pose, width / height).filter(
      (seen) =>
        seen.distance < pose.distance + HAZE_PAST_FOCUS.to && !isOnOpenLand(findNearestTerrainHex(seen.x, seen.z)),
    ),
  );
  expect(bare).toEqual([]);
});
