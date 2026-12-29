import { getNeighborHexes, type HexPosition } from "@bibliothecadao/types";
import { onSide } from "../structures/plot-rim";
import { BALL, FENCE, type paddocks, SHELTER, TROUGH } from "../structures/paddock";
import { hexKey, latticeHexAt, latticeToWorld } from "../utils/hex-lattice";
import { seededRandom } from "../utils/seeded-random";

type Point = { x: number; z: number };
type Run = ReturnType<typeof paddocks>[number];
type Goal = Point & { action: "rest" | "graze" | "play" | "walk" };
export const PET_RADIUS = 0.17;
export const GRAZE_ANGLE = 0.18;
const gap = 2 * PET_RADIUS + 0.02;
const clearanceToRail = PET_RADIUS + 0.04;
const byShelter = SHELTER - 0.22 - PET_RADIUS;
const byTrough = TROUGH - 0.09 - PET_RADIUS;
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.z - b.z);

function inside(run: Run, p: Point) {
  const tile = latticeHexAt(p.x, p.z);
  const key = hexKey(tile);
  if (!run.plots.has(key)) return false;
  for (const { a, dx, dz, lengthSq } of run.rails) {
    const x = p.x - a.x,
      z = p.z - a.z;
    const t = Math.max(0, Math.min(1, (x * dx + z * dz) / lengthSq));
    if ((x - t * dx) ** 2 + (z - t * dz) ** 2 < clearanceToRail ** 2) return false;
  }
  for (const side of [run.shed, run.trough]) {
    if (side.key !== key) continue;
    const dx = p.x - side.centre.x,
      dz = p.z - side.centre.z;
    const outward = (side.at.x - side.centre.x) * dx + (side.at.z - side.centre.z) * dz;
    if (outward > FENCE * (side === run.shed ? byShelter : byTrough)) return false;
  }
  return true;
}

function grazingSpot(plot: HexPosition, random: () => number): Goal {
  const centre = latticeToWorld(plot.col, plot.row);
  const radius = Math.sqrt(random()) * 0.49;
  const angle = random() * 2 * Math.PI;
  return {
    x: centre.x + Math.sin(angle) * radius,
    z: centre.z + Math.cos(angle) * radius,
    action: random() < 0.3 ? "rest" : "graze",
  };
}

export class Roamer {
  readonly random;
  readonly speed: number;
  readonly at: Point;
  yaw: number;
  private readonly facing: number;
  private goal: Goal;
  private idle = 0;
  private stalled = 0;
  private spring = 0;
  private stride = 0;
  hop = 0;
  tilt = 0;
  height = 1;

  constructor(
    readonly run: Run,
    plot: HexPosition,
    slot: number,
    id: bigint,
  ) {
    this.random = seededRandom(Number(id % 4294967296n));
    this.speed = 0.28 + 0.25 * this.random();
    const centre = latticeToWorld(plot.col, plot.row);
    this.at = onSide({ centre, edge: run.shed.edge }, slot % 2 ? -0.25 : byShelter - 0.01, slot < 2 ? -0.185 : 0.185);
    this.goal = { ...this.at, action: "graze" };
    this.idle = this.random() * 1.5;
    this.facing = this.random() - 0.5;
    this.yaw = this.facing;
  }

  enter(group: readonly Roamer[]) {
    const gate = this.run.gate;
    const entry = onSide(gate, 0.44);
    if (inside(this.run, entry) && group.every((p) => p === this || distance(p.at, entry) >= gap))
      Object.assign(this.at, entry);
    else {
      const closest = group.reduce((a, b) => (distance(a.at, gate.at) < distance(b.at, gate.at) ? a : b));
      const previous = { ...closest.at };
      Object.assign(closest.at, this.at);
      Object.assign(this.at, previous);
      closest.goal = { ...closest.at, action: "graze" };
    }
    this.goal = { ...this.at, action: "walk" };
  }

  poke() {
    this.spring = 0.55;
    this.yaw = 0;
    this.idle = 0.8;
  }

  private destination(peers: readonly Roamer[]): Goal {
    const plot = latticeHexAt(this.at.x, this.at.z);
    const key = hexKey(plot);
    const next = getNeighborHexes(plot.col, plot.row).filter((n) => this.run.plots.has(hexKey(n)));
    const { gate, trough, shed } = this.run;
    const roll = this.random();
    if (roll < 0.5 && next.length) {
      const nearby = new Set([key, ...next.map(hexKey)]);
      let best: Point | undefined;
      let space = gap;
      for (const { a, dx, dz, lengthSq, side } of this.run.rails) {
        if (!nearby.has(side.key) || side === shed || side === trough) continue;
        const inset = (clearanceToRail + 0.01) / Math.sqrt(lengthSq);
        const point = { x: a.x + dx / 2 - dz * inset, z: a.z + dz / 2 + dx * inset };
        if (!inside(this.run, point)) continue;
        let clearance = Infinity;
        for (const peer of peers) clearance = Math.min(clearance, distance(point, peer.at));
        if (clearance > space) {
          best = point;
          space = clearance;
        }
      }
      if (best) return { ...best, action: "graze" };
      const other = next[Math.floor(this.random() * next.length)]!;
      return { ...grazingSpot(other, this.random), action: "walk" };
    }
    if (roll < 0.62) {
      if (key === trough.key && (key !== shed.key || this.random() < 0.5))
        return { ...onSide(trough, byTrough - 0.01), action: "graze" };
      if (key === shed.key) return { ...onSide(shed, byShelter - 0.01), action: "rest" };
    }
    if (roll < 0.74 && key === gate.key) return { ...onSide(gate, BALL - 0.13, 0.12), action: "play" };
    if (roll > 0.85) {
      const friend = peers.find(
        (other) => other !== this && distance(other.at, this.at) > 0.6 && distance(other.at, this.at) < 1,
      );
      if (friend) {
        const d = gap / distance(friend.at, this.at);
        return {
          x: friend.at.x + (this.at.x - friend.at.x) * d,
          z: friend.at.z + (this.at.z - friend.at.z) * d,
          action: "play",
        };
      }
    }
    return grazingSpot(plot, this.random);
  }

  private advance(dt: number, peers: readonly Roamer[]) {
    const yaw = Math.atan2(this.goal.x - this.at.x, this.goal.z - this.at.z);
    for (const turn of [0, 0.6, -0.6, 1.2, -1.2]) {
      const angle = yaw + turn;
      const p = { x: this.at.x + Math.sin(angle) * dt * this.speed, z: this.at.z + Math.cos(angle) * dt * this.speed };
      if (!inside(this.run, p) || peers.some((other) => other !== this && distance(other.at, p) < gap)) continue;
      this.at.x = p.x;
      this.at.z = p.z;
      const delta = angle - this.yaw;
      this.yaw += Math.atan2(Math.sin(delta), Math.cos(delta)) * Math.min(1, dt * 9);
      this.stride += dt * this.speed * 22;
      return true;
    }
    return false;
  }

  step(dt: number, peers: readonly Roamer[], time: number) {
    this.spring = Math.max(0, this.spring - dt);
    this.idle = Math.max(0, this.idle - dt);
    if (!this.idle && (distance(this.at, this.goal) < 0.04 || this.stalled > 0.55)) {
      this.stalled = 0;
      this.goal = this.destination(peers);
    }
    const moving = !this.idle && this.advance(dt, peers);
    if (!this.idle) {
      this.stalled = moving ? 0 : this.stalled + dt;
      if (distance(this.at, this.goal) < 0.04) {
        this.idle = this.goal.action === "walk" ? 0 : 0.6 + this.random() * 1.8;
        if (this.goal.action === "play") this.spring = 0.55;
      }
    }
    const rest = this.idle > 0 && this.goal.action === "rest";
    const graze = this.idle > 0 && this.goal.action === "graze";
    const ease = Math.min(1, dt * 6);
    if (!moving && !this.spring) {
      const delta = this.facing - this.yaw;
      this.yaw += Math.atan2(Math.sin(delta), Math.cos(delta)) * ease;
    }
    this.height += ((rest ? 0.65 : 1) - this.height) * ease;
    this.tilt += ((graze ? GRAZE_ANGLE * (0.7 + Math.sin(time * 5) * 0.3) : rest ? 0.15 : 0) - this.tilt) * ease;
    this.hop = this.spring
      ? Math.sin((Math.PI * this.spring) / 0.55) * 0.13
      : moving
        ? Math.abs(Math.sin(this.stride)) * 0.035
        : 0;
  }
}
