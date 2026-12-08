import {
  BufferGeometry,
  Color,
  DoubleSide,
  Float32BufferAttribute,
  InstancedBufferAttribute,
  Matrix4,
  NormalBlending,
  type Vector3,
} from "three";
import { MeshBasicNodeMaterial } from "three/webgpu";
import {
  abs,
  atan,
  attribute,
  color,
  float,
  floor,
  fract,
  max,
  min,
  mix,
  mod,
  positionLocal,
  select,
  sin,
  smoothstep,
  uv,
  varying,
  vec3,
} from "three/tsl";
import type Node from "three/src/nodes/core/Node.js";

import { RELIC_HEX } from "@/tokens";
import { RELIC_KINDS, type RelicKind } from "@/ui/design-system/domain-icon-meaning";
import { mapAnimationTime } from "../effects/endgame/state";
import { ARMY_BANE_DIAMETER, BaneRing } from "./bane-ring";
import { createInstancedMesh } from "../utils/create-instanced-mesh";
import {
  createSlotDirtyRange,
  flushSlotDirtyRange,
  markSlotDirty,
  type SlotDirtyRange,
} from "../utils/instance-update-ranges";

const SIGIL_DIAMETER = 1.4;
const SIGIL_LIFT = 0.025;
const MOTES = 14;
const MOTE_RING = 0.5;
const MOTE_RISE = 1;
const MOTE_SIZE = 0.1;
const HALO = new Color("#0d0914");
const HALO_OPACITY = 0.78;

export class ArmySigns {
  readonly meshes;
  private readonly glows;
  private readonly relics: InstancedBufferAttribute;
  private readonly bane: BaneRing;
  private readonly dirty: SlotDirtyRange = createSlotDirtyRange();
  private readonly matrix = new Matrix4();
  private readonly hidden = new Matrix4().makeScale(0, 0, 0);

  constructor(capacity: number) {
    this.relics = new InstancedBufferAttribute(new Float32Array(capacity), 1);
    this.bane = new BaneRing("army-bane-ring", capacity);
    this.glows = [
      glowMesh("army-relic-sigil", sigilGeometry(), sigilMaterial(), this.relics, capacity),
      glowMesh("army-relic-motes", moteGeometry(), moteMaterial(), this.relics, capacity),
    ] as const;
    this.meshes = [...this.glows, this.bane.mesh] as const;
  }

  place(slot: number, position: Vector3, running: readonly RelicKind[], baned: boolean): void {
    if (baned) this.bane.place(slot, position, ARMY_BANE_DIAMETER);
    else this.bane.clear(slot);
    if (running.length === 0) {
      this.clearRelics(slot);
      return;
    }
    this.matrix.makeTranslation(position.x, position.y, position.z);
    for (const mesh of this.glows) {
      mesh.setMatrixAt(slot, this.matrix);
      if (mesh.count <= slot) mesh.count = slot + 1;
    }
    this.relics.array[slot] = relicMask(running);
    markSlotDirty(this.dirty, slot);
  }

  clear(slot: number): void {
    this.bane.clear(slot);
    this.clearRelics(slot);
  }

  private clearRelics(slot: number): void {
    for (const mesh of this.glows) mesh.setMatrixAt(slot, this.hidden);
    this.relics.array[slot] = 0;
    markSlotDirty(this.dirty, slot);
  }

  setDrawCount(count: number): void {
    for (const mesh of this.glows) mesh.count = count;
    this.bane.setDrawCount(count);
  }

  setVisible(visible: boolean): void {
    for (const mesh of this.glows) mesh.visible = visible;
    this.bane.setVisible(visible);
  }

  flush(): void {
    flushSlotDirtyRange(this.dirty, [...this.glows.map((mesh) => mesh.instanceMatrix), this.relics]);
  }

  dispose(): void {
    this.bane.dispose();
    for (const mesh of this.glows) {
      mesh.removeFromParent();
      mesh.geometry.dispose();
      (mesh.material as MeshBasicNodeMaterial).dispose();
      mesh.dispose();
    }
  }
}

function glowMesh(
  name: string,
  geometry: BufferGeometry,
  material: MeshBasicNodeMaterial,
  relics: InstancedBufferAttribute,
  capacity: number,
) {
  geometry.setAttribute("aRelics", relics);
  const mesh = createInstancedMesh(geometry, material, capacity);
  mesh.name = name;
  mesh.count = 0;
  mesh.frustumCulled = false;
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  mesh.renderOrder = 10;
  mesh.raycast = () => {};
  return mesh;
}

const relicMask = (running: readonly RelicKind[]): number =>
  running.reduce((mask, kind) => mask | (1 << RELIC_KINDS.indexOf(kind)), 0);

const relicColours = RELIC_KINDS.map((kind) => color(new Color(RELIC_HEX[kind])));

function runningRelics(): Node<"float">[] {
  const mask = varying(attribute("aRelics", "float")).setInterpolation("flat") as unknown as Node<"float">;
  return RELIC_KINDS.map((_, index) => mod(floor(mask.div(2 ** index)), 2));
}

function runningCount(running: Node<"float">[]): Node<"float"> {
  return running.reduce((count, on) => count.add(on));
}

function relicColour(running: Node<"float">[], pick: Node<"float">): Node<"vec3"> {
  let shown: Node<"vec3"> = vec3(0, 0, 0);
  let before: Node<"float"> = float(0);
  running.forEach((on, index) => {
    const picked = on.greaterThan(0.5).and(abs(before.sub(pick)).lessThan(0.5));
    shown = select(picked, relicColours[index], shown) as unknown as Node<"vec3">;
    before = before.add(on);
  });
  return shown;
}

function glowMaterial(): MeshBasicNodeMaterial {
  return new MeshBasicNodeMaterial({
    transparent: true,
    depthWrite: false,
    blending: NormalBlending,
    side: DoubleSide,
  });
}

function sigilGeometry(): BufferGeometry {
  const half = SIGIL_DIAMETER / 2;
  const geometry = new BufferGeometry();
  geometry.setAttribute(
    "position",
    new Float32BufferAttribute(
      [-half, SIGIL_LIFT, -half, half, SIGIL_LIFT, -half, half, SIGIL_LIFT, half, -half, SIGIL_LIFT, half],
      3,
    ),
  );
  geometry.setAttribute("uv", new Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2));
  geometry.setIndex([0, 2, 1, 0, 3, 2]);
  return geometry;
}

function sigilMaterial(): MeshBasicNodeMaterial {
  const material = glowMaterial();
  const running = runningRelics();
  const at = uv().mul(2).sub(1);
  const radius = at.length();
  const turn = fract(
    atan(at.y, at.x)
      .div(Math.PI * 2)
      .add(0.5)
      .add(mapAnimationTime.mul(0.04)),
  );
  const count = max(runningCount(running), float(1));
  const arc = floor(turn.mul(count));
  const gap = smoothstep(0, 0.02, fract(turn.mul(count))).mul(smoothstep(1, 0.98, fract(turn.mul(count))));
  const band = smoothstep(0.74, 0.8, radius).mul(smoothstep(0.96, 0.9, radius));
  const runes = smoothstep(0.6, 0.63, radius)
    .mul(smoothstep(0.7, 0.67, radius))
    .mul(smoothstep(0.35, 0.5, fract(turn.mul(28))));
  const pulse = sin(mapAnimationTime.mul(2.2)).mul(0.15).add(0.85);
  const strength = min(band.mul(gap).add(runes.mul(0.7)).mul(pulse), float(1));
  const halo = smoothstep(0.58, 0.64, radius)
    .mul(smoothstep(1, 0.96, radius))
    .mul(HALO_OPACITY);
  material.colorNode = mix(color(HALO), relicColour(running, arc), strength);
  material.opacityNode = max(halo, strength);
  return material;
}

function moteGeometry(): BufferGeometry {
  const positions: number[] = [];
  const motes: number[] = [];
  const corners: number[] = [];
  const index: number[] = [];
  for (let mote = 0; mote < MOTES; mote += 1) {
    const turn = (mote / MOTES) * Math.PI * 2;
    const reach = MOTE_RING * (0.75 + ((mote * 7) % 5) * 0.08);
    const x = Math.cos(turn) * reach;
    const z = Math.sin(turn) * reach;
    for (const [cx, cy] of [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ] as const) {
      positions.push(x, 0, z);
      corners.push(cx, cy);
      motes.push(mote, (mote * 0.37) % 1);
    }
    const base = mote * 4;
    index.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geometry.setAttribute("aCorner", new Float32BufferAttribute(corners, 2));
  geometry.setAttribute("aMote", new Float32BufferAttribute(motes, 2));
  geometry.setIndex(index);
  return geometry;
}

function moteMaterial(): MeshBasicNodeMaterial {
  const material = glowMaterial();
  const mote = attribute("aMote", "vec2") as unknown as Node<"vec2">;
  const corner = attribute("aCorner", "vec2") as unknown as Node<"vec2">;
  const rise = fract(mapAnimationTime.mul(0.32).add(mote.y));
  const sway = sin(mapAnimationTime.mul(1.7).add(mote.x.mul(2.3))).mul(0.03);
  material.positionNode = positionLocal.add(
    vec3(corner.x.mul(MOTE_SIZE).add(sway), rise.mul(MOTE_RISE).add(corner.y.mul(MOTE_SIZE)).add(0.08), 0),
  );
  const running = runningRelics();
  const count = max(runningCount(running), float(1));
  const pick = floor(mod(mote.x.add(0.5), count));
  const fromCentre = corner.length();
  const fade = sin(rise.mul(Math.PI)).mul(smoothstep(1, 0.5, fromCentre));
  const lit = relicColour(running, pick).add(smoothstep(0.45, 0, fromCentre).mul(0.55));
  material.colorNode = mix(lit, color(HALO), smoothstep(0.55, 0.9, fromCentre));
  material.opacityNode = fade;
  return material;
}
