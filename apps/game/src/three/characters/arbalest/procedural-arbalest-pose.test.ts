import { describe, expect, it } from "vitest";

import { resolveProceduralArbalestCarryPose } from "./procedural-arbalest-pose";

describe("procedural arbalest carry pose", () => {
  it("is deterministic and keeps organic carry motion restrained", () => {
    const first = resolveProceduralArbalestCarryPose(1.25, 1337);
    const second = resolveProceduralArbalestCarryPose(1.25, 1337);

    expect(first).toEqual(second);
    expect(first.kind).toBe("arbalest");
    expect(Math.abs(first.lift)).toBeLessThanOrEqual(0.008);
    expect(Math.abs(first.swayRadians)).toBeLessThanOrEqual(0.018);
  });
});
