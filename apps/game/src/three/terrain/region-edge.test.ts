import { describe, expect, it } from "vitest";
import {
  configManager,
  expeditionRegionSquare,
  insideExpeditionRegion,
  readExpeditionRules,
} from "@bibliothecadao/eternum";
import { frontierDay } from "@/ui/features/frontier/deploy/deploy-fixture";
import { FELT_CENTER } from "@/ui/config";
import { nonEmpty } from "@/testing/non-empty";
import { worldHexToWorld } from "../world-origin";
import { placeHexagonEdge, placeRegionEdge, regionEdgeUniforms } from "./region-edge";

const { store } = frontierDay();
configManager.setActiveGame(1);
configManager.setStore(store);
const SPACING = readExpeditionRules(store, 1)!.spacing;

const drawnEdge = () => {
  const edge = regionEdgeUniforms();
  placeRegionEdge(edge, SPACING);
  return edge;
};

const isWithinDrawnSquare = (edge: ReturnType<typeof drawnEdge>, col: number, row: number) => {
  const at = worldHexToWorld(col - FELT_CENTER(), row - FELT_CENTER());
  const x = at.x - edge.corner.value.x;
  const z = at.z - edge.corner.value.y;
  return x > 0 && x < edge.size.value.x && z > 0 && z < edge.size.value.y;
};

describe("the region edge drawn on the map", () => {
  const region = {
    col: Math.floor(FELT_CENTER() / SPACING) * SPACING,
    row: Math.floor(FELT_CENTER() / SPACING) * SPACING,
  };
  const { first, last } = expeditionRegionSquare(SPACING);
  const origin = { col: region.col + first, row: region.row + first };

  it("leaves every tile an order may reach inside it and puts the next tile past each side beyond it", () => {
    const edge = drawnEdge();
    const span = Array.from({ length: last - first + 3 }, (_, index) => first - 1 + index);
    const tiles = nonEmpty(
      span.flatMap((row) => span.map((col) => ({ col: region.col + col, row: region.row + row }))),
    );
    expect(tiles.map((tile) => isWithinDrawnSquare(edge, tile.col, tile.row))).toEqual(
      tiles.map((tile) => insideExpeditionRegion({ spacing: SPACING }, origin, { ...tile, alt: false })),
    );
  });

  it("repeats one region over, so every region's square is drawn", () => {
    const edge = drawnEdge();
    const across = worldHexToWorld(SPACING, SPACING);
    const home = worldHexToWorld(0, 0);
    expect(edge.period.value.x).toBeCloseTo(across.x - home.x, 9);
    expect(edge.period.value.y).toBeCloseTo(across.z - home.z, 9);
  });

  it("draws the Blitz map's hexagon around its center, half a step past its last tile", () => {
    const edge = regionEdgeUniforms();
    const center = { col: FELT_CENTER() + 3, row: FELT_CENTER() + 4 };
    placeHexagonEdge(edge, { center, steps: 24 });
    const at = worldHexToWorld(3, 4);
    expect(edge.hexagon.value.toArray()).toEqual([at.x, at.z, 24.5]);
    placeHexagonEdge(edge, null);
    expect(edge.hexagon.value.z).toBe(0);
  });

  it("draws no edge in a game without regions", () => {
    const edge = regionEdgeUniforms();
    placeRegionEdge(edge, SPACING);
    placeRegionEdge(edge, null);
    expect(edge.on.value).toBe(0);
  });
});
