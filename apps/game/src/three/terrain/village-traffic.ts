import { BuildingType } from "@bibliothecadao/types";
import { seededRandom } from "../utils/seeded-random";
import { latticeToWorld } from "../utils/hex-lattice";
import {
  cornerKey,
  FOOT_WIDTH,
  VILLAGE_GATE_ROAD,
  type StreetCorner,
  type VillageLife,
  type VillagePlot,
  type WalkableVillage,
} from "./village-lanes";

interface Stop {
  corner: StreetCorner;
  weight: number;
  linger?: boolean;
  plot?: VillagePlot;
  producer?: BuildingType;
}

function stops({ doorAt, castleDoor, gateDoor }: WalkableVillage, { plots }: VillageLife): Stop[] {
  const destinations: Stop[] = [
    { corner: castleDoor, weight: 1.5 },
    { corner: gateDoor, weight: 1 },
  ];
  for (const plot of plots) {
    if (plot.paused || plot.full || plot.affinity < 0) continue;
    const corner = doorAt(latticeToWorld(plot.col, plot.row));
    const linger =
      plot.category === BuildingType.Pond ||
      plot.category === BuildingType.Garden ||
      plot.category === BuildingType.ResourceWheat;
    let stop = destinations.find((item) => item.corner === corner);
    if (!stop) {
      stop = { corner, weight: 1 };
      destinations.push(stop);
    }
    if (!stop.plot || plot.affinity > stop.plot.affinity) stop.plot = plot;
    if (plot.producing) stop.producer ??= plot.category;
    stop.weight = Math.max(stop.weight, 1 + plot.boost / 10_000);
    stop.linger ||= linger;
  }
  return destinations.filter(({ corner }) => corner.links.length);
}

export function streetRoute(from: StreetCorner, to: StreetCorner) {
  const queue = [from];
  const previous = new Map([[from, from]]);
  for (const corner of queue) {
    if (corner === to) {
      const path = [to];
      while (path[0] !== from) path.unshift(previous.get(path[0]!)!);
      return path;
    }
    for (const next of corner.links) {
      if (previous.has(next)) continue;
      previous.set(next, corner);
      queue.push(next);
    }
  }
  throw new Error("Village stop disconnected from the Castle");
}

type Point = Pick<StreetCorner, "x" | "z">;
export function along(path: Point[], distance: number) {
  const edge = Math.min(Math.floor(distance), path.length - 2);
  const a = path[edge]!,
    b = path[edge + 1]!;
  const t = distance - edge;
  return { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t, yaw: Math.atan2(b.x - a.x, b.z - a.z) };
}

export function advance(path: Point[], distance: number, travel: number) {
  while (distance < path.length - 1) {
    const i = Math.floor(distance),
      a = path[i]!,
      b = path[i + 1]!;
    const length = Math.hypot(a.x - b.x, a.z - b.z);
    const left = length * (i + 1 - distance);
    if (travel < left) return distance + travel / length;
    travel -= left;
    distance = i + 1;
  }
  return distance;
}

function halfWidth(a: StreetCorner, b: StreetCorner) {
  return (a.links[0] === b ? a : b).halfWidth;
}

export function cartFits(a: StreetCorner, b: StreetCorner) {
  return halfWidth(a, b) === VILLAGE_GATE_ROAD.halfWidth;
}

function shift(at: Point, side: Point, d: number) {
  return { x: at.x + side.x * d, z: at.z + side.z * d };
}

function rightLane(path: StreetCorner[], village: WalkableVillage, curbs: ReadonlyMap<StreetCorner, Point>) {
  const line = path.map((at, i) => {
    const a = path[i - 1],
      b = path[i + 1];
    const curb = curbs.get(at);
    if (curb) {
      const inner = a && b && (b.z - a.z) * curb.x - (b.x - a.x) * curb.z < 0;
      return shift(at, curb, VILLAGE_GATE_ROAD.halfWidth - FOOT_WIDTH * (inner ? 1.5 : 0.5));
    }
    if (!a || !b) return at;
    const width = Math.min(halfWidth(a, at), halfWidth(at, b));
    const yaw = Math.atan2(b.x - a.x, b.z - a.z);
    const foot = shift(at, { x: Math.cos(yaw), z: -Math.sin(yaw) }, width - FOOT_WIDTH / 2);
    return village.allows(foot, 0.06) ? foot : at;
  });
  for (let i = 1; i < line.length; i++) {
    for (let j = 1; j < 16; j++) {
      if (village.allows(along(line, i - 1 + j / 16), 0.04)) continue;
      line[i - 1] = path[i - 1]!;
      line[i] = path[i]!;
      break;
    }
  }
  return line;
}

interface Walker {
  line: Point[];
  path: StreetCorner[];
  distance: number;
  speed: number;
  wait: number;
}

export class VillageTraffic {
  deliveries: { path: StreetCorner[]; wheat: boolean }[] = [];
  walkers: Walker[] = [];
  gatherings: VillagePlot[] = [];
  private village!: WalkableVillage;
  private readonly random = seededRandom(42);
  private destinations: Stop[] = [];
  private readonly curbs = new Map<StreetCorner, Point>();

  cartLine(path: StreetCorner[]) {
    return path.map((at) => {
      const side = this.curbs.get(at);
      return side ? shift(at, side, -FOOT_WIDTH) : at;
    });
  }

  private markCartLanes() {
    this.curbs.clear();
    for (const { path } of this.deliveries) {
      let side = { x: 0, z: 1 };
      for (let i = path.length - 1; i >= 0; i--) {
        const at = path[i]!,
          a = path[i - 1] ?? at,
          b = path[i + 1] ?? at;
        const length = Math.hypot(b.x - a.x, b.z - a.z);
        const direction = (b.z - a.z) * side.x - (b.x - a.x) * side.z < 0 ? -1 : 1;
        side = this.curbs.get(at) ?? { x: (direction * (b.z - a.z)) / length, z: (-direction * (b.x - a.x)) / length };
        this.curbs.set(at, side);
      }
    }
    this.deliveries = this.deliveries.filter(({ path }) =>
      this.cartLine(path).every((_, i, line) => {
        if (!i) return true;
        for (let j = 0; j <= 8; j++) {
          if (!this.village.allows(along(line, i - 1 + j / 8), 0.19)) return false;
        }
        return true;
      }),
    );
  }

  update(village: WalkableVillage, life: VillageLife, radius: number) {
    this.village = village;
    this.destinations = stops(village, life);
    this.deliveries = this.destinations
      .filter(({ producer }) => producer !== undefined)
      .map(({ corner, producer }) => ({
        path: streetRoute(corner, village.castleDoor),
        wheat: producer === BuildingType.ResourceWheat,
      }))
      .filter(({ path }) => path.length > 1 && path.every((p, i) => !i || cartFits(path[i - 1]!, p)))
      .slice(0, 2);
    this.markCartLanes();
    const capacity = radius * 6;
    this.gatherings = this.destinations
      .flatMap(({ plot }) => (plot && plot.affinity > 0 ? [plot] : []))
      .sort((a, b) => b.affinity - a.affinity)
      .slice(0, capacity / 2 - 1);
    const count =
      this.destinations.length < 2 ? 0 : Math.min(capacity - this.gatherings.length * 2, this.destinations.length * 2);
    const visits = this.destinations
      .filter((stop) => stop.linger && !this.gatherings.includes(stop.plot!))
      .slice(0, Math.floor(count / 4));
    const previous = this.walkers;
    this.walkers = [];
    for (let index = 0; index < count; index++) {
      const current = previous[index];
      const ongoing = current && this.continueWalk(current, village);
      if (ongoing) {
        this.walkers.push(ongoing);
        continue;
      }
      const visit = visits[index];
      const from = this.destinations[index % this.destinations.length]!.corner;
      const path = visit
        ? streetRoute(visit.corner === village.castleDoor ? village.gateDoor : village.castleDoor, visit.corner)
        : this.depart(from);
      this.walkers.push({
        path,
        line: rightLane(path, village, this.curbs),
        distance: visit ? path.length - 1 : this.random() * (path.length - 1),
        speed: 0.5 + this.random() * 0.1,
        wait: visit ? 3 + this.random() * 4 : 0,
      });
    }
  }

  private continueWalk(walker: Walker, village: WalkableVillage) {
    const path = walker.path.map((point) => village.streets.get(cornerKey(point)));
    if (!path.every((point) => point !== undefined)) return;
    if (!this.destinations.some((stop) => stop.corner === path.at(-1))) return;
    if (path.some((point, i) => i > 0 && !path[i - 1]!.links.includes(point))) return;
    return { ...walker, path, line: rightLane(path, village, this.curbs) };
  }

  private depart(from: StreetCorner) {
    const local = new Map([[from, 0]]);
    for (const [at, distance] of local) {
      for (const next of at.links) {
        const length = distance + Math.hypot(next.x - at.x, next.z - at.z);
        if (length <= 9 && !local.has(next)) local.set(next, length);
      }
    }
    const otherDoors = this.destinations.filter(({ corner }) => corner !== from);
    const away = otherDoors.filter(({ corner }) => Math.hypot(corner.x - from.x, corner.z - from.z) > 0.5);
    const reachable = away.length ? away : otherDoors;
    const nearby = reachable.filter(({ corner }) => local.has(corner));
    const other = nearby.length ? nearby : reachable;
    const visitors = new Map<StreetCorner, number>();
    for (const { path } of this.walkers) {
      const door = path.at(-1)!;
      visitors.set(door, (visitors.get(door) ?? 0) + 1);
    }
    const waiting = ({ corner, plot, weight }: Stop) => {
      let nearby = plot && this.gatherings.includes(plot) ? 2 : 0;
      for (const [at, n] of visitors) if (Math.hypot(at.x - corner.x, at.z - corner.z) < 1) nearby += n;
      return nearby / weight;
    };
    const fewest = Math.min(...other.map(waiting));
    const choices = other.filter((stop) => waiting(stop) === fewest);
    let pick = this.random() * choices.reduce((sum, stop) => sum + stop.weight, 0);
    for (const { corner, weight } of choices) {
      pick -= weight;
      if (pick <= 0) return streetRoute(from, corner);
    }
    throw new Error("No other village destination");
  }

  private leave(walker: Walker) {
    walker.path = this.depart(walker.path.at(-1)!);
    walker.line = rightLane(walker.path, this.village, this.curbs);
    walker.distance = 0;
  }

  step(seconds: number) {
    for (const walker of this.walkers) {
      if (walker.wait > 0) {
        walker.wait -= seconds;
        if (walker.wait > 0) continue;
        this.leave(walker);
      }
      const end = walker.path.length - 1;
      walker.distance = advance(walker.line, walker.distance, seconds * walker.speed);
      if (walker.distance === end) {
        const door = walker.path[end]!;
        const visit = this.destinations.some((stop) => stop.corner === door && stop.linger);
        const busy = this.walkers.some((other) => {
          if (other === walker || other.wait <= 0) return false;
          const at = other.path.at(-1)!;
          return Math.hypot(at.x - door.x, at.z - door.z) < 1.5;
        });
        if (busy) {
          this.leave(walker);
          continue;
        }
        walker.wait = (visit ? 4 : 1) + this.random() * 2;
      }
    }
  }
}
