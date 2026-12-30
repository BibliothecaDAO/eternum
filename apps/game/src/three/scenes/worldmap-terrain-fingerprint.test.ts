import { describe, expect, it } from "vitest";

import { createWorldmapTerrainFingerprint } from "./worldmap-terrain-fingerprint";

describe("createWorldmapTerrainFingerprint", () => {
  it("changes when biome identity changes at the same hex", () => {
    const ocean = createWorldmapTerrainFingerprint([{ col: 10, row: 10, biomeKey: "Ocean" }]);
    const forest = createWorldmapTerrainFingerprint([{ col: 10, row: 10, biomeKey: "TemperateRainForest" }]);

    expect(ocean).not.toBe(forest);
  });

  it("changes when terrain occupancy adds or removes a structure pad", () => {
    const open = createWorldmapTerrainFingerprint([{ col: 1, row: 1, biomeKey: "Grassland", occupied: false }]);
    const occupied = createWorldmapTerrainFingerprint([{ col: 1, row: 1, biomeKey: "Grassland", occupied: true }]);

    expect(open).not.toBe(occupied);
  });
});
