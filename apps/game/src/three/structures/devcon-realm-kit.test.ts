import { RealmLevels } from "@bibliothecadao/types";
import { Box3, Mesh, type Object3D, Raycaster, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { DEVCON_REALM_VARIANTS, devconRealmKitPath, parseDevconRealmKitPath } from "./devcon-realm-kit";
import { REALM_KIT_LEVELS } from "./realm-kit-primitives";
import { resolveProceduralRealmKit } from "./realm-kit";
import { REALM_KIT_HEIGHT_BAND } from "../test-utils/realm-kit-heights";

const TRIANGLE_BUDGET = {
  [RealmLevels.Settlement]: 8000,
  [RealmLevels.City]: 12000,
  [RealmLevels.Kingdom]: 16000,
  [RealmLevels.Empire]: 20000,
} as const satisfies Record<RealmLevels, number>;

const COURTYARD = [new Vector3(0.58, 1, 0), new Vector3(-0.58, 1, 0), new Vector3(0, 1, -0.53)];

function trianglesOf(scene: Object3D): number {
  let triangles = 0;
  scene.traverse((node) => {
    if (node instanceof Mesh)
      triangles += (node.geometry.index?.count ?? node.geometry.getAttribute("position").count) / 3;
  });
  return triangles;
}

function lowestHitBelow(scene: Object3D, from: Vector3): number | null {
  scene.updateMatrixWorld(true);
  const hits = new Raycaster(from, new Vector3(0, -1, 0)).intersectObject(scene, true);
  return hits.length === 0 ? null : Math.min(...hits.map((hit) => hit.point.y));
}

describe("Devcon realm kits", () => {
  it.each(DEVCON_REALM_VARIANTS.map((variant) => [variant]))(
    "builds the %s kit grounded and floorless, inside the Season 1 realm height band of each rank, within its triangle budget",
    (variant) => {
      const heights = REALM_KIT_LEVELS.map((level) => {
        const path = devconRealmKitPath(variant, level);
        expect(parseDevconRealmKitPath(path)).toEqual({ variant, level });
        const scene = resolveProceduralRealmKit(path)!.scene;
        const bounds = new Box3().setFromObject(scene);
        expect(bounds.min.y).toBeGreaterThanOrEqual(-0.002);
        expect(bounds.min.y).toBeLessThanOrEqual(0.02);
        for (const point of COURTYARD) expect(lowestHitBelow(scene, point) ?? 1).toBeGreaterThan(0.05);
        expect(trianglesOf(scene)).toBeLessThanOrEqual(TRIANGLE_BUDGET[level]);
        expect(bounds.max.y).toBeGreaterThanOrEqual(REALM_KIT_HEIGHT_BAND[level].min);
        expect(bounds.max.y).toBeLessThanOrEqual(REALM_KIT_HEIGHT_BAND[level].max);
        return bounds.max.y;
      });
      for (let rank = 1; rank < heights.length; rank += 1)
        expect(heights[rank]! - heights[rank - 1]!).toBeGreaterThan(0.2);
    },
  );

  it("draws Golden Devcon in the gilt finish so its gold reads gold, and Devcon in the shared masonry", () => {
    const materialOf = (variant: (typeof DEVCON_REALM_VARIANTS)[number]) => {
      const scene = resolveProceduralRealmKit(devconRealmKitPath(variant, RealmLevels.Empire))!.scene;
      const masonry = scene.children.find((child) => child.name.endsWith(":masonry")) as Mesh;
      return (masonry.material as { name: string }).name;
    };
    expect(materialOf("golden")).toBe("Procgen gilt");
    expect(materialOf("devcon")).toBe("Procgen masonry");
  });

  it("refuses an unknown variant or rank", () => {
    expect(parseDevconRealmKitPath("procedural:devcon-realm:silver:0")).toBeNull();
    expect(parseDevconRealmKitPath("procedural:devcon-realm:devcon:4")).toBeNull();
    expect(parseDevconRealmKitPath("procedural:devcon-realm:devcon:0:extra")).toBeNull();
  });
});
