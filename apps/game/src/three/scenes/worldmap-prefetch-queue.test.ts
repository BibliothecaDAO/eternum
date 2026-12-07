import { describe, expect, it } from "vitest";
import {
  insertPrefetchQueueItem,
  prunePrefetchQueueByAreaKey,
  resolvePrefetchQueueProcessingPlan,
  shouldProcessPrefetchQueueItem,
} from "./worldmap-prefetch-queue";

interface Item {
  chunkKey: string;
  areaKey: string;
  priority: number;
  syncTiles: boolean;
}

describe("insertPrefetchQueueItem", () => {
  it("inserts into an empty queue", () => {
    const queue: Item[] = [];

    insertPrefetchQueueItem(queue, {
      chunkKey: "0,0",
      areaKey: "0,0",
      priority: 2,
      syncTiles: true,
    });

    expect(queue).toHaveLength(1);
    expect(queue[0].priority).toBe(2);
  });

  it("keeps ascending priority ordering", () => {
    const queue: Item[] = [
      { chunkKey: "0,0", areaKey: "0,0", priority: 0, syncTiles: true },
      { chunkKey: "1,0", areaKey: "1,0", priority: 2, syncTiles: true },
    ];

    insertPrefetchQueueItem(queue, {
      chunkKey: "2,0",
      areaKey: "2,0",
      priority: 1,
      syncTiles: true,
    });

    expect(queue.map((item) => item.priority)).toEqual([0, 1, 2]);
  });

  it("preserves FIFO order for equal priorities", () => {
    const queue: Item[] = [
      { chunkKey: "a", areaKey: "a", priority: 1, syncTiles: true },
      { chunkKey: "b", areaKey: "b", priority: 1, syncTiles: true },
    ];

    insertPrefetchQueueItem(queue, {
      chunkKey: "c",
      areaKey: "c",
      priority: 1,
      syncTiles: true,
    });

    expect(queue.map((item) => item.chunkKey)).toEqual(["a", "b", "c"]);
  });
});

describe("prunePrefetchQueueByAreaKey", () => {
  it("drops queue items that are no longer desired", () => {
    const queue: Item[] = [
      { chunkKey: "a", areaKey: "area-a", priority: 1, syncTiles: true },
      { chunkKey: "b", areaKey: "area-b", priority: 1, syncTiles: true },
      { chunkKey: "c", areaKey: "area-c", priority: 1, syncTiles: true },
    ];

    prunePrefetchQueueByAreaKey(queue, new Set(["area-b", "area-c"]));

    expect(queue.map((item) => item.areaKey)).toEqual(["area-b", "area-c"]);
  });
});

describe("shouldProcessPrefetchQueueItem", () => {
  it("returns false when worldmap is switched off", () => {
    expect(
      shouldProcessPrefetchQueueItem({
        item: { chunkKey: "0,0", areaKey: "area-a", priority: 1, syncTiles: true },
        isSwitchedOff: true,
        desiredAreaKeys: new Set(["area-a"]),
        pinnedAreaKeys: new Set(),
      }),
    ).toBe(false);
  });

  it("returns false when fetch key is no longer desired", () => {
    expect(
      shouldProcessPrefetchQueueItem({
        item: { chunkKey: "0,0", areaKey: "area-a", priority: 1, syncTiles: true },
        isSwitchedOff: false,
        desiredAreaKeys: new Set(["area-b"]),
        pinnedAreaKeys: new Set(),
      }),
    ).toBe(false);
  });

  it("returns false when area is already pinned", () => {
    const item = { chunkKey: "0,0", areaKey: "area-a", priority: 1, syncTiles: true };

    expect(
      shouldProcessPrefetchQueueItem({
        item,
        isSwitchedOff: false,
        desiredAreaKeys: new Set(["area-a"]),
        pinnedAreaKeys: new Set(["area-a"]),
      }),
    ).toBe(false);
  });

  it("returns true for relevant queue items", () => {
    expect(
      shouldProcessPrefetchQueueItem({
        item: { chunkKey: "0,0", areaKey: "area-a", priority: 1, syncTiles: true },
        isSwitchedOff: false,
        desiredAreaKeys: new Set(["area-a"]),
        pinnedAreaKeys: new Set(),
      }),
    ).toBe(true);
  });
});

it("takes the next queued prefetch only while switched on with work queued and a free slot, and clears the queue when switched off", () => {
  for (const [isSwitchedOff, queueLength, activePrefetches, maxConcurrentPrefetches, plan] of [
    [true, 3, 0, 2, { shouldClearQueuedPrefetchState: true, shouldProcessNextQueueItem: false }],
    [false, 2, 1, 3, { shouldClearQueuedPrefetchState: false, shouldProcessNextQueueItem: true }],
    [false, 0, 0, 2, { shouldClearQueuedPrefetchState: false, shouldProcessNextQueueItem: false }],
    [false, 1, 2, 2, { shouldClearQueuedPrefetchState: false, shouldProcessNextQueueItem: false }],
  ] as const) {
    expect(
      resolvePrefetchQueueProcessingPlan({ isSwitchedOff, queueLength, activePrefetches, maxConcurrentPrefetches }),
      `${isSwitchedOff} ${queueLength} ${activePrefetches}/${maxConcurrentPrefetches}`,
    ).toEqual(plan);
  }
});
