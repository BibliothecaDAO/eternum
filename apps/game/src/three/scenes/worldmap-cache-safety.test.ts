import { describe, expect, it } from "vitest";
import {
  shouldRejectCachedExploredTerrainSnapshot,
  shouldRejectCachedTerrainFingerprintMismatch,
  shouldRejectCachedTerrainSnapshot,
} from "./worldmap-cache-safety";
import { nonEmpty } from "@/testing/non-empty";

describe("shouldRejectCachedTerrainSnapshot", () => {
  it("rejects completely empty cached terrain snapshots", () => {
    expect(
      shouldRejectCachedTerrainSnapshot({
        totalCachedTerrainInstances: 0,
        renderHexCapacity: 48 * 48,
        minCoverageFraction: 0.1,
      }),
    ).toBe(true);
  });

  it("rejects suspiciously sparse cached terrain snapshots", () => {
    expect(
      shouldRejectCachedTerrainSnapshot({
        totalCachedTerrainInstances: 50,
        renderHexCapacity: 48 * 48,
        minCoverageFraction: 0.1,
      }),
    ).toBe(true);
  });

  it("accepts healthy cached terrain snapshots", () => {
    expect(
      shouldRejectCachedTerrainSnapshot({
        totalCachedTerrainInstances: 1600,
        renderHexCapacity: 48 * 48,
        minCoverageFraction: 0.1,
      }),
    ).toBe(false);
  });

  it("clamps invalid thresholds safely", () => {
    expect(
      shouldRejectCachedTerrainSnapshot({
        totalCachedTerrainInstances: 1600,
        renderHexCapacity: 48 * 48,
        minCoverageFraction: -1,
      }),
    ).toBe(false);
    expect(
      shouldRejectCachedTerrainSnapshot({
        totalCachedTerrainInstances: 1600,
        renderHexCapacity: 48 * 48,
        minCoverageFraction: 2,
      }),
    ).toBe(true);
  });
});

it("shouldRejectCachedExploredTerrainSnapshot holds to each of its rules", () => {
  const cases: [string, Parameters<typeof shouldRejectCachedExploredTerrainSnapshot>, unknown][] = [
    [
      "does not reject when expected explored sample is too small",
      [
        {
          cachedExploredTerrainInstances: 5,
          expectedExploredTerrainInstances: 20,
          minRetentionFraction: 0.5,
          minExpectedExploredInstances: 64,
        },
      ],
      false,
    ],
    [
      "rejects when cached explored terrain falls well below expected retention",
      [
        {
          cachedExploredTerrainInstances: 40,
          expectedExploredTerrainInstances: 300,
          minRetentionFraction: 0.5,
          minExpectedExploredInstances: 64,
        },
      ],
      true,
    ],
    [
      "accepts when cached explored terrain retains expected coverage",
      [
        {
          cachedExploredTerrainInstances: 190,
          expectedExploredTerrainInstances: 300,
          minRetentionFraction: 0.5,
          minExpectedExploredInstances: 64,
        },
      ],
      false,
    ],
  ];
  for (const [rule, input, expected] of nonEmpty(cases)) {
    expect(shouldRejectCachedExploredTerrainSnapshot(...input), rule).toEqual(expected);
  }
});

it("shouldRejectCachedTerrainFingerprintMismatch holds to each of its rules", () => {
  const cases: [string, Parameters<typeof shouldRejectCachedTerrainFingerprintMismatch>, unknown][] = [
    [
      "rejects cached terrain replay when terrain fingerprint differs despite matching explored count",
      [
        {
          cachedTerrainFingerprint: "10:10:Ocean|10:11:Ocean",
          currentTerrainFingerprint: "10:10:Ocean|10:11:TemperateRainForest",
        },
      ],
      true,
    ],
    [
      "accepts cached terrain replay when terrain fingerprint matches",
      [
        {
          cachedTerrainFingerprint: "10:10:Ocean|10:11:Ocean",
          currentTerrainFingerprint: "10:10:Ocean|10:11:Ocean",
        },
      ],
      false,
    ],
  ];
  for (const [rule, input, expected] of nonEmpty(cases)) {
    expect(shouldRejectCachedTerrainFingerprintMismatch(...input), rule).toEqual(expected);
  }
});
