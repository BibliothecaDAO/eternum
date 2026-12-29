import { onSide, rims, type Side as Edge } from "./plot-rim";
import type { StandingBuilding as Plot } from "./nature-joins";
import { BuildingType } from "@bibliothecadao/types";
import { HEX_HORIZONTAL_SPACING } from "../utils/hex-lattice";
import type { WalkableVillage } from "../terrain/village-lanes";

export const FENCE = 0.68;
export const TROUGH = 0.56;
export const SHELTER = 0.52;
export const BALL = 0.4;
type Point = { x: number; z: number };
type Side = Edge & { at: Point };

const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.z - b.z);

const halfSpan = HEX_HORIZONTAL_SPACING / 2;

export function fenceLine(joins: number, edge: number, gate: boolean) {
  const joined = (direction: number) => (joins & (1 << direction)) !== 0;
  const before = (edge + 5) % 6;
  const after = (edge + 1) % 6;
  const end = (near: number, corner: number, sign: number) => {
    if (!joined(near)) {
      const radius = FENCE + 0.02 * Math.sin(corner * 2);
      return { x: halfSpan * radius, z: (sign * radius) / 2 };
    }
    const width = 0.69;
    return { x: halfSpan * (0.5 + width), z: sign * (0.75 - width / 2) };
  };
  const middle = () => {
    if (!joined(before) && !joined(after)) return { x: FENCE, z: 0 };
    const phase = edge * 2 + (joins & 63);
    const along = 0.11 * Math.sin(phase);
    const width = 0.66 + 0.05 * Math.cos(phase);
    const bend = joined(before) === joined(after) ? 0 : joined(before) ? -along : along;
    return { x: (width + bend / 2) / halfSpan, z: along };
  };
  const posts = gate
    ? [
        { x: FENCE, z: -0.23 },
        { x: FENCE, z: 0.23 },
      ]
    : [middle()];
  const start = end(before, edge, -1),
    finish = end(after, after, 1);
  return [start, ...posts.filter((p) => gate || Math.min(distance(start, p), distance(finish, p)) > 0.25), finish];
}

function fenceSegments(sides: Side[], gate: Side, models: Map<string, number>) {
  return sides.flatMap((side) => {
    const model = models.get(side.key)!;
    const points = fenceLine(model, side.edge, side === gate).map((p) => onSide(side, p.x, p.z));
    return points.slice(1).map((b, i) => {
      const a = points[i]!;
      const dx = b.x - a.x,
        dz = b.z - a.z;
      return { side, a, dx, dz, lengthSq: dx * dx + dz * dz };
    });
  });
}

export function paddocks(board: readonly Plot[], village: Pick<WalkableVillage, "doorAt">) {
  return rims(board.filter((p) => p.category === BuildingType.Pasture)).map(({ plots, sides: edges }) => {
    const sides = edges.map((edge) => ({ ...edge, at: onSide(edge, FENCE) }));
    const byDoor = (s: Side) => distance(s.at, village.doorAt(s.centre));
    const gate = sides.sort((a, b) => byDoor(a) - byDoor(b) || a.at.x - b.at.x || a.at.z - b.at.z)[0]!;
    const rest = sides.filter((s) => s !== gate);
    const shed = rest.sort((a, b) => a.at.z - b.at.z || a.at.x - b.at.x)[0]!;
    const space = (s: Side) => Math.min(distance(s.at, gate.at), distance(s.at, shed.at));
    const trough = rest.sort((a, b) => space(b) - space(a))[0]!;
    const models = new Map<string, number>();
    for (const key of plots.keys()) {
      const feature = (s: Side) => (s.key === key ? s.edge + 1 : 0);
      const joins = sides.reduce((mask, side) => (side.key === key ? mask & ~(1 << side.edge) : mask), 63);
      models.set(key, joins | (feature(gate) << GATE) | (feature(shed) << SHED) | (feature(trough) << MANGER));
    }
    return { plots, sides, gate, shed, trough, models, rails: fenceSegments(sides, gate, models) };
  });
}

const GATE = 6,
  SHED = 9,
  MANGER = 12;
export const PADDOCK_BITS = MANGER + 3;

export function paddockEdges(model: number) {
  return model
    ? {
        gate: ((model >> GATE) & 7) - 1,
        shed: ((model >> SHED) & 7) - 1,
        trough: ((model >> MANGER) & 7) - 1,
      }
    : { gate: 4, shed: 1, trough: 3 };
}

export function paddockModels(board: readonly Plot[], village: WalkableVillage) {
  return new Map(paddocks(board, village).flatMap((run) => Array.from(run.models)));
}
