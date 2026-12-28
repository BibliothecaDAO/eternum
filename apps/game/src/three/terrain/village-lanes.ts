import type { AspectId, BuildingType } from "@bibliothecadao/types";
import { latticeToWorld } from "../utils/hex-lattice";
import {
  TERRAIN_HEX_CORNER_OFFSETS,
  TERRAIN_HEX_HORIZONTAL_SPACING,
  terrainHexToWorld,
  type TerrainWorldCoordinate as Corner,
} from "./terrain-coordinates";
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
  readonly pets: readonly VillagePet[];
  readonly paused: boolean;
  readonly full: boolean;
  readonly producing: boolean;
}

export interface VillageLife {
  readonly realmId: number;
  readonly aspect: AspectId | null;
  readonly waiting?: VillagePet;
  readonly plots: readonly VillagePlot[];
  readonly cart: boolean;
}

interface VillageLaneInput {
  readonly board: readonly HexCell[];
  readonly castle: HexCell;
  readonly built: readonly (HexCell & { facing: number })[];
  readonly paved: readonly HexCell[];
  readonly wild: readonly HexCell[];
  readonly gate: Corner;
}

export const VILLAGE_PATH = { halfWidth: 0.09, swing: 0.012 } as const;
export const VILLAGE_PATH_REACH = VILLAGE_PATH.halfWidth + VILLAGE_PATH.swing;
export const VILLAGE_GATE_ROAD = { halfWidth: 0.19, length: 4 } as const;

const WILD_EDGE_COST = 8;

export interface StreetCorner extends Corner {
  readonly links: StreetCorner[];
}

export interface WalkableVillage extends TerrainVillage {
  readonly castleDoor: StreetCorner;
  readonly gateDoor: StreetCorner;
  readonly streets: ReadonlyMap<string, StreetCorner>;
}

function front(facing: number) {
  return TERRAIN_HEX_CORNER_OFFSETS[(1 + facing) % TERRAIN_HEX_CORNER_OFFSETS.length]!;
}

export function plotFront(plot: VillagePlot) {
  const centre = latticeToWorld(plot.col, plot.row);
  const direction = front(plot.facing);
  return { centre, direction };
}

function point({ col, row }: HexCell) {
  return terrainHexToWorld(col, row);
}

function door(plot: HexCell, facing = 0) {
  const centre = point(plot);
  const direction = front(facing);
  return cornerKey({ x: centre.x + direction.x, z: centre.z + direction.z });
}

export function villageLanes({ board, castle, built, paved, wild, gate }: VillageLaneInput) {
  const occupied = new Set([castle, ...built, ...wild].map(keyOfCell));
  const graph = cornerGraph(board, wild, occupied);
  const centre = point(castle);
  const gateKey = cornerKey({ x: centre.x + gate.x, z: centre.z + gate.z });
  const { streets, roads, street, connect } = streetNetwork(graph);
  const castleDoor = street(door(castle));
  connect([gateKey], VILLAGE_GATE_ROAD.halfWidth);
  const gateDoor = street(gateKey);
  const length = VILLAGE_GATE_ROAD.length / Math.hypot(gate.x, gate.z);
  roads.push({
    from: graph.corners.get(gateKey)!,
    to: { x: gateDoor.x + gate.x * length, z: gateDoor.z + gate.z * length },
    width: VILLAGE_GATE_ROAD.halfWidth,
  });

  const pavedKeys = new Set(paved.map(keyOfCell));
  const byDistance = [...built].sort(
    (a, b) => distanceTo(centre, a) - distanceTo(centre, b) || a.row - b.row || a.col - b.col,
  );
  for (const plot of byDistance) {
    const target = door(plot, plot.facing);
    connect([target], VILLAGE_PATH_REACH);
    if (pavedKeys.has(keyOfCell(plot)))
      roads.push({ from: point(plot), to: graph.corners.get(target)!, width: VILLAGE_PATH_REACH });
  }
  for (const park of [...wild].sort((a, b) => a.row - b.row || a.col - b.col))
    connect(cornersOf(park).map(cornerKey), VILLAGE_PATH_REACH);
  return {
    roads,
    yards: paved.map(point),
    fields: byDistance.filter((plot) => !pavedKeys.has(keyOfCell(plot))).map(point),
    streets,
    castleDoor,
    gateDoor,
  };
}

function streetNetwork(graph: ReturnType<typeof cornerGraph>) {
  const streets = new Map<string, StreetCorner>();
  const roads: TerrainVillage["roads"][number][] = [];
  const street = (key: string): StreetCorner => {
    const current = streets.get(key);
    if (current) return current;
    const corner = graph.corners.get(key);
    if (!corner) throw new Error("Missing village corner " + key);
    const stop: StreetCorner = { ...corner, links: [] };
    streets.set(key, stop);
    return stop;
  };
  const connect = (targets: string[], width: number) => {
    const path = routeToStreet(graph, streets, new Set(targets));
    for (let i = 1; i < path.length; i++) {
      const start = path[i - 1]!;
      const end = path[i]!;
      const from = street(start);
      const to = street(end);
      from.links.push(to);
      to.links.push(from);
      roads.push({ from: graph.corners.get(start)!, to: graph.corners.get(end)!, width });
    }
  };
  return { streets, roads, street, connect };
}

function edgesOf(cells: readonly HexCell[]): Set<string> {
  return new Set(
    cells.flatMap((cell) => {
      const ring = cornersOf(cell).map(cornerKey);
      return ring.map((corner, edge) => edgeKey(corner, ring[(edge + 1) % ring.length]!));
    }),
  );
}

function keyOfCell(cell: HexCell): string {
  return `${cell.col}:${cell.row}`;
}

function cornerGraph(board: readonly HexCell[], wild: readonly HexCell[], occupied: ReadonlySet<string>) {
  const corners = new Map<string, Corner>();
  const neighbours = new Map<string, Set<string>>();
  const connect = (from: Corner, to: Corner) => {
    const start = cornerKey(from);
    const end = cornerKey(to);
    corners.set(start, from);
    corners.set(end, to);
    if (!neighbours.has(start)) neighbours.set(start, new Set());
    if (!neighbours.has(end)) neighbours.set(end, new Set());
    neighbours.get(start)!.add(end);
    neighbours.get(end)!.add(start);
  };
  for (const cell of board) {
    const ring = cornersOf(cell);
    const crossing = occupied.has(keyOfCell(cell)) ? null : terrainHexToWorld(cell.col, cell.row);
    ring.forEach((corner, index) => {
      connect(corner, ring[(index + 1) % ring.length]!);
      if (crossing) connect(corner, crossing);
    });
  }
  return { corners, neighbours, besideWild: edgesOf(wild) };
}

function routeToStreet(
  graph: ReturnType<typeof cornerGraph>,
  streets: ReadonlyMap<string, StreetCorner>,
  targets: ReadonlySet<string>,
): string[] {
  if ([...targets].some((target) => streets.has(target))) return [];
  const cost = new Map<string, number>();
  const previous = new Map<string, string>();
  const open = [...streets.keys()];
  for (const key of open) cost.set(key, 0);
  while (open.length > 0) {
    open.sort((left, right) => cost.get(left)! - cost.get(right)!);
    const current = open.shift()!;
    if (targets.has(current)) {
      const path = [current];
      for (let step = current; previous.has(step); step = previous.get(step)!) path.push(previous.get(step)!);
      return path;
    }
    for (const next of graph.neighbours.get(current) ?? []) {
      const candidate = cost.get(current)! + (graph.besideWild.has(edgeKey(current, next)) ? WILD_EDGE_COST : 1);
      if (candidate >= (cost.get(next) ?? Number.POSITIVE_INFINITY)) continue;
      cost.set(next, candidate);
      previous.set(next, current);
      if (!open.includes(next)) open.push(next);
    }
  }
  throw new Error("Disconnected village street");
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
  return `${Math.round((2 * corner.x) / TERRAIN_HEX_HORIZONTAL_SPACING)},${Math.round(2 * corner.z)}`;
}

function edgeKey(from: string, to: string): string {
  return from < to ? `${from}|${to}` : `${to}|${from}`;
}
