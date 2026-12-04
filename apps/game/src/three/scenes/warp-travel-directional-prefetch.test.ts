import { describe, expect, it } from "vitest";

import { getRenderAreaKeyForChunk } from "./worldmap-chunk-bounds";
import { resolveWarpTravelDirectionalPrefetchPlan } from "./warp-travel-directional-prefetch";

describe("resolveWarpTravelDirectionalPrefetchPlan", () => {
  it("clears directional targets when no anchor is available", () => {
    expect(
      resolveWarpTravelDirectionalPrefetchPlan({
        anchor: null,
        chunkSize: 24,
        forwardDepthStrides: 2,
        sideRadiusStrides: 1,
        pinnedChunkKeys: new Set(["24,24"]),
        currentChunk: "24,24",
        prefetchedAhead: ["48,24"],
        maxPrefetchedAhead: 4,
        getRenderAreaKeyForChunk: (chunkKey) => `${chunkKey}:area`,
      }),
    ).toEqual({
      desiredAreaKeys: [],
      chunkKeysToEnqueue: [],
      presentationChunkKeysToPrewarm: [],
      nextPrefetchedAhead: [],
    });
  });

  it("plans the forward chunks without a boundary chunk while the map stands on no chunk, as when it opens again", () => {
    const result = resolveWarpTravelDirectionalPrefetchPlan({
      anchor: { forwardChunkKey: "48,24", movementAxis: "z", movementSign: 1 },
      chunkSize: 24,
      forwardDepthStrides: 0,
      sideRadiusStrides: 0,
      areaBoundaryLookaheadStrides: 1,
      projectionSuperAreaStrides: 2,
      pinnedChunkKeys: new Set(),
      currentChunk: "null",
      prefetchedAhead: [],
      maxPrefetchedAhead: 4,
      getRenderAreaKeyForChunk: (chunkKey) => `${chunkKey}:area`,
    });

    expect(result).toEqual({
      desiredAreaKeys: ["48,24:area"],
      chunkKeysToEnqueue: ["48,24"],
      presentationChunkKeysToPrewarm: ["48,24"],
      nextPrefetchedAhead: ["48,24"],
    });
  });

  it("filters out pinned, current, and already-prefetched targets", () => {
    const result = resolveWarpTravelDirectionalPrefetchPlan({
      anchor: {
        forwardChunkKey: "48,24",
        movementAxis: "z",
        movementSign: 1,
      },
      chunkSize: 24,
      forwardDepthStrides: 2,
      sideRadiusStrides: 0,
      pinnedChunkKeys: new Set(["48,24"]),
      currentChunk: "72,24",
      prefetchedAhead: ["96,24"],
      maxPrefetchedAhead: 4,
      getRenderAreaKeyForChunk: (chunkKey) => `${chunkKey}:area`,
    });

    expect(result).toEqual({
      desiredAreaKeys: ["96,24:area"],
      chunkKeysToEnqueue: [],
      presentationChunkKeysToPrewarm: ["96,24"],
      nextPrefetchedAhead: ["96,24"],
    });
  });

  it("caps the remembered prefetched-ahead list while enqueueing new targets", () => {
    const result = resolveWarpTravelDirectionalPrefetchPlan({
      anchor: {
        forwardChunkKey: "48,24",
        movementAxis: "z",
        movementSign: 1,
      },
      chunkSize: 24,
      forwardDepthStrides: 1,
      sideRadiusStrides: 0,
      pinnedChunkKeys: new Set(),
      currentChunk: "24,24",
      prefetchedAhead: ["0,24", "24,24", "48,24"],
      maxPrefetchedAhead: 2,
      getRenderAreaKeyForChunk: (chunkKey) => `${chunkKey}:area`,
    });

    expect(result).toEqual({
      desiredAreaKeys: ["48,24:area", "72,24:area"],
      chunkKeysToEnqueue: ["72,24"],
      presentationChunkKeysToPrewarm: ["48,24", "72,24"],
      nextPrefetchedAhead: ["48,24", "72,24"],
    });
  });

  it("extends presentation prewarm across the full forward stride band", () => {
    const result = resolveWarpTravelDirectionalPrefetchPlan({
      anchor: {
        forwardChunkKey: "48,24",
        movementAxis: "z",
        movementSign: 1,
      },
      chunkSize: 24,
      forwardDepthStrides: 2,
      sideRadiusStrides: 0,
      pinnedChunkKeys: new Set(),
      currentChunk: "24,24",
      prefetchedAhead: [],
      maxPrefetchedAhead: 4,
      getRenderAreaKeyForChunk: (chunkKey) => `${chunkKey}:area`,
    });

    expect(result.presentationChunkKeysToPrewarm).toEqual(["48,24", "72,24", "96,24"]);
  });

  it("queues the next hydration area before crossing a super-area boundary", () => {
    const result = resolveWarpTravelDirectionalPrefetchPlan({
      anchor: {
        forwardChunkKey: "0,336",
        movementAxis: "x",
        movementSign: 1,
      },
      chunkSize: 24,
      forwardDepthStrides: 1,
      sideRadiusStrides: 0,
      areaBoundaryLookaheadStrides: 3,
      projectionSuperAreaStrides: 16,
      pinnedChunkKeys: new Set(["0,336", "0,360"]),
      currentChunk: "0,288",
      prefetchedAhead: [],
      maxPrefetchedAhead: 4,
      getRenderAreaKeyForChunk: (chunkKey) => getRenderAreaKeyForChunk(chunkKey, 24, 16),
    });

    expect(result.desiredAreaKeys).toEqual(["0,384"]);
    expect(result.chunkKeysToEnqueue).toEqual(["0,384"]);
    expect(result.nextPrefetchedAhead).toEqual(["0,384"]);
  });
});
