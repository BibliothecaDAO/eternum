import { it, expect } from "vitest";
import { createHexceptionVillage } from "../scenes/hexception-terrain";
import { latticeToWorld } from "../utils/hex-lattice";
import { TerrainVillageMap } from "./terrain-village-map";

it("keeps a deep channel across both joins and restores the banks when the middle Pond goes", () => {
  const surface = new TerrainVillageMap();
  const village = createHexceptionVillage({
    castle: { col: 0, row: 0 },
    boardRadius: 3,
    built: [],
    paved: [],
    wild: [],
    paving: 2,
  });
  const draw = (columns: number[]) => {
    surface.write({ ...village, ponds: columns.map((col) => latticeToWorld(col, 0)) });
    const { data, width } = surface.texture.image;
    if (!(data instanceof Uint8Array)) throw new Error("Missing village pixels");
    return [-1, -0.5, 0, 0.5, 1].map((col) => {
      const x = Math.floor(width * (0.5 + latticeToWorld(col, 0).x / surface.span.value));
      return data[4 * ((width * width) / 2 + x) + 3]!;
    });
  };
  const joined = draw([-1, 0, 1]);
  expect(joined.map((depth) => depth > 200)).toEqual([true, true, true, true, true]);
  expect(draw([-1, 1]).map((depth) => depth > 127)).toEqual([true, false, false, false, true]);
  expect(draw([])).toEqual([0, 0, 0, 0, 0]);
  surface.dispose();
});

it.each([1, 2, 3, 4])("continues the gate road beyond the south edge at radius %i", (boardRadius) => {
  const surface = new TerrainVillageMap();
  const village = createHexceptionVillage({
    castle: { col: 10, row: 10 },
    boardRadius,
    built: [],
    paved: [],
    wild: [],
    paving: 2,
  });
  surface.write(village);
  const { data, width } = surface.texture.image;
  const edge = Array.from(data!.slice(-width * 4)).filter((_, i) => i % 4 === 1);
  expect(edge[width / 2]).toBeGreaterThan(150);
  expect(edge[0]).toBe(0);
  expect(edge[width - 1]).toBe(0);
  surface.dispose();
});
