import { describe, expect, it } from "vitest";

import { resolveWarpTravelChunkCoordinates, resolveWarpTravelVisibleChunkDecision } from "./warp-travel-chunk-runtime";
import { nonEmpty } from "@/testing/non-empty";

describe("resolveWarpTravelChunkCoordinates", () => {
  it("derives stride chunk coordinates from world focus position", () => {
    expect(
      resolveWarpTravelChunkCoordinates({
        x: 24 * Math.sqrt(3),
        z: 24 * 1.5,
        chunkSize: 24,
        hexSize: 1,
      }),
    ).toEqual({
      startCol: 24,
      startRow: 24,
      chunkKey: "24,24",
    });
  });
});

it("resolveWarpTravelVisibleChunkDecision holds to each of its rules", () => {
  const cases: [string, Parameters<typeof resolveWarpTravelVisibleChunkDecision>, unknown][] = [
    [
      "returns a no-op when the scene is switched off",
      [
        {
          isSwitchedOff: true,
          focusPoint: { x: 0, z: 0 },
          chunkSize: 24,
          hexSize: 1,
          currentChunk: "0,0",
          force: false,
          reason: "default",
          shouldDelayChunkSwitch: false,
        },
      ],
      {
        action: "noop",
        chunkChanged: false,
        chunkKey: null,
        startCol: null,
        startRow: null,
        shouldPrefetch: false,
      },
    ],
    [
      "returns a delayed no-op when a default navigation chunk switch is still inside the boundary",
      [
        {
          isSwitchedOff: false,
          focusPoint: { x: 24 * Math.sqrt(3), z: 24 * 1.5 },
          chunkSize: 24,
          hexSize: 1,
          currentChunk: "0,0",
          force: false,
          reason: "default",
          shouldDelayChunkSwitch: true,
        },
      ],
      {
        action: "noop",
        chunkChanged: true,
        chunkKey: "24,24",
        startCol: 24,
        startRow: 24,
        shouldPrefetch: false,
      },
    ],
    [
      "bypasses delay gating for shortcut navigation",
      [
        {
          isSwitchedOff: false,
          focusPoint: { x: 24 * Math.sqrt(3), z: 24 * 1.5 },
          chunkSize: 24,
          hexSize: 1,
          currentChunk: "0,0",
          force: false,
          reason: "shortcut",
          shouldDelayChunkSwitch: true,
        },
      ],
      {
        action: "switch_chunk",
        chunkChanged: true,
        chunkKey: "24,24",
        startCol: 24,
        startRow: 24,
        shouldPrefetch: true,
      },
    ],
    [
      "chooses a chunk switch when the active chunk changed",
      [
        {
          isSwitchedOff: false,
          focusPoint: { x: 24 * Math.sqrt(3), z: 24 * 1.5 },
          chunkSize: 24,
          hexSize: 1,
          currentChunk: "0,0",
          force: false,
          reason: "default",
          shouldDelayChunkSwitch: false,
        },
      ],
      {
        action: "switch_chunk",
        chunkChanged: true,
        chunkKey: "24,24",
        startCol: 24,
        startRow: 24,
        shouldPrefetch: true,
      },
    ],
    [
      "chooses a forced refresh when the chunk is stable",
      [
        {
          isSwitchedOff: false,
          focusPoint: { x: 24 * Math.sqrt(3), z: 24 * 1.5 },
          chunkSize: 24,
          hexSize: 1,
          currentChunk: "24,24",
          force: true,
          reason: "default",
          shouldDelayChunkSwitch: false,
        },
      ],
      {
        action: "refresh_current_chunk",
        chunkChanged: false,
        chunkKey: "24,24",
        startCol: 24,
        startRow: 24,
        shouldPrefetch: true,
      },
    ],
    [
      "returns a no-op when the chunk is stable and no refresh was requested",
      [
        {
          isSwitchedOff: false,
          focusPoint: { x: 24 * Math.sqrt(3), z: 24 * 1.5 },
          chunkSize: 24,
          hexSize: 1,
          currentChunk: "24,24",
          force: false,
          reason: "default",
          shouldDelayChunkSwitch: false,
        },
      ],
      {
        action: "noop",
        chunkChanged: false,
        chunkKey: "24,24",
        startCol: 24,
        startRow: 24,
        shouldPrefetch: true,
      },
    ],
  ];
  for (const [rule, input, expected] of nonEmpty(cases)) {
    expect(resolveWarpTravelVisibleChunkDecision(...input), rule).toEqual(expected);
  }
});
