import { describe, expect, it } from "vitest";
import { resolveTerrainPresentationBounds } from "./worldmap-terrain-bounds-policy";

describe("resolveTerrainPresentationBounds", () => {
  const baseInput = {
    startRow: 0,
    startCol: 0,
    renderSize: { width: 10, height: 10 },
    chunkSize: 10,
  };

  it("padded bounds include edge hex extents", () => {
    const bounds = resolveTerrainPresentationBounds(baseInput);

    // getRenderBounds with startRow=0, startCol=0, width=10, height=10, chunkSize=10:
    //   chunkCenter = (5, 5), minCol = 5 - 5 = 0, maxCol = 0 + 10 - 1 = 9
    //   minRow = 5 - 5 = 0, maxRow = 0 + 10 - 1 = 9
    // With default hexPadding=2, totalExpansion = 1 + 2 = 3
    // So padded: minCol = 0 - 3 = -3, maxCol = 9 + 3 = 12
    expect(bounds.minCol).toBe(-3);
    expect(bounds.maxCol).toBe(12);
    expect(bounds.minRow).toBe(-3);
    expect(bounds.maxRow).toBe(12);
  });

  it("padded bounds include required terrain height margin", () => {
    const bounds = resolveTerrainPresentationBounds(baseInput);

    expect(bounds.minY).toBe(-1);
    expect(bounds.maxY).toBe(10);
  });

  it("prepared terrain bounds remain conservative for ocean-heavy windows", () => {
    // Ocean-heavy windows may have fewer hexes but the bounds should still be
    // padded conservatively based on geometry, not content.
    const oceanInput = {
      startRow: 100,
      startCol: 100,
      renderSize: { width: 48, height: 48 },
      chunkSize: 48,
    };
    const bounds = resolveTerrainPresentationBounds(oceanInput);

    // chunkCenter = (124, 124), minCol = 124 - 24 = 100, maxCol = 100 + 48 - 1 = 147
    // totalExpansion = 3
    expect(bounds.minCol).toBe(100 - 3);
    expect(bounds.maxCol).toBe(147 + 3);
    expect(bounds.minRow).toBe(100 - 3);
    expect(bounds.maxRow).toBe(147 + 3);
  });

  it("custom hexPadding and heightRange are respected", () => {
    const bounds = resolveTerrainPresentationBounds({
      ...baseInput,
      hexPadding: 5,
      heightRange: [-10, 50],
    });

    // totalExpansion = 1 + 5 = 6
    // raw minCol = 0, raw maxCol = 9
    expect(bounds.minCol).toBe(0 - 6);
    expect(bounds.maxCol).toBe(9 + 6);
    expect(bounds.minRow).toBe(0 - 6);
    expect(bounds.maxRow).toBe(9 + 6);
    expect(bounds.minY).toBe(-10);
    expect(bounds.maxY).toBe(50);
  });
});
