import { BuildingType } from "@bibliothecadao/types";
import {
  InstancedMesh,
  Matrix4,
  MeshBasicMaterial,
  OctahedronGeometry,
  RingGeometry,
  type Scene,
  Vector3,
} from "three";
import { BUILDING_TEMPLATE_YAW } from "../scenes/hexception-models";
import { buildingPoke } from "./building-motion-material";
import { GARDEN_SKEPS, POND_JETTY, POND_WATER_Y } from "./nature-kit";

function ripple() {
  const ring = new InstancedMesh(
    new RingGeometry(0.95, 1, 24).rotateX(-Math.PI / 2),
    new MeshBasicMaterial({ color: 0xb3edff, transparent: true, depthWrite: false }),
    2,
  );
  ring.position
    .set(POND_JETTY.x * 0.4, POND_WATER_Y + 0.006, POND_JETTY.z * 0.4)
    .applyAxisAngle(new Vector3(0, 1, 0), BUILDING_TEMPLATE_YAW);
  return ring;
}
function swarm() {
  return new InstancedMesh(
    new OctahedronGeometry(0.024),
    new MeshBasicMaterial({ color: 0xffc030 }),
    GARDEN_SKEPS.length * 5,
  );
}

export class BuildingPokes {
  private elapsed = 1;
  private effect?: ReturnType<typeof ripple> | ReturnType<typeof swarm>;
  private readonly pose = new Matrix4();

  play(scene: Scene, at: Vector3, category: BuildingType, reduced: boolean) {
    this.dispose();
    if (reduced) return;
    this.elapsed = 0;
    buildingPoke.value.set(at.x, at.z, 0);
    if (category === BuildingType.Pond) this.effect = ripple();
    if (category === BuildingType.Garden) this.effect = swarm();
    if (!this.effect) return;
    this.effect.position.add(at);
    this.effect.rotation.y = BUILDING_TEMPLATE_YAW;
    this.effect.frustumCulled = false;
    scene.add(this.effect);
    this.step(0, false);
  }

  step(seconds: number, reduced: boolean) {
    if (this.elapsed >= 1) return;
    this.elapsed += seconds / 0.8;
    if (reduced || this.elapsed >= 1) {
      this.dispose();
      return;
    }
    buildingPoke.value.z = this.elapsed;
    if (!this.effect) return;
    const t = this.elapsed;
    const pulse = Math.sin(t * Math.PI);
    const water = this.effect.geometry instanceof RingGeometry;
    if (water) this.effect.material.opacity = 1 - t;
    for (let i = 0; i < this.effect.count; i++) {
      if (water) {
        const radius = Math.max(0, 0.06 + t * 0.26 - i * 0.12);
        this.pose.makeScale(radius, 1, radius);
      } else {
        const hive = GARDEN_SKEPS[i % GARDEN_SKEPS.length]!;
        const angle = i * 2.4 + t * 8;
        const spread = (0.12 + 0.02 * i) * pulse;
        this.pose
          .makeScale(pulse, pulse, pulse)
          .setPosition(
            hive.x + Math.cos(angle) * spread,
            0.16 + pulse * (0.2 + i * 0.03),
            hive.z + Math.sin(angle) * spread,
          );
      }
      this.effect.setMatrixAt(i, this.pose);
    }
    this.effect.instanceMatrix.needsUpdate = true;
  }

  dispose() {
    this.elapsed = 1;
    buildingPoke.value.z = 0;
    this.effect?.removeFromParent();
    this.effect?.geometry.dispose();
    this.effect?.material.dispose();
    this.effect?.dispose();
    this.effect = undefined;
  }
}
