import {
  Group,
  IcosahedronGeometry,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Vector3,
} from "three";
import { petGeometry } from "./freed-pet";
import type { VillagePet } from "../terrain/village-lanes";
import type { RiggedBeastActor } from "./rigged-beasts";

export class PetFreeing {
  readonly root = new Group();
  private readonly pet;
  private readonly mist;
  private readonly heading;
  private readonly startScale;
  private elapsed = 0;

  constructor(
    pet: VillagePet,
    at: Vector3,
    home: Vector3 | undefined,
    private readonly beast: RiggedBeastActor | undefined,
    private readonly reduced: boolean,
  ) {
    this.root.position.copy(at);
    this.root.position.y = beast?.position.y ?? 0.1;
    this.heading = home ? home.clone().sub(at).setY(0).normalize() : new Vector3(0, 0, 1);
    this.pet = new Mesh(petGeometry(pet, false), new MeshStandardMaterial({ vertexColors: true }));
    this.root.add(this.pet);
    this.startScale = beast?.root.scale.x ?? 1;
    if (!reduced) {
      this.mist = new InstancedMesh(
        new IcosahedronGeometry(1),
        new MeshBasicMaterial({ color: 0x30213f, transparent: true, depthWrite: false }),
        10,
      );
      this.mist.frustumCulled = false;
      this.root.add(this.mist);
    }
    this.step(0);
  }

  step(seconds: number) {
    this.elapsed += seconds;
    if (this.elapsed >= 1.2) return false;
    const t = this.reduced ? 0.48 : this.elapsed;
    const change = Math.min(1, t / 0.32);
    const hop = change === 1 ? 0 : Math.sin(Math.PI * change);
    if (this.beast) {
      this.beast.root.scale.setScalar(this.startScale * (1 - change));
      this.beast.root.position.y = this.root.position.y + hop * 0.4;
    }
    this.peelMist(t);
    const run = Math.max(0, (t - 0.6) / 0.6);
    const stride = Math.abs(Math.sin(run * Math.PI * 4));
    this.pet.position.copy(this.heading).multiplyScalar(run * 1.35);
    this.pet.position.y = hop * 0.45 + stride * 0.1;
    this.pet.rotation.y = Math.atan2(this.heading.x, this.heading.z) * Math.min(1, run * 4);
    this.pet.scale.setScalar(0.65 * change * Math.min(1, (1 - run) * 4));
    return true;
  }

  private peelMist(t: number) {
    if (!this.mist) return;
    const lift = Math.min(1, t / 0.65);
    this.mist.visible = lift < 1;
    if (!this.mist.visible) return;
    this.mist.material.opacity = 0.85 * (1 - lift);
    const pose = new Matrix4();
    for (let i = 0; i < this.mist.count; i++) {
      const a = i * 2.4 + lift * 1.8;
      const r = 0.27 + 0.6 * lift;
      const size = (0.22 + 0.06 * (i % 3)) * (1 - lift * 0.7);
      pose
        .makeScale(size, size * 1.25, size)
        .setPosition(Math.cos(a) * r, 0.22 + (i % 3) * 0.18 + lift * (1 + (i % 2) * 0.5), Math.sin(a) * r);
      this.mist.setMatrixAt(i, pose);
    }
    this.mist.instanceMatrix.needsUpdate = true;
  }

  dispose() {
    this.beast?.dispose();
    this.root.removeFromParent();
    this.pet.geometry.dispose();
    this.pet.material.dispose();
    this.mist?.geometry.dispose();
    this.mist?.material.dispose();
    this.mist?.dispose();
  }
}
