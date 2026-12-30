import { GATE_PAIR } from "../structures/pack-donkeys";
import { builderOffset } from "../structures/villager";
import { Matrix4, Vector3 } from "three";
import { ArmyFootMarks } from "../managers/army-foot-marks";
import { appearance } from "../utils/appearance";
import { PET_RADIUS } from "./pasture-run";
import type { TerrainSurface } from "./terrain-surface";

export function villageShadows(
  realm: number,
  people: Matrix4[],
  pets: Matrix4[],
  carts: { wagon: Matrix4 }[],
  builder: Matrix4 | undefined,
  surface: TerrainSurface,
) {
  const shadows: { pose: Matrix4; width: number; length: number; x: number; z: number; pet: boolean }[] = [];
  function person(pose: Matrix4, index: number, x = 0, z = 0) {
    shadows.push({ pose, width: 0.27 * appearance(realm, index).build, length: 0.22, x, z, pet: false });
  }
  people.forEach((pose, i) => person(pose, i));
  pets.forEach((pose) => {
    const width = PET_RADIUS * 2.5;
    shadows.push({ pose, width, length: width, x: 0, z: 0, pet: true });
  });
  carts.forEach(({ wagon }, i) => {
    shadows.push({ pose: wagon, width: 0.55, length: 0.61, x: 0, z: 0, pet: false });
    person(wagon, people.length + i, 0, 0.33);
  });
  if (builder) person(builder, people.length + carts.length, builderOffset.x, builderOffset.z);
  const { mesh } = new ArmyFootMarks(shadows.length + GATE_PAIR.length);
  mesh.count = shadows.length;
  mesh.instanceColor!.array.fill(0);
  mesh.addEventListener("dispose", () => mesh.material.dispose());
  mesh.name = "Village contact shadows";
  const foot = new Vector3();
  const matrix = new Matrix4();
  function stamp(index: number) {
    matrix.setPosition(foot.x, foot.y + 0.016, foot.z);
    mesh.setMatrixAt(index, matrix);
  }
  function groundDonkeys(donkeys: readonly { pose: Matrix4 }[]) {
    mesh.count = shadows.length + donkeys.length;
    donkeys.forEach(({ pose }, index) => {
      foot.setFromMatrixPosition(pose);
      matrix.makeScale(1.2, 1, 0.74).premultiply(pose);
      stamp(shadows.length + index);
    });
    mesh.instanceMatrix.needsUpdate = true;
  }
  function update() {
    for (let i = 0; i < shadows.length; i++) {
      const { pose, width, length, x, z, pet } = shadows[i]!;
      foot.set(x, 0, z).applyMatrix4(pose);
      if (pet) {
        foot.y = surface.sampleHeight(foot.x, foot.z);
        matrix.makeScale(width, 1, length);
      } else matrix.makeScale(width, 1, length).premultiply(pose);
      stamp(i);
    }
    mesh.instanceMatrix.needsUpdate = true;
  }
  return { mesh, update, groundDonkeys };
}
