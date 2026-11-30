import { Box3, type BufferGeometry, Mesh, type Object3D, Triangle, Vector2, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { CLOTH_SWAY } from "./building-motion-material";
import { createRealmBuildingKit, REALM_BUILDING_FAMILIES, REALM_BUILDING_TIERS } from "./realm-building-kit";
import { REALM_SUPPORT_PATHS, resolveProceduralRealmSupportKit } from "./realm-support-kit";

const HUB_RADIUS = 0.06;
const POLE_REACH = 0.04;
const POLE_FOOT = 0.03;

interface Face {
  readonly corners: readonly [Vector3, Vector3, Vector3];
  readonly motion: readonly [number, number, number, number];
}

const KITS: readonly (readonly [string, () => Object3D])[] = [
  ...REALM_BUILDING_FAMILIES.flatMap((family) =>
    REALM_BUILDING_TIERS.map(
      (tier) => [`${family} ${tier}`, () => createRealmBuildingKit(family, tier).scene] as const,
    ),
  ),
  ...Object.values(REALM_SUPPORT_PATHS).map(
    (path) => [path, () => resolveProceduralRealmSupportKit(path)!.scene] as const,
  ),
];

describe("realm buildings keep their moving parts clear of everything else", () => {
  it.each(KITS)("turns the %s's sails through a full turn without touching another part", (_, build) => {
    const faces = facesOf(build());
    const still = faces.filter((face) => !isRotor(face));
    for (const rotor of rotorsOf(faces)) {
      const hits = still.filter((face) => crossesSweep(face, rotor));
      expect(hits.map(describeFace), `sails at ${rotor.pivot.x.toFixed(2)}, ${rotor.pivot.y.toFixed(2)}`).toEqual([]);
    }
  });

  it.each(KITS)("stands the %s's pennants, pole and flying cloth, clear of every other part", (_, build) => {
    const faces = facesOf(build());
    for (const cloth of clothsOf(faces)) {
      const pole = poleOf(faces, cloth.anchor);
      const hits = faces.filter((face) => {
        if (isCloth(face) || isOwnPole(face, cloth.anchor)) return false;
        const triangle = new Triangle(...face.corners);
        return cloth.reach.intersectsTriangle(triangle) || pole.intersectsTriangle(triangle);
      });
      expect(hits.map(describeFace), `pennant at ${cloth.anchor.x.toFixed(2)}, ${cloth.anchor.y.toFixed(2)}`).toEqual(
        [],
      );
    }
  });
});

function facesOf(root: Object3D): Face[] {
  root.updateMatrixWorld(true);
  const faces: Face[] = [];
  root.traverse((node) => {
    if (!(node instanceof Mesh)) return;
    const geometry = node.geometry as BufferGeometry;
    const position = geometry.getAttribute("position");
    const motion = geometry.getAttribute("aMotion");
    const index = geometry.getIndex();
    const count = index?.count ?? position.count;
    const vertex = (k: number) => (index ? index.getX(k) : k);
    for (let face = 0; face < count; face += 3) {
      const corners = [0, 1, 2].map((k) =>
        new Vector3().fromBufferAttribute(position, vertex(face + k)).applyMatrix4(node.matrixWorld),
      ) as [Vector3, Vector3, Vector3];
      const first = vertex(face);
      const tag = motion
        ? ([motion.getX(first), motion.getY(first), motion.getZ(first), motion.getW(first)] as const)
        : ([0, 0, 0, 0] as const);
      faces.push({ corners, motion: tag });
    }
  });
  return faces;
}

const isRotor = (face: Face) => face.motion[3] > 0.5 && face.motion[3] < 1.5;
const isCloth = (face: Face) => face.motion[3] > 2.5 && face.motion[3] < 3.5;

function rotorsOf(faces: readonly Face[]) {
  const rotors = new Map<string, { pivot: Vector2; radius: number; front: number; back: number }>();
  for (const face of faces.filter(isRotor)) {
    const pivot = new Vector2(face.motion[0], face.motion[1]);
    const key = `${pivot.x.toFixed(3)},${pivot.y.toFixed(3)}`;
    const rotor = rotors.get(key) ?? { pivot, radius: 0, front: -Infinity, back: Infinity };
    for (const corner of face.corners) {
      rotor.radius = Math.max(rotor.radius, pivot.distanceTo(new Vector2(corner.x, corner.y)));
      rotor.front = Math.max(rotor.front, corner.z);
      rotor.back = Math.min(rotor.back, corner.z);
    }
    rotors.set(key, rotor);
  }
  return [...rotors.values()];
}

function crossesSweep(face: Face, rotor: { pivot: Vector2; radius: number; front: number; back: number }): boolean {
  const inSlab = clipToSlab([...face.corners], rotor.back, rotor.front).map(
    (corner) => new Vector2(corner.x, corner.y),
  );
  if (inSlab.length === 0) return false;
  const farthest = Math.max(...inSlab.map((corner) => corner.distanceTo(rotor.pivot)));
  return distanceToPolygon(rotor.pivot, inSlab) < rotor.radius && farthest > HUB_RADIUS;
}

function clipToSlab(polygon: Vector3[], back: number, front: number): Vector3[] {
  const clip = (points: Vector3[], keeps: (z: number) => boolean, plane: number) =>
    points.flatMap((point, at) => {
      const next = points[(at + 1) % points.length]!;
      const out: Vector3[] = keeps(point.z) ? [point] : [];
      if (keeps(point.z) !== keeps(next.z)) out.push(point.clone().lerp(next, (plane - point.z) / (next.z - point.z)));
      return out;
    });
  return clip(
    clip(polygon, (z) => z >= back, back),
    (z) => z <= front,
    front,
  );
}

function distanceToPolygon(point: Vector2, polygon: readonly Vector2[]): number {
  if (polygon.length >= 3 && isInside(point, polygon)) return 0;
  return Math.min(
    ...polygon.map((start, at) => {
      const end = polygon[(at + 1) % polygon.length]!;
      const along = end.clone().sub(start);
      const t =
        along.lengthSq() === 0 ? 0 : Math.min(1, Math.max(0, point.clone().sub(start).dot(along) / along.lengthSq()));
      return point.distanceTo(start.clone().addScaledVector(along, t));
    }),
  );
}

function isInside(point: Vector2, polygon: readonly Vector2[]): boolean {
  let inside = false;
  for (let at = 0, previous = polygon.length - 1; at < polygon.length; previous = at++) {
    const a = polygon[at]!;
    const b = polygon[previous]!;
    if (a.y > point.y !== b.y > point.y && point.x < ((b.x - a.x) * (point.y - a.y)) / (b.y - a.y) + a.x)
      inside = !inside;
  }
  return inside;
}

function clothsOf(faces: readonly Face[]) {
  const cloths = new Map<string, { anchor: Vector2; reach: Box3 }>();
  for (const face of faces.filter(isCloth)) {
    const anchor = new Vector2(face.motion[0], face.motion[1]);
    const key = `${anchor.x.toFixed(3)},${anchor.y.toFixed(3)}`;
    const cloth = cloths.get(key) ?? { anchor, reach: new Box3() };
    for (const corner of face.corners) {
      const sway = anchor.distanceTo(new Vector2(corner.x, corner.z)) * face.motion[2];
      cloth.reach.expandByPoint(
        corner.clone().add(new Vector3(CLOTH_SWAY.x, CLOTH_SWAY.y, CLOTH_SWAY.z).multiplyScalar(sway)),
      );
      cloth.reach.expandByPoint(
        corner.clone().sub(new Vector3(CLOTH_SWAY.x, CLOTH_SWAY.y, CLOTH_SWAY.z).multiplyScalar(sway)),
      );
    }
    cloths.set(key, cloth);
  }
  return [...cloths.values()].filter((cloth) => flysFromItsPole(faces, cloth.anchor));
}

function flysFromItsPole(faces: readonly Face[], anchor: Vector2): boolean {
  return faces.some(
    (face) =>
      isCloth(face) &&
      face.motion[0] === anchor.x &&
      face.motion[1] === anchor.y &&
      face.corners.some((corner) => anchor.distanceTo(new Vector2(corner.x, corner.z)) <= POLE_REACH),
  );
}

function poleOf(faces: readonly Face[], anchor: Vector2): Box3 {
  const pole = new Box3();
  for (const face of faces)
    if (!isCloth(face) && isOwnPole(face, anchor))
      pole.expandByPoint(face.corners[0]).expandByPoint(face.corners[1]).expandByPoint(face.corners[2]);
  pole.min.y += POLE_FOOT;
  return pole;
}

function isOwnPole(face: Face, anchor: Vector2): boolean {
  return face.corners.every((corner) => anchor.distanceTo(new Vector2(corner.x, corner.z)) <= POLE_REACH);
}

function describeFace(face: Face): string {
  const centre = face.corners.reduce((sum, corner) => sum.add(corner), new Vector3()).divideScalar(3);
  return `face at ${centre.x.toFixed(2)}, ${centre.y.toFixed(2)}, ${centre.z.toFixed(2)}`;
}
