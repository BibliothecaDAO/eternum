import { Box3, BufferGeometry, Float32BufferAttribute, Mesh, Raycaster, Vector3, type Object3D } from "three";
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
import { trianglesOf } from "../test-utils/triangles";
import RECORDED_DIGESTS from "./realm-view-digests.json";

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

describe("the realm view's castle and walls, cut from each realm's world model", () => {
  it.each(REALM_PATHS.map((path) => [path]))("stands %s's castle on its centre hex alone", (path) => {
    const castle = resolveRealmViewKit(realmCastleKitPath(path))!;
    const bounds = boundsOf(castle.scene);
    expect(bounds.isEmpty()).toBe(false);
    expect(Math.max(-bounds.min.x, bounds.max.x, -bounds.min.z, bounds.max.z)).toBeLessThan(HEX_SIZE);
    expect(trianglesOf(castle.scene)).toBeLessThan(trianglesOf(resolveProceduralRealmKit(path)!.scene));
  });

  it.each(REALM_PATHS.map((path) => [path]))(
    "rings %s's board edge with its walls at every rank, joining its gatehouse to both wall ends and flying its banners past the plots",
    (path) => {
      const ranks = RANK_RADII.map((radius) => ({
        radius,
        walls: resolveRealmViewKit(realmWallKitPath(path, radius))!.scene,
      }));
      for (const { radius, walls } of ranks) {
        expectWallsOnTheBoardEdge(walls, radius);
        expectGatehouseJoined(path, radius, walls);
      }
      const reaches = ranks.map(({ walls }) => boundsOf(walls).max.x);
      for (let rank = 1; rank < reaches.length; rank += 1) {
        expect(reaches[rank]! - reaches[rank - 1]!).toBeGreaterThan(1.4);
      }
      for (const { top } of flagAnchorsOf(ranks[2]!.walls)) {
        expect(Math.hypot(top[0]!, top[2]!)).toBeGreaterThan(southEdgeOfPlots(2));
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

  it("flies banners on some realm's walls and names the realm model each castle and wall ring was cut from", () => {
    expect(
      REALM_PATHS.some((path) => flagAnchorsOf(resolveRealmViewKit(realmWallKitPath(path, 3))!.scene).length > 0),
    ).toBe(true);
    expect(REALM_PATHS.map((path) => realmViewSource(realmCastleKitPath(path)))).toEqual(REALM_PATHS);
    expect(REALM_PATHS.map((path) => realmViewSource(realmWallKitPath(path, 3)))).toEqual(REALM_PATHS);
    expect(realmViewSource(REALM_PATHS[0]!)).toBeNull();
  });

  it("cuts every realm's castle and walls by the side each builder put its parts on, and leaves its world model whole", () => {
    expect(Object.fromEntries(REALM_PATHS.map((path) => [path, realmViewDigestOf(path)]))).toEqual(RECORDED_DIGESTS);
  });

  it("refuses a wall ring with no radius and a path that is not a realm", () => {
    expect(resolveRealmViewKit(realmWallKitPath(REALM_PATHS[0]!, 0))).toBeNull();
    expect(resolveRealmViewKit(realmCastleKitPath("procedural:camp:freed"))).toBeNull();
  });
});

function expectWallsOnTheBoardEdge(walls: Object3D, radius: number): void {
  const bounds = boundsOf(walls);
  expect(bounds.isEmpty()).toBe(false);
  const southEdge = southEdgeOfPlots(radius);
  expect(bounds.max.z).toBeGreaterThan(southEdge - 0.25);
  expect(bounds.max.z).toBeLessThan(southEdge + 0.6);
  expect(bounds.min.z).toBeLessThan(-(southEdge - 0.25));
}

function expectGatehouseJoined(path: string, radius: number, walls: Object3D): void {
  const joint = realmGateJoint(path, radius)!;
  expect(joint.ends).toHaveLength(2);
  for (const end of joint.ends) {
    expect(longestGapAlong(walls, gateToWall(joint.house, joint.opening, end))).toBeLessThan(GAP_TOLERANCE);
  }
}

function flagAnchorsOf(walls: Object3D): { top: number[] }[] {
  return walls.userData.flagAnchors as { top: number[] }[];
}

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
  const meshes = meshesAround(scene, path);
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

function meshesAround(scene: Object3D, path: readonly Point[]): Mesh[] {
  scene.updateMatrixWorld(true);
  const reach = ACROSS_REACH + MARCH_STEP;
  const area = new Box3(
    new Vector3(Math.min(...path.map(({ x }) => x)) - reach, -Infinity, Math.min(...path.map(({ z }) => z)) - reach),
    new Vector3(Math.max(...path.map(({ x }) => x)) + reach, Infinity, Math.max(...path.map(({ z }) => z)) + reach),
  );
  const meshes: Mesh[] = [];
  scene.traverse((object) => {
    if (!(object instanceof Mesh)) return;
    const near = trianglesWithin(object, area);
    if (near.length > 0) {
      meshes.push(
        new Mesh(new BufferGeometry().setAttribute("position", new Float32BufferAttribute(near, 3)), object.material),
      );
    }
  });
  return meshes;
}

function trianglesWithin(mesh: Mesh, area: Box3): number[] {
  const position = mesh.geometry.getAttribute("position");
  const index = mesh.geometry.getIndex();
  const count = index ? index.count : position.count;
  const corner = (at: number) =>
    new Vector3().fromBufferAttribute(position, index ? index.getX(at) : at).applyMatrix4(mesh.matrixWorld);
  const kept: number[] = [];
  for (let at = 0; at < count; at += 3) {
    const triangle = [corner(at), corner(at + 1), corner(at + 2)];
    if (area.intersectsBox(new Box3().setFromPoints(triangle))) {
      kept.push(...triangle.flatMap(({ x, y, z }) => [x, y, z]));
    }
  }
  return kept;
}

function digestOf(scene: Object3D): string {
  const meshes: string[] = [];
  scene.traverse((node) => {
    if (!(node instanceof Mesh)) return;
    const box = new Box3().setFromObject(node);
    const corners = [box.min.x, box.min.y, box.min.z, box.max.x, box.max.y, box.max.z].map(
      (value) => Math.round(value * 1000) / 1000,
    );
    meshes.push(`${node.name.split(":").at(-1)} v${node.geometry.attributes.position.count} [${corners.join(",")}]`);
  });
  return `${meshes.sort().join(" | ")} | flags ${(scene.userData.flagAnchors ?? []).length}`;
}

function realmViewDigestOf(path: string): { castle: string; walls: string; world: string } {
  return {
    castle: digestOf(resolveRealmViewKit(realmCastleKitPath(path))!.scene),
    walls: digestOf(resolveRealmViewKit(realmWallKitPath(path, 3))!.scene),
    world: digestOf(resolveProceduralRealmKit(path)!.scene),
  };
}
