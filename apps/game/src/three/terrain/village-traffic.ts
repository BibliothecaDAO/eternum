import { latticeToWorld } from "../utils/hex-lattice";
import { seededRandom } from "../utils/seeded-random";
import { TERRAIN_HEX_CORNER_OFFSETS } from "./terrain-coordinates";
import { cornerKey, type StreetCorner, type VillageLife, type WalkableVillage } from "./village-lanes";

interface Stop {
  corner: StreetCorner;
  weight: number;
}

function stops({ streets, castleDoor, gateDoor }: WalkableVillage, { plots }: VillageLife): Stop[] {
  const destinations = [
    { corner: castleDoor, weight: 1 },
    { corner: gateDoor, weight: 1 },
  ];
  for (const plot of plots) {
    if (plot.paused || plot.full) continue;
    const centre = latticeToWorld(plot.col, plot.row);
    const ring = TERRAIN_HEX_CORNER_OFFSETS.map((offset) =>
      streets.get(cornerKey({ x: centre.x + offset.x, z: centre.z + offset.z })),
    );
    const corner = ring[(1 + plot.facing) % ring.length] ?? ring.find(Boolean);
    if (corner) destinations.push({ corner, weight: 1 + plot.boost / 10_000 });
  }
  return destinations;
}

function route(from: StreetCorner, to: StreetCorner) {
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

interface Walker {
  path: StreetCorner[];
  distance: number;
  speed: number;
  wait: number;
}

export class VillageTraffic {
  walkers: Walker[] = [];
  private readonly random = seededRandom(42);
  private destinations: Stop[] = [];

  update(village: WalkableVillage, life: VillageLife, radius: number) {
    this.destinations = stops(village, life);
    const count = Math.min(radius * 6, this.destinations.length * 2);
    this.walkers = Array.from({ length: count }, (_, index) => {
      const current = this.walkers[index];
      const ongoing = current && this.continueWalk(current, village);
      if (ongoing) return ongoing;
      const from = this.destinations[index % this.destinations.length]!.corner;
      const path = this.depart(from);
      return {
        path,
        distance: this.random() * (path.length - 1),
        speed: 0.4 + this.random() * 0.2,
        wait: 0,
      };
    });
  }

  private continueWalk(walker: Walker, village: WalkableVillage) {
    const path = walker.path.map((point) => village.streets.get(cornerKey(point)));
    if (!path.every((point) => point !== undefined)) return;
    if (!this.destinations.some((stop) => stop.corner === path.at(-1))) return;
    if (path.some((point, i) => i > 0 && !path[i - 1]!.links.includes(point))) return;
    return { ...walker, path };
  }

  private depart(from: StreetCorner) {
    const choices = this.destinations.filter(({ corner }) => corner !== from);
    let pick = this.random() * choices.reduce((sum, stop) => sum + stop.weight, 0);
    for (const { corner, weight } of choices) {
      pick -= weight;
      if (pick <= 0) return route(from, corner);
    }
    throw new Error("No other village destination");
  }

  step(seconds: number) {
    for (const walker of this.walkers) {
      if (walker.wait > 0) {
        walker.wait -= seconds;
        if (walker.wait > 0) continue;
        walker.path = this.depart(walker.path.at(-1)!);
        walker.distance = 0;
      }
      const end = walker.path.length - 1;
      walker.distance = Math.min(end, walker.distance + seconds * walker.speed);
      if (walker.distance === end) walker.wait = 1 + this.random() * 2;
    }
  }
}
