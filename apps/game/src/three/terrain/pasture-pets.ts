import { Matrix4, Vector3, type Ray } from "three";
import { paddocks } from "../structures/paddock";
import { GRAZE_ANGLE, PET_RADIUS, Roamer } from "./pasture-run";
import { DistantPets, petGeometry } from "../structures/freed-pet";
import { hexKey, latticeToWorld } from "../utils/hex-lattice";
import type { TerrainSurface } from "./terrain-surface";
import { streetRoute } from "./village-traffic";
import type { StreetCorner, VillageLife, WalkableVillage } from "./village-lanes";

function residents(life: VillageLife, porch: StreetCorner) {
  const animals = life.plots.flatMap(({ col, row, pets }) =>
    pets.map((pet, index) => ({
      pet,
      waiting: false,
      ...latticeToWorld(col, row),
      slot: index,
      col,
      row,
    })),
  );
  if (life.waiting)
    animals.unshift({ pet: life.waiting, waiting: true, x: porch.x, z: porch.z - 0.18, slot: 0, col: 0, row: 0 });
  return animals;
}

type Resident = ReturnType<typeof residents>[number];
type Point = { x: number; z: number };

function porchPlaces(guest: Point, village: WalkableVillage) {
  const street = Array.from(village.streets.values());
  let best = [village.castleDoor, village.castleDoor] as Point[],
    room = -Infinity;
  for (const side of [1, -1]) {
    for (let i = 0; i < 12; i++) {
      const angle = 0.7 + i * 0.16;
      const at = (d: number) => ({ x: guest.x + side * Math.sin(angle) * d, z: guest.z - 1 + Math.cos(angle) * d });
      const pair = [at(0.89), at(1.05)];
      if (!pair.every((p) => village.allows(p, 0.06))) continue;
      const door = village.castleDoor;
      const start = pair[0]!;
      const steps = Math.ceil(Math.hypot(start.x - door.x, start.z - door.z) / 0.05);
      if (
        Array.from({ length: steps }, (_, j) => j / steps).some(
          (t) => !village.allows({ x: start.x + (door.x - start.x) * t, z: start.z + (door.z - start.z) * t }),
        )
      )
        continue;
      const gap = Math.min(
        ...street.map((q) => Math.min(...pair.map((p) => Math.hypot(p.x - q.x, p.z - q.z))) - q.halfWidth),
      );
      if (gap > room) {
        room = gap;
        best = pair;
      }
      if (room > 0.46) return best;
    }
  }
  return best;
}

function pathHome(village: WalkableVillage, start: Point, home: Resident, walker: Roamer, group: Roamer[]) {
  const gate = walker.run.gate;
  const door = village.doorAt(gate.centre);
  if (!door.links.length) return;
  walker.enter(group);
  const path: Point[] = [start, ...streetRoute(village.castleDoor, door), gate.at, walker.at];
  const lengths = path.slice(1).map((b, i) => Math.hypot(b.x - path[i]!.x, b.z - path[i]!.z));
  const length = lengths.reduce((sum, value) => sum + value, 0);
  return { home, path, lengths, length, travel: 0, village };
}

function alongStreet(run: NonNullable<ReturnType<typeof pathHome>>) {
  let distance = run.travel;
  for (const [index, length] of run.lengths.entries()) {
    if (distance >= length) {
      distance -= length;
      continue;
    }
    const from = run.path[index]!,
      to = run.path[index + 1]!;
    const t = distance / length;
    const point = { x: from.x + (to.x - from.x) * t, z: from.z + (to.z - from.z) * t };
    const entering = index >= run.lengths.length - 2;
    return {
      ...(entering || run.village.allows(point) ? point : to),
      yaw: Math.atan2(to.x - from.x, to.z - from.z),
      leap: entering
        ? Math.max(0, 1 - (Math.hypot(point.x - run.path.at(-2)!.x, point.z - run.path.at(-2)!.z) / 0.26) ** 2)
        : 0,
    };
  }
  return null;
}

function fitToRun(shape: ReturnType<typeof petGeometry>) {
  shape.computeBoundingBox();
  const box = shape.boundingBox!;
  const centre = box.getCenter(new Vector3());
  shape.translate(-centre.x, -box.min.y, -centre.z);
  const vertices = shape.getAttribute("position");
  const lean = Math.sin(GRAZE_ANGLE);
  let radiusSquared = 0;
  for (let i = 0; i < vertices.count; i++) {
    const reach = Math.abs(vertices.getZ(i)) + vertices.getY(i) * lean;
    radiusSquared = Math.max(radiusSquared, vertices.getX(i) ** 2 + reach ** 2);
  }
  const scale = Math.min(0.31, PET_RADIUS / Math.sqrt(radiusSquared));
  shape.scale(scale, scale, scale);
}

export class PasturePets {
  private animals: ReturnType<typeof residents> = [];
  poses: Matrix4[] = [];
  private porch: Point[] = [];
  private time = 0;
  private village?: WalkableVillage;
  private roaming = new Map<Resident, Roamer>();
  private groups: Roamer[][] = [];
  private run?: ReturnType<typeof pathHome>;
  private near = false;
  private hello = 0;
  private refusal = 0;
  private facing = 0;
  private readonly tilt = new Matrix4();
  private readonly target = new Vector3();
  private readonly scale = new Vector3();

  constructor(private readonly surface: TerrainSurface) {}

  private readonly distant = new DistantPets();
  private realm?: number;
  private close = false;

  private visit(realm: number) {
    if (this.realm === realm) return;
    this.distant.dispose();
    this.realm = realm;
  }

  prepare(life: VillageLife) {
    this.visit(life.realmId);
    const pets = life.plots.flatMap((plot) => plot.pets);
    if (life.waiting) pets.unshift(life.waiting);
    return this.distant.prepare(pets);
  }

  detail(pixelsPerUnit: number) {
    const close = pixelsPerUnit * 0.4 >= 40;
    if (this.close === close) return false;
    this.close = close;
    return true;
  }

  *geometries(close = this.close) {
    for (const { pet, waiting } of this.animals) {
      const shape = close ? petGeometry(pet, false) : this.distant.copy(pet);
      if (close) {
        shape.translate(0, -0.5, 0).rotateX(-0.55).translate(0, 0.5, 0);
        const colors = shape.getAttribute("color");
        for (let i = 0; i < colors.count; i++) {
          const red = colors.getX(i),
            green = colors.getY(i),
            blue = colors.getZ(i);
          const fill = (red + green + blue) * 0.1;
          colors.setXYZ(i, red * 1.25 + fill, green * 1.6 + fill, blue * 1.65 + fill);
        }
      }
      if (!waiting) fitToRun(shape);
      yield shape;
    }
  }

  underPointer(ray: Ray) {
    const first = this.animals[0];
    if (!first?.waiting) return;
    this.target.setFromMatrixPosition(this.poses[0]!);
    this.target.y += 0.24;
    if (ray.distanceSqToPoint(this.target) <= 0.32 ** 2) return first.pet.id;
  }

  poke(ray: Ray) {
    for (const [index, animal] of this.animals.entries()) {
      const walker = this.roaming.get(animal);
      if (!walker) continue;
      this.target.setFromMatrixPosition(this.poses[index]!);
      this.target.y += 0.14;
      if (ray.distanceSqToPoint(this.target) > PET_RADIUS ** 2) continue;
      walker.poke();
      return true;
    }
    return false;
  }

  approach(near: boolean) {
    if (near && !this.near) this.hello = 0.55;
    this.near = near;
  }

  refused(plot: { col: number; row: number } | null) {
    const pet = this.animals[0];
    if (!pet?.waiting) return;
    this.refusal = 1.5;
    const goal = plot && latticeToWorld(plot.col, plot.row);
    this.facing = goal ? Math.atan2(goal.x - pet.x, goal.z - pet.z) : 0;
  }

  update(life: VillageLife, village: WalkableVillage, reduced: boolean) {
    const next = residents(life, village.castleDoor);
    if (
      village === this.village &&
      next.length === this.animals.length &&
      next.every(({ pet, x, z, waiting }, i) => {
        const prior = this.animals[i]!;
        return (
          x === prior.x &&
          z === prior.z &&
          waiting === prior.waiting &&
          pet.id === prior.pet.id &&
          pet.kind === prior.pet.kind &&
          pet.looks === prior.pet.looks
        );
      })
    )
      return;
    const arrival = this.animals.length === 0;
    const previous = this.animals[0];
    const housed = previous?.waiting && next.find((animal) => !animal.waiting && animal.pet.id === previous.pet.id);
    const start = housed && new Vector3().setFromMatrixPosition(this.poses[0]!);
    this.clearResidents();
    this.visit(life.realmId);
    this.village = village;
    if (!next.length) return;
    for (const area of paddocks(life.plots, village)) {
      const members: Roamer[] = [];
      for (const animal of next) {
        if (animal.waiting || !area.plots.has(hexKey(animal))) continue;
        const walker = new Roamer(area, animal, animal.slot, animal.pet.id);
        members.push(walker);
        this.roaming.set(animal, walker);
      }
      const entrant = housed ? this.roaming.get(housed) : undefined;
      if (housed && start && entrant?.run === area && !reduced)
        this.run = pathHome(village, start, housed, entrant, members);
      this.groups.push(members);
    }
    this.time = arrival ? 0 : 4;
    const guest = next[0]!;
    if (guest.waiting) this.porch = porchPlaces(guest, village);
    this.animals = next;
    this.poses = next.map(() => new Matrix4());
    this.step(0, reduced);
  }

  occupied(x: number, z: number, radius: number) {
    const near = (p: Point) => (p.x - x) ** 2 + (p.z - z) ** 2 < (radius + 0.4) ** 2;
    return this.porch.some(near);
  }

  step(seconds: number, reduced: boolean) {
    if (!this.animals.length) return;
    this.time = reduced ? 4 : this.time + seconds;
    this.hello = reduced ? 0 : Math.max(0, this.hello - seconds);
    this.refusal = reduced ? 0 : Math.max(0, this.refusal - seconds);
    if (reduced) this.run = undefined;
    if (this.run) {
      this.run.travel += seconds * Math.max(2, this.run.length / 2.5);
      if (this.run.travel >= this.run.length) this.run = undefined;
    }
    const runner = this.run && alongStreet(this.run);
    for (let left = reduced ? 0 : Math.min(seconds, 0.25); left > 0; left -= 0.05) {
      for (const members of this.groups)
        for (const pet of members) {
          if (this.run && this.roaming.get(this.run.home) === pet) continue;
          pet.step(Math.min(left, 0.05), members, this.time - left);
        }
    }
    this.animals.forEach((animal, i) => {
      const { x, z } = animal;
      if (runner && this.run?.home === animal) {
        const hop = 0.045 * Math.abs(Math.sin(this.time * 18)) + 0.55 * runner.leap;
        this.place(i, runner.x, runner.z, runner.yaw, 1, hop);
        return;
      }
      const roaming = this.roaming.get(animal);
      if (roaming) {
        this.place(
          i,
          roaming.at.x,
          roaming.at.z,
          roaming.yaw,
          1,
          reduced ? 0 : roaming.hop,
          reduced ? 0 : roaming.tilt,
          roaming.height,
        );
        return;
      }
      const greeting = i === 0 && this.time < 3;
      const approach = greeting ? Math.sin((Math.PI * this.time) / 3) : 0;
      const [a, b] = this.porch as [Point, Point];
      const at = { x: a.x + (b.x - a.x) * approach, z: a.z + (b.z - a.z) * approach };
      let yaw = greeting ? (this.time < 1.5 ? 0 : Math.PI) : reduced ? 0 : Math.sin(this.time * 1.6) * 0.4;
      let hop = greeting ? Math.abs(Math.sin(this.time * 16)) * 0.08 : 0;
      const alert = this.near && !reduced;
      if (alert) hop += Math.sin((Math.PI * this.hello) / 0.55) * 0.15;
      if (this.refusal > 0) yaw = this.refusal > 0.85 ? Math.sin((1.5 - this.refusal) * 20) * 0.72 : this.facing;
      if (runner && this.run?.home.x === x && this.run.home.z === z) yaw = Math.atan2(runner.x - at.x, runner.z - at.z);
      this.place(i, at.x, at.z, yaw, 0.43, hop, alert ? -0.32 : 0);
    });
  }

  private place(index: number, x: number, z: number, yaw: number, size: number, hop: number, tilt = 0, height = 1) {
    const pose = this.poses[index]!.makeRotationY(yaw);
    if (tilt) pose.multiply(this.tilt.makeRotationX(tilt));
    pose.scale(this.scale.set(size, size * height, size)).setPosition(x, this.surface.sampleHeight(x, z) + hop, z);
  }

  dispose() {
    this.distant.dispose();
    this.clearResidents();
  }

  private clearResidents() {
    this.porch = [];
    this.run = undefined;
    this.near = false;
    this.hello = 0;
    this.refusal = 0;
    this.village = undefined;
    this.roaming.clear();
    this.groups = [];
    this.animals = [];
    this.poses = [];
  }
}
