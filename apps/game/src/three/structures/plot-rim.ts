import type { StandingBuilding as Plot } from "./nature-joins";
import { getNeighborHexes } from "@bibliothecadao/types";
import { hexKey, latticeToWorld } from "../utils/hex-lattice";

type Point = { x: number; z: number };
export type Side = { key: string; edge: number; centre: Point };

export function onSide({ centre, edge }: Pick<Side, "centre" | "edge">, reach: number, along = 0) {
  const angle = (edge * Math.PI) / 3;
  const x = -Math.cos(angle),
    z = -Math.sin(angle);
  return { x: centre.x + x * reach - z * along, z: centre.z + z * reach + x * along };
}

function rim(start: Plot, left: Map<string, Plot>) {
  const plots = new Map([[hexKey(start), start]]);
  const sides: Side[] = [];
  for (const [key, plot] of plots) {
    left.delete(key);
    const centre = latticeToWorld(plot.col, plot.row);
    for (const n of getNeighborHexes(plot.col, plot.row)) {
      const other = hexKey(n);
      const next = left.get(other);
      if (next) plots.set(other, next);
      if (plots.has(other)) continue;
      const edge = (n.direction + 3) % 6;
      sides.push({ key, edge, centre });
    }
  }
  return { plots, sides };
}

export function rims(plots: readonly Plot[]) {
  const left = new Map(plots.map((p) => [hexKey(p), p]));
  const groups = [];
  for (const start of left.values()) groups.push(rim(start, left));
  return groups;
}
