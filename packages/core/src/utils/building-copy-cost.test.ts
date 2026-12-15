import { describe, expect, it } from "vitest";

import { buildingCopiesCost, buildingCopyCost, buildingCopyMultiplier } from "./building-copy-cost";

describe("building copy cost", () => {
  it("scales each repeat building copy through buildingCopyMultiplier", () => {
    expect([0, 1, 2, 3].map((standing) => buildingCopyMultiplier(standing, 10_000))).toEqual([1, 2, 5, 10]);
    for (const standing of [0, 1, 2, 3, 4, 5]) {
      expect(buildingCopyCost(500, standing, 10_000)).toBe(500 * buildingCopyMultiplier(standing, 10_000));
    }
  });

  it("prices several copies in one order as each copy in turn, as the order pays", () => {
    expect(buildingCopiesCost(500, 1, 3, 10_000)).toBe(500 * (2 + 5 + 10));
    expect(buildingCopiesCost(500, 4, 1, 10_000)).toBe(buildingCopyCost(500, 4, 10_000));
  });
});
