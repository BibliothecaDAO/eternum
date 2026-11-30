import type Node from "three/src/nodes/core/Node.js";
import {
  AdditiveBlending,
  Box3,
  BufferGeometry,
  Color,
  DoubleSide,
  Float32BufferAttribute,
  InstancedBufferAttribute,
  InstancedMesh,
  MeshStandardMaterial,
} from "three";
import { MeshBasicNodeMaterial } from "three/webgpu";
import {
  attribute,
  color,
  cos,
  float,
  fract,
  dot,
  instanceIndex,
  materialColor,
  mix,
  mx_fractal_noise_float,
  mx_noise_float,
  normalView,
  positionGeometry,
  positionLocal,
  positionViewDirection,
  select,
  sin,
  smoothstep,
  texture,
  uniform,
  uv,
  varying,
  vec2,
  vec3,
} from "three/tsl";
import type { GLTF } from "three/addons/loaders/GLTFLoader.js";
import InstancedModel from "../managers/instanced-model";
import { FrostedStandardNodeMaterial } from "../effects/game-map-material-library";
import { isTripoModelMaterial } from "../materials/tripo-model-material";
import { mapAnimationTime as time } from "../effects/endgame/state";
import { DEEP_PALETTE } from "../terrain/deep-floor-material";
import { MIST_LOOKS } from "../terrain/terrain-mist-node";
import { createInstancedMeshWithSharedMatrices } from "../utils/create-instanced-mesh";
import { MaterialPool } from "../utils/material-pool";
import { DEEP_BEASTS } from "@bibliothecadao/types";
import { FRONTIER_BEASTS, STATIC_FRONTIER_BEAST_SPECIES, type FrontierSpecies } from "./frontier-beast";
import { isRuinKitPath } from "./ruin-kit";

export type BeastLayer = 0 | 1 | 2 | 3;

type LayerRamp = {
  readonly low: string;
  readonly mid: string;
  readonly hot: string;
  readonly rim: number;
  readonly embers: number;
};

const BEAST_LAYER_RAMPS = {
  0: { low: "#7a4c28", mid: "#d9924c", hot: "#fff1d0", rim: 0.08, embers: 0 },
  1: { low: MIST_LOOKS.veil.top, mid: MIST_LOOKS.veil.light, hot: MIST_LOOKS.veil.rim, rim: 0.9, embers: 0.55 },
  2: { low: MIST_LOOKS.hollow.top, mid: MIST_LOOKS.hollow.light, hot: MIST_LOOKS.hollow.rim, rim: 1.05, embers: 0.72 },
  3: { low: "#8f5414", mid: DEEP_PALETTE.gold, hot: "#fff6d6", rim: 1.15, embers: 0.82 },
} as const satisfies Record<BeastLayer, LayerRamp>;

interface GlowRamp {
  readonly low: string;
  readonly mid: string;
  readonly hot: string;
}

interface DeepBeastLook {
  readonly shade: string;
  readonly body: string;
  readonly light: string;
  readonly glow: GlowRamp;
}

const DEEP_BEAST_LOOKS = {
  foundation: {
    shade: "#2c3742",
    body: "#6b7d8f",
    light: "#bccbd8",
    glow: { low: "#0b5866", mid: "#3fe6f0", hot: "#e6ffff" },
  },
  core: {
    shade: "#1a0d27",
    body: "#4a2970",
    light: "#9168b8",
    glow: { low: "#2c6810", mid: "#8cf03c", hot: "#efffd0" },
  },
  mine: {
    shade: "#0d0a0a",
    body: "#2a2020",
    light: "#584646",
    glow: { low: "#7a1a06", mid: "#ff5a12", hot: "#ffe0a0" },
  },
  altar: {
    shade: "#0d3a1d",
    body: "#1f7a3a",
    light: "#9ad66e",
    glow: { low: "#6b5a08", mid: "#ffe14a", hot: "#fffbe0" },
  },
} as const satisfies Record<keyof typeof DEEP_BEASTS, DeepBeastLook>;

const LUMA = vec3(0.2126, 0.7152, 0.0722);

function deepBeastLookOf(kind: "ruin" | FrontierSpecies): DeepBeastLook | undefined {
  const site = (Object.keys(DEEP_BEASTS) as (keyof typeof DEEP_BEASTS)[]).find(
    (key) => DEEP_BEASTS[key].model === kind,
  );
  return site ? DEEP_BEAST_LOOKS[site] : undefined;
}

function deepBeastColour(look: DeepBeastLook) {
  const luma = dot(materialColor.rgb, LUMA);
  const lower = mix(color(new Color(look.shade)), color(new Color(look.body)), smoothstep(0.05, 0.45, luma));
  return mix(lower, color(new Color(look.light)), smoothstep(0.45, 0.9, luma));
}

const EMBER_QUADS = 10;

export function frontierModelKind(path: string) {
  if (isRuinKitPath(path)) return "ruin";
  return STATIC_FRONTIER_BEAST_SPECIES.find((species) => FRONTIER_BEASTS[species].path === path);
}

export class FrontierModel extends InstancedModel {
  private readonly mist?: InstancedMesh;
  private readonly embers?: InstancedMesh;
  private readonly layeredGeometry: BufferGeometry[] = [];
  private readonly layer: InstancedBufferAttribute;
  private disposed = false;

  constructor(gltf: GLTF, capacity: number, kind: "ruin" | FrontierSpecies) {
    super(gltf, capacity, false, kind, "cache");
    const slots = this.instancedMeshes[0].instanceMatrix.count;
    this.layer = new InstancedBufferAttribute(new Float32Array(slots), 1);
    if (kind === "ruin") {
      this.mist = createInstancedMeshWithSharedMatrices(mistGeometry(), mistMaterial(), this.instancedMeshes[0]);
      this.mist.name = "Ruin ground mist";
      this.mist.frustumCulled = false;
      this.mist.castShadow = false;
      this.mist.raycast = () => {};
      this.mist.renderOrder = 11;
      this.group.add(this.mist);
    } else {
      for (const mesh of this.instancedMeshes) {
        const previous = mesh.material as MeshStandardMaterial | FrostedStandardNodeMaterial;
        const material = beastMaterial(previous, deepBeastLookOf(kind));
        mesh.material = material;
        if (material !== previous) {
          MaterialPool.getInstance().releaseMaterial(previous);
        }
        mesh.geometry = mesh.geometry.clone();
        mesh.geometry.setAttribute("beastLayer", this.layer);
        this.layeredGeometry.push(mesh.geometry);
        mesh.geometry.computeBoundingBox();
        mesh.geometry.computeBoundingSphere();
      }
      const bounds = new Box3().setFromObject(gltf.scene);
      this.embers = createInstancedMeshWithSharedMatrices(
        createBeastEmberGeometry(bounds, this.layer),
        createBeastEmberMaterial(),
        this.instancedMeshes[0],
      );
      this.embers.name = "Beast phoenix embers";
      this.embers.frustumCulled = false;
      this.embers.castShadow = false;
      this.embers.raycast = () => {};
      this.embers.renderOrder = 11;
      this.group.add(this.embers);
    }
  }

  setLayerAt(index: number, layer: BeastLayer): void {
    this.layer.setX(index, layer);
    this.layer.needsUpdate = true;
  }

  override setCount(count: number): void {
    super.setCount(count);
    const next = this.instancedMeshes[0].count;
    if (this.mist) this.mist.count = next;
    if (this.embers) this.embers.count = next;
  }

  override dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    for (const overlay of [this.mist, this.embers]) {
      if (!overlay) continue;
      overlay.removeFromParent();
      overlay.geometry.dispose();
      (overlay.material as MeshBasicNodeMaterial).dispose();
      overlay.dispose();
    }
    this.layeredGeometry.forEach((geometry) => geometry.dispose());
    super.dispose();
  }
}

function beastMaterial(source: MeshStandardMaterial | FrostedStandardNodeMaterial, look?: DeepBeastLook) {
  const glow = createBeastPhoenixGlow(beastLayerNode(), phase, time, 1, look?.glow);
  if (source instanceof FrostedStandardNodeMaterial && isTripoModelMaterial(source)) {
    const authoredGlow = source.emissiveMap
      ? texture(source.emissiveMap).rgb.mul(color(source.emissive)).mul(source.emissiveIntensity)
      : color(source.emissive).mul(source.emissiveIntensity);
    source.emissiveNode = source.emissiveIntensity > 0 ? glow.add(authoredGlow) : glow;
    if (look) source.colorNode = deepBeastColour(look);
    return source;
  }
  const material = new FrostedStandardNodeMaterial();
  material.color.copy(source.color);
  material.map = source.map;
  material.normalMap = source.normalMap;
  material.normalScale.copy(source.normalScale);
  material.roughness = source.roughness;
  material.metalness = source.metalness;
  material.side = source.side;
  material.emissiveNode = glow;
  if (look) material.colorNode = deepBeastColour(look);
  return material;
}

const phase = float(instanceIndex).mul(2.399963);
const MIST_LAYERS = 8;
const MIST_WISPS = 10;

const beastLayerNode = () => varying(attribute<"float">("beastLayer", "float")).setInterpolation("flat");

function selectLayerNumber(layer: Node<"float">, values: Record<BeastLayer, number>) {
  return select(
    layer.greaterThan(2.5),
    float(values[3]),
    select(
      layer.greaterThan(1.5),
      float(values[2]),
      select(layer.greaterThan(0.5), float(values[1]), float(values[0])),
    ),
  );
}

function layerColour(layer: Node<"float">, stop: "low" | "mid" | "hot") {
  return select(
    layer.greaterThan(2.5),
    color(new Color(BEAST_LAYER_RAMPS[3][stop])),
    select(
      layer.greaterThan(1.5),
      color(new Color(BEAST_LAYER_RAMPS[2][stop])),
      select(
        layer.greaterThan(0.5),
        color(new Color(BEAST_LAYER_RAMPS[1][stop])),
        color(new Color(BEAST_LAYER_RAMPS[0][stop])),
      ),
    ),
  );
}

export function createBeastPhoenixGlow(
  layer: Node<"float"> = beastLayerNode(),
  phaseOffset: Node<"float"> = phase,
  clock: Node<"float"> = time,
  coordScale = 1,
  ramp?: GlowRamp,
) {
  const rim = normalView.dot(positionViewDirection).abs().clamp(0, 1).oneMinus().pow(2.4);
  const scaledPos = coordScale === 1 ? positionGeometry : positionGeometry.mul(coordScale);
  const flameSample = vec3(
    scaledPos.x.mul(5.2),
    scaledPos.y.mul(4.2).sub(clock.mul(1.75)).add(phaseOffset),
    scaledPos.z.mul(5.2),
  );
  const scrollNoise = mx_noise_float(flameSample).mul(0.5).add(0.5);
  const upper = smoothstep(0.05, 0.55, scaledPos.y);
  const heat = rim.mul(scrollNoise.mul(0.55).add(0.55)).add(scrollNoise.mul(upper).mul(0.22)).clamp(0, 1);
  const stop = (name: keyof GlowRamp) => (ramp ? color(new Color(ramp[name])) : layerColour(layer, name));
  const lowToMid = mix(stop("low"), stop("mid"), smoothstep(0.08, 0.65, heat));
  const ramped = mix(lowToMid, stop("hot"), smoothstep(0.65, 0.98, heat));
  const strength = selectLayerNumber(layer, {
    0: BEAST_LAYER_RAMPS[0].rim,
    1: BEAST_LAYER_RAMPS[1].rim,
    2: BEAST_LAYER_RAMPS[2].rim,
    3: BEAST_LAYER_RAMPS[3].rim,
  });
  return ramped.mul(heat).mul(strength);
}

export function createRiggedBeastLayerMaterial(source: MeshStandardMaterial, layer: BeastLayer) {
  const material = new FrostedStandardNodeMaterial();
  material.color.copy(source.color);
  material.map = source.map;
  material.normalMap = source.normalMap;
  material.normalScale.copy(source.normalScale);
  material.roughness = source.roughness;
  material.metalness = source.metalness;
  material.side = source.side;
  material.transparent = false;
  material.depthWrite = true;
  material.emissiveNode = createBeastPhoenixGlow(uniform(layer), float(0), time, 0.01);
  return material;
}

export function createBeastEmberMaterial(
  layer: Node<"float"> = beastLayerNode(),
  clock: Node<"float"> = time,
  strengthScale: Node<"float"> = float(1),
) {
  const material = new MeshBasicNodeMaterial({
    transparent: true,
    depthTest: true,
    depthWrite: false,
    side: DoubleSide,
    forceSinglePass: true,
    blending: AdditiveBlending,
    toneMapped: false,
  });
  const seed = attribute<"float">("emberSeed", "float");
  const lift = attribute<"float">("emberLift", "float");
  const age = clock.mul(0.32).add(seed).add(phase.mul(0.17)).fract();
  const sway = age
    .mul(Math.PI * 2)
    .add(seed.mul(12.5))
    .sin()
    .mul(0.045);
  material.positionNode = positionLocal.add(vec3(sway, age.mul(lift), sway.mul(0.65)));
  const edge = uv().sub(0.5).length().mul(2).oneMinus().clamp(0, 1).pow(2);
  const strength = selectLayerNumber(layer, {
    0: BEAST_LAYER_RAMPS[0].embers,
    1: BEAST_LAYER_RAMPS[1].embers,
    2: BEAST_LAYER_RAMPS[2].embers,
    3: BEAST_LAYER_RAMPS[3].embers,
  });
  material.colorNode = mix(layerColour(layer, "mid"), layerColour(layer, "hot"), age.oneMinus());
  material.opacityNode = edge.mul(age.mul(Math.PI).sin()).mul(strength).mul(strengthScale);
  return material;
}

export function createBeastEmberGeometry(bounds: Box3, layer?: InstancedBufferAttribute): BufferGeometry {
  const top = Math.max(0.45, bounds.isEmpty() ? 0.85 : bounds.max.y);
  const span = Math.max(
    0.24,
    bounds.isEmpty() ? 0.35 : Math.max(bounds.max.x - bounds.min.x, bounds.max.z - bounds.min.z) * 0.48,
  );
  const points: number[] = [],
    coords: number[] = [],
    seeds: number[] = [],
    lifts: number[] = [],
    indices: number[] = [];
  for (let index = 0; index < EMBER_QUADS; index++) {
    const angle = index * 2.399963;
    const radius = span * (0.45 + 0.55 * ((index * 0.754877666) % 1));
    const size = index % 3 === 0 ? 0.046 : 0.03;
    const baseY = 0.1 + (index % 4) * (top * 0.12);
    const start = points.length / 3;
    for (const [x, y, u, v] of [
      [-1, -1, 0, 0],
      [1, -1, 1, 0],
      [-1, 1, 0, 1],
      [1, 1, 1, 1],
    ]) {
      points.push(
        Math.cos(angle) * radius + (index % 2 === 0 ? x * size : 0),
        baseY + y * size * 1.35,
        Math.sin(angle) * radius + (index % 2 === 1 ? x * size : 0),
      );
      coords.push(u, v);
      seeds.push((index * 0.61803398875) % 1);
      lifts.push(top * 0.55 + 0.25);
    }
    indices.push(start, start + 1, start + 2, start + 1, start + 3, start + 2);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(points, 3));
  geometry.setAttribute("uv", new Float32BufferAttribute(coords, 2));
  geometry.setAttribute("emberSeed", new Float32BufferAttribute(seeds, 1));
  geometry.setAttribute("emberLift", new Float32BufferAttribute(lifts, 1));
  if (layer) geometry.setAttribute("beastLayer", layer);
  geometry.setIndex(indices);
  return geometry;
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
