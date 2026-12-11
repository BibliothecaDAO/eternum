import MeshStandardNodeMaterial from "three/src/materials/nodes/MeshStandardNodeMaterial.js";
import type Node from "three/src/nodes/core/Node.js";
import { Color, type MeshStandardMaterial } from "three";
import {
  color,
  dot,
  float,
  materialColor,
  max,
  mix,
  mx_noise_float,
  normalView,
  positionGeometry,
  positionViewDirection,
  select,
  smoothstep,
  texture,
  uniform,
  vec3,
} from "three/tsl";
import { DEEP_BEASTS } from "@bibliothecadao/types";
import { mapAnimationTime as time } from "../effects/endgame/state";
import { DEEP_PALETTE } from "../terrain/deep-floor-material";
import { MIST_LOOKS } from "../terrain/terrain-mist-node";
import type { FrontierSpecies } from "./frontier-beast";

export type BeastLayer = 0 | 1 | 2 | 3;

interface GlowRamp {
  readonly low: string;
  readonly mid: string;
  readonly hot: string;
}

interface LayerRamp extends GlowRamp {
  readonly rim: number;
}

const BEAST_LAYER_RAMPS = {
  0: { low: "#7a4c28", mid: "#d9924c", hot: "#fff1d0", rim: 0.08 },
  1: { low: MIST_LOOKS.veil.top, mid: MIST_LOOKS.veil.light, hot: MIST_LOOKS.veil.rim, rim: 0.9 },
  2: { low: MIST_LOOKS.hollow.top, mid: MIST_LOOKS.hollow.light, hot: MIST_LOOKS.hollow.rim, rim: 1.05 },
  3: { low: "#8f5414", mid: DEEP_PALETTE.gold, hot: "#fff6d6", rim: 1.15 },
} as const satisfies Record<BeastLayer, LayerRamp>;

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

const GLOW_COORD_SCALE = 0.01;

function deepBeastLookOf(species: FrontierSpecies): DeepBeastLook | undefined {
  const site = (Object.keys(DEEP_BEASTS) as (keyof typeof DEEP_BEASTS)[]).find(
    (key) => DEEP_BEASTS[key].model === species,
  );
  return site ? DEEP_BEAST_LOOKS[site] : undefined;
}

function deepBeastColour(look: DeepBeastLook) {
  const luma = dot(materialColor.rgb, LUMA);
  const lower = mix(uniform(new Color(look.shade)), uniform(new Color(look.body)), smoothstep(0.05, 0.45, luma));
  return mix(lower, uniform(new Color(look.light)), smoothstep(0.45, 0.9, luma));
}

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

function layerColour(layer: Node<"float">, stop: keyof GlowRamp) {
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

function createBeastPhoenixGlow(layer: Node<"float">, ramp?: GlowRamp) {
  const rim = normalView.dot(positionViewDirection).abs().clamp(0, 1).oneMinus().pow(2.4);
  const scaledPos = positionGeometry.mul(GLOW_COORD_SCALE);
  const flameSample = vec3(scaledPos.x.mul(5.2), scaledPos.y.mul(4.2).sub(time.mul(1.75)), scaledPos.z.mul(5.2));
  const scrollNoise = mx_noise_float(flameSample).mul(0.5).add(0.5);
  const upper = smoothstep(0.05, 0.55, scaledPos.y);
  const heat = rim.mul(scrollNoise.mul(0.55).add(0.55)).add(scrollNoise.mul(upper).mul(0.22)).clamp(0, 1);
  const stop = (name: keyof GlowRamp) => (ramp ? uniform(new Color(ramp[name])) : layerColour(layer, name));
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

function authoredGlowOf(source: MeshStandardMaterial, ramp?: GlowRamp) {
  const emitted = color(source.emissive).mul(source.emissiveIntensity);
  const glow = source.emissiveMap ? texture(source.emissiveMap).rgb.mul(emitted) : emitted;
  if (!ramp) return glow;
  const strength = max(glow.r, max(glow.g, glow.b));
  return mix(uniform(new Color(ramp.mid)), uniform(new Color(ramp.hot)), smoothstep(0.6, 1, strength)).mul(strength);
}

export function createRiggedBeastLayerMaterial(
  source: MeshStandardMaterial,
  layer: BeastLayer,
  species: FrontierSpecies,
) {
  const look = deepBeastLookOf(species);
  const material = new MeshStandardNodeMaterial();
  material.color.copy(source.color);
  material.map = source.map;
  material.normalMap = source.normalMap;
  material.normalScale.copy(source.normalScale);
  material.roughness = source.roughness;
  material.metalness = source.metalness;
  material.side = source.side;
  material.transparent = false;
  material.depthWrite = true;
  material.emissiveNode = createBeastPhoenixGlow(uniform(layer), look?.glow).add(authoredGlowOf(source, look?.glow));
  if (look) material.colorNode = deepBeastColour(look);
  return material;
}
