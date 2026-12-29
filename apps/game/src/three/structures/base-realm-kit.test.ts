import { nonEmpty } from "@/testing/non-empty";
import { createHash } from "node:crypto";
import { Mesh, Vector3 } from "three";
import references from "../../../asset-sources/facets/realm-model-references.json";
import { RealmLevels } from "@bibliothecadao/types";
import { expect, it } from "vitest";
import { isRealmModelPath } from "@/three/constants/scene-constants";
import { castleModelPath } from "@/three/launcher/castle-model";
import { kingdomLand } from "@/three/launcher/kingdom";
import { BASE_REALM_ASSETS, createBaseRealmKit, baseRealmKitBlueprintAt, baseRealmKitPath } from "./base-realm-kit";
import { REALM_ASSETS } from "./realm-design";
import { realmKitBlueprint } from "./realm-kit";
import type { RealmKitBlueprint } from "./realm-kit-primitives";
import { REALM_BANNER_TILE } from "./settlement-appearance";

it.each(REALM_ASSETS.filter(({ devcon }) => devcon === undefined).map(({ label, path }) => [label, path]))(
  "flies one flag in front of %s, clear of its walls and off the ground",
  (_, path) => {
    const { wall, whole } = realmKitBlueprint(path)!;
    expect(whole.anchors).toHaveLength(1);
    const { top, width } = whole.anchors[0]!;
    const [x, y, z] = top;
    expect(y).toBeGreaterThan((width * REALM_BANNER_TILE.height) / REALM_BANNER_TILE.width);
    const behindTheCloth = wall.masonry.flatMap(({ geometry }) => {
      const corners = geometry.getAttribute("position");
      return Array.from({ length: corners.count }, (_, index) => index)
        .filter((index) => Math.abs(corners.getX(index) - x) <= width / 2)
        .map((index) => corners.getZ(index));
    });
    expect(Math.max(...behindTheCloth)).toBeLessThan(z);
  },
);

const worn = ({ whole }: RealmKitBlueprint) => ({
  banners: whole.anchors.map(({ top: [x], width }) => ({ x, width })),
  smokes: whole.smokeAnchors.length,
  lyingFlat: whole.masonry.filter(({ geometry }) => {
    geometry.computeBoundingBox();
    return geometry.boundingBox!.max.y <= 0.05;
  }).length,
});

it.each([
  ["Home", () => castleModelPath(null)],
  ["the kingdom", () => kingdomLand().pieces.find(({ order }) => order !== undefined)!.path],
])("flies the same flag over the castle of %s as over the map's Kingdom, with no floor and no smoke", (_, castle) => {
  const path = castle();
  expect(isRealmModelPath(path)).toBe(true);
  const flag = [{ x: -0.58, width: 0.24 }];
  const flagFoot = 1;
  expect(worn(baseRealmKitBlueprintAt(path)!)).toEqual({ banners: flag, smokes: 0, lyingFlat: flagFoot });
  const onTheMap = worn(baseRealmKitBlueprintAt(baseRealmKitPath(RealmLevels.Kingdom))!);
  expect(onTheMap.banners).toEqual(flag);
  expect(onTheMap.smokes).toBe(1);
  expect(onTheMap.lyingFlat).toBeGreaterThan(flagFoot);
});

function builtTriangles(level: RealmLevels) {
  const { scene } = createBaseRealmKit(level);
  scene.updateMatrixWorld(true);
  const vertex = new Vector3();
  const triangles: string[] = [];
  scene.traverseVisible((mesh) => {
    if (!(mesh instanceof Mesh)) return;
    const {
      index,
      attributes: { position, color },
    } = mesh.geometry;
    const corner = (at: number) => {
      const point = index ? index.getX(at) : at;
      vertex.fromBufferAttribute(position, point).applyMatrix4(mesh.matrixWorld);
      return [...vertex.toArray(), color.getX(point), color.getY(point), color.getZ(point)]
        .map((value) => Math.round(value * 10000))
        .join(",");
    };
    for (let i = 0; i < (index?.count ?? position.count); i += 3) {
      triangles.push([corner(i), corner(i + 1), corner(i + 2)].sort().join("/"));
    }
  });
  expect(triangles.length).toBeGreaterThan(0);
  return createHash("sha256").update(triangles.sort().join("\n")).digest("hex");
}

it("matches every castle painting and reference to the coloured triangles players see", () => {
  expect(nonEmpty(references).map(({ level }) => level)).toEqual(nonEmpty(BASE_REALM_ASSETS).map(({ level }) => level));
  for (const { level, path } of nonEmpty(BASE_REALM_ASSETS)) {
    const reference = references.find((entry) => entry.level === level)!;
    expect(reference.model).toBe(path);
    expect.soft(builtTriangles(level), path).toBe(reference.modelSha256);
  }
});
