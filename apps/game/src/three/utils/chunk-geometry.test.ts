import { describe, expect, it, vi } from "vitest";

vi.mock("./utils", () => ({
  getWorldPositionForHex: ({ col, row }: { col: number; row: number }) => ({ x: col, y: 0, z: row }),
}));
import {
  chunkKeyOf,
  getChunkKeysContainingHexInRenderBoundsAnalytically,
  getRenderBounds,
  isHexWithinRenderBounds,
  parseChunkKey,
  readChunkKey,
} from "./chunk-geometry";
import { nonEmpty } from "@/testing/non-empty";

it("getRenderBounds holds to each of its rules", () => {
  const cases: [string, Parameters<typeof getRenderBounds>, unknown][] = [
    [
      "returns even-sized bounds with exact cell coverage",
      [0, 0, { width: 48, height: 48 }, 24],
      {
        minCol: -12,
        maxCol: 35,
        minRow: -12,
        maxRow: 35,
      },
    ],
    [
      "returns odd-sized bounds with exact cell coverage",
      [0, 0, { width: 49, height: 49 }, 24],
      {
        minCol: -12,
        maxCol: 36,
        minRow: -12,
        maxRow: 36,
      },
    ],
  ];
  for (const [rule, input, expected] of nonEmpty(cases)) {
    expect(getRenderBounds(...input), rule).toEqual(expected);
  }
});

describe("isHexWithinRenderBounds", () => {
  it("keeps max edge inclusive under half-window bounds", () => {
    expect(isHexWithinRenderBounds(35, 35, 0, 0, { width: 48, height: 48 }, 24)).toBe(true);
    expect(isHexWithinRenderBounds(36, 35, 0, 0, { width: 48, height: 48 }, 24)).toBe(false);
    expect(isHexWithinRenderBounds(37, 35, 0, 0, { width: 48, height: 48 }, 24)).toBe(false);
    expect(isHexWithinRenderBounds(35, 37, 0, 0, { width: 48, height: 48 }, 24)).toBe(false);
  });
});

describe("getChunkKeysContainingHexInRenderBoundsAnalytically", () => {
  it("derives the bounded overlapping chunk keys without scanning the cache key list", () => {
    const result = getChunkKeysContainingHexInRenderBoundsAnalytically({
      col: 23,
      row: 23,
      renderSize: { width: 48, height: 48 },
      chunkSize: 24,
      hasChunkKey: (chunkKey) => new Set(["0,0", "0,24", "24,0", "24,24", "48,48"]).has(chunkKey),
    });

    expect(result.toSorted()).toEqual(["0,0", "0,24", "24,0", "24,24"].toSorted());
  });
});

describe("chunk keys", () => {
  it("writes a chunk's start row then its start column and reads them back", () => {
    expect(chunkKeyOf(-48, 24)).toBe("-48,24");
    expect(readChunkKey(chunkKeyOf(-48, 24))).toEqual({ startRow: -48, startCol: 24 });
    expect(parseChunkKey(" 72 , 0 ")).toEqual({ startRow: 72, startCol: 0 });
  });

  it.each(["null", "", "24", "24,", ",24", ",", "1,2,3", "a,b", "Infinity,0", "NaN,0"])(
    "reads %j as no chunk, and parsing it throws",
    (chunkKey) => {
      expect(readChunkKey(chunkKey)).toBeNull();
      expect(() => parseChunkKey(chunkKey)).toThrow(`Invalid chunk key: ${chunkKey}`);
    },
  );
});
