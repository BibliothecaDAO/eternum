import { expect, it } from "vitest";
import { computeTerrainCacheEvictions } from "./worldmap-terrain-cache-eviction";

it("evicts the oldest unpinned entries down to the limit, and says when pinned entries alone keep it over", () => {
  for (const [keys, pinned, limit, evictedKeys, limitedByPinning] of [
    [[], [], 5, [], false],
    [["a", "b", "c"], [], 3, [], false],
    [["a", "b", "c", "d", "e", "f"], [], 4, ["a", "b"], false],
    [["a", "b", "c", "d", "e"], ["b", "d"], 3, ["a", "c"], false],
    [["a", "b", "c", "d", "e"], ["a", "b", "c", "d"], 2, ["e"], true],
    [["a", "b", "c", "d", "e"], ["a", "b", "c", "d", "e"], 3, [], true],
  ] as const) {
    expect(computeTerrainCacheEvictions([...keys], new Set<string>(pinned), limit), `${keys} pinned ${pinned}`).toEqual(
      {
        evictedKeys,
        limitedByPinning,
      },
    );
  }
});
