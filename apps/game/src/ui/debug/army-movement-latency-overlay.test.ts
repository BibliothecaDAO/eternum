// @vitest-environment node
import { describe, expect, it } from "vitest";

import { isArmyMovementLatencyOverlayEnabled } from "./army-movement-latency-overlay";

describe("isArmyMovementLatencyOverlayEnabled", () => {
  it("is on when the param is present, unless it reads 0 or false in any case", () => {
    for (const [search, enabled] of [
      ["", false],
      ["?foo=bar", false],
      ["?debugMovementLatency=1", true],
      ["?debugMovementLatency=on", true],
      ["?debugMovementLatency=", true],
      ["?debugMovementLatency=0", false],
      ["?debugMovementLatency=false", false],
      ["?debugMovementLatency=False", false],
    ] as const) {
      expect(isArmyMovementLatencyOverlayEnabled(search), search).toBe(enabled);
    }
  });
});
