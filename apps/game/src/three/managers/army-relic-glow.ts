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
  atan,
  attribute,
  float,
  floor,
  fract,
  int,
  max,
  min,
  mod,
  positionLocal,
  select,
  sin,
  smoothstep,
  uniformArray,
  uv,
  varying,
  vec3,
} from "three/tsl";
import type Node from "three/src/nodes/core/Node.js";

import { RELIC_KINDS, RELIC_TONES, type RelicKind } from "@/ui/design-system/domain-icon-meaning";
import { mapAnimationTime } from "../effects/endgame/state";
import { createInstancedMesh } from "../utils/create-instanced-mesh";
import {
  createSlotDirtyRange,
  flushSlotDirtyRange,
  markSlotDirty,
  type SlotDirtyRange,
} from "../utils/instance-update-ranges";

const SHOWN_RELICS = 4;
const SIGIL_DIAMETER = 1.0;
const SIGIL_LIFT = 0.025;
const MOTES = 10;
const MOTE_RING = 0.36;
const MOTE_RISE = 0.7;
const MOTE_SIZE = 0.06;

export class ArmyRelicGlow {
  readonly meshes;
  private readonly relics: InstancedBufferAttribute;
  private readonly dirty: SlotDirtyRange = createSlotDirtyRange();
  private readonly matrix = new Matrix4();
  private readonly hidden = new Matrix4().makeScale(0, 0, 0);

  constructor(capacity: number) {
    this.relics = new InstancedBufferAttribute(new Float32Array(capacity * SHOWN_RELICS), SHOWN_RELICS);
    this.meshes = [
      glowMesh("army-relic-sigil", sigilGeometry(), sigilMaterial(), this.relics, capacity),
      glowMesh("army-relic-motes", moteGeometry(), moteMaterial(), this.relics, capacity),
    ] as const;
  }

  place(slot: number, position: Vector3, running: readonly RelicKind[]): void {
    if (running.length === 0) {
      this.clear(slot);
      return;
    }
    this.matrix.makeTranslation(position.x, position.y, position.z);
    for (const mesh of this.meshes) {
      mesh.setMatrixAt(slot, this.matrix);
      if (mesh.count <= slot) mesh.count = slot + 1;
    }
    for (let index = 0; index < SHOWN_RELICS; index += 1) {
      const kind = running[index];
      this.relics.array[slot * SHOWN_RELICS + index] = kind === undefined ? 0 : RELIC_KINDS.indexOf(kind) + 1;
    }
    markSlotDirty(this.dirty, slot);
  }

  clear(slot: number): void {
    for (const mesh of this.meshes) mesh.setMatrixAt(slot, this.hidden);
    this.relics.array.fill(0, slot * SHOWN_RELICS, (slot + 1) * SHOWN_RELICS);
    markSlotDirty(this.dirty, slot);
  }

  setDrawCount(count: number): void {
    for (const mesh of this.meshes) mesh.count = count;
  }

  setVisible(visible: boolean): void {
    for (const mesh of this.meshes) mesh.visible = visible;
  }

  flush(): void {
    flushSlotDirtyRange(this.dirty, [...this.meshes.map((mesh) => mesh.instanceMatrix), this.relics]);
  }

  dispose(): void {
    for (const mesh of this.meshes) {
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

const relicColours = uniformArray(
  [new Color(0, 0, 0), ...RELIC_KINDS.map((kind) => new Color(RELIC_TONES[kind]))],
  "color",
);

function runningCount(relics: Node<"vec4">): Node<"float"> {
  const on = (value: Node<"float">) => select(value.greaterThan(0.5), float(1), float(0));
  return on(relics.x).add(on(relics.y)).add(on(relics.z)).add(on(relics.w));
}

function relicColour(relics: Node<"vec4">, pick: Node<"float">): Node<"vec3"> {
  const index = select(
    pick.lessThan(0.5),
    relics.x,
    select(pick.lessThan(1.5), relics.y, select(pick.lessThan(2.5), relics.z, relics.w)),
  );
  return relicColours.element(int(index)) as unknown as Node<"vec3">;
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
  const relics = varying(attribute("aRelics", "vec4")).setInterpolation("flat") as unknown as Node<"vec4">;
  const at = uv().mul(2).sub(1);
  const radius = at.length();
  const turn = fract(
    atan(at.y, at.x)
      .div(Math.PI * 2)
      .add(0.5)
      .add(mapAnimationTime.mul(0.04)),
  );
  const count = max(runningCount(relics), float(1));
  const arc = floor(turn.mul(count));
  const gap = smoothstep(0, 0.02, fract(turn.mul(count))).mul(smoothstep(1, 0.98, fract(turn.mul(count))));
  const band = smoothstep(0.74, 0.8, radius).mul(smoothstep(0.96, 0.9, radius));
  const runes = smoothstep(0.6, 0.63, radius)
    .mul(smoothstep(0.7, 0.67, radius))
    .mul(smoothstep(0.35, 0.5, fract(turn.mul(28))));
  const pulse = sin(mapAnimationTime.mul(2.2)).mul(0.15).add(0.85);
  const strength = band.mul(gap).add(runes.mul(0.7)).mul(pulse);
  material.colorNode = relicColour(relics, arc);
  material.opacityNode = min(strength, float(1));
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
  const relics = varying(attribute("aRelics", "vec4")).setInterpolation("flat") as unknown as Node<"vec4">;
  const count = max(runningCount(relics), float(1));
  const pick = floor(mod(mote.x.add(0.5), count));
  const fromCentre = corner.length();
  const fade = sin(rise.mul(Math.PI)).mul(smoothstep(1, 0.5, fromCentre));
  material.colorNode = relicColour(relics, pick).add(smoothstep(0.45, 0, fromCentre).mul(0.55));
  material.opacityNode = fade;
  return material;
}
