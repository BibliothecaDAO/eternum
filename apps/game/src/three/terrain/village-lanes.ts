import { nearestPlot } from "@bibliothecadao/eternum";
import { paddocks } from "../structures/paddock";
import { onSide, rims } from "../structures/plot-rim";
import { latticeToWorld } from "../utils/hex-lattice";
import { gardenBeds } from "../structures/nature-kit";
import { natureJoins, type StandingBuilding } from "../structures/nature-joins";
import { BuildingType } from "@bibliothecadao/types";

import { TERRAIN_HEX_CORNER_OFFSETS, type TerrainWorldCoordinate as Corner } from "./terrain-coordinates";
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
  readonly waiting?: VillagePet;
  readonly plots: readonly VillagePlot[];
  readonly cart: boolean;
}

interface VillageLaneInput {
  readonly board: readonly HexCell[];
  readonly castle: HexCell;
  readonly built: readonly (HexCell & { facing: number })[];
  readonly paved: readonly HexCell[];
  readonly wild: readonly StandingBuilding[];
  readonly gate: Corner;
}

export const VILLAGE_PATH = { halfWidth: 0.09, swing: 0.012 } as const;
export const VILLAGE_PATH_REACH = VILLAGE_PATH.halfWidth + VILLAGE_PATH.swing;
export const FOOT_WIDTH = 0.21;
export const VILLAGE_GATE_ROAD = { halfWidth: 0.19 + FOOT_WIDTH, length: 4 } as const;

export interface StreetCorner extends Corner {
  readonly links: StreetCorner[];
  halfWidth: number;
}

export interface WalkableVillage extends TerrainVillage {
  readonly castleDoor: StreetCorner;
  readonly gateDoor: StreetCorner;
  readonly streets: ReadonlyMap<string, StreetCorner>;
  readonly bridges: TerrainVillage["roads"];
  doorAt(centre: Corner): StreetCorner;
  allows(point: Corner, clearance?: number): boolean;
}

const distance = (a: Corner, b: Corner) => Math.hypot(a.x - b.x, a.z - b.z);
export const front = (facing: number) => TERRAIN_HEX_CORNER_OFFSETS[(facing + 1) % 6]!;
const point = ({ col, row }: HexCell) => latticeToWorld(col, row);
const mix = (a: Corner, b: Corner, t: number) => ({ x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t });
export const cornerKey = ({ x, z }: Corner) => Math.round(x * 1000) + "," + Math.round(z * 1000);
const STEP = 0.1;
const LAND = 1,
  WATER = 2;

function walkableGround(
  board: readonly HexCell[],
  centre: Corner,
  gate: Corner,
  buildings: readonly HexCell[],
  wild: readonly StandingBuilding[],
) {
  const size = 2 * Math.ceil((Math.max(...board.map((cell) => distance(centre, point(cell)))) + 3) / STEP) + 1;
  const mid = (size - 1) / 2;
  const index = (p: Corner) =>
    (mid + Math.round((p.z - centre.z) / STEP)) * size + mid + Math.round((p.x - centre.x) / STEP);
  const at = (i: number) => ({
    x: centre.x + ((i % size) - mid) * STEP,
    z: centre.z + (Math.floor(i / size) - mid) * STEP,
  });
  const ground = new Uint8Array(size * size);
  const shoulder = new Uint8Array(size * size);
  const stamp = (p: Corner, r: number, value: number) => {
    const n = Math.ceil(r / STEP);
    for (let j = -n; j <= n; j++)
      for (let k = -n; k <= n; k++) {
        const i = index(p) + j * size + k;
        const { x, z } = at(i);
        const d = (p.x - x) ** 2 + (p.z - z) ** 2;
        if (d <= r * r) ground[i] = value;
        if (d <= (r + (value === LAND ? 0.08 : -0.08)) ** 2) shoulder[i] = value;
      }
  };
  for (const cell of board) stamp(point(cell), 1.04, LAND);
  for (let z = gate.z; z > gate.z - 0.8; z -= STEP) stamp({ x: gate.x, z }, 0.12, LAND);
  for (const [i, plot] of wild.entries()) {
    if (plot.category !== BuildingType.Pond && plot.category !== BuildingType.Pasture) continue;
    const a = point(plot);
    for (const other of wild.slice(0, i)) {
      const b = point(other);
      if (plot.category !== other.category || distance(a, b) > 1.74) continue;
      const water = plot.category === BuildingType.Pond;
      for (let j = 1; j < 8; j++) stamp(mix(a, b, j / 8), water ? 0.72 : 0.81, water ? WATER : 0);
    }
  }
  const occupied = new Set([...buildings, ...wild].map((cell) => index(point(cell))));
  const timber = nearestPlot(board.filter((cell) => !occupied.has(index(point(cell)))));
  if (timber) stamp(point(timber), 0.7, 0);
  for (const cell of [...buildings, ...wild]) stamp(point(cell), 0.8, 0);
  for (const plot of wild) {
    if (plot.category !== BuildingType.Garden) continue;
    const c = point(plot);
    const bed = gardenBeds(natureJoins(plot, wild));
    const n = Math.ceil(1 / STEP);
    for (let j = -n; j <= n; j++)
      for (let k = -n; k <= n; k++) {
        const i = index(c) + j * size + k;
        const p = at(i);
        const local = { x: c.x - p.x, z: c.z - p.z };
        const radius = Math.hypot(local.x, local.z);
        if (bed(local, 0.09)) ground[i] = 0;
        if (bed(local, 0)) shoulder[i] = 0;
        else if (radius < 0.75 && radius > 0.25) shoulder[i] = LAND;
      }
  }
  const offsets = [1, -1, size, -size, size + 1, size - 1, -size + 1, -size - 1];
  const parent = new Int32Array(ground.length);
  const queue = new Int32Array(ground.length);
  const targets = new Map<number, StreetCorner>();
  function search(starts: number[], crossings: boolean): Corner[] | undefined {
    parent.fill(-1);
    let tail = 0;
    for (const i of starts)
      if (ground[i] && (crossings || ground[i] === LAND)) {
        queue[tail++] = i;
        parent[i] = i;
      }
    for (let head = 0; head < tail; head++) {
      let i = queue[head]!;
      const goal = targets.get(i);
      if (goal) {
        const path: Corner[] = [goal];
        while (parent[i] !== i) {
          i = parent[i]!;
          path.push(at(i));
        }
        return path;
      }
      for (const delta of offsets) {
        const next = i + delta;
        if (parent[next] !== -1 || !ground[next] || (!crossings && ground[next] !== LAND)) continue;
        queue[tail++] = next;
        parent[next] = i;
      }
    }
  }
  const route = (starts: Corner[]) => {
    const cells = starts.map(index);
    return search(cells, false) ?? search(cells, true);
  };
  const verge = new Uint8Array(ground.length);
  const markRail = (p: Corner) => {
    const i = index(p);
    for (let dz = -3; dz <= 3; dz++)
      for (let dx = -3; dx <= 3; dx++) {
        const cell = i + dx + dz * size;
        if (distance(p, at(cell)) <= 0.3) verge[cell] = 1;
      }
  };
  return { index, ground, shoulder, route, targets, markRail, verge };
}

export function villageLanes({ board, castle, built, paved, wild, gate }: VillageLaneInput) {
  const centre = point(castle);
  const entrance = { x: centre.x + gate.x, z: centre.z + gate.z };
  const ordered = [...built].sort(
    (a, b) => distance(centre, point(a)) - distance(centre, point(b)) || a.row - b.row || a.col - b.col,
  );
  const { index, ground, shoulder, targets, route, markRail, verge } = walkableGround(
    board,
    centre,
    entrance,
    [castle, ...ordered],
    wild,
  );

  const doors = new Map<string, StreetCorner>();
  const roads: TerrainVillage["roads"][number][] = [];
  const bridges: typeof roads = [];
  const street = ({ x, z }: Corner): StreetCorner => {
    const stop: StreetCorner = { x, z, links: [], halfWidth: FOOT_WIDTH };
    targets.set(index(stop), stop);
    return stop;
  };
  const doorstep = (centre: Corner, d: Corner) => {
    const wide = { x: centre.x + d.x * 1.2, z: centre.z + d.z * 1.2 };
    return ground[index(wide)] === LAND ? wide : { x: centre.x + d.x, z: centre.z + d.z };
  };
  const castleDoor = street(doorstep(centre, { x: 0, z: 1 }));
  const allows = (p: Corner, clearance = 0) =>
    shoulder[index(p)] === LAND &&
    (clearance === 0 ||
      (!verge[index(p)] &&
        TERRAIN_HEX_CORNER_OFFSETS.every(
          (d) => shoulder[index({ x: p.x + d.x * clearance, z: p.z + d.z * clearance })] === LAND,
        )));
  const clear = (a: Corner, b: Corner) => {
    const n = Math.max(1, Math.ceil(distance(a, b) / (STEP / 2)));
    for (let i = 0; i <= n; i++) if (ground[index(mix(a, b, i / n))] !== LAND) return false;
    return true;
  };
  const branches: StreetCorner[] = [];
  function connect(starts: Corner[]) {
    const path = route(starts);
    if (!path) return { ...starts[0]!, links: [], halfWidth: FOOT_WIDTH } as StreetCorner;
    let from = path[0] as StreetCorner;
    if (path.length > 1) path[path.length - 1] = starts.find((p) => index(p) === index(path.at(-1)!))!;
    for (let i = 0; i < path.length - 1; ) {
      let j = path.length - 1;
      while (j > i + 1 && !clear(from, path[j]!)) j--;
      const end = path[j]!;
      const n = Math.max(1, Math.ceil(distance(from, end) / 0.28));
      const start = from;
      for (let k = 1; k <= n; k++) {
        const next = mix(start, end, k / n);
        const to = street(next);
        from.links.push(to);
        to.links.push(from);
        branches.push(to);
        from = to;
      }
      i = j;
    }
    return from;
  }
  const gateDoor = connect([entrance]);
  roads.push({
    from: entrance,
    to: { x: entrance.x, z: entrance.z + VILLAGE_GATE_ROAD.length },
    width: VILLAGE_GATE_ROAD.halfWidth,
  });
  const yards = paved.map(point);
  const hard = new Set(yards.map(cornerKey));
  const fields = ordered.map(point).filter((p) => !hard.has(cornerKey(p)));
  const apron = (door: Corner, into: Corner, width: number) => {
    const from = { x: door.x, z: door.z };
    roads.push({ from, to: into, width }, { from: into, to: into, width: width * 1.4 });
  };
  apron(castleDoor, mix(castleDoor, centre, 0.42), VILLAGE_GATE_ROAD.halfWidth);
  for (const plot of ordered) {
    const c = point(plot);
    const d = front(plot.facing);
    const door = connect([doorstep(c, d)]);
    if (door.links.length) apron(door, mix(door, c, hard.has(cornerKey(c)) ? 0.65 : 0.35), 0.14);
    doors.set(cornerKey(c), door);
  }
  const deliveryBranches = branches.length;
  for (const kind of new Set(wild.map((p) => p.category))) {
    for (const { plots, sides } of rims(wild.filter((p) => p.category === kind))) {
      const options = sides.map((side) => onSide(side, 0.87));
      const door = connect(options);
      const side = sides.find((_, i) => index(options[i]!) === index(door))!;
      if (door.links.length) apron(door, onSide(side, kind === BuildingType.Pond ? 0.8 : 0.7), 0.13);
      for (const plot of plots.values()) doors.set(cornerKey(point(plot)), door);
    }
  }
  const fixed = new Set([castleDoor, gateDoor, ...doors.values()]);
  for (let pass = 0; pass < 4; pass++)
    for (const p of branches) {
      if (fixed.has(p) || p.links.length !== 2) continue;
      const [a, b] = p.links as [StreetCorner, StreetCorner];
      const q = mix(p, mix(a, b, 0.5), 0.65);
      if (clear(a, q) && clear(q, b)) Object.assign(p, q);
    }
  const doorAt = (c: Corner) => doors.get(cornerKey(c))!;
  const rails = paddocks(wild, { doorAt }).flatMap((run) => run.rails);
  for (const { a, dx, dz, lengthSq } of rails) {
    const steps = Math.ceil(Math.sqrt(lengthSq) / STEP);
    for (let i = 0; i <= steps; i++) markRail({ x: a.x + (dx * i) / steps, z: a.z + (dz * i) / steps });
  }
  const wideEnough = (a: Corner, b: Corner) => {
    const yaw = Math.atan2(b.x - a.x, b.z - a.z);
    const side = VILLAGE_GATE_ROAD.halfWidth - FOOT_WIDTH / 2;
    for (let i = 0; i <= 7; i++) {
      const p = mix(a, b, i / 7);
      if (!allows(p, 0.23)) return false;
      for (const d of [side, -side])
        if (!allows({ x: p.x + d * Math.cos(yaw), z: p.z - d * Math.sin(yaw) }, 0.06)) return false;
    }
    return true;
  };
  const streets = new Map([[cornerKey(castleDoor), castleDoor]]);
  for (const [i, to] of branches.entries()) {
    streets.set(cornerKey(to), to);
    const from = to.links[0]!;
    const bridge = ground[index(from)] === WATER || ground[index(to)] === WATER;
    if (i < deliveryBranches && !bridge && wideEnough(from, to)) to.halfWidth = VILLAGE_GATE_ROAD.halfWidth;
    const width = to.halfWidth;
    if (from === castleDoor && from.links[0] === to) from.halfWidth = width;
    (bridge ? bridges : roads).push({ from: { x: from.x, z: from.z }, to: { x: to.x, z: to.z }, width });
    if (bridge) {
      for (let i = 0; i <= 10; i++) {
        const cell = index(mix(from, to, i / 10));
        if (shoulder[cell] === WATER) shoulder[cell] = LAND;
      }
    }
  }
  return {
    rails: rails.map(({ a, dx, dz }) => ({ a, dx, dz })),
    roads,
    bridges,
    yards,
    fields,
    streets,
    castleDoor,
    gateDoor,
    allows,
    doorAt,
  };
}
