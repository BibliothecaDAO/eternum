import { RealmLevels } from "@bibliothecadao/types";
import { Box3, Mesh, type Object3D } from "three";
import { describe, expect, it } from "vitest";
import { nonEmpty } from "@/testing/non-empty";
import { baseRealmKitPath } from "./base-realm-kit";
import { requireFlagAnchors } from "./flag-anchors";
import { resolveProceduralModel } from "./procedural-model-resolver";
import { REALM_KIT_LEVELS } from "./realm-kit-primitives";
import { starknetMarkGeometry } from "./starknet-mark";
import { STARKNET_REALM_KIT_PATHS, parseStarknetRealmKitPath } from "./starknet-realm-kit";

const REALM_TILE_WIDTH = 1.5;
const LADDER_TOLERANCE = 0.15;

const TRIANGLE_BUDGET = {
  [RealmLevels.Settlement]: 8000,
  [RealmLevels.City]: 12000,
  [RealmLevels.Kingdom]: 16000,
  [RealmLevels.Empire]: 20000,
} as const satisfies Record<RealmLevels, number>;

function trianglesOf(scene: Object3D): number {
  let triangles = 0;
  scene.traverse((node) => {
    if (node instanceof Mesh)
      triangles += (node.geometry.index?.count ?? node.geometry.getAttribute("position").count) / 3;
  });
  return triangles;
}

describe("Starknet Proof Dome realm kits", () => {
  it("builds each rank grounded, filling the realm's tile, within its triangle budget, as tall as today's Realm of that rank", () => {
    for (const level of nonEmpty(REALM_KIT_LEVELS)) {
      const path = STARKNET_REALM_KIT_PATHS[level]!;
      expect(parseStarknetRealmKitPath(path)).toBe(level);
      const scene = resolveProceduralModel(path)!.scene;
      const bounds = new Box3().setFromObject(scene);
      const today = new Box3().setFromObject(resolveProceduralModel(baseRealmKitPath(level))!.scene).max.y;
      expect(bounds.min.y).toBeGreaterThanOrEqual(-0.002);
      expect(bounds.min.y).toBeLessThanOrEqual(0.02);
      expect(Math.abs(bounds.max.y / today - 1)).toBeLessThan(LADDER_TOLERANCE);
      expect(bounds.max.x - bounds.min.x).toBeGreaterThanOrEqual(REALM_TILE_WIDTH);
      expect(trianglesOf(scene)).toBeLessThanOrEqual(TRIANGLE_BUDGET[level]);
    }
  });

  it("draws the Starknet mark inside its round field at any size, standing proud of it", () => {
    for (const radius of [0.08, 0.16]) {
      const { field, mark } = starknetMarkGeometry(radius);
      field.computeBoundingBox();
      mark.computeBoundingBox();
      const position = mark.getAttribute("position");
      const reach = Math.max(
        ...Array.from({ length: position.count }, (_, vertex) =>
          Math.hypot(position.getX(vertex), position.getY(vertex)),
        ),
      );
      expect(reach).toBeLessThan(radius);
      expect(reach).toBeGreaterThan(radius * 0.8);
      expect(mark.boundingBox!.min.z).toBeGreaterThanOrEqual(field.boundingBox!.max.z - 1e-6);
    }
  });

  it("flies two order banners on the gate casemate, one each side of its blast gate", () => {
    for (const path of nonEmpty(STARKNET_REALM_KIT_PATHS)) {
      const anchors = requireFlagAnchors(resolveProceduralModel(path)!.scene.userData.flagAnchors, path);
      expect(anchors.map((anchor) => Math.sign(anchor.top[0]))).toEqual([-1, 1]);
    }
  });

  it("refuses an unknown rank or a longer path", () => {
    expect(parseStarknetRealmKitPath("procedural:starknet-realm:4")).toBeNull();
    expect(parseStarknetRealmKitPath("procedural:starknet-realm:0:extra")).toBeNull();
    expect(resolveProceduralModel("procedural:starknet-realm:9")).toBeNull();
  });
});
