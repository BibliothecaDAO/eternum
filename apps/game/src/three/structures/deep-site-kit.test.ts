import { Box3, DoubleSide, Mesh, MeshBasicMaterial, Raycaster, Triangle, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { createDeepAltarKit, createDeepArchiveKit, createDeepCoreKit, createDeepMineKit } from "./deep-site-kit";
import { resolveWorldmapCameraPitchRadians } from "../scenes/worldmap-camera-view-profile";
import { isGroundLight } from "./procgen-ground-light";
import { trianglesOf } from "../test-utils/triangles";

const HEX_APOTHEM = Math.sqrt(3) / 2;
const MAX_SITE_TRIANGLES = 10_000;
const MAX_SITE_HEIGHT = 1.25;

const SITES = {
  altar: createDeepAltarKit,
  archive: createDeepArchiveKit,
  core: createDeepCoreKit,
  mine: createDeepMineKit,
};

const meshesOf = (build: () => { scene: { traverse: (visit: (node: unknown) => void) => void } }) => {
  const meshes: Mesh[] = [];
  build().scene.traverse((node) => {
    if (node instanceof Mesh) meshes.push(node);
  });
  return meshes;
};

const crystalCentres = (gem: Mesh) => {
  const position = gem.geometry.getAttribute("position");
  const index = gem.geometry.getIndex();
  const count = index?.count ?? position.count;
  const crystals: { first: Vector3; sum: Vector3; faces: number }[] = [];
  for (let face = 0; face < count; face += 3) {
    const centroid = new Vector3();
    for (let k = 0; k < 3; k += 1) {
      centroid.add(
        new Vector3().fromBufferAttribute(position, index ? index.getX(face + k) : face + k).divideScalar(3),
      );
    }
    const crystal = crystals.find(({ first }) => first.distanceTo(centroid) < 0.3);
    if (crystal) {
      crystal.sum.add(centroid);
      crystal.faces += 1;
    } else crystals.push({ first: centroid, sum: centroid.clone(), faces: 1 });
  }
  return crystals.map(({ sum, faces }) => sum.divideScalar(faces));
};

describe("the Deep sites", () => {
  it.each(Object.entries(SITES))(
    "stands the %s on its tile, inside the hex, within height and triangle budget",
    (_, build) => {
      const body = meshesOf(build).filter((mesh) => !isGroundLight(mesh));
      const bounds = new Box3();
      const triangle = new Triangle();
      let triangles = 0;
      for (const mesh of body) {
        bounds.expandByObject(mesh);
        const position = mesh.geometry.getAttribute("position");
        const index = mesh.geometry.getIndex();
        const count = index?.count ?? position.count;
        triangles += trianglesOf(mesh.geometry);
        expect(Array.from(position.array).every(Number.isFinite), mesh.name).toBe(true);
        for (let face = 0; face < count; face += 3) {
          const corner = (k: number) =>
            new Vector3().fromBufferAttribute(position, index ? index.getX(face + k) : face + k);
          triangle.set(corner(0), corner(1), corner(2));
          expect(triangle.getArea(), `${mesh.name} face ${face / 3}`).toBeGreaterThan(1e-12);
        }
      }
      const maxX = Math.max(-bounds.min.x, bounds.max.x);
      const maxZ = Math.max(-bounds.min.z, bounds.max.z);
      expect(bounds.min.y).toBeGreaterThanOrEqual(-0.005);
      expect(bounds.min.y).toBeLessThan(0.02);
      expect(bounds.max.y).toBeGreaterThan(0.85);
      expect(bounds.max.y).toBeLessThanOrEqual(MAX_SITE_HEIGHT);
      expect(maxX).toBeLessThanOrEqual(HEX_APOTHEM - 0.08);
      expect(maxX + Math.sqrt(3) * maxZ).toBeLessThanOrEqual(2 * HEX_APOTHEM);
      expect(triangles).toBeLessThanOrEqual(MAX_SITE_TRIANGLES);
    },
  );

  it.each(Object.entries(SITES))(
    "shows the %s's held gem to the map camera and lights the ground around it",
    (_, build) => {
      const meshes = meshesOf(build);
      const gems = meshes.filter((mesh) => mesh.name.includes("deep_gem"));
      expect(gems).toHaveLength(1);
      const solids = meshes
        .filter((mesh) => mesh.name.endsWith("-stone") || mesh.name.endsWith("-trim"))
        .map((mesh) => new Mesh(mesh.geometry, new MeshBasicMaterial({ side: DoubleSide })));
      expect(solids).toHaveLength(2);
      const crystals = crystalCentres(gems[0]!);
      expect(crystals.length).toBeGreaterThan(0);
      for (const crystal of crystals) {
        for (const distance of [10, 80]) {
          const pitch = resolveWorldmapCameraPitchRadians(distance);
          const toCamera = new Vector3(0, Math.sin(pitch), Math.cos(pitch));
          expect(new Raycaster(crystal, toCamera).intersectObjects(solids), `zoom ${distance}`).toEqual([]);
        }
      }
      expect(meshes.filter(isGroundLight)).toHaveLength(1);
    },
  );
});
