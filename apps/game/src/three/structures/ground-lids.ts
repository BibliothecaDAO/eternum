import { CircleGeometry, type InstancedMesh, Matrix4, type Vector3 } from "three";
import MeshBasicNodeMaterial from "three/src/materials/nodes/MeshBasicNodeMaterial.js";
import { GOES_OUT_SECONDS } from "../terrain/ground-lights";
import { TERRAIN_GROUND_HEIGHT, type TerrainSurface } from "../terrain/terrain-surface";
import { createInstancedMesh } from "../utils/create-instanced-mesh";

const LIDS_AT_ONCE = 48;
const JUST_UNDER_GROUND = TERRAIN_GROUND_HEIGHT - 0.01;
const AFTER_THE_MIST_BEFORE_EVERY_MODEL = -900;
const NEIGHBOURS = Array.from({ length: 6 }, (_, side) => {
  const angle = (side / 6) * Math.PI * 2;
  return { x: Math.cos(angle) * Math.sqrt(3), z: Math.sin(angle) * Math.sqrt(3) };
});

export class GroundLids {
  readonly mesh: InstancedMesh;
  private readonly placed = new Matrix4();
  private left = 0;

  constructor(private readonly surface: () => Pick<TerrainSurface, "sampleSurface">) {
    const material = new MeshBasicNodeMaterial();
    material.colorWrite = false;
    this.mesh = createInstancedMesh(
      new CircleGeometry(1, 6, Math.PI / 6).rotateX(-Math.PI / 2),
      material,
      LIDS_AT_ONCE,
    );
    this.mesh.name = "ground-lids";
    this.mesh.renderOrder = AFTER_THE_MIST_BEFORE_EVERY_MODEL;
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    this.mesh.count = 0;
  }

  coverMistAround({ x, z }: Readonly<Vector3>): void {
    this.left = GOES_OUT_SECONDS;
    for (const beside of NEIGHBOURS) {
      const at = { x: x + beside.x, z: z + beside.z };
      if (this.mesh.count === LIDS_AT_ONCE || this.surface().sampleSurface(at.x, at.z).biome !== null) continue;
      this.mesh.setMatrixAt(this.mesh.count++, this.placed.makeTranslation(at.x, JUST_UNDER_GROUND, at.z));
      this.mesh.instanceMatrix.needsUpdate = true;
    }
    this.mesh.visible = this.mesh.count > 0;
  }

  step(seconds: number): void {
    if (!this.mesh.visible) return;
    this.left -= seconds;
    if (this.left > 0) return;
    this.mesh.count = 0;
    this.mesh.visible = false;
  }

  dispose(): void {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    this.mesh.dispose();
  }
}
