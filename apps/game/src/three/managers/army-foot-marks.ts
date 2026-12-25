import { Color, Matrix4, type Vector3 } from "three";
import { float, instanceColor, max, smoothstep, step, uv, vec3 } from "three/tsl";
import { MeshBasicNodeMaterial } from "three/webgpu";

import { getContactShadowResources } from "../utils/contact-shadow";
import { createInstancedMesh } from "../utils/create-instanced-mesh";
import {
  createSlotDirtyRange,
  flushSlotDirtyRange,
  markSlotDirty,
  type SlotDirtyRange,
} from "../utils/instance-update-ranges";

const SHADOW = { reach: 0.46, darkness: 0.55 } as const;
const RING = { from: 0.29, to: 0.355, soft: 0.02, strength: 0.95 } as const;
const DEEPENED = { greyLeft: 0.4, light: 0.5 } as const;
const MARK_DIAMETER = Math.max(SHADOW.reach, RING.to + RING.soft) * 2;
const MARK_LIFT = 0.02;
const NO_RING = new Color(0, 0, 0);

const createFootMarkMaterial = (): MeshBasicNodeMaterial => {
  const reach = uv().sub(0.5).length().mul(MARK_DIAMETER);
  const shadow = reach.div(SHADOW.reach).oneMinus().clamp(0, 1).mul(SHADOW.darkness);
  const isPast = (edge: number) => smoothstep(edge - RING.soft, edge + RING.soft, reach);
  const isRinged = step(0.001, max(instanceColor.x, instanceColor.y, instanceColor.z));
  const ring = isPast(RING.from).mul(isPast(RING.to).oneMinus()).mul(RING.strength).mul(isRinged);
  const shown = ring.add(shadow.mul(ring.oneMinus()));
  const material = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, toneMapped: false });
  material.name = "army-foot-marks";
  material.colorNode = vec3(ring.div(max(shown, float(0.001))));
  material.opacityNode = shown;
  material.polygonOffset = true;
  material.polygonOffsetFactor = -1;
  material.polygonOffsetUnits = -1;
  return material;
};

const deepen = (side: Color, into: Color): Color => {
  const grey = Math.min(side.r, side.g, side.b) * (1 - DEEPENED.greyLeft);
  return into.setRGB(side.r - grey, side.g - grey, side.b - grey).multiplyScalar(DEEPENED.light);
};

export class ArmyFootMarks {
  readonly mesh;
  private readonly material = createFootMarkMaterial();
  private readonly dirty: SlotDirtyRange = createSlotDirtyRange();
  private readonly dirtyRings: SlotDirtyRange = createSlotDirtyRange();
  private readonly matrix = new Matrix4();
  private readonly hidden = new Matrix4().makeScale(0, 0, 0);
  private readonly drawnRings = new Map<number, number>();
  private readonly deep = new Color();

  constructor(capacity: number) {
    this.mesh = createInstancedMesh(getContactShadowResources().geometry, this.material, capacity, { coloured: true });
    this.mesh.name = "army-foot-marks";
    this.mesh.count = 0;
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = false;
    this.mesh.receiveShadow = false;
    this.mesh.renderOrder = 9;
    this.mesh.raycast = () => {};
  }

  place(slot: number, position: Vector3, ring: Color | null): void {
    this.matrix.makeScale(MARK_DIAMETER, 1, MARK_DIAMETER);
    this.matrix.setPosition(position.x, position.y + MARK_LIFT, position.z);
    this.mesh.setMatrixAt(slot, this.matrix);
    if (this.mesh.count <= slot) this.mesh.count = slot + 1;
    markSlotDirty(this.dirty, slot);
    this.ringIn(slot, ring ?? NO_RING);
  }

  clear(slot: number): void {
    this.mesh.setMatrixAt(slot, this.hidden);
    markSlotDirty(this.dirty, slot);
  }

  setDrawCount(count: number): void {
    this.mesh.count = count;
  }

  flush(): void {
    flushSlotDirtyRange(this.dirty, [this.mesh.instanceMatrix]);
    flushSlotDirtyRange(this.dirtyRings, [this.mesh.instanceColor]);
  }

  dispose(): void {
    this.mesh.removeFromParent();
    this.mesh.dispose();
    this.material.dispose();
  }

  private ringIn(slot: number, ring: Color): void {
    if (this.drawnRings.get(slot) === ring.getHex()) return;
    this.drawnRings.set(slot, ring.getHex());
    this.mesh.setColorAt(slot, deepen(ring, this.deep));
    markSlotDirty(this.dirtyRings, slot);
  }
}
