import { FLAT_TERRAIN_SURFACE } from "@/three/terrain/terrain-surface";
import { LAND_EDGE_HEX } from "@/tokens";
import { Color, type Mesh, Scene } from "three";
import { expect, it } from "vitest";
import { PlotEdgeLayer } from "./plot-edge-layer";

const EAST = Math.sqrt(3);

it("draws each edge midway to its neighbour, green when liked, red under a cross when not, and none once cleared", () => {
  const scene = new Scene();
  const layer = new PlotEdgeLayer(scene, FLAT_TERRAIN_SURFACE);
  const plot = { x: 0, z: 0 };
  layer.draw([
    { plot, beside: { x: EAST, z: 0 }, liked: true },
    { plot, beside: { x: -EAST, z: 0 }, liked: false },
  ]);
  const { geometry } = scene.getObjectByName("plot-edges") as Mesh;
  const [position, colour] = ["position", "color"].map((name) => geometry.getAttribute(name));
  const edgeAt = (first: number) => ({
    x: [0, 1, 2, 3].reduce((sum, corner) => sum + position.getX(first + corner), 0) / 4,
    colour: new Color().fromBufferAttribute(colour, first).getHex(),
  });
  expect(edgeAt(0)).toEqual({ x: expect.closeTo(EAST / 2, 5), colour: new Color(LAND_EDGE_HEX.strong).getHex() });
  expect(edgeAt(4)).toEqual({ x: expect.closeTo(-EAST / 2, 5), colour: new Color(LAND_EDGE_HEX.weak).getHex() });
  expect(position.count - 4).toBe(3 * 4);
  layer.draw([]);
  expect(layer.edgeCount()).toBe(0);
});
