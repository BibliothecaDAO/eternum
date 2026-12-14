import { expeditionRegionSquare, type BlitzMapBounds } from "@bibliothecadao/eternum";
import { FELT_CENTER } from "@/ui/config";
import type Node from "three/src/nodes/core/Node.js";
import { float, max, min, smoothstep, uniform, vec2 } from "three/tsl";
import { Vector2, Vector3 } from "three";
import { worldHexToWorld, worldOrigin } from "../world-origin";

const EDGE_FADE = 8;

export const regionEdgeUniforms = () => ({
  on: uniform(0, "float"),
  corner: uniform(new Vector2()),
  size: uniform(new Vector2(1, 1)),
  period: uniform(new Vector2(1, 1)),
  fade: uniform(EDGE_FADE),
  hexagon: uniform(new Vector3()),
});

export type RegionEdgeUniforms = ReturnType<typeof regionEdgeUniforms>;

export const REGION_EDGE = regionEdgeUniforms();

export function placeRegionEdge(edge: RegionEdgeUniforms, spacing: number | null): void {
  edge.on.value = spacing ? 1 : 0;
  if (!spacing) return;
  const { first, last } = expeditionRegionSquare(spacing);
  const region = nearestRegionStart(spacing);
  const evenRow = region.row + first + (Math.abs(region.row + first - FELT_CENTER()) % 2);
  const at = (col: number, row: number) => worldAt(region.col + col, row);
  const west = halfway(at(first, evenRow + 1).x, at(first - 1, evenRow).x);
  const east = halfway(at(last, evenRow).x, at(last + 1, evenRow + 1).x);
  const north = halfway(at(first, region.row + first).z, at(first, region.row + first - 1).z);
  const south = halfway(at(first, region.row + last).z, at(first, region.row + last + 1).z);
  edge.corner.value.set(west, north);
  edge.size.value.set(east - west, south - north);
  edge.period.value.set(
    at(first + spacing, evenRow).x - at(first, evenRow).x,
    at(first, evenRow + spacing).z - at(first, evenRow).z,
  );
}

export function placeHexagonEdge(edge: RegionEdgeUniforms, bounds: BlitzMapBounds | null): void {
  if (!bounds) {
    edge.hexagon.value.set(0, 0, 0);
    return;
  }
  const center = worldAt(bounds.center.col, bounds.center.row);
  edge.hexagon.value.set(center.x, center.z, bounds.steps + 0.5);
}

export const REGION_END_DARKEN = 0.8;

export function hexagonBeyondEdge(at: Node<"vec2">, edge: RegionEdgeUniforms): Node<"float"> {
  const offset = at.sub(edge.hexagon.xy);
  const q = offset.x.mul(Math.sqrt(3) / 3).sub(offset.y.div(3));
  const r = offset.y.mul(2 / 3);
  const steps = max(q.abs(), r.abs(), q.add(r).abs());
  return smoothstep(0, edge.fade.max(0.05), steps.sub(edge.hexagon.z).max(0).mul(1.5));
}

export function regionBeyondEdge(at: Node<"vec2">, edge: RegionEdgeUniforms): Node<"float"> {
  const local = at.sub(edge.corner).mod(edge.period).add(edge.period).mod(edge.period);
  const past = (axis: "x" | "y") =>
    local[axis]
      .greaterThan(edge.size[axis])
      .select(min(local[axis].sub(edge.size[axis]), edge.period[axis].sub(local[axis])), float(0));
  return smoothstep(0, edge.fade.max(0.05), vec2(past("x"), past("y")).length());
}

const halfway = (a: number, b: number) => (a + b) / 2;

function nearestRegionStart(spacing: number): { col: number; row: number } {
  const origin = worldOrigin();
  const regionOf = (value: number) => Math.floor((value + FELT_CENTER()) / spacing) * spacing;
  return { col: regionOf(origin.col), row: regionOf(origin.row) };
}

function worldAt(col: number, row: number): { x: number; z: number } {
  return worldHexToWorld(col - FELT_CENTER(), row - FELT_CENTER());
}
