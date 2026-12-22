import { type BlitzMapBounds, FELT_CENTER } from "@bibliothecadao/eternum";
import type Node from "three/src/nodes/core/Node.js";
import { max, smoothstep, uniform } from "three/tsl";
import { Vector3 } from "three";
import { worldHexToWorld } from "../world-origin";

const EDGE_FADE = 8;

export const blitzEdgeUniforms = () => ({
  fade: uniform(EDGE_FADE),
  hexagon: uniform(new Vector3()),
});

export type BlitzEdgeUniforms = ReturnType<typeof blitzEdgeUniforms>;

export const BLITZ_EDGE = blitzEdgeUniforms();

export function placeBlitzEdge(edge: BlitzEdgeUniforms, bounds: BlitzMapBounds | null): void {
  if (!bounds) {
    edge.hexagon.value.set(0, 0, 0);
    return;
  }
  const center = worldAt(bounds.center.col, bounds.center.row);
  edge.hexagon.value.set(center.x, center.z, bounds.steps + 0.5);
}

export const BLITZ_EDGE_DARKEN = 0.8;

export function beyondBlitzEdge(at: Node<"vec2">, edge: BlitzEdgeUniforms): Node<"float"> {
  const offset = at.sub(edge.hexagon.xy);
  const q = offset.x.mul(Math.sqrt(3) / 3).sub(offset.y.div(3));
  const r = offset.y.mul(2 / 3);
  const steps = max(q.abs(), r.abs(), q.add(r).abs());
  return smoothstep(0, edge.fade.max(0.05), steps.sub(edge.hexagon.z).max(0).mul(1.5));
}

function worldAt(col: number, row: number): { x: number; z: number } {
  return worldHexToWorld(col - FELT_CENTER(), row - FELT_CENTER());
}
