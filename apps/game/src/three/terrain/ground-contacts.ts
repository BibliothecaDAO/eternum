import { Matrix4, Vector3, type InstancedMesh, type DirectionalLight, type Group, type Object3D } from "three";
import { getContactShadowResources } from "../utils/contact-shadow";
import { createInstancedMesh } from "../utils/create-instanced-mesh";
import type { TerrainSurfaceSample } from "./terrain-types";
import type { TerrainPropView } from "./terrain-prop-view";

function contactMesh(capacity: number) {
  const { geometry, material } = getContactShadowResources();
  const mesh = createInstancedMesh(geometry, material, capacity, { coloured: true });
  mesh.name = "ground-contacts";
  mesh.count = 0;
  mesh.visible = false;
  mesh.frustumCulled = false;
  mesh.renderOrder = 9;
  mesh.raycast = () => {};
  return mesh;
}

export class GroundContacts {
  private mesh = contactMesh(64);
  private readonly pose = new Matrix4();
  private readonly normal = new Vector3();
  private readonly right = new Vector3();
  private readonly forward = new Vector3();
  private view: TerrainPropView | null = null;
  private sun = false;

  constructor(
    private readonly parent: Group,
    private readonly surface: (x: number, z: number) => TerrainSurfaceSample,
  ) {
    this.parent.add(this.mesh);
  }

  begin(view: TerrainPropView | null, light?: DirectionalLight) {
    this.sun = Boolean(light?.castShadow && light.shadow.intensity > 0);
    this.view = view;
    this.mesh.count = 0;
  }

  walker(
    root: Object3D,
    width: number,
    length: number,
    casts: boolean,
    fade: number,
    ground?: TerrainSurfaceSample,
    forward = 0,
  ) {
    if (fade <= 0 || !root.visible) return;
    this.forward.set(0, 0, 1).applyQuaternion(root.quaternion);
    const x = root.position.x + forward * this.forward.x;
    const z = root.position.z + forward * this.forward.z;
    const y = root.position.y;
    const scale = root.scale.x;
    if (!ground && this.view && !this.view.shows(x, y, z, length * scale)) return;
    const lit = this.sun && casts;
    const size = scale * (lit ? 0.8 : 1);

    this.draw(x, z, width * size, length * size, fade * (lit ? 0.45 : 1), ground ?? this.surface(x, z));
  }

  get needsBases() {
    return !this.sun;
  }

  instances(mesh: InstancedMesh, diameter: number) {
    for (let i = 0; i < mesh.count; i++) {
      mesh.getMatrixAt(i, this.pose);
      this.base(this.pose, diameter);
    }
  }

  base(matrix: Matrix4, diameter: number) {
    const e = matrix.elements;
    const size = diameter * Math.hypot(e[0], e[1], e[2]);
    if (!size || (this.view && !this.view.shows(e[12], e[13], e[14], size))) return;
    this.forward.set(0, 0, 1);
    this.draw(e[12], e[14], size, size, 0.8, this.surface(e[12], e[14]));
  }

  private draw(x: number, z: number, width: number, length: number, opacity: number, ground: TerrainSurfaceSample) {
    if (this.mesh.count === this.mesh.instanceMatrix.count) this.grow();
    this.normal.set(...ground.normal);
    this.forward.projectOnPlane(this.normal).normalize();
    this.right.crossVectors(this.normal, this.forward).multiplyScalar(width);
    this.pose.makeBasis(this.right, this.normal, this.forward.multiplyScalar(length));
    this.pose.setPosition(x, ground.height + 0.01, z);
    const slot = this.mesh.count++;
    this.mesh.setMatrixAt(slot, this.pose);
    this.mesh.instanceColor!.setX(slot, opacity);
  }

  private grow() {
    const old = this.mesh;
    const larger = contactMesh(old.count * 2);
    larger.instanceMatrix.array.set(old.instanceMatrix.array);
    larger.instanceColor!.array.set(old.instanceColor!.array);
    larger.count = old.count;
    this.dispose();
    this.mesh = larger;
    this.parent.add(larger);
  }

  finish() {
    this.mesh.visible = this.mesh.count > 0;
    if (!this.mesh.visible) return;
    this.mesh.instanceMatrix.needsUpdate = true;
    this.mesh.instanceColor!.needsUpdate = true;
  }

  dispose() {
    this.mesh.removeFromParent();
    this.mesh.dispose();
  }
}
