import { InstancedBufferAttribute, type InstancedMesh, Matrix4 } from "three";
import { attribute } from "three/tsl";
import { createInstancedMesh } from "../utils/create-instanced-mesh";
import { createCampFloorGeometry } from "./camp-kit";
import { createStoneMaterial } from "./procgen-finish";

const FLOORS_AT_ONCE = 8;
const NOWHERE = new Matrix4().makeScale(0, 0, 0);

export class FadingFloors {
  readonly mesh: InstancedMesh;
  private readonly left = new InstancedBufferAttribute(new Float32Array(FLOORS_AT_ONCE), 1);

  constructor() {
    const material = createStoneMaterial();
    material.transparent = true;
    material.depthWrite = false;
    material.opacityNode = attribute<"float">("floorLeft", "float");
    this.mesh = createInstancedMesh(
      createCampFloorGeometry().setAttribute("floorLeft", this.left),
      material,
      FLOORS_AT_ONCE,
    );
    this.mesh.name = "fading-floors";
    this.mesh.receiveShadow = true;
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
  }

  lay(stood: Matrix4): number | null {
    const place = this.left.array.indexOf(0);
    if (place < 0) return null;
    this.mesh.setMatrixAt(place, stood);
    this.write(place, 1);
    return place;
  }

  fade(place: number, left: number): void {
    if (left <= 0) this.mesh.setMatrixAt(place, NOWHERE);
    this.write(place, Math.max(0, left));
  }

  dispose(): void {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    this.mesh.dispose();
  }

  private write(place: number, left: number): void {
    this.left.setX(place, left);
    this.left.needsUpdate = true;
    this.mesh.instanceMatrix.needsUpdate = true;
    this.mesh.visible = this.left.array.some((share) => share > 0);
  }
}
