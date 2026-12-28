import MeshStandardNodeMaterial from "three/src/materials/nodes/MeshStandardNodeMaterial.js";
import type Node from "three/src/nodes/core/Node.js";
import { Color, type MeshStandardMaterial } from "three";
import {
  color,
  float,
  mix,
  mx_noise_float,
  normalView,
  positionGeometry,
  positionViewDirection,
  select,
  smoothstep,
  materialColor,
  materialEmissive,
  materialReference,
  vec3,
} from "three/tsl";
import { mapAnimationTime as time } from "../effects/endgame/state";
import { DEEP_PALETTE } from "../terrain/deep-floor-material";
import { formInKeyLight } from "../materials/figure-light";
import { MIST_LOOKS } from "../terrain/terrain-mist-node";

export type BeastLayer = 0 | 1 | 2 | 3;
export const beastProgram = (depth: BeastLayer) => (depth === 0 ? "surface" : "deep");
type DepthLayer = Exclude<BeastLayer, 0>;

interface GlowRamp {
  readonly low: string;
  readonly mid: string;
  readonly hot: string;
}

interface LayerRamp extends GlowRamp {
  readonly rim: number;
}

const BEAST_LAYER_RAMPS = {
  1: { low: MIST_LOOKS.veil.top, mid: MIST_LOOKS.veil.light, hot: MIST_LOOKS.veil.rim, rim: 0.9 },
  2: { low: MIST_LOOKS.hollow.top, mid: MIST_LOOKS.hollow.light, hot: MIST_LOOKS.hollow.rim, rim: 1.05 },
  3: { low: "#8f5414", mid: DEEP_PALETTE.gold, hot: "#fff6d6", rim: 1.15 },
} as const satisfies Record<DepthLayer, LayerRamp>;

const GLOW_COORD_SCALE = 0.01;

function selectLayerNumber(layer: Node<"float">, values: Record<DepthLayer, number>) {
  return select(
    layer.greaterThan(2.5),
    float(values[3]),
    select(layer.greaterThan(1.5), float(values[2]), float(values[1])),
  );
}

function layerColour(layer: Node<"float">, stop: keyof GlowRamp) {
  return select(
    layer.greaterThan(2.5),
    color(new Color(BEAST_LAYER_RAMPS[3][stop])),
    select(
      layer.greaterThan(1.5),
      color(new Color(BEAST_LAYER_RAMPS[2][stop])),
      color(new Color(BEAST_LAYER_RAMPS[1][stop])),
    ),
  );
}

function createBeastPhoenixGlow(layer: Node<"float">) {
  const rim = normalView.dot(positionViewDirection).abs().clamp(0, 1).oneMinus().pow(2.4);
  const scaledPos = positionGeometry.mul(GLOW_COORD_SCALE);
  const flameSample = vec3(scaledPos.x.mul(5.2), scaledPos.y.mul(4.2).sub(time.mul(1.75)), scaledPos.z.mul(5.2));
  const scrollNoise = mx_noise_float(flameSample).mul(0.5).add(0.5);
  const upper = smoothstep(0.05, 0.55, scaledPos.y);
  const heat = rim.mul(scrollNoise.mul(0.55).add(0.55)).add(scrollNoise.mul(upper).mul(0.22)).clamp(0, 1);
  const lowToMid = mix(layerColour(layer, "low"), layerColour(layer, "mid"), smoothstep(0.08, 0.65, heat));
  const ramped = mix(lowToMid, layerColour(layer, "hot"), smoothstep(0.65, 0.98, heat));
  const strength = selectLayerNumber(layer, {
    1: BEAST_LAYER_RAMPS[1].rim,
    2: BEAST_LAYER_RAMPS[2].rim,
    3: BEAST_LAYER_RAMPS[3].rim,
  });
  return ramped.mul(heat).mul(strength);
}

const paint = formInKeyLight(materialColor.rgb);
const depth = materialReference("userData.beastLayer", "float") as unknown as Node<"float">;
const deepGlow = createBeastPhoenixGlow(depth).add(materialEmissive);

export function createRiggedBeastLayerMaterial(source: MeshStandardMaterial, layer: BeastLayer) {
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
  material.colorNode = paint;
  material.emissive.copy(source.emissive);
  material.emissiveIntensity = source.emissiveIntensity;
  material.emissiveMap = source.emissiveMap;
  material.userData.beastLayer = layer;
  material.emissiveNode = beastProgram(layer) === "surface" ? materialEmissive : deepGlow;
  return material;
}
