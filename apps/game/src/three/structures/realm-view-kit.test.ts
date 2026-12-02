import { Box3, Mesh, Raycaster, Vector3, type Object3D } from "three";
import { describe, expect, it } from "vitest";
import { REALM_PATHS } from "./realm-design";
import { resolveProceduralRealmKit } from "./realm-kit";
import { BUILDINGS_CENTER } from "@bibliothecadao/types";
import { HEX_SIZE } from "../constants/scene-constants";
import { localHexPosition } from "../scenes/hexception-layout";
import { getLocalHexDisk } from "../scenes/hexception-terrain";
import {
  realmCastleKitPath,
  realmGateJoint,
  realmGateOffset,
  realmViewSource,
  realmWallKitPath,
  resolveRealmViewKit,
} from "./realm-view-kit";

const centre = { col: BUILDINGS_CENTER[0], row: BUILDINGS_CENTER[1] };

function southEdgeOfPlots(radius: number): number {
  const origin = localHexPosition(centre);
  return Math.max(...getLocalHexDisk(centre, radius).map((cell) => localHexPosition(cell).z - origin.z)) + HEX_SIZE;
}
const RANK_RADII = [1, 2, 3, 4];

function boundsOf(scene: Object3D): Box3 {
  const bounds = new Box3();
  scene.traverse((node) => {
    if (node instanceof Mesh) bounds.expandByObject(node);
  });
  return bounds;
}

function trianglesOf(scene: Object3D): number {
  let triangles = 0;
  scene.traverse((node) => {
    if (!(node instanceof Mesh)) return;
    const index = node.geometry.getIndex();
    triangles += (index ? index.count : node.geometry.getAttribute("position").count) / 3;
  });
  return triangles;
}

describe("the realm view's castle and walls, cut from each realm's world model", () => {
  it.each(REALM_PATHS.map((path) => [path]))("stands %s's castle on its centre hex alone", (path) => {
    const castle = resolveRealmViewKit(realmCastleKitPath(path))!;
    const bounds = boundsOf(castle.scene);
    expect(bounds.isEmpty()).toBe(false);
    expect(Math.max(-bounds.min.x, bounds.max.x, -bounds.min.z, bounds.max.z)).toBeLessThan(HEX_SIZE);
    expect(trianglesOf(castle.scene)).toBeLessThan(trianglesOf(resolveProceduralRealmKit(path)!.scene));
  });

  it.each(REALM_PATHS.map((path) => [path]))(
    "rings %s's board edge with its walls, moving them out with each rank and opening the gate to the camera",
    (path) => {
      const reaches = RANK_RADII.map((radius) => {
        const walls = resolveRealmViewKit(realmWallKitPath(path, radius))!;
        const bounds = boundsOf(walls.scene);
        expect(bounds.isEmpty()).toBe(false);
        const southEdge = southEdgeOfPlots(radius);
        expect(bounds.max.z).toBeGreaterThan(southEdge - 0.25);
        expect(bounds.max.z).toBeLessThan(southEdge + 0.6);
        expect(bounds.min.z).toBeLessThan(-(southEdge - 0.25));
        return bounds.max.x;
      });
      for (let rank = 1; rank < reaches.length; rank += 1) {
        expect(reaches[rank]! - reaches[rank - 1]!).toBeGreaterThan(1.4);
      }
    },
  );

  it.each(RANK_RADII.map((radius) => [radius]))(
    "opens the gate of a radius %s board in the middle of its south side",
    (radius) => {
      const gate = realmGateOffset(radius);
      expect(gate.x).toBeCloseTo(0, 5);
      expect(gate.z).toBeGreaterThan(southEdgeOfPlots(radius) - 1.6);
    },
  );

  it.each(REALM_PATHS.map((path) => [path]))(
    "joins %s's gatehouse to both wall ends with no gap at every rank",
    (path) => {
      for (const radius of RANK_RADII) {
        const walls = resolveRealmViewKit(realmWallKitPath(path, radius))!.scene;
        const joint = realmGateJoint(path, radius)!;
        expect(joint.ends).toHaveLength(2);
        for (const end of joint.ends) {
          expect(longestGapAlong(walls, gateToWall(joint.house, joint.opening, end))).toBeLessThan(GAP_TOLERANCE);
        }
      }
    },
  );

  it("flies each realm's banners on its walls, near the board's edge, and names the realm model both were cut from", () => {
    const flown = REALM_PATHS.filter((path) => {
      const walls = resolveRealmViewKit(realmWallKitPath(path, 3))!;
      const anchors = walls.scene.userData.flagAnchors as { top: number[] }[];
      for (const { top } of anchors) expect(Math.hypot(top[0]!, top[2]!)).toBeGreaterThan(southEdgeOfPlots(2));
      expect(realmViewSource(realmCastleKitPath(path))).toBe(path);
      expect(realmViewSource(realmWallKitPath(path, 3))).toBe(path);
      return anchors.length > 0;
    });
    expect(flown.length).toBeGreaterThan(0);
    expect(realmViewSource(REALM_PATHS[0]!)).toBeNull();
  });

  it("refuses a wall ring with no radius and a path that is not a realm", () => {
    expect(resolveRealmViewKit(realmWallKitPath(REALM_PATHS[0]!, 0))).toBeNull();
    expect(resolveRealmViewKit(realmCastleKitPath("procedural:camp:freed"))).toBeNull();
  });
});

const GAP_TOLERANCE = 0.05;
const MARCH_STEP = 0.01;
const ACROSS_REACH = 0.025;

interface Point {
  x: number;
  z: number;
}

function gateToWall(house: Point, opening: Point, end: Point): Point[] {
  const along = { x: end.x - opening.x, z: end.z - opening.z };
  const length = Math.hypot(along.x, along.z);
  const start = { x: house.x + (end.x - house.x) * 0.6, z: house.z + (end.z - house.z) * 0.6 };
  const beyond = { x: end.x + (along.x / length) * 0.5, z: end.z + (along.z / length) * 0.5 };
  return [...line(start, end), ...line(end, beyond)];
}

function line(from: Point, to: Point): Point[] {
  const steps = Math.ceil(Math.hypot(to.x - from.x, to.z - from.z) / MARCH_STEP);
  return Array.from({ length: steps + 1 }, (_, index) => ({
    x: from.x + ((to.x - from.x) * index) / steps,
    z: from.z + ((to.z - from.z) * index) / steps,
  }));
}

function longestGapAlong(scene: Object3D, path: readonly Point[]): number {
  scene.updateMatrixWorld(true);
  const meshes: Object3D[] = [];
  scene.traverse((object) => {
    if (object instanceof Mesh) meshes.push(object);
  });
  const ray = new Raycaster();
  let gap = 0;
  let longest = 0;
  const standsAt = (x: number, z: number) => {
    ray.set(new Vector3(x, 5, z), new Vector3(0, -1, 0));
    return ray.intersectObjects(meshes, false).some((hit) => hit.point.y > 0.06);
  };
  path.forEach((point, index) => {
    const before = path[Math.max(0, index - 1)]!;
    const after = path[Math.min(path.length - 1, index + 1)]!;
    const length = Math.hypot(after.x - before.x, after.z - before.z) || 1;
    const across = { x: -(after.z - before.z) / length, z: (after.x - before.x) / length };
    const standing = [-ACROSS_REACH, 0, ACROSS_REACH].some((reach) =>
      standsAt(point.x + across.x * reach, point.z + across.z * reach),
    );
    gap = standing ? 0 : gap + MARCH_STEP;
    longest = Math.max(longest, gap);
  });
  return longest;
}
