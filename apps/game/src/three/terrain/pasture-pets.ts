import { Float32BufferAttribute, Matrix4, Vector3, Mesh, type Scene } from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { attribute, Fn, normalLocal, positionLocal, transformNormal, uniformArray, vec4 } from "three/tsl";
import MeshStandardNodeMaterial from "three/src/materials/nodes/MeshStandardNodeMaterial.js";
import type { Node } from "three/webgpu";
import { petGeometry } from "../structures/freed-pet";
import { latticeToWorld } from "../utils/hex-lattice";
import type { TerrainSurface } from "./terrain-surface";
import type { StreetCorner, VillageLife, VillagePet } from "./village-lanes";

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

function herd(pets: VillagePet[], poses: Matrix4[]) {
  const animals = pets.map((pet, i) => {
    const geometry = petGeometry(pet, true);
    geometry.setAttribute(
      "pet",
      new Float32BufferAttribute(new Float32Array(geometry.getAttribute("position").count).fill(i), 1),
    );
    return geometry;
  });
  const geometry = mergeGeometries(animals);
  for (const animal of animals) animal.dispose();
  const material = new MeshStandardNodeMaterial({ vertexColors: true });
  const pose = uniformArray(poses, "mat4").element(
    attribute<"float">("pet", "float").toInt(),
  ) as unknown as Node<"mat4">;
  material.positionNode = Fn(() => {
    normalLocal.assign(transformNormal(normalLocal, pose));
    return pose.mul(vec4(positionLocal, 1)).xyz;
  })();
  const mesh = new Mesh(geometry, material);
  mesh.name = "Pasture pets";
  mesh.frustumCulled = false;
  return mesh;
}

export class PasturePets {
  private mesh?: ReturnType<typeof herd>;
  private animals: ReturnType<typeof residents> = [];
  private poses: Matrix4[] = [];
  private time = 0;
  private readonly scale = new Vector3();

  constructor(
    private readonly scene: Scene,
    private readonly surface: TerrainSurface,
  ) {}

  update(life: VillageLife, porch: StreetCorner, reduced: boolean) {
    const next = residents(life, porch);
    if (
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
    const arrival = this.animals.length === 0;
    this.dispose();
    if (!next.length) return;
    this.time = arrival ? 0 : 4;
    this.animals = next;
    this.poses = next.map(() => new Matrix4());
    this.mesh = herd(
      next.map(({ pet }) => pet),
      this.poses,
    );
    this.scene.add(this.mesh);
    this.step(0, reduced);
  }

  step(seconds: number, reduced: boolean) {
    if (!this.mesh) return;
    this.time = reduced ? 4 : this.time + seconds;
    this.animals.forEach(({ x, z, angle, pace, waiting }, i) => {
      const greeting = i === 0 && this.time < 3;
      const a = angle + Math.sin(this.time * 0.7) * 0.9;
      const approach = greeting ? Math.sin((Math.PI * this.time) / 3) : 0;
      const px = waiting ? x + 0.27 * (1 - approach) : x + 0.38 * Math.sin(a) * (1 - approach);
      const pz = waiting ? z - 0.24 * (1 - approach) : z + 0.38 * Math.cos(a) * (1 - approach) + 0.75 * approach;
      const walking = Math.cos(this.time * 0.7);
      const yaw = waiting
        ? reduced
          ? 0
          : Math.sin(this.time * 2) * 0.3
        : greeting
          ? this.time < 1.5
            ? 0
            : Math.PI
          : a + (walking * Math.PI) / 2;
      const hop =
        reduced || (waiting && !greeting)
          ? 0
          : Math.abs(Math.sin(this.time * pace * 16)) * (greeting ? 0.08 : 0.035 * Math.abs(walking));
      this.poses[i]!.makeRotationY(yaw)
        .scale(this.scale.setScalar(waiting ? 0.43 : 0.33 + approach * 0.12))
        .setPosition(px, this.surface.sampleHeight(px, pz) + hop, pz);
    });
  }
  dispose() {
    this.mesh?.removeFromParent();
    this.mesh?.geometry.dispose();
    this.mesh?.material.dispose();
    this.mesh = undefined;
    this.animals = [];
    this.poses = [];
  }
}
