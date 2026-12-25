import { nativeRingConstants } from "../../../../../contracts/l3/world-native/schema/balance.gen";
import { describe, expect, it } from "vitest";
import { trianglesOf } from "../test-utils/triangles";
import { resolveProceduralCampKit } from "./camp-kit";
import { campModelIndex, FRONTIER_CAMP_MODEL_PATHS } from "./frontier-beast";

const MIGHTS = Array.from({ length: nativeRingConstants.DARK }, (_, index) => index + 1);

describe("a camp shows the troops its rules give it", () => {
  it("stands a richer camp at every might", () => {
    const triangles = MIGHTS.map((might) =>
      trianglesOf(resolveProceduralCampKit(FRONTIER_CAMP_MODEL_PATHS[campModelIndex(might)]!)!.scene),
    );

    expect(triangles).toEqual([...new Set(triangles)].sort((a, b) => a - b));
    expect(triangles.at(-1)).toBeLessThan(4000);
    expect(FRONTIER_CAMP_MODEL_PATHS).toHaveLength(MIGHTS.length);
  });

  it("flies one flag at most, and none over the poorest", () => {
    const flags = MIGHTS.map((might) => {
      const { scene } = resolveProceduralCampKit(FRONTIER_CAMP_MODEL_PATHS[campModelIndex(might)]!)!;
      const cloth = scene.children.find(({ name }) => name.endsWith(":cloth"));
      return cloth ? trianglesOf(cloth) : 0;
    });
    const oneFlag = flags[1]!;
    expect(oneFlag).toBeGreaterThan(0);
    expect(flags).toEqual([0, oneFlag, oneFlag, oneFlag]);
  });

  it("refuses a might no camp is built for", () => {
    expect(() => campModelIndex(0)).toThrow("No camp is built for might 0");
    expect(() => campModelIndex(nativeRingConstants.DARK + 1)).toThrow("No camp is built for might 5");
  });
});
