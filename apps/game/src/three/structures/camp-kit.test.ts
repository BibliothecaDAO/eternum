import { nativeRingConstants } from "../../../../../contracts/l3/world-native/schema/balance.gen";
import { describe, expect, it } from "vitest";
import { trianglesOf } from "../test-utils/triangles";
import { resolveProceduralCampKit } from "./camp-kit";
import { campModelIndex, FRONTIER_CAMP_MODEL_PATHS } from "./frontier-beast";

const RINGS = Array.from({ length: nativeRingConstants.DARK }, (_, index) => index + 1);

describe("a camp shows how strong its ring makes it", () => {
  it("stands a richer camp in every ring further out, the Dark's the richest", () => {
    const triangles = RINGS.map((ring) =>
      trianglesOf(resolveProceduralCampKit(FRONTIER_CAMP_MODEL_PATHS[campModelIndex(ring)]!)!.scene),
    );

    expect(triangles).toEqual([...new Set(triangles)].sort((a, b) => a - b));
    expect(triangles.at(-1)).toBeLessThan(4000);
    expect(FRONTIER_CAMP_MODEL_PATHS).toHaveLength(RINGS.length);
  });

  it("refuses a ring no camp is built for", () => {
    expect(() => campModelIndex(0)).toThrow("No camp stands in ring 0");
    expect(() => campModelIndex(nativeRingConstants.DARK + 1)).toThrow("No camp stands in ring 5");
  });
});
