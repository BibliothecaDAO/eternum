import type { BuildingType } from "@bibliothecadao/types";
import { latticeToWorld } from "../utils/hex-lattice";
import { TERRAIN_HEX_CORNER_OFFSETS, terrainHexToWorld } from "./terrain-coordinates";
import type { TerrainVillage } from "./terrain-types";

interface HexCell {
  readonly col: number;
  readonly row: number;
}

export interface VillagePet {
  readonly id: bigint;
  readonly kind: number;
  readonly looks: bigint;
}

export interface VillagePlot extends HexCell {
  readonly category: BuildingType;
  readonly facing: number;
  readonly boost: number;
  readonly affinity: number;
  readonly fill: number;
  readonly pets: readonly VillagePet[];
  readonly paused: boolean;
  readonly full: boolean;
}

export interface VillageLife {
  readonly waiting?: VillagePet;
  readonly plots: readonly VillagePlot[];
  readonly cart: boolean;
}

interface VillageLaneInput {
  readonly board: readonly HexCell[];
  readonly castle: HexCell;
  readonly built: readonly HexCell[];
  readonly paved: readonly HexCell[];
  readonly wild: readonly HexCell[];
  readonly gate: Corner;
}

interface Corner {
  readonly x: number;
  readonly z: number;
}

export const VILLAGE_PATH = { halfWidth: 0.09, swing: 0.012, kerb: 0.022 } as const;
export const VILLAGE_PATH_REACH = VILLAGE_PATH.halfWidth + VILLAGE_PATH.swing;
export const VILLAGE_GATE_ROAD = { halfWidth: 0.17, length: 4 } as const;

const SHARED_EDGE_COST = 0.35;
const WILD_EDGE_COST = 8;

export interface StreetCorner extends Corner {
  readonly links: StreetCorner[];
}

export interface WalkableVillage extends TerrainVillage {
  readonly castleDoor: StreetCorner;
  readonly gateDoor: StreetCorner;
  readonly streets: ReadonlyMap<string, StreetCorner>;
}

export function plotFront(plot: VillagePlot) {
  const centre = latticeToWorld(plot.col, plot.row);
  const direction = TERRAIN_HEX_CORNER_OFFSETS[(1 + plot.facing) % TERRAIN_HEX_CORNER_OFFSETS.length]!;
  return { centre, direction };
}

export function villageLanes({ board, castle, built, paved, wild, gate }: VillageLaneInput) {
  const graph = cornerGraph(board, wild);
  const onLane = new Set<string>();
  const laneEdges = new Set<string>();
  frame(castle, onLane, laneEdges);
  const castleCentre = terrainHexToWorld(castle.col, castle.row);
  const byDistance = [...built].sort((left, right) => distanceTo(castleCentre, left) - distanceTo(castleCentre, right));
  for (const plot of byDistance) {
    joinLane(graph, onLane, laneEdges, new Set(cornersOf(plot).map(cornerKey)));
    frame(plot, onLane, laneEdges);
  }
  const gateKey = cornerKey(nearestCorner(graph, { x: castleCentre.x + gate.x, z: castleCentre.z + gate.z }));
  joinLane(graph, onLane, laneEdges, new Set([gateKey]));
  const pavedKeys = new Set(paved.map(keyOfCell));
  const insidePaving = edgesWithin(board.filter((cell) => pavedKeys.has(keyOfCell(cell))));
  const streets = new Map<string, StreetCorner>();
  for (const key of onLane) streets.set(key, { ...graph.corners.get(key)!, links: [] });
  for (const [key, corner] of streets) {
    for (const next of graph.neighbours.get(key) ?? []) {
      if (laneEdges.has(edgeKey(key, next))) corner.links.push(streets.get(next)!);
    }
  }
  const cells = board.map((cell) => {
    const ring = cornersOf(cell).map(cornerKey);
    const lanes = ring.reduce((mask, corner, edge) => {
      const key = edgeKey(corner, ring[(edge + 1) % ring.length]!);
      return laneEdges.has(key) && !insidePaving.has(key) ? mask | (1 << edge) : mask;
    }, 0);
    return { col: cell.col, row: cell.row, lanes, paved: pavedKeys.has(keyOfCell(cell)) };
  });
  return {
    cells,
    streets,
    castleDoor: streets.get(cornerKey(cornersOf(castle)[1]!))!,
    gateDoor: streets.get(gateKey)!,
  };
}

function edgesOf(cells: readonly HexCell[]): Set<string> {
  return new Set(
    cells.flatMap((cell) => {
      const ring = cornersOf(cell).map(cornerKey);
      return ring.map((corner, edge) => edgeKey(corner, ring[(edge + 1) % ring.length]!));
    }),
  );
}

function edgesWithin(cells: readonly HexCell[]): Set<string> {
  const seen = new Set<string>();
  const shared = new Set<string>();
  for (const cell of cells) {
    const ring = cornersOf(cell).map(cornerKey);
    ring.forEach((corner, edge) => {
      const key = edgeKey(corner, ring[(edge + 1) % ring.length]!);
      if (seen.has(key)) shared.add(key);
      seen.add(key);
    });
  }
  return shared;
}

function keyOfCell(cell: HexCell): string {
  return `${cell.col}:${cell.row}`;
}

function frame(cell: HexCell, onLane: Set<string>, laneEdges: Set<string>): void {
  const ring = cornersOf(cell).map(cornerKey);
  ring.forEach((corner, index) => {
    onLane.add(corner);
    laneEdges.add(edgeKey(corner, ring[(index + 1) % ring.length]!));
  });
}

function cornerGraph(board: readonly HexCell[], wild: readonly HexCell[]) {
  const closed = edgesWithin(wild);
  const corners = new Map<string, Corner>();
  const neighbours = new Map<string, Set<string>>();
  for (const cell of board) {
    const ring = cornersOf(cell);
    ring.forEach((corner, index) => {
      const next = ring[(index + 1) % ring.length]!;
      corners.set(cornerKey(corner), corner);
      if (closed.has(edgeKey(cornerKey(corner), cornerKey(next)))) return;
      for (const [from, to] of [
        [corner, next],
        [next, corner],
      ] as const) {
        const links = neighbours.get(cornerKey(from)) ?? new Set<string>();
        links.add(cornerKey(to));
        neighbours.set(cornerKey(from), links);
      }
    });
  }
  return { corners, neighbours, besideWild: edgesOf(wild) };
}

function joinLane(
  graph: ReturnType<typeof cornerGraph>,
  onLane: Set<string>,
  laneEdges: Set<string>,
  targets: ReadonlySet<string>,
): void {
  if ([...targets].some((target) => onLane.has(target))) return;
  const cost = new Map<string, number>();
  const previous = new Map<string, string>();
  const open = [...onLane].filter((key) => graph.corners.has(key));
  for (const key of open) cost.set(key, 0);
  while (open.length > 0) {
    open.sort((left, right) => cost.get(left)! - cost.get(right)!);
    const current = open.shift()!;
    if (targets.has(current)) {
      for (let step = current; previous.has(step); step = previous.get(step)!) {
        laneEdges.add(edgeKey(step, previous.get(step)!));
        onLane.add(step);
      }
      return;
    }
    for (const next of graph.neighbours.get(current) ?? []) {
      const candidate = cost.get(current)! + stepCost(graph, laneEdges, edgeKey(current, next));
      if (candidate >= (cost.get(next) ?? Number.POSITIVE_INFINITY)) continue;
      cost.set(next, candidate);
      previous.set(next, current);
      if (!open.includes(next)) open.push(next);
    }
  }
}

function stepCost(graph: ReturnType<typeof cornerGraph>, laneEdges: ReadonlySet<string>, edge: string): number {
  if (laneEdges.has(edge)) return SHARED_EDGE_COST;
  return graph.besideWild.has(edge) ? WILD_EDGE_COST : 1;
}

function nearestCorner(graph: ReturnType<typeof cornerGraph>, at: Corner): Corner {
  return [...graph.corners.values()].reduce((best, corner) =>
    Math.hypot(corner.x - at.x, corner.z - at.z) < Math.hypot(best.x - at.x, best.z - at.z) ? corner : best,
  );
}

function cornersOf(cell: HexCell): Corner[] {
  const centre = terrainHexToWorld(cell.col, cell.row);
  return TERRAIN_HEX_CORNER_OFFSETS.map((offset) => ({ x: centre.x + offset.x, z: centre.z + offset.z }));
}

function distanceTo(centre: Corner, cell: HexCell): number {
  const at = terrainHexToWorld(cell.col, cell.row);
  return Math.hypot(at.x - centre.x, at.z - centre.z);
}

export function cornerKey(corner: Corner): string {
  return `${corner.x.toFixed(3)},${corner.z.toFixed(3)}`;
}

function edgeKey(from: string, to: string): string {
  return from < to ? `${from}|${to}` : `${to}|${from}`;
}
