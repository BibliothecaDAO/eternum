import { Matrix4, Vector3, type Ray } from "three";
import { paddocks } from "../structures/paddock";
import { GRAZE_ANGLE, PET_RADIUS, Roamer } from "./pasture-run";
import { DistantPets, petGeometry } from "../structures/freed-pet";
import { hexKey, latticeToWorld } from "../utils/hex-lattice";
import type { TerrainSurface } from "./terrain-surface";

import type { VillageLife, WalkableVillage } from "./village-lanes";

function residents(life: VillageLife) {
  return life.plots.flatMap(({ col, row, pets }) =>
    pets.map((pet, index) => ({
      pet,
      ...latticeToWorld(col, row),
      slot: index,
      col,
      row,
    })),
  );
}

type Resident = ReturnType<typeof residents>[number];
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

  private time = 0;
  private village?: WalkableVillage;
  private roaming = new Map<Resident, Roamer>();
  private groups: Roamer[][] = [];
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

    return this.distant.prepare(pets);
  }

  detail(pixelsPerUnit: number) {
    const close = pixelsPerUnit * 0.4 >= 40;
    if (this.close === close) return false;
    this.close = close;
    return true;
  }

  *geometries(close = this.close) {
    for (const { pet } of this.animals) {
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
      fitToRun(shape);
      yield shape;
    }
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

  update(life: VillageLife, village: WalkableVillage, reduced: boolean) {
    const next = residents(life);
    if (
      village === this.village &&
      next.length === this.animals.length &&
      next.every(({ pet, x, z }, i) => {
        const prior = this.animals[i]!;
        return (
          x === prior.x &&
          z === prior.z &&
          pet.id === prior.pet.id &&
          pet.kind === prior.pet.kind &&
          pet.looks === prior.pet.looks
        );
      })
    )
      return;
    this.clearResidents();
    this.visit(life.realmId);
    this.village = village;
    if (!next.length) return;
    for (const area of paddocks(life.plots, village)) {
      const members: Roamer[] = [];
      for (const animal of next) {
        if (!area.plots.has(hexKey(animal))) continue;
        const walker = new Roamer(area, animal, animal.slot, animal.pet.id);
        members.push(walker);
        this.roaming.set(animal, walker);
      }
      this.groups.push(members);
    }
    this.time = 0;
    this.animals = next;
    this.poses = next.map(() => new Matrix4());
    this.step(0, reduced);
  }

  step(seconds: number, reduced: boolean) {
    if (!this.animals.length) return;
    this.time = reduced ? 4 : this.time + seconds;
    for (let left = reduced ? 0 : Math.min(seconds, 0.25); left > 0; left -= 0.05) {
      for (const members of this.groups)
        for (const pet of members) {
          pet.step(Math.min(left, 0.05), members, this.time - left);
        }
    }
    this.animals.forEach((animal, i) => {
      const roaming = this.roaming.get(animal);
      if (roaming) {
        this.place(
          i,
          roaming.at.x,
          roaming.at.z,
          roaming.yaw,
          reduced ? 0 : roaming.hop,
          reduced ? 0 : roaming.tilt,
          roaming.height,
        );
        return;
      }
    });
  }

  private place(index: number, x: number, z: number, yaw: number, hop: number, tilt: number, height: number) {
    const pose = this.poses[index]!.makeRotationY(yaw);
    if (tilt) pose.multiply(this.tilt.makeRotationX(tilt));
    pose.scale(this.scale.set(1, height, 1)).setPosition(x, this.surface.sampleHeight(x, z) + hop, z);
  }

  dispose() {
    this.distant.dispose();
    this.clearResidents();
  }

  private clearResidents() {
    this.village = undefined;
    this.roaming.clear();
    this.groups = [];
    this.animals = [];
    this.poses = [];
  }
}
