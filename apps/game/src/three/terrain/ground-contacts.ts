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
  private readonly ray = new Vector3();
  private sun = false;

  constructor(
    private readonly parent: Group,
    private readonly surface: (x: number, z: number) => TerrainSurfaceSample,
  ) {
    this.parent.add(this.mesh);
  }

  begin(view: TerrainPropView | null, light?: DirectionalLight) {
    this.sun = Boolean(light?.castShadow && light.shadow.intensity > 0);
    this.ray.set(0, 0, 0);
    if (light) this.ray.subVectors(light.target.position, light.position).normalize();
    this.view = view;
    this.mesh.count = 0;
  }

  walker(
    root: Object3D,
    width: number,
    length: number,
    height: number,
    fade: number,
    ground?: TerrainSurfaceSample,
    forward = 0,
  ) {
    if (fade <= 0 || !root.visible || root.scale.x <= 0) return;
    this.forward.set(0, 0, 1).applyQuaternion(root.quaternion);
    const x = root.position.x + forward * this.forward.x;
    const z = root.position.z + forward * this.forward.z;
    const y = root.position.y;
    const scale = root.scale.x;
    if (!ground && this.view && !this.view.shows(x, y, z, length * scale)) return;
    const surface = ground ?? this.surface(x, z);
    if (this.canProject()) {
      this.project(x, z, width * scale, length * scale, height * scale, fade, surface);
      return;
    }
    this.draw(x, z, width * scale, length * scale, fade, surface);
  }

  troops(marks: InstancedMesh) {
    if (!marks.visible || !this.canProject()) return;
    for (let slot = 0; slot < marks.count; slot++) {
      marks.getMatrixAt(slot, this.pose);
      const e = this.pose.elements;
      if (!e[0] || (this.view && !this.view.shows(e[12], e[13], e[14], 1))) continue;
      const x = e[12],
        z = e[14];
      this.forward.set(0, 0, 1);
      this.project(x, z, e[0], e[0], 1, 1, this.surface(x, z));
    }
  }

  private canProject() {
    return this.ray.y < -0.1 && Math.hypot(this.ray.x, this.ray.z) > 0.01;
  }

  private project(
    x: number,
    z: number,
    width: number,
    length: number,
    height: number,
    fade: number,
    ground: TerrainSurfaceSample,
  ) {
    this.normal.set(...ground.normal);
    const reach = (height * this.normal.y) / Math.max(0.35, -this.normal.dot(this.ray));
    const dx = this.ray.x * reach,
      dz = this.ray.z * reach;
    const run = Math.hypot(dx, dz);
    const along = Math.abs((dx * this.forward.x + dz * this.forward.z) / run);
    const breadth = width * 0.4 + (length - width) * (1 - along) * 0.5;
    const feet = length * (0.1 + 0.12 * along);
    this.forward.set(dx, -(dx * this.normal.x + dz * this.normal.z) / this.normal.y, dz);
    const offset = (run - feet) / (2 * run);
    this.draw(x, z, breadth, ((run + feet) * this.forward.length()) / run, fade, ground, offset);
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

  private draw(
    x: number,
    z: number,
    width: number,
    length: number,
    opacity: number,
    ground: TerrainSurfaceSample,
    offset?: number,
  ) {
    if (this.mesh.count === this.mesh.instanceMatrix.count) this.grow();
    this.normal.set(...ground.normal);
    if (offset !== undefined) {
      x += this.forward.x * offset;
      z += this.forward.z * offset;
    }
    const lift = (offset ?? 0) * this.forward.y;
    this.forward.projectOnPlane(this.normal).normalize();
    this.right.crossVectors(this.normal, this.forward).multiplyScalar(width);
    this.pose.makeBasis(this.right, this.normal, this.forward.multiplyScalar(length));
    this.pose.setPosition(x, ground.height + lift + 0.01, z);
    const slot = this.mesh.count++;
    this.mesh.setMatrixAt(slot, this.pose);
    this.mesh.instanceColor!.setXYZ(slot, opacity, offset === undefined ? 0 : 1, 1);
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
