import { describe, expect, it } from "vitest";

import { buildingCopyCost, buildingCopyMultiplier } from "./building-copy-cost";

describe("building copy cost", () => {
  it("scales each repeat building copy through buildingCopyMultiplier", () => {
    expect([0, 1, 2, 3].map((standing) => buildingCopyMultiplier(standing, 10_000))).toEqual([1, 2, 5, 10]);
    for (const standing of [0, 1, 2, 3, 4, 5]) {
      expect(buildingCopyCost(500, standing, 10_000)).toBe(500 * buildingCopyMultiplier(standing, 10_000));
    }
  });
});
