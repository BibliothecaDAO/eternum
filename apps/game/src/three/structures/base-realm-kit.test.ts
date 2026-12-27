import { RealmLevels } from "@bibliothecadao/types";
import { expect, it } from "vitest";
import { isRealmModelPath } from "@/three/constants/scene-constants";
import { castleModelPath } from "@/three/launcher/castle-model";
import { kingdomLand } from "@/three/launcher/kingdom";
import { baseRealmKitBlueprintAt, baseRealmKitPath } from "./base-realm-kit";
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
])("dresses the castle of %s: a small banner each side of the gate, no floor, no smoke", (_, castle) => {
  const path = castle();
  expect(isRealmModelPath(path)).toBe(true);
  expect(worn(baseRealmKitBlueprintAt(path)!)).toEqual({
    banners: [
      { x: -0.23, width: 0.15 },
      { x: 0.23, width: 0.15 },
    ],
    smokes: 0,
    lyingFlat: 0,
  });
  const onTheMap = worn(baseRealmKitBlueprintAt(baseRealmKitPath(RealmLevels.Kingdom))!);
  expect(onTheMap.banners).toEqual([{ x: -0.58, width: 0.24 }]);
  expect(onTheMap.smokes).toBe(1);
  expect(onTheMap.lyingFlat).toBeGreaterThan(0);
});
