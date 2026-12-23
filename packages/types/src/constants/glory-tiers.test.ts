import { describe, expect, it } from "vitest";

import { gloryTierName, gloryTierOf } from "./glory-tiers";
import { RESOURCE_PRECISION_BIGINT } from "./utils";

describe("the name frame's tiers", () => {
  it.each([
    [0n, undefined],
    [999n, undefined],
    [1_000n, "bronze"],
    [4_999n, "bronze"],
    [5_000n, "silver"],
    [19_999n, "silver"],
    [20_000n, "gold"],
    [50_000n, "violet"],
    [149_999n, "violet"],
    [150_000n, "legend"],
    [9_000_000n, "legend"],
  ] as const)("gives %s Glory the tier %s", (glory, tier) => {
    expect(gloryTierOf(glory * RESOURCE_PRECISION_BIGINT)).toBe(tier);
  });

  it("does not round a player up to a tier", () => {
    expect(gloryTierOf(1_000n * RESOURCE_PRECISION_BIGINT - 1n)).toBeUndefined();
  });

  it("names a tier for a screen reader", () => {
    expect(gloryTierName("legend")).toBe("Legend");
  });
});
