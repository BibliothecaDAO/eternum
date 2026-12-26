import type { TerrainGeometryBuffers } from "@/three/terrain/terrain-types";

export function areaOf({ positions, indices }: Pick<TerrainGeometryBuffers, "positions" | "indices">): number {
  let area = 0;
  for (let at = 0; at < indices.length; at += 3) {
    const [a, b, c] = [indices[at]! * 3, indices[at + 1]! * 3, indices[at + 2]! * 3];
    const across = (from: number, to: number, axis: number) => positions[to + axis]! - positions[from + axis]!;
    area += (across(a, b, 2) * across(a, c, 0) - across(a, b, 0) * across(a, c, 2)) / 2;
  }
  return area;
}
