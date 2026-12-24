import { ActionType } from "@bibliothecadao/eternum";
import { FLAT_TERRAIN_SURFACE } from "@/three/terrain/terrain-surface";
import { nonEmpty } from "@/testing/non-empty";
import { Color, Mesh, Scene } from "three";
import { expect, it } from "vitest";
import { ReachEdgeLayer, type ReachTile } from "./reach-edge-layer";
import { HIGHLIGHT_LAYER_PALETTES } from "./worldmap-interaction-palette";

const EAST = Math.sqrt(3);

const drawn = (tiles: ReachTile[]) => {
  const scene = new Scene();
  const layer = new ReachEdgeLayer(scene, FLAT_TERRAIN_SURFACE);
  layer.draw(tiles);
  const { geometry } = scene.getObjectByName("reach-edges") as Mesh;
  const [position, colour] = ["position", "color"].map((name) => geometry.getAttribute(name));
  const points = Array.from({ length: position.count }, (_, at) => ({
    x: position.getX(at),
    z: position.getZ(at),
    colour: new Color().fromBufferAttribute(colour, at).getHex(),
  }));
  return { layer, points };
};

it("edges a reach round its outside alone: two tiles side by side share no line between them", () => {
  const { layer, points } = drawn([
    { x: 0, z: 0, actionType: ActionType.Move },
    { x: EAST, z: 0, actionType: ActionType.Move },
  ]);
  expect(layer.sideCount()).toBe(10);
  expect(nonEmpty(points).filter(({ x, z }) => Math.abs(x - EAST / 2) < 0.1 && Math.abs(z) < 0.3)).toEqual([]);
  layer.draw([]);
  expect(layer.sideCount()).toBe(0);
});

it("keeps an attack apart from the tiles to walk on with its own colour all round it", () => {
  const { layer, points } = drawn([
    { x: 0, z: 0, actionType: ActionType.Move },
    { x: EAST, z: 0, actionType: ActionType.Attack },
  ]);
  expect(layer.sideCount()).toBe(11);
  const red = points.filter(({ colour }) => colour === HIGHLIGHT_LAYER_PALETTES.attack.routeColor);
  expect(red).toHaveLength(24);
  expect(nonEmpty(red).filter(({ x }) => x < EAST / 2)).toEqual([]);
});
