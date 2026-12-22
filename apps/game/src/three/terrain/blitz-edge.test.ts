import { expect, it, vi } from "vitest";
import { configManager } from "@bibliothecadao/eternum";
import { worldHexToWorld } from "../world-origin";
import { blitzEdgeUniforms, placeBlitzEdge } from "./blitz-edge";

const MAP_CENTER = 1_000;

it("draws the Blitz map's hexagon around its center, half a step past its last tile", () => {
  vi.spyOn(configManager, "getMapCenter").mockReturnValue(MAP_CENTER);
  const edge = blitzEdgeUniforms();
  const center = { col: MAP_CENTER + 3, row: MAP_CENTER + 4 };
  placeBlitzEdge(edge, { center, steps: 24 });
  const at = worldHexToWorld(3, 4);
  expect(edge.hexagon.value.toArray()).toEqual([at.x, at.z, 24.5]);
  placeBlitzEdge(edge, null);
  expect(edge.hexagon.value.z).toBe(0);
});
