import { RealmLevels } from "@bibliothecadao/types";
import { Box3, Mesh, type Object3D } from "three";
import { describe, expect, it } from "vitest";
import { requireFlagAnchors } from "./flag-anchors";
import { resolveProceduralModel } from "./procedural-model-resolver";
import { REALM_KIT_LEVELS } from "./realm-kit-primitives";
import { starknetMarkGeometry } from "./starknet-mark";
import { STARKNET_REALM_KIT_PATHS, parseStarknetRealmKitPath } from "./starknet-realm-kit";

const KNIGHT_HEIGHT = 1;
const REALM_TILE_WIDTH = 1.5;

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
  it("builds each rank grounded, filling the realm's tile and taller than a knight, within its triangle budget, each rank taller than the last", () => {
    const heights = REALM_KIT_LEVELS.map((level) => {
      const path = STARKNET_REALM_KIT_PATHS[level]!;
      expect(parseStarknetRealmKitPath(path)).toBe(level);
      const scene = resolveProceduralModel(path)!.scene;
      const bounds = new Box3().setFromObject(scene);
      expect(bounds.min.y).toBeGreaterThanOrEqual(-0.002);
      expect(bounds.min.y).toBeLessThanOrEqual(0.02);
      expect(bounds.max.y).toBeGreaterThan(KNIGHT_HEIGHT);
      expect(bounds.max.x - bounds.min.x).toBeGreaterThanOrEqual(REALM_TILE_WIDTH);
      expect(trianglesOf(scene)).toBeLessThanOrEqual(TRIANGLE_BUDGET[level]);
      return bounds.max.y;
    });
    for (let rank = 1; rank < heights.length; rank += 1)
      expect(heights[rank]! - heights[rank - 1]!).toBeGreaterThan(0.03);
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
    for (const path of STARKNET_REALM_KIT_PATHS) {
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
