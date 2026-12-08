import { describe, expect, it } from "vitest";
import { createTerrainCacheGeneration, isTerrainCacheStale } from "./terrain-cache-generation";
import { nonEmpty } from "@/testing/non-empty";

describe("createTerrainCacheGeneration", () => {
  it("starts every chunk at generation 0", () => {
    const gen = createTerrainCacheGeneration();
    expect(gen.current("0,0")).toBe(0);
    expect(gen.current("24,48")).toBe(0);
  });

  it("increments only the bumped chunk keys", () => {
    const gen = createTerrainCacheGeneration();
    gen.bump(["0,0"]);
    expect(gen.current("0,0")).toBe(1);
    gen.bump(["0,0"]);
    expect(gen.current("0,0")).toBe(2);
  });

  // Phase 1.3: this is the whole point — a tile mutation inside one chunk must
  // NOT invalidate cached terrain for unrelated chunks. The previous single
  // global counter advanced for every tile change anywhere, so every cached
  // chunk read as stale during exploration.
  it("does not advance other chunks when one chunk is bumped", () => {
    const gen = createTerrainCacheGeneration();
    gen.bump(["0,0"]);
    expect(gen.current("0,0")).toBe(1);
    expect(gen.current("24,0")).toBe(0);
    expect(gen.current("0,24")).toBe(0);
  });

  it("bumps every key passed in a single call", () => {
    const gen = createTerrainCacheGeneration();
    gen.bump(["0,0", "24,0", "0,24"]);
    expect(gen.current("0,0")).toBe(1);
    expect(gen.current("24,0")).toBe(1);
    expect(gen.current("0,24")).toBe(1);
  });

  it("forgets generations outside the retained render set", () => {
    const gen = createTerrainCacheGeneration();
    gen.bump(["0,0", "24,0", "48,0"]);

    gen.retain(new Set(["24,0"]));

    expect(gen.current("0,0")).toBe(0);
    expect(gen.current("24,0")).toBe(1);
    expect(gen.current("48,0")).toBe(0);
  });

  it("resets all chunk generations on clear", () => {
    const gen = createTerrainCacheGeneration();
    gen.bump(["0,0", "24,0"]);
    gen.clear();
    expect(gen.current("0,0")).toBe(0);
    expect(gen.current("24,0")).toBe(0);
  });
});

it("isTerrainCacheStale holds to each of its rules", () => {
  const cases: [string, Parameters<typeof isTerrainCacheStale>, unknown][] = [
    ["returns false when cached generation matches current", [5, 5], false],
    ["returns true when cached generation is behind current", [3, 7], true],
    ["returns true when cached generation is undefined", [undefined, 1], true],
    ["returns false when both are 0 (initial state)", [0, 0], false],
  ];
  for (const [rule, input, expected] of nonEmpty(cases)) {
    expect(isTerrainCacheStale(...input), rule).toEqual(expected);
  }
});
