import { describe, expect, it } from "vitest";

import { nonEmpty } from "@/testing/non-empty";
import { type DeepLand, deepLandAt } from "./deep-lands";
import { distanceInSteps, stepsFrom } from "./layer-lands";

const centre = { col: 50, row: 350 };
const board = (troopsLostByRing: number[]) => ({
  centre,
  ringSpacing: 5,
  edge: 5 * (troopsLostByRing.length - 1),
  troopsLostByRing,
});
const FIRST_SIZE = board([400, 300, 200, 100]);
const GROWN = board([500, 400, 300, 200, 100]);
const FIRST_LANDS: DeepLand[] = ["glass", "cinder", "basalt", "ash"];
const GROWN_LANDS: DeepLand[] = ["glass", "fissures", "cinder", "basalt", "ash"];

const tiles = Array.from({ length: 61 }, (_, row) => row + 320).flatMap((row) =>
  Array.from({ length: 61 }, (_, col) => ({ col: col + 20, row })),
);
const distanceOf = (hex: { col: number; row: number }) => distanceInSteps(stepsFrom(centre, hex));

describe.each([
  ["first", FIRST_SIZE, FIRST_LANDS],
  ["grown", GROWN, GROWN_LANDS],
] as const)("the lands of the %s Deep", (_, deep, lands) => {
  const inside = tiles.filter((hex) => distanceOf(hex) <= deep.edge);
  const ringOf = (hex: { col: number; row: number }) => Math.floor((distanceOf(hex) + 2) / 5);
  const isInnermostLine = (hex: { col: number; row: number }) => distanceOf(hex) === ringOf(hex) * 5 - 2;

  it("follow the rings, one land for one loss, with plain stone round the heart", () => {
    for (const hex of nonEmpty(inside.filter((hex) => !isInnermostLine(hex))))
      expect(deepLandAt(hex, deep), `${distanceOf(hex)}`).toBe(lands[ringOf(hex)]);
    for (const hex of nonEmpty(inside.filter((hex) => distanceOf(hex) === 3)))
      expect(deepLandAt(hex, deep)).toBe("coal");
  });

  it("wear outward only, and only on a ring's innermost line", () => {
    const line = inside.filter((hex) => isInnermostLine(hex) && ringOf(hex) > 1);
    const worn = line.filter((hex) => deepLandAt(hex, deep) !== lands[ringOf(hex)]);
    expect(worn.length).toBeGreaterThan(0);
    expect(worn.length).toBeLessThan(line.length);
    for (const hex of nonEmpty(worn)) expect(deepLandAt(hex, deep)).toBe(lands[ringOf(hex) - 1]);
  });

  it("end in plain stone past the edge", () => {
    for (const hex of nonEmpty(tiles.filter((hex) => distanceOf(hex) === deep.edge + 1)))
      expect(deepLandAt(hex, deep)).toBe("coal");
  });
});
