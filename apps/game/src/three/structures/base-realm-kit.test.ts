import { RealmLevels } from "@bibliothecadao/types";
import { expect, it } from "vitest";
import { isRealmModelPath } from "@/three/constants/scene-constants";
import { homeLand } from "@/three/launcher/home";
import { kingdomLand } from "@/three/launcher/kingdom";
import { BASE_REALM_KIT_LEVELS, baseRealmKitBlueprintAt, baseRealmKitPath } from "./base-realm-kit";
import type { RealmKitBlueprint } from "./realm-kit-primitives";

it("flies one great banner over a Realm at every rank", () => {
  const banners = BASE_REALM_KIT_LEVELS.map((level) => baseRealmKitBlueprintAt(baseRealmKitPath(level))!.whole.anchors);
  expect(banners.map((anchors) => anchors.length)).toEqual([1, 1, 1, 1]);
  expect(new Set(banners.flat().map(({ width }) => width)).size).toBe(1);
});

const worn = ({ whole }: RealmKitBlueprint) => ({
  banners: whole.anchors.map(({ top: [x], width }) => ({ x, width })),
  smokes: whole.smokeAnchors.length,
  lyingFlat: whole.masonry.filter(({ geometry }) => {
    geometry.computeBoundingBox();
    return geometry.boundingBox!.max.y <= 0.05;
  }).length,
});

it.each([
  ["Home on a computer", () => homeLand("desktop")],
  ["Home on a phone", () => homeLand("phone")],
  ["the kingdom", () => kingdomLand()],
])("dresses the castle of %s: a small banner each side of the gate, no floor, no smoke", (_, land) => {
  const castle = land().pieces.find(({ order }) => order !== undefined)!;
  expect(isRealmModelPath(castle.path)).toBe(true);
  expect(worn(baseRealmKitBlueprintAt(castle.path)!)).toEqual({
    banners: [
      { x: -0.23, width: 0.15 },
      { x: 0.23, width: 0.15 },
    ],
    smokes: 0,
    lyingFlat: 0,
  });
  const onTheMap = worn(baseRealmKitBlueprintAt(baseRealmKitPath(RealmLevels.Kingdom))!);
  expect(onTheMap.banners).toEqual([{ x: -0.28, width: 0.3 }]);
  expect(onTheMap.smokes).toBe(1);
  expect(onTheMap.lyingFlat).toBeGreaterThan(0);
});
