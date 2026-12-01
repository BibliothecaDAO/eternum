import { afterEach, describe, expect, it } from "vitest";
import { setWorldOrigin, worldOrigin } from "../world-origin";
import { biomeMapTexel } from "./terrain-biome-map";
import { terrainHexToWorld } from "./terrain-coordinates";
import { TerrainVillageMap, VILLAGE_CELL, VILLAGE_PAVED } from "./terrain-village-map";

describe("the village map", () => {
  afterEach(() => setWorldOrigin({ col: 0, row: 0 }));

  it.each([
    { col: 0, row: 0 },
    { col: 2_147_483_648, row: 2_147_483_584 },
  ])("puts the castle and the gate where the terrain draws them, with the map's origin at %o", (anchor) => {
    setWorldOrigin(anchor);
    const origin = worldOrigin();
    const castle = { col: origin.col + 10, row: origin.row + 12 };
    const map = new TerrainVillageMap();

    map.write(
      { centre: castle, gate: { x: 0, z: 2 }, paving: 1, cells: [{ ...castle, lanes: 0b101, paved: true }] },
      origin,
    );

    const drawn = terrainHexToWorld(castle.col, castle.row);
    expect(map.centre.value.x).toBeCloseTo(drawn.x, 5);
    expect(map.centre.value.y).toBeCloseTo(drawn.z, 5);
    expect(map.gate.value.x).toBeCloseTo(drawn.x, 5);
    expect(map.gate.value.y).toBeCloseTo(drawn.z + 2, 5);
    const texel = biomeMapTexel(castle.col - origin.col, castle.row - origin.row) * 4;
    const texels = map.texture.image.data as Uint8Array;
    expect([texels[texel], texels[texel + 1]]).toEqual([VILLAGE_CELL | VILLAGE_PAVED, 0b101]);
    map.dispose();
  });
});
