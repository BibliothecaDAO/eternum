import { expect, test } from "bun:test";
import { assertPinnedRelease, differingClasses } from "./release-pins";

const pin = { release: 52, games: "0x7", logic: { combat: "0x4e", map: "0x1" } };
const built = { releaseId: 52, classes: { games: "0x7", logic: { combat: "0x4e", map: "0x1" } } };
const withLogic = (logic: Record<string, string>) => ({ ...built, classes: { ...built.classes, logic } });

test("a build of the pinned classes passes, and passes again on a rerun", () => {
  expect(() => assertPinnedRelease("frontier", built, pin)).not.toThrow();
  expect(() => assertPinnedRelease("frontier", built, pin)).not.toThrow();
});

test("a class hash written with leading zeros is the same class", () => {
  expect(differingClasses({ combat: "0x004e" }, { combat: "0x4e" })).toEqual([]);
});

test.each([
  ["another logic class", withLogic({ combat: "0x52", map: "0x1" }), "combat"],
  ["a logic class no pin holds", withLogic({ combat: "0x4e", map: "0x1", moat: "0x2" }), "moat"],
  ["a pinned logic class missing", withLogic({ combat: "0x4e" }), "map"],
  ["another Games", { ...built, classes: { ...built.classes, games: "0x8" } }, "games"],
])("a build with %s is refused by name", (_difference, release, named) => {
  expect(() => assertPinnedRelease("frontier", release, pin)).toThrow(
    `This build's frontier ${named} differ from the classes this commit pins, so no image is made and nothing is sent to the chain.`,
  );
});

test("a build of a release the commit does not pin is refused", () => {
  expect(() => assertPinnedRelease("frontier", { ...built, releaseId: 53 }, pin)).toThrow(
    "This build makes frontier release 53; this commit pins release 52.",
  );
});
