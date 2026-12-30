import { TileOccupier } from "@bibliothecadao/types";
import { nonEmpty } from "@/testing/non-empty";
import { frontierDay } from "../deploy/deploy-fixture";
import { beforeEach, afterEach, expect, it, vi } from "vitest";
import { forgetCameraView, publishCameraView } from "@/three/scenes/worldmap-camera-view";
import { hudLook } from "@/three/ui/hud-look";
import { FELT_CENTER } from "@/ui/config";
import { offsetToPixel, type MinimapTile } from "@/ui/features/world/components/bottom-right-panel/minimap-plan";
import type { MinimapMarker } from "@/ui/features/world/components/bottom-right-panel/minimap-markers";
import { minimapLayout, RADIUS } from "./minimap-layout";
import { minimapCard } from "./minimap";

beforeEach(() => {
  frontierDay();
});
afterEach(forgetCameraView);

const tile = (col: number, row: number): MinimapTile => ({ col: col + FELT_CENTER(), row: row + FELT_CENTER() });
const rules = { spacing: 100 };
const markerOf = (): MinimapMarker => ({ name: "map-army", owner: "enemy" });

it.each([0.71, 0.8, 1, 1.2])("fits thirteen sites and two armies without the gates at scale %s", (scale) => {
  const tiles = Array.from({ length: 16 }, (_, i) => tile((i % 4) - 1, Math.floor(i / 4) - 1));
  const layout = minimapLayout({
    deep: null,
    rules,
    tiles,
    layer: 3,
    scale,
    markerOf: (target) => {
      const index = tiles.indexOf(target);
      if (index === 15) return { name: "portal", owner: "nobody" };
      return index < 2 ? markerOf() : { name: "spire", owner: "nobody" };
    },
  });
  expect(layout.signs).toHaveLength(15);
  expect(layout.signs.map((sign) => sign.tile)).not.toContain(tiles[15]);
  const card = minimapCard(hudLook("frontier", false), { layout, press: vi.fn(), drag: () => vi.fn(), wheel: vi.fn() });
  const [frame, ...tilesAfterFrame] = card.children;
  expect(frame?.kind === "box" && frame.paint?.hexagon).toBe(true);
  expect(tilesAfterFrame).toHaveLength(layout.terrain.length + 15);
  for (const [index, badge] of nonEmpty(tilesAfterFrame.slice(layout.terrain.length).entries())) {
    const sign = layout.signs[index]!;
    const cell = layout.terrain.find(({ tile }) => tile === sign.tile)!;
    expect(sign.at).toEqual(cell.at);
    if (badge.kind !== "box") throw new Error("Missing marker");
    expect(badge.offset![0] + badge.width! / 2).toBeCloseTo(RADIUS + cell.at.x);
    expect(badge.offset![1] + badge.height! / 2).toBeCloseTo(RADIUS + cell.at.y);
    const mark = badge.children[0];
    const icon = mark && mark.kind === "box" && mark.children.find((child) => child.kind === "image");
    expect(icon && icon.url).toMatch(/^data:image\/svg\+xml,/);
    expect(icon && icon.width * scale).toBeGreaterThanOrEqual(14);
  }
  const distances = layout.signs.flatMap(({ at }, index) =>
    layout.signs.slice(index + 1).map((other) => Math.hypot(at.x - other.at.x, at.y - other.at.y) * scale),
  );
  expect(Math.min(...nonEmpty(distances))).toBeGreaterThanOrEqual(21);
});

it.each([10, 17, 34])(
  "keeps all six ground corners inside the drawn gold frame during a pan at distance %i",
  (distance) => {
    publishCameraView({ x: 0.4, z: -0.6 }, distance);
    const layout = minimapLayout({ deep: null, rules, tiles: [], layer: 3, scale: 1, markerOf });
    const card = minimapCard(hudLook("frontier", false), {
      layout,
      press: vi.fn(),
      drag: () => vi.fn(),
      wheel: vi.fn(),
    });
    const [frame, ...cells] = card.children;
    if (frame?.kind !== "box") throw new Error("Missing frame");
    const inside = frame.width! / 2 - frame.paint!.borderWidth!;
    const edges = nonEmpty(cells).flatMap((cell, index) => {
      const hex = cell.kind === "box" && cell.children[0];
      if (!hex || hex.kind !== "box") throw new Error("Missing hex");
      const { x, y } = layout.terrain[index]!.at;
      return Array.from({ length: 6 }, (_, i) => {
        const angle = (i * Math.PI) / 3;
        return x * Math.cos(angle) + y * Math.sin(angle) + hex.width! / 2;
      });
    });
    expect(Math.max(...edges)).toBeLessThan(inside);
  },
);

it("tracks a camera move and sends a marker press to its own tile", () => {
  const tiles = [tile(0, 0), tile(1, 0), tile(2, 0), tile(1, 1), tile(1, -1), tile(2, -1), tile(-1, 0), tile(0, 1)];
  const frame = () => minimapLayout({ deep: null, rules, tiles, layer: 0, scale: 0.8, markerOf });
  publishCameraView({ x: 0, z: 0 }, 17);
  const layout = frame();
  expect(layout.signs).toHaveLength(tiles.length);
  publishCameraView({ x: 7, z: 0 }, 17);
  expect(frame().center).toEqual({ x: 49, y: 0 });
  const press = vi.fn();
  const card = minimapCard(hudLook("frontier", false), { layout, press, drag: () => vi.fn(), wheel: vi.fn() });
  for (const node of card.children) node.element?.press?.();
  expect(press).toHaveBeenCalledTimes(tiles.length);
  for (const original of nonEmpty(tiles)) {
    const target = offsetToPixel(original.col - FELT_CENTER(), original.row - FELT_CENTER());
    expect(press).toHaveBeenCalledWith(expect.objectContaining({ tile: original, target }));
  }
});

it("follows the camera to distant land", () => {
  const tiles = [tile(0, 0), tile(90, 0)];
  const frame = () => minimapLayout({ deep: null, rules, tiles, layer: 0, scale: 1, markerOf });
  publishCameraView({ x: 0, z: 0 }, 17);
  expect(frame().signs.map((sign) => sign.tile)).toEqual([tiles[0]]);
  publishCameraView({ x: 90 * Math.sqrt(3), z: 0 }, 17);
  expect(frame().signs.map((sign) => sign.tile)).toEqual([tiles[1]]);
});

it.each([0, 1, 2, 3] as const)("fits signs to their ground when zooming out on layer %i", (layer) => {
  const frame = () => minimapLayout({ deep: null, rules, tiles: [tile(0, 0)], layer, scale: 1, markerOf });
  publishCameraView({ x: 0, z: 0 }, 17);
  const near = frame();
  publishCameraView({ x: 0, z: 0 }, 34);
  const far = frame();
  expect(far.zoom).toBeCloseTo(near.zoom / 2);
  expect(far.terrain.length).toBeGreaterThan(near.terrain.length);
  expect(far.radius).toBeLessThan(near.radius);
  expect(far.signs).toEqual(near.signs);
});

it.each([0, 1, 2, 3] as const)("projects the same ring borders as the ground on layer %i", (layer) => {
  const frame = (distance: number, x: number) =>
    minimapLayout({
      deep: null,
      rules,
      layer,
      tiles: [],
      markerOf,
      scale: 1,
      camera: { origin: { col: 50 - FELT_CENTER(), row: 50 - FELT_CENTER() }, target: { x, z: 0 }, distance },
    });
  const wide = frame(34, 0);
  if (layer === 3) {
    expect(wide.rings).toEqual([]);
    return;
  }
  expect(wide.rings).toHaveLength(66);
  const border = nonEmpty(wide.rings)[0]!;
  const shifted = frame(34, 1);
  expect(shifted.rings[0]!.from.x).toBeCloseTo(border.from.x - 7 * wide.zoom);
  expect(frame(17, 0).rings).toEqual([]);
});

it("draws lighter explored ground among dark hexes in the Deep even without a site", () => {
  const ground = tile(0, 0);
  const centre = { col: ground.col - 14, row: ground.row };
  const deep = { centre, ringSpacing: 5, edge: 15, troopsLostByRing: [400, 300, 200, 100] };
  const layout = minimapLayout({ deep, rules, tiles: [ground], layer: 3, scale: 1, markerOf: () => null });
  expect(layout.terrain.some(({ tile }) => tile === ground)).toBe(true);
  const card = minimapCard(hudLook("frontier", false), { layout, press: vi.fn(), drag: () => vi.fn(), wheel: vi.fn() });
  const fills = card.children.slice(1).map((node) => {
    const hex = node.kind === "box" && node.children[0];
    if (!hex || hex.kind !== "box" || !hex.paint?.hexagon || !hex.paint.fill) throw new Error("Missing ground");
    return hex.paint.fill;
  });
  const known = layout.terrain.findIndex((cell) => cell.tile === ground);
  const unexplored = layout.terrain.findIndex((cell) => !cell.tile);
  expect(fills).toHaveLength(43);
  for (const channel of [0, 1, 2] as const) expect(fills[known]![channel]).toBeGreaterThan(fills[unexplored]![channel]);
});

it("keeps the first unknown tile after the last ring black on the Surface", () => {
  const layout = minimapLayout({
    deep: null,
    rules,
    tiles: [],
    layer: 0,
    scale: 1,
    markerOf,
    camera: {
      origin: { col: 50 - FELT_CENTER(), row: 50 - FELT_CENTER() },
      target: { x: 16 * Math.sqrt(3), z: 0 },
      distance: 17,
    },
  });
  const card = minimapCard(hudLook("frontier", false), { layout, press: vi.fn(), drag: () => vi.fn(), wheel: vi.fn() });
  const middle = layout.terrain.findIndex(({ at }) => Math.abs(at.x) < 0.01 && Math.abs(at.y) < 0.01);
  const box = card.children[middle + 1]!;
  const hex = box.kind === "box" && box.children[0];
  if (!hex || hex.kind !== "box" || !hex.paint?.fill) throw new Error("Missing ground");
  const [r, g, b] = hex.paint.fill;
  expect(g).toBe(r);
  expect(b).toBe(r);
  expect(r).toBeLessThan(0.05);
  expect(layout.terrain.some(({ dark }) => !dark)).toBe(true);
});

it.each([0, 1, 2] as const)("uncovers all explored tiles in the Dark on layer %i", (layer) => {
  const row = 50 + layer * 100;
  const army = { col: 66, row, biome: 3, occupier_type: TileOccupier.ExplorerKnightT1 };
  const beast = { col: 67, row, biome: 3, occupier_type: TileOccupier.Beasts };
  const view = (tiles: MinimapTile[]) =>
    minimapLayout({
      deep: null,
      rules,
      tiles,
      layer,
      scale: 1,
      markerOf,
      camera: {
        origin: { col: 50 - FELT_CENTER(), row: row - FELT_CENTER() },
        target: { x: 16 * Math.sqrt(3), z: 0 },
        distance: 17,
      },
    }).terrain;
  const before = view([army, beast]);
  expect(before.find((c) => c.tile === army)?.dark).toBe("open");
  expect(before.find((c) => c.tile === beast)?.dark).toBe("open");
  expect(view([beast]).find((c) => Math.hypot(c.at.x, c.at.y) < 0.01)?.dark).toBe("covered");
});
