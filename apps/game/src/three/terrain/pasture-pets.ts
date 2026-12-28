import { Matrix4, Vector3, type Ray } from "three";
import { petGeometry } from "../structures/freed-pet";
import { latticeToWorld } from "../utils/hex-lattice";
import type { TerrainSurface } from "./terrain-surface";
import { streetRoute } from "./village-traffic";
import type { StreetCorner, VillageLife, WalkableVillage } from "./village-lanes";

function residents(life: VillageLife, porch: StreetCorner) {
  const animals = life.plots.flatMap(({ col, row, pets }) =>
    pets.map((pet, index) => ({
      pet,
      waiting: false,
      ...latticeToWorld(col, row),
      angle: (index * 2 * Math.PI) / pets.length,
      pace: 0.6 + Number(pet.id % 5n) * 0.05,
    })),
  );
  if (life.waiting)
    animals.unshift({ pet: life.waiting, waiting: true, x: porch.x, z: porch.z - 0.18, angle: 0, pace: 1 });
  return animals;
}

type Resident = ReturnType<typeof residents>[number];
type Point = { x: number; z: number };

function pathHome(village: WalkableVillage, start: Point, home: Resident) {
  const distance = (p: Point) => Math.hypot(p.x - home.x, p.z - home.z);
  let gate = village.castleDoor;
  for (const corner of village.streets.values()) if (distance(corner) < distance(gate)) gate = corner;
  const path: Point[] = [start, ...streetRoute(village.castleDoor, gate), home];
  const lengths = path.slice(1).map((b, i) => Math.hypot(b.x - path[i]!.x, b.z - path[i]!.z));
  const length = lengths.reduce((sum, value) => sum + value, 0);
  return { home, path, lengths, length, travel: 0 };
}

function alongStreet(run: ReturnType<typeof pathHome>) {
  let distance = run.travel;
  for (const [index, length] of run.lengths.entries()) {
    if (distance >= length) {
      distance -= length;
      continue;
    }
    const from = run.path[index]!,
      to = run.path[index + 1]!;
    const t = distance / length;
    return {
      x: from.x + (to.x - from.x) * t,
      z: from.z + (to.z - from.z) * t,
      yaw: Math.atan2(to.x - from.x, to.z - from.z),
      leap: index === run.lengths.length - 1 ? Math.sin(t * Math.PI) : 0,
    };
  }
  return null;
}

export class PasturePets {
  private animals: ReturnType<typeof residents> = [];
  poses: Matrix4[] = [];
  private time = 0;
  private run?: ReturnType<typeof pathHome>;
  private near = false;
  private hello = 0;
  private refusal = 0;
  private facing = 0;
  private readonly tilt = new Matrix4();
  private readonly target = new Vector3();
  private readonly scale = new Vector3();

  constructor(private readonly surface: TerrainSurface) {}

  private close = false;

  detail(pixelsPerUnit: number) {
    const close = pixelsPerUnit * 0.4 >= 40;
    if (this.close === close) return false;
    this.close = close;
    return this.animals.length > 0;
  }

  geometries() {
    return this.animals.map(({ pet }) => {
      const shape = petGeometry(pet, !this.close);
      if (this.close) {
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
      return shape;
    });
  }

  underPointer(ray: Ray) {
    const first = this.animals[0];
    if (!first?.waiting) return;
    this.target.setFromMatrixPosition(this.poses[0]!);
    this.target.y += 0.24;
    if (ray.distanceSqToPoint(this.target) <= 0.32 ** 2) return first.pet.id;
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
    const run =
      housed && !reduced ? pathHome(village, new Vector3().setFromMatrixPosition(this.poses[0]!), housed) : undefined;
    this.dispose();
    if (!next.length) return;
    this.run = run;
    this.time = arrival ? 0 : 4;
    this.animals = next;
    this.poses = next.map(() => new Matrix4());
    this.step(0, reduced);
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
    this.animals.forEach((animal, i) => {
      const { x, z, angle, pace, waiting } = animal;
      if (runner && this.run?.home === animal) {
        const hop = 0.045 * Math.abs(Math.sin(this.time * 18)) + 0.18 * runner.leap;
        this.place(i, runner.x, runner.z, runner.yaw, 0.36, hop);
        return;
      }
      const greeting = i === 0 && this.time < 3;
      const approach = greeting ? Math.sin((Math.PI * this.time) / 3) : 0;
      const wander = !waiting && angle === 0 && !greeting && !reduced;
      const phase = wander ? (this.time - 3) * pace : 0;
      const turn = Math.sin(phase);
      const across = 0.41 * turn;
      const along = 0.31 + 0.22 * Math.cos(phase);
      const px = waiting ? x + 0.62 - 0.14 * approach : x + (wander ? across : 0.53 * Math.sin(angle));
      const pz = waiting ? z - 0.24 * (1 - approach) : z + (wander ? along : 0.53 * Math.cos(angle)) + 0.22 * approach;
      const look = reduced ? 0 : Math.sin(this.time * pace * 1.6 + angle) * 0.4;
      let yaw = greeting
        ? this.time < 1.5
          ? 0
          : Math.PI
        : wander
          ? Math.atan2(0.41 * Math.cos(phase), -0.22 * turn)
          : waiting
            ? look
            : Math.sin(angle) * -0.65 + look;
      if (this.close && !greeting && !wander) yaw = look * 0.35;
      let hop = greeting || wander ? Math.abs(Math.sin(this.time * pace * 16)) * (greeting ? 0.08 : 0.035) : 0;
      const alert = waiting && this.near && !reduced;
      if (alert) hop += Math.sin((Math.PI * this.hello) / 0.55) * 0.15;
      if (waiting && this.refusal > 0)
        yaw = this.refusal > 0.85 ? Math.sin((1.5 - this.refusal) * 20) * 0.72 : this.facing;
      if (runner && this.run?.home.x === x && this.run.home.z === z) yaw = Math.atan2(runner.x - px, runner.z - pz);
      this.place(i, px, pz, yaw, waiting ? 0.43 : 0.33 + approach * 0.12, hop, alert ? -0.32 : 0);
    });
  }

  private place(index: number, x: number, z: number, yaw: number, size: number, hop: number, tilt = 0) {
    const pose = this.poses[index]!.makeRotationY(yaw);
    if (tilt) pose.multiply(this.tilt.makeRotationX(tilt));
    pose.scale(this.scale.setScalar(size)).setPosition(x, this.surface.sampleHeight(x, z) + hop, z);
  }

  dispose() {
    this.run = undefined;
    this.near = false;
    this.hello = 0;
    this.refusal = 0;
    this.animals = [];
    this.poses = [];
  }
}
