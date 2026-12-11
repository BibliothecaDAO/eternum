import { BufferGeometry, Color, DoubleSide, Float32BufferAttribute, InstancedMesh } from "three";
import { MeshBasicNodeMaterial } from "three/webgpu";
import {
  attribute,
  color,
  cos,
  float,
  fract,
  instanceIndex,
  mix,
  mx_fractal_noise_float,
  positionGeometry,
  select,
  sin,
  smoothstep,
  uv,
  vec2,
  vec3,
} from "three/tsl";
import type { GLTF } from "three/addons/loaders/GLTFLoader.js";
import InstancedModel from "../managers/instanced-model";
import { mapAnimationTime as time } from "../effects/endgame/state";
import { createInstancedMeshWithSharedMatrices } from "../utils/create-instanced-mesh";

const phase = float(instanceIndex).mul(2.399963);
const MIST_LAYERS = 8;
const MIST_WISPS = 10;

export class RuinModel extends InstancedModel {
  private readonly mist: InstancedMesh;
  private disposed = false;

  constructor(gltf: GLTF, capacity: number) {
    super(gltf, capacity, false, "ruin", "cache");
    this.mist = createInstancedMeshWithSharedMatrices(mistGeometry(), mistMaterial(), this.instancedMeshes[0]);
    this.mist.name = "Ruin ground mist";
    this.mist.frustumCulled = false;
    this.mist.castShadow = false;
    this.mist.raycast = () => {};
    this.mist.renderOrder = 11;
    this.group.add(this.mist);
  }

  override setCount(count: number): void {
    super.setCount(count);
    this.mist.count = this.instancedMeshes[0].count;
  }

  override dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.mist.removeFromParent();
    this.mist.geometry.dispose();
    (this.mist.material as MeshBasicNodeMaterial).dispose();
    this.mist.dispose();
    super.dispose();
  }
}

function mistMaterial() {
  const material = new MeshBasicNodeMaterial({
    transparent: true,
    depthWrite: false,
    depthTest: true,
    side: DoubleSide,
    forceSinglePass: true,
  });
  const kind = attribute<"float">("aMistKind", "float");
  const seed = attribute<"float">("aMistSeed", "float");
  const isWisp = kind.greaterThan(0.5);
  const clock = time.add(phase);
  const spin = clock.mul(seed.sub(0.5).mul(0.9).add(0.35)).add(seed.mul(Math.PI * 2));
  const centred = uv().sub(0.5).mul(2);
  const across = vec2(
    centred.x.mul(cos(spin)).sub(centred.y.mul(sin(spin))),
    centred.x.mul(sin(spin)).add(centred.y.mul(cos(spin))),
  );
  const rise = fract(clock.mul(0.14).add(seed));

  const flow = vec3(across.x.mul(1.5), seed.mul(5).add(clock.mul(0.22)), across.y.mul(1.5));
  const warp = mx_fractal_noise_float(flow.add(vec3(clock.mul(0.18), 0, clock.mul(-0.12))), 2).mul(0.9);
  const billow = mx_fractal_noise_float(flow.mul(1.4).add(vec3(warp, warp.mul(0.6), warp.negate())), 2)
    .mul(0.5)
    .add(0.5);
  const density = smoothstep(0.36, 0.74, billow);

  const radial = centred.length();
  const deckMask = smoothstep(0.42, 0.98, radial).oneMinus();
  const wispAcross = sin(uv().x.mul(Math.PI)).clamp(0, 1);
  const band = uv().y.sub(rise.mul(0.6));
  const wispVertical = smoothstep(0.0, 0.18, band).mul(smoothstep(0.5, 0.2, band));
  const wispLife = sin(rise.mul(Math.PI));
  const shapeMask = select(isWisp, wispAcross.mul(wispVertical).mul(wispLife), deckMask);
  const height = smoothstep(0.02, 0.45, positionGeometry.y);
  const core = radial.oneMinus().clamp(0, 1);
  const glow = sin(clock.mul(1.3)).mul(0.5).add(0.5).mul(core).mul(0.12);

  const shade = color(new Color(0x4b6a72));
  const body = color(new Color(0xa9c3c6));
  const crest = color(new Color(0xf4fbfa));
  const lit = density.mul(0.7).add(height.mul(0.3));
  material.colorNode = mix(mix(shade, body, smoothstep(0, 0.55, lit)), crest, smoothstep(0.5, 1, lit)).add(
    vec3(0.25, 0.7, 0.75).mul(glow),
  );
  material.opacityNode = shapeMask
    .mul(density.mul(0.85).add(0.1))
    .mul(select(isWisp, float(0.7), height.oneMinus().mul(0.55).add(0.4)));
  return material;
}

function mistGeometry() {
  const points: number[] = [];
  const coords: number[] = [];
  const kinds: number[] = [];
  const seeds: number[] = [];
  const indices: number[] = [];

  for (let layer = 0; layer < MIST_LAYERS; layer++) {
    const start = points.length / 3;
    const radius = 0.8 - layer * 0.035;
    const y = 0.03 + layer * 0.055;
    const seed = (layer * 0.37) % 1;
    for (const [x, z] of [
      [-1, -1],
      [1, -1],
      [-1, 1],
      [1, 1],
    ]) {
      points.push(x * radius, y, z * radius);
      coords.push((x + 1) / 2, (z + 1) / 2);
      kinds.push(0);
      seeds.push(seed);
    }
    indices.push(start, start + 2, start + 1, start + 1, start + 2, start + 3);
  }

  const wispCount = MIST_WISPS;
  for (let w = 0; w < wispCount; w++) {
    const angle = (w / wispCount) * Math.PI * 2 + 0.22;
    const radius = 0.38 + (w % 3) * 0.11;
    const halfW = 0.24 + (w % 2) * 0.06;
    const baseY = 0.05 + (w % 2) * 0.04;
    const topY = 0.44 + (w % 3) * 0.08;
    const cx = Math.cos(angle) * radius;
    const cz = Math.sin(angle) * radius;
    const tx = -Math.sin(angle);
    const tz = Math.cos(angle);
    const seed = 0.13 + w * 0.117;
    const start = points.length / 3;
    for (const [u, v] of [
      [0, 0],
      [1, 0],
      [0, 1],
      [1, 1],
    ]) {
      const side = (u - 0.5) * 2;
      const inward = v * 0.08;
      points.push(
        cx * (1 - inward) + tx * side * halfW,
        baseY + v * (topY - baseY),
        cz * (1 - inward) + tz * side * halfW,
      );
      coords.push(u, v);
      kinds.push(1);
      seeds.push(seed);
    }
    indices.push(start, start + 1, start + 2, start + 1, start + 3, start + 2);
  }

  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(points, 3));
  geometry.setAttribute("uv", new Float32BufferAttribute(coords, 2));
  geometry.setAttribute("aMistKind", new Float32BufferAttribute(kinds, 1));
  geometry.setAttribute("aMistSeed", new Float32BufferAttribute(seeds, 1));
  geometry.setIndex(indices);
  return geometry;
}
