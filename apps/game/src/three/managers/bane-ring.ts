import {
  BufferGeometry,
  Color,
  DoubleSide,
  Float32BufferAttribute,
  Matrix4,
  NormalBlending,
  type Vector3,
} from "three";
import { MeshBasicNodeMaterial } from "three/webgpu";
import { abs, atan, color, float, fract, max, min, mix, sin, smoothstep, uv } from "three/tsl";

import { BANE_HEX } from "@/tokens";
import { mapAnimationTime } from "../effects/endgame/state";
import { createInstancedMesh } from "../utils/create-instanced-mesh";
import { queueInstanceUpdate } from "../utils/instance-update-ranges";

const LIFT = 0.02;
const BARBS = 12;
const OBSIDIAN = new Color("#16060c");
const OBSIDIAN_OPACITY = 0.8;

export const ARMY_BANE_DIAMETER = 1.7;
export const REALM_BANE_DIAMETER = 2.6;

export class BaneRing {
  readonly mesh;
  private readonly matrix = new Matrix4();
  private readonly hidden = new Matrix4().makeScale(0, 0, 0);

  constructor(name: string, capacity: number) {
    this.mesh = createInstancedMesh(ringGeometry(), ringMaterial(), capacity);
    this.mesh.name = name;
    this.mesh.count = 0;
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = false;
    this.mesh.receiveShadow = false;
    this.mesh.renderOrder = 9;
    this.mesh.raycast = () => {};
  }

  place(slot: number, position: Vector3, diameter: number): void {
    this.matrix.makeScale(diameter, 1, diameter).setPosition(position.x, position.y, position.z);
    this.write(slot, this.matrix);
    if (this.mesh.count <= slot) this.mesh.count = slot + 1;
  }

  clear(slot: number): void {
    this.write(slot, this.hidden);
  }

  setDrawCount(count: number): void {
    this.mesh.count = count;
  }

  setVisible(visible: boolean): void {
    this.mesh.visible = visible;
  }

  dispose(): void {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    (this.mesh.material as MeshBasicNodeMaterial).dispose();
    this.mesh.dispose();
  }

  private write(slot: number, matrix: Matrix4): void {
    this.mesh.setMatrixAt(slot, matrix);
    queueInstanceUpdate(this.mesh.instanceMatrix, slot, 1);
  }
}

function ringGeometry(): BufferGeometry {
  const geometry = new BufferGeometry();
  geometry.setAttribute(
    "position",
    new Float32BufferAttribute([-0.5, LIFT, -0.5, 0.5, LIFT, -0.5, 0.5, LIFT, 0.5, -0.5, LIFT, 0.5], 3),
  );
  geometry.setAttribute("uv", new Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2));
  geometry.setIndex([0, 2, 1, 0, 3, 2]);
  return geometry;
}

function ringMaterial(): MeshBasicNodeMaterial {
  const material = new MeshBasicNodeMaterial({
    transparent: true,
    depthWrite: false,
    blending: NormalBlending,
    side: DoubleSide,
  });
  const at = uv().mul(2).sub(1);
  const radius = at.length();
  const turn = fract(
    atan(at.y, at.x)
      .div(Math.PI * 2)
      .add(0.5),
  );
  const barb = float(1).sub(abs(fract(turn.mul(BARBS)).sub(0.5)).mul(2));
  const reach = float(0.88).add(barb.mul(barb).mul(0.1));
  const band = smoothstep(0.78, 0.81, radius).mul(smoothstep(reach, reach.sub(0.03), radius));
  const links = smoothstep(0.2, 0.35, abs(fract(turn.mul(BARBS * 4)).sub(0.5)));
  const pulse = sin(mapAnimationTime.mul(1.4)).mul(0.12).add(0.88);
  const crimson = min(band.mul(links.mul(0.4).add(0.6)).mul(pulse), float(1));
  const obsidian = smoothstep(0.7, 0.76, radius)
    .mul(smoothstep(1, 0.96, radius))
    .mul(OBSIDIAN_OPACITY);
  material.colorNode = mix(color(OBSIDIAN), color(new Color(BANE_HEX)), crimson);
  material.opacityNode = max(obsidian, crimson);
  return material;
}
