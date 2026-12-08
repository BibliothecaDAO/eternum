// @vitest-environment node
import { describe, expect, it } from "vitest";
import { ResourcesIds } from "@bibliothecadao/types";
import {
  calculatePresetAllocations,
  getAutomationOverallocation,
  inferRealmPreset,
} from "@bibliothecadao/eternum/automation";
import { nonEmpty } from "@/testing/non-empty";

describe("calculatePresetAllocations", () => {
  it("returns an empty map when no resources are provided", () => {
    expect(calculatePresetAllocations([], "smart").size).toBe(0);
  });

  it("idle preset zeros every resource", () => {
    const result = calculatePresetAllocations([ResourcesIds.Wood, ResourcesIds.Coal], "idle");
    expect(result.get(ResourcesIds.Wood)).toEqual({ resourceToResource: 0 });
    expect(result.get(ResourcesIds.Coal)).toEqual({ resourceToResource: 0 });
  });

  it("custom preset returns an empty map (caller resolves stored values)", () => {
    const result = calculatePresetAllocations([ResourcesIds.Wood], "custom");
    expect(result.size).toBe(0);
  });
});

describe("getAutomationOverallocation", () => {
  it("returns all false when no percentages are set", () => {
    expect(getAutomationOverallocation(undefined)).toEqual({ resourceOver: false });
    expect(getAutomationOverallocation({})).toEqual({ resourceOver: false });
  });

  it("skips blocked output resources (does not count Wheat/Labor as a consumer)", () => {
    const result = getAutomationOverallocation({
      [ResourcesIds.Wheat]: { resourceToResource: 95 },
      [ResourcesIds.Labor]: { resourceToResource: 95 },
    });
    expect(result).toEqual({ resourceOver: false });
  });
});

it("inferRealmPreset holds to each of its rules", () => {
  const cases: [string, Parameters<typeof inferRealmPreset>, unknown][] = [
    ["defaults to smart when no automation config is present", [undefined], "smart"],
    [
      "returns the stored presetId when set",
      [
        {
          realmId: "1",
          entityType: "realm",
          presetId: "idle",
          autoBalance: false,
          customPercentages: {},
          createdAt: 1,
          updatedAt: 1,
        },
      ],
      "idle",
    ],
  ];
  for (const [rule, input, expected] of nonEmpty(cases)) {
    expect(inferRealmPreset(...input), rule).toEqual(expected);
  }
});
