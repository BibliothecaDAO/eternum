import { BuildingType } from "@bibliothecadao/types";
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

function clearSegment(village: WalkableVillage, line: Point[], i: number) {
  for (let j = 1; j < 16; j++) {
    if (!village.allows(along(line, i - 1 + j / 16), 0.04)) return false;
  }
  return true;
}

function rightLane(
  path: StreetCorner[],
  village: WalkableVillage,
  curbs: ReadonlyMap<StreetCorner, Point>,
  track: number,
  start: Point,
  finish: Point,
) {
  const line = path.map((at, i) => {
    const a = path[i - 1],
      b = path[i + 1];
    if (!a || !b) return a ? finish : start;
    const curb = curbs.get(at);
    if (curb) {
      const inner = (b.z - a.z) * curb.x - (b.x - a.x) * curb.z < 0;
      return shift(at, curb, VILLAGE_GATE_ROAD.halfWidth - FOOT_WIDTH * (inner ? 1.5 : 0.5));
    }
    const width = Math.min(halfWidth(a, at), halfWidth(at, b));
    const yaw = Math.atan2(b.x - a.x, b.z - a.z);
    const foot = shift(
      at,
      { x: Math.cos(yaw), z: -Math.sin(yaw) },
      FOOT_WIDTH / 2 + ((width - FOOT_WIDTH) * track) / 2,
    );
    return village.allows(foot, 0.06) ? foot : at;
  });
  for (let i = 1; i < line.length; i++) {
    if (clearSegment(village, line, i)) continue;
    line[i - 1] = path[i - 1]!;
    line[i] = path[i]!;
  }
  return line;
}

const PACE = 0.55;
const SAMPLES = 10;

function leg(path: StreetCorner[], line: Point[]) {
  let seconds = 0;
  const times = line.map(({ x, z }, i) => {
    const prior = line[i - 1];
    if (prior) seconds += Math.hypot(x - prior.x, z - prior.z) / PACE;
    return seconds;
  });
  return { path, line, times, seconds };
}

type Leg = ReturnType<typeof leg>;
interface Walker {
  out: Leg;
  back: Leg;
  turn: number;
  phase: number;
  cycle: number;
  line: Point[];
  path: StreetCorner[];
  distance: number;
  wait: number;
  slot: number;
  inside: boolean;
  retiring: boolean;
}

function position(walker: Walker, clock: number) {
  const period = walker.cycle;
  const time = (clock + walker.phase + 1e-8) % period;
  const returning = time >= walker.turn;
  const route = returning ? walker.back : walker.out;
  const elapsed = returning ? time - walker.turn : time;
  walker.path = route.path;
  walker.line = route.line;
  const wait = elapsed >= route.seconds;
  walker.wait = wait ? (returning ? period : walker.turn) - time : 0;
  if (wait) walker.distance = route.line.length - 1;
  else {
    let edge = 1;
    while (route.times[edge]! <= elapsed) edge++;
    const start = route.times[edge - 1]!;
    walker.distance = edge - 1 + (elapsed - start) / (route.times[edge]! - start);
  }
}

function doorSpace(
  path: StreetCorner[],
  side: number,
  village: WalkableVillage,
  curbs: ReadonlyMap<StreetCorner, Point>,
) {
  const door = path[0]!,
    next = path[1]!;
  const curb = curbs.get(door);
  const yaw = Math.atan2(next.x - door.x, next.z - door.z);
  const middle = curb ? shift(door, curb, VILLAGE_GATE_ROAD.halfWidth - FOOT_WIDTH / 2) : door;
  const axis = curb ? { x: -curb.z, z: curb.x } : { x: Math.cos(yaw), z: -Math.sin(yaw) };
  const place = shift(middle, axis, (side * FOOT_WIDTH) / 2);
  return village.allows(place, 0.06) ? place : middle;
}

type Foot = Point & { waiting: boolean; yaw: number };

function conflicts(other: Foot[], line: Foot[], phase: number) {
  let overlap = 0;
  for (let i = 0; i < line.length + 3; i++) {
    const a = other[i % line.length]!,
      b = line[(phase + i) % line.length]!;
    const separation = Math.max(Math.abs(a.x - b.x), Math.abs(a.z - b.z));
    if (separation > FOOT_WIDTH + (2 * PACE) / SAMPLES) {
      overlap = 0;
      i += Math.floor(((separation - FOOT_WIDTH) * SAMPLES) / (2 * PACE));
      continue;
    }
    if ((a.x - b.x) ** 2 + (a.z - b.z) ** 2 >= FOOT_WIDTH ** 2 - 1e-6) {
      overlap = 0;
      continue;
    }
    if (a.waiting && b.waiting) return true;
    if (!a.waiting && !b.waiting && Math.cos(a.yaw - b.yaw) < -0.9) return true;
    if (++overlap >= 4) return true;
  }
  return false;
}

function* schedule(walker: Walker, period: number, occupied: Foot[][], visiting: boolean) {
  const line = Array.from({ length: period * SAMPLES }, (_, i) => {
    position(walker, i / SAMPLES);
    const { x, z, yaw } = along(walker.line, walker.distance);
    return { x, z, yaw, waiting: walker.wait > 0 };
  });
  const start = Math.ceil(walker.out.seconds * SAMPLES);
  const cycle = walker.cycle * SAMPLES;
  for (let j = 0; j < cycle; j++) {
    if (j % 20 === 0) yield;
    const phase = visiting ? start + j : (occupied.length * 37 + j * 29) % cycle;
    if (visiting && phase / SAMPLES + 2 >= walker.turn) break;
    if (!visiting && j < 5 * SAMPLES && line[phase]!.waiting) continue;
    if (occupied.some((other) => conflicts(other, line, phase))) continue;
    occupied.push(line.slice(phase).concat(line.slice(0, phase)));
    walker.phase = phase / SAMPLES;
    return true;
  }
  return false;
}

function localRoutes(destinations: Stop[]) {
  const pairs = destinations.flatMap((from) => {
    const distances = new Map([[from.corner, 0]]);
    for (const [at, d] of distances)
      for (const next of at.links) {
        if (!distances.has(next)) distances.set(next, d + Math.hypot(next.x - at.x, next.z - at.z));
      }
    return destinations.filter((to) => to !== from).map((to) => ({ from, to, length: distances.get(to.corner)! }));
  });
  const limit = destinations.length <= 3 ? Infinity : 6;
  const nearest = new Map<Stop, number>();
  for (const { from, length } of pairs) {
    if (length >= 0.5) nearest.set(from, Math.min(length, nearest.get(from) ?? Infinity));
  }
  const routes = pairs.filter(
    ({ from, to, length }) => length >= 0.5 && length <= Math.max(limit, nearest.get(from)!, nearest.get(to)!),
  );
  if (!routes.length) routes.push(...pairs);
  const longest = Math.max(...routes.map((p) => p.length));
  return { routes, longest };
}

export class VillageTraffic {
  deliveries: { path: StreetCorner[]; wheat: boolean }[] = [];
  walkers: Walker[] = [];
  gatherings: VillagePlot[] = [];
  private village!: WalkableVillage;
  private time = 0;
  private occupied: Foot[][] = [];
  private period = 0;
  private scheduled = 0;
  private demand = new Map<string, number>();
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

  *update(
    village: WalkableVillage,
    life: VillageLife,
    radius: number,
  ): Generator<number | "arrival" | undefined, void, boolean> {
    this.village = village;
    const destinations = stops(village, life);
    this.deliveries = destinations
      .filter(({ producer }) => producer !== undefined)
      .map(({ corner, producer }) => ({
        path: streetRoute(corner, village.castleDoor),
        wheat: producer === BuildingType.ResourceWheat,
      }))
      .filter(({ path }) => path.length > 1 && path.every((p, i) => !i || cartFits(path[i - 1]!, p)))
      .slice(0, 2);
    const priorCurbs = new Map(this.curbs);
    this.markCartLanes();
    const capacity = radius * 6;
    this.gatherings = destinations
      .flatMap(({ plot }) => (plot && plot.affinity > 0 ? [plot] : []))
      .sort((a, b) => b.affinity - a.affinity)
      .slice(0, capacity / 2 - 1);
    const count =
      destinations.length < 2 ? 0 : Math.min(capacity - this.gatherings.length * 2, destinations.length * 2);
    const visits = destinations
      .filter((stop) => stop.linger && !this.gatherings.includes(stop.plot!))
      .slice(0, Math.floor(count / 4));
    const { load, opened, leaving } = this.keepJourneys(
      destinations,
      count,
      capacity - this.gatherings.length * 2,
      priorCurbs,
    );
    const slots = Math.max(count, ...this.walkers.map((w) => w.slot + 1));
    const available = new Set(Array.from({ length: slots }, (_, i) => i));
    for (const w of this.walkers) available.delete(w.slot);
    yield slots;
    while (leaving.size) {
      const still = yield "arrival";
      for (const w of leaving) {
        if (!still && w.wait <= 0) continue;
        const i = this.walkers.indexOf(w);
        this.walkers.splice(i, 1);
        this.occupied.splice(i, 1);
        available.add(w.slot);
        leaving.delete(w);
      }
    }
    if (!count) {
      this.demand.clear();
      this.scheduled = 0;
      return;
    }
    const { routes, longest } = localRoutes(destinations);
    const period = Math.min(48, Math.ceil((longest * 2) / PACE) + 3);
    if (!this.walkers.length) this.period = period;
    while (this.period < period) {
      this.period *= 2;
      this.occupied = this.occupied.map((line) => line.concat(line));
    }
    const kept = this.walkers.length;

    for (let i = this.walkers.length; i < count; i++) {
      yield;
      const visit = visits[i];
      const priority = opened[i - kept] ?? visit;
      const cost = (s: Stop) => (load.get(s)! + 1) / s.weight;
      const options = routes
        .map((p) => ({
          ...p,
          score:
            (cost(p.from) + cost(p.to)) * (priority?.plot?.boost ? 1 + p.length / longest : 2 - p.length / longest) +
            (priority && p.to !== priority ? 100 : 0),
        }))
        .sort((a, b) => a.score - b.score);
      for (let trial = 0; trial < Math.min(16, options.length * 8); trial++) {
        const rank = trial < 4 ? trial : trial * 3;
        const { from, to } = options[rank % options.length]!;
        const round = Math.floor(rank / Math.min(12, options.length));
        const side = i + rank + round;
        const visiting = !!visit && visit === to && trial < Math.min(8, options.length);
        const walker = yield* this.journey(from.corner, to.corner, side, round, visiting, trial < options.length);
        if (!walker || !(yield* schedule(walker, this.period, this.occupied, visiting))) continue;
        walker.slot = available.values().next().value!;
        available.delete(walker.slot);
        position(walker, this.time);
        this.walkers.push(walker);
        for (const stop of [from, to]) load.set(stop, load.get(stop)! + 1);
        break;
      }
      if (this.walkers.length <= i) break;
    }
    this.scheduled = this.walkers.length;
    this.demand = new Map(destinations.map((s) => [cornerKey(s.corner), s.weight]));
  }

  private keepJourneys(
    destinations: Stop[],
    count: number,
    capacity: number,
    priorCurbs: ReadonlyMap<StreetCorner, Point>,
  ) {
    const previous = this.walkers;
    const slots = this.occupied;
    this.walkers = [];
    this.occupied = [];
    const opened = this.demand.size
      ? destinations.filter((s) => s.weight > (this.demand.get(cornerKey(s.corner)) ?? 0))
      : [];

    const load = new Map(destinations.map((s) => [s, this.gatherings.includes(s.plot!) ? 2 : 0]));

    const boosts = opened.filter((s) => this.demand.has(cornerKey(s.corner)));
    const keep = Math.max(
      0,
      Math.min(count - opened.length * 2, boosts.length ? this.scheduled - boosts.length * 2 : count),
    );
    const leaving = new Set<Walker>();
    const doors = new Map(destinations.map((s) => [s.corner, s]));
    const wanted = new Set(opened.map((s) => cornerKey(s.corner)));
    const serves = (walker: Walker) =>
      Number(wanted.has(cornerKey(walker.out.path[0]!)) || wanted.has(cornerKey(walker.back.path[0]!)));
    const quieter = (stop: Stop) => stop.weight < (this.demand.get(cornerKey(stop.corner)) ?? 0);
    const journeys = [...previous.entries()];
    if (opened.length) journeys.sort(([, a], [, b]) => serves(b) / b.cycle - serves(a) / a.cycle);
    for (const [i, walker] of journeys) {
      if (walker.slot >= capacity) continue;
      const path = walker.out.path.map((at) => this.village.streets.get(cornerKey(at))!);
      const from = doors.get(path[0]!);
      const to = doors.get(path.at(-1)!);
      if (!path.every((at, j) => at && (!j || at.links.includes(path[j - 1]!)))) continue;
      const changed = path.some((at, j) => {
        const old = walker.out.path[j]!;
        const curb = priorCurbs.get(old);
        const side = this.curbs.get(at);
        return at.halfWidth !== old.halfWidth || side?.x !== curb?.x || side?.z !== curb?.z;
      });
      if (
        ![walker.out, walker.back].every(({ line }) =>
          line.every((p, j) => this.village.allows(p, 0.04) && (!j || clearSegment(this.village, line, j))),
        )
      )
        continue;
      const releasing =
        walker.retiring ||
        !from ||
        !to ||
        changed ||
        this.walkers.length - leaving.size >= keep ||
        quieter(from) ||
        quieter(to);
      if (releasing) {
        if (walker.inside || walker.wait > 0) continue;
        walker.retiring = true;
        leaving.add(walker);
      }
      walker.out.path = path;
      walker.back.path = path.slice().reverse();
      this.walkers.push(walker);
      this.occupied.push(slots[i]!);
      if (!releasing) for (const stop of [from, to]) load.set(stop, load.get(stop)! + 1);
    }
    return { load, opened, leaving };
  }

  private *journey(
    from: StreetCorner,
    to: StreetCorner,
    side: number,
    round: number,
    visiting: boolean,
    first: boolean,
  ) {
    const path = streetRoute(from, to);
    const reverse = path.slice().reverse();
    const start = doorSpace(path, round >= 6 ? 0 : side % 2 ? 1 : -1, this.village, this.curbs);
    const end = doorSpace(
      reverse,
      round >= 6 ? 0 : (side + Math.floor(round / 2)) % 2 ? -1 : 1,
      this.village,
      this.curbs,
    );
    const outward = rightLane(path, this.village, this.curbs, side % 3, start, end);
    yield;
    const inward = rightLane(reverse, this.village, this.curbs, side % 3, end, start);
    yield;
    const last = path.length - 1;
    if (outward[0] !== inward[last]) outward[0] = inward[last] = path[0]!;
    if (outward[last] !== inward[0]) outward[last] = inward[0] = path[last]!;
    const out = leg(path, outward);
    const back = leg(reverse, inward);
    const travel = out.seconds + back.seconds;
    const cycle = !visiting && travel + 1 < this.period / 2 && first ? this.period / 2 : this.period;
    const spare = cycle - travel;
    if (spare < 0.6) return;
    const stay = round % 3 === 0 ? spare / 2 : round % 3 === 1 ? 0.5 : spare - 0.5;
    const turn = out.seconds + (visiting ? Math.min(spare - 0.4, 4) : stay);
    return {
      out,
      back,
      turn,
      cycle,
      phase: 0,
      slot: -1,
      inside: true,
      retiring: false,
      line: out.line,
      path,
      distance: 0,
      wait: 0,
    };
  }

  cartSpeed(path: Point[], distance: number) {
    const speed = 0.36;
    const frame = Math.floor(this.time * SAMPLES);
    for (let i = 1; i <= 4 * SAMPLES && distance < path.length - 1; i++) {
      distance = advance(path, distance, speed / SAMPLES);
      const at = along(path, distance);
      for (const footsteps of this.occupied) {
        const p = footsteps[(frame + i) % footsteps.length]!;
        if ((p.x - at.x) ** 2 + (p.z - at.z) ** 2 < (VILLAGE_GATE_ROAD.halfWidth - FOOT_WIDTH / 2) ** 2 - 1e-6)
          return 0;
      }
    }
    return speed;
  }

  step(seconds: number) {
    this.time += seconds;
    for (const walker of this.walkers) position(walker, this.time);
  }
}
