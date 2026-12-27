import { giveTestPageAnInterfaceSurface } from "@/testing/interface-surface";
import { laidOutLines } from "@/testing/laid-out-lines";
import { nonEmpty } from "@/testing/non-empty";
import { frontierDay } from "../deploy/deploy-fixture";
import { beforeEach, afterEach, expect, it, vi } from "vitest";
import { forgetCameraView, publishCameraView } from "@/three/scenes/worldmap-camera-view";
import { hudLook } from "@/three/ui/hud-look";
import { realmMarkerMeaning } from "@/ui/design-system/domain-icon-meaning";
import { FELT_CENTER } from "@/ui/config";
import { offsetToPixel, type MinimapTile } from "@/ui/features/world/components/bottom-right-panel/minimap-plan";
import type { MinimapMarker } from "@/ui/features/world/components/bottom-right-panel/minimap-markers";
import { minimapLayout, widenMap } from "./minimap-layout";
import { minimapCard } from "./minimap";

beforeEach(() => {
  frontierDay();
});
afterEach(forgetCameraView);

const tile = (col: number, row: number): MinimapTile => ({ col: col + FELT_CENTER(), row: row + FELT_CENTER() });
const markerOf = (): MinimapMarker => ({ name: "map-army", owner: "enemy" });

it.each([0.71, 0.8, 1, 1.2])("fits thirteen sites and two armies without the gates at scale %s", (scale) => {
  const tiles = Array.from({ length: 16 }, (_, i) => tile(i % 4, Math.floor(i / 4)));
  const layout = minimapLayout({
    tiles,
    deep: true,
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
  expect(card.children).toHaveLength(layout.terrain.length + 15);
  for (const badge of nonEmpty(card.children.slice(layout.terrain.length))) {
    const mark = badge.kind === "box" && badge.children[0];
    const icon = mark && mark.kind === "box" && mark.children.find((child) => child.kind === "image");
    expect(icon && icon.width * scale).toBeGreaterThanOrEqual(14);
  }
  const distances = layout.signs.flatMap(({ at }, index) =>
    layout.signs.slice(index + 1).map((other) => Math.hypot(at.x - other.at.x, at.y - other.at.y) * scale),
  );
  expect(Math.min(...nonEmpty(distances))).toBeGreaterThanOrEqual(21);
});

it("tells a strong army from a weak one, and a realm's level", () => {
  giveTestPageAnInterfaceSurface();
  const tiles = [tile(0, 0), tile(2, 0), tile(4, 0)];
  const markers: MinimapMarker[] = [
    { name: "map-army", owner: "enemy", value: "•" },
    { name: "map-army", owner: "enemy", value: "•••" },
    { name: realmMarkerMeaning(3), owner: "enemy", value: "3" },
  ];
  const layout = minimapLayout({
    tiles,
    deep: false,
    scale: 1,
    markerOf: (target) => markers[tiles.indexOf(target)] ?? null,
  });
  const card = minimapCard(hudLook("frontier", false), { layout, press: vi.fn(), drag: () => vi.fn(), wheel: vi.fn() });
  expect(
    laidOutLines(card, 248)
      .map(({ value }) => value)
      .toSorted(),
  ).toEqual(["3", "•", "•••"]);
});

it("keeps every marker at rest across a camera move and sends a shifted press to its own tile", () => {
  const tiles = [tile(0, 0), tile(1, 0), tile(2, 0), tile(1, 1), tile(1, -1), tile(2, -1), tile(3, 0), tile(4, 0)];
  const frame = () => minimapLayout({ tiles, deep: false, scale: 0.8, markerOf });
  publishCameraView({ x: 0, z: 0 }, 17);
  const layout = frame();
  expect(layout.signs).toHaveLength(tiles.length);
  publishCameraView({ x: 7, z: 0 }, 17);
  expect(frame()).toEqual(layout);
  const press = vi.fn();
  const card = minimapCard(hudLook("frontier", false), { layout, press, drag: () => vi.fn(), wheel: vi.fn() });
  for (const node of card.children) node.element?.press?.();
  expect(press).toHaveBeenCalledTimes(tiles.length);
  for (const original of nonEmpty(tiles)) {
    const target = offsetToPixel(original.col - FELT_CENTER(), original.row - FELT_CENTER());
    expect(press).toHaveBeenCalledWith(expect.objectContaining({ tile: original, target }));
  }
});

it("moves to distant land only when the whole field would be illegible", () => {
  const tiles = [tile(0, 0), tile(90, 0)];
  const frame = () => minimapLayout({ tiles, deep: false, scale: 1, markerOf });
  publishCameraView({ x: 0, z: 0 }, 17);
  expect(frame().followsCamera).toBe(true);
  expect(frame().signs.map((sign) => sign.tile)).toEqual([tiles[0]]);
  publishCameraView({ x: 90 * Math.sqrt(3), z: 0 }, 17);
  expect(frame().signs.map((sign) => sign.tile)).toEqual([tiles[1]]);
});

it("surrounds the first discovery with one ring and eases outward as the army explores", () => {
  const home = tile(0, 0);
  const first = minimapLayout({ tiles: [home], deep: false, scale: 1, markerOf });
  expect(first.terrain).toHaveLength(7);
  const next = minimapLayout({ tiles: [home, tile(1, 0), tile(2, 0)], deep: false, scale: 1, markerOf });
  const widen = widenMap(first, next)!;
  const half = widen(0.5);
  expect(half.zoom).toBeCloseTo((first.zoom + next.zoom) / 2);
  const homeX = (layout: typeof first) => layout.signs.find((sign) => sign.tile === home)!.at.x;
  expect(homeX(half)).toBeCloseTo((homeX(first) + homeX(next)) / 2);
  expect(widenMap(next, next)).toBeUndefined();
  expect(widenMap(next, first)).toBeUndefined();
});

it("draws lighter explored ground among dark hexes in the Deep even without a site", () => {
  const ground = tile(45, 80);
  const layout = minimapLayout({ tiles: [ground], deep: true, scale: 1, markerOf: () => null });
  expect(layout.terrain).toHaveLength(7);
  const card = minimapCard(hudLook("frontier", false), { layout, press: vi.fn(), drag: () => vi.fn(), wheel: vi.fn() });
  const fills = card.children.map((node) => {
    const hex = node.kind === "box" && node.children[0];
    if (!hex || hex.kind !== "box" || !hex.paint?.hexagon || !hex.paint.fill) throw new Error("Missing ground");
    return hex.paint.fill;
  });
  const known = layout.terrain.findIndex((cell) => cell.tile === ground);
  const unexplored = layout.terrain.findIndex((cell) => !cell.tile);
  expect(fills).toHaveLength(7);
  const [red, green, blue] = fills[known]!;
  expect(blue).toBeGreaterThan(red);
  expect(red).toBeGreaterThan(green);
  expect(green).toBeGreaterThan(fills[unexplored]![1]);
});
