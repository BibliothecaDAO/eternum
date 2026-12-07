import { expect, it } from "vitest";
import { resolveChunkReversalRefreshDecision } from "./worldmap-chunk-reversal-policy";

const fromEast = { previousSwitchPosition: { x: 10, z: 0 }, previousMovementVector: { x: 10, z: 0 } };

it("forces a refresh only when the camera turns back, keeping the last direction through jitter", () => {
  for (const [next, minMovementDistance, shouldForceRefresh, nextMovementVector] of [
    [{ x: 0, z: 0 }, 0.001, true, { x: -10, z: 0 }],
    [{ x: 10, z: 8 }, 0.001, false, { x: 0, z: 8 }],
    [{ x: 10.0001, z: 0 }, 0.01, false, { x: 10, z: 0 }],
  ] as const) {
    expect(
      resolveChunkReversalRefreshDecision({ ...fromEast, nextSwitchPosition: next, minMovementDistance }),
      JSON.stringify(next),
    ).toEqual({ shouldForceRefresh, nextMovementVector });
  }
});

it("takes its first direction from the second switch, wherever the map's origin lies", () => {
  const first = resolveChunkReversalRefreshDecision({
    previousSwitchPosition: null,
    nextSwitchPosition: { x: 110, z: 50 },
    previousMovementVector: null,
    minMovementDistance: 0.001,
  });
  const second = resolveChunkReversalRefreshDecision({
    previousSwitchPosition: { x: 110, z: 50 },
    nextSwitchPosition: { x: 100, z: 50 },
    previousMovementVector: first.nextMovementVector,
    minMovementDistance: 0.001,
  });

  expect(first).toEqual({ shouldForceRefresh: false, nextMovementVector: null });
  expect(second).toEqual({ shouldForceRefresh: false, nextMovementVector: { x: -10, z: 0 } });
});
