import { expect, it } from "vitest";
import { BASE_REALM_KIT_LEVELS, baseRealmKitBlueprint } from "./base-realm-kit";

it("flies one great banner over a Realm at every rank", () => {
  const banners = BASE_REALM_KIT_LEVELS.map((level) => baseRealmKitBlueprint(level).whole.anchors);
  expect(banners.map((anchors) => anchors.length)).toEqual([1, 1, 1, 1]);
  expect(new Set(banners.flat().map(({ width }) => width)).size).toBe(1);
});
