import { nonEmpty } from "@/testing/non-empty";
import { RealmLevels } from "@bibliothecadao/types";
import gsap from "gsap";
import { expect, it } from "vitest";
import { createHexceptionVillage, getLocalHexDisk } from "../scenes/hexception-terrain";
import { TERRAIN_HEX_CORNER_OFFSETS } from "./terrain-coordinates";
import { TerrainVillageMap } from "./terrain-village-map";
import { cornerKey } from "./village-lanes";
import { latticeToWorld } from "../utils/hex-lattice";

it("connects the gate and each door once without circling the plots", () => {
  const castle = { col: 0, row: 0 };
  const built = getLocalHexDisk(castle, 2)
    .slice(1)
    .map((plot, i) => ({ ...plot, facing: i % 6 }));
  const roads = (plots: typeof built) =>
    createHexceptionVillage({ castle, boardRadius: 3, built: plots, paved: [castle, ...plots], wild: [], paving: 2 });
  const village = roads(built);
  expect(village.roads).toEqual(roads([...built].reverse()).roads);

  const reached = new Set([village.castleDoor]);
  let links = 0;
  for (const point of reached) {
    links += point.links.length;
    for (const next of point.links) reached.add(next);
  }
  expect(reached.has(village.gateDoor)).toBe(true);
  expect(links).toBe(2 * (reached.size - 1));
  for (const { col, row, facing } of nonEmpty(built)) {
    const at = latticeToWorld(col, row);
    const offset = TERRAIN_HEX_CORNER_OFFSETS[(1 + facing) % 6]!;
    const door = village.streets.get(cornerKey({ x: at.x + offset.x, z: at.z + offset.z }));
    expect(reached.has(door!)).toBe(true);
  }
});

it("continues yards and grain through the middle of a shared edge and restores grass when cleared", () => {
  const castle = { col: 0, row: 0 };
  const east = { col: 1, row: 0, facing: 0 };
  const next = { col: 2, row: 0, facing: 0 };
  const surface = new TerrainVillageMap();
  const draw = (built: (typeof east)[], paved: (typeof east)[]) => {
    const village = createHexceptionVillage({
      castle,
      boardRadius: 3,
      built,
      paved: [castle, ...paved],
      wild: [],
      paving: 2,
    });
    surface.write(village);
    const { data, width } = surface.texture.image;
    const x = Math.floor(width * (0.5 + latticeToWorld(1.5, 0).x / surface.span.value));
    const start = 4 * ((width * width) / 2 + x);
    if (!(data instanceof Uint8Array)) throw new Error("Missing village pixels");
    return [data[start], data[start + 2]];
  };
  expect(draw([east, next], [east, next])).toEqual([255, 0]);
  expect(draw([east, next], [])).toEqual([0, 255]);
  expect(draw([], [])).toEqual([0, 0]);
  surface.dispose();
});

it("paves only on the upgrade to Kingdom and cancels the sweep on a still view", () => {
  const surface = new TerrainVillageMap();
  const castle = { col: 0, row: 0 };
  const village = createHexceptionVillage({
    castle,
    boardRadius: 3,
    built: [],
    paved: [castle],
    wild: [],
    paving: RealmLevels.Kingdom,
  });
  surface.write({ ...village, paving: RealmLevels.City }, true);
  expect(surface.paving.value).toBe(0);
  expect(gsap.getTweensOf(surface.paving)).toHaveLength(0);
  surface.write(village, true);
  const [sweep] = gsap.getTweensOf(surface.paving);
  sweep!.progress(0.5);
  expect(surface.paving.value).toBeCloseTo(0.5);
  surface.write(village, false);
  expect(surface.paving.value).toBe(1);
  expect(gsap.getTweensOf(surface.paving)).toHaveLength(0);
  surface.write({ ...village, paving: RealmLevels.Empire }, true);
  expect(surface.paving.value).toBe(1);
  expect(gsap.getTweensOf(surface.paving)).toHaveLength(0);
  surface.dispose();
});
