import { expect, it } from "vitest";

import { resolveSameChunkRefreshCommit } from "./worldmap-same-chunk-refresh-commit";

const current = {
  refreshToken: 5,
  currentRefreshToken: 5,
  currentChunk: "24,24",
  targetChunk: "24,24",
  preparedTerrain: { chunkKey: "24,24" },
};

it("commits a refresh still current on its chunk with its terrain prepared, and drops any other as stale", () => {
  expect(resolveSameChunkRefreshCommit(current)).toEqual({ shouldCommit: true, shouldDropAsStale: false });
  for (const stale of [
    { currentRefreshToken: 6 },
    { currentChunk: "48,48" },
    { preparedTerrain: null },
    { preparedTerrain: undefined },
  ]) {
    expect(resolveSameChunkRefreshCommit({ ...current, ...stale }), JSON.stringify(stale)).toEqual({
      shouldCommit: false,
      shouldDropAsStale: true,
    });
  }
});
