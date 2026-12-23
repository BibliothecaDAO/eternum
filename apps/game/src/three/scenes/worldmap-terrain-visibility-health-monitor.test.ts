import { Box3 } from "three";
import { describe, expect, it, vi } from "vitest";

import {
  WorldmapTerrainVisibilityHealthMonitor,
  type WorldmapTerrainVisibilityHealthMonitorConfig,
  type WorldmapTerrainVisibilityHealthMonitorDeps,
} from "./worldmap-terrain-visibility-health-monitor";

function createHarness(
  configOverrides: Partial<WorldmapTerrainVisibilityHealthMonitorConfig> = {},
  depsOverrides: Partial<WorldmapTerrainVisibilityHealthMonitorDeps> = {},
) {
  let now = 100_000; // start past any cooldown window, as a real performance.now() clock always is
  const deps: WorldmapTerrainVisibilityHealthMonitorDeps = {
    isBoxVisible: vi.fn(() => true),
    getPresentedCellCount: vi.fn(() => 500),
    requestChunkRefresh: vi.fn(() => 1),
    // Never settles: the recovery-in-flight guard stays raised until reset() lowers it.
    waitForRequestedChunkRefresh: vi.fn(() => new Promise<void>(() => {})),
    emitTelemetry: vi.fn(),
    now: () => now,
    ...depsOverrides,
  };
  const monitor = new WorldmapTerrainVisibilityHealthMonitor(configOverrides, deps);
  const activeTick = { isWorldmapScene: true, isSwitchedOff: false, currentChunk: "1,1", currentChunkBox: new Box3() };
  const tick = () => monitor.tick(activeTick);
  return { monitor, deps, tick, setNow: (value: number) => (now = value) };
}

const refresh = (deps: WorldmapTerrainVisibilityHealthMonitorDeps) =>
  deps.requestChunkRefresh as ReturnType<typeof vi.fn>;

describe("WorldmapTerrainVisibilityHealthMonitor", () => {
  it("forces a refresh once the current chunk stays offscreen past the threshold", () => {
    const { deps, tick } = createHarness({ offscreenChunkFrameThreshold: 2 }, { isBoxVisible: vi.fn(() => false) });

    tick();
    expect(refresh(deps)).not.toHaveBeenCalled();
    tick();

    expect(refresh(deps)).toHaveBeenCalledTimes(1);
    expect(refresh(deps)).toHaveBeenCalledWith(true, "offscreen_chunk");
    expect(deps.emitTelemetry).toHaveBeenCalledWith(
      "self_heal_start",
      expect.objectContaining({ reason: "offscreen" }),
    );
  });

  it("forces a refresh once retained terrain reads empty past the threshold", () => {
    const { deps, tick } = createHarness(
      { zeroTerrainFrameThreshold: 3 },
      { isBoxVisible: vi.fn(() => true), getPresentedCellCount: vi.fn(() => 0) },
    );

    // Tick 1 enters the chunk; ticks 2-4 count empty frames to the threshold.
    for (let i = 0; i < 4; i += 1) tick();

    expect(refresh(deps)).toHaveBeenCalledTimes(1);
    expect(refresh(deps)).toHaveBeenCalledWith(true, "terrain_self_heal");
    expect(deps.emitTelemetry).toHaveBeenCalledWith("self_heal_start", expect.objectContaining({ reason: "zero" }));
  });
});
