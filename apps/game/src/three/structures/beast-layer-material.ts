import MeshStandardNodeMaterial from "three/src/materials/nodes/MeshStandardNodeMaterial.js";
import type Node from "three/src/nodes/core/Node.js";
import { Color, type MeshStandardMaterial } from "three";
import {
  Fn,
  If,
  output,
  positionWorld,
  vec4,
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
import { MAP_RINGS, stepsToTheDark } from "../terrain/map-rings";
import { VEIL_GOLD } from "@/tokens";
import { rollingMist } from "../terrain/terrain-mist-node";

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
  1: { low: "#6c5138", mid: VEIL_GOLD, hot: "#ffdbad", rim: 0.9 },
  2: { low: "#384f69", mid: "#8bf8f6", hot: "#c5d4ff", rim: 1.05 },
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

const beastInMist = Fn(() => {
  const lit = output.toVar();
  If(MAP_RINGS.on.greaterThan(0), () => {
    If(stepsToTheDark(positionWorld.xz).greaterThan(0), () => {
      const fog = rollingMist(positionWorld.xz.sub(MAP_RINGS.centre).add(positionWorld.y.mul(0.35))).toVar();
      const foot = smoothstep(0.35, 0, positionWorld.y.sub(fog.mul(0.22)));
      const veil = foot
        .mul(0.78)
        .add(smoothstep(0.5, 0.95, fog).mul(0.42))
        .min(0.92);
      const light = smoothstep(0.18, 0.65, lit.rgb.max(0).dot(vec3(0.33)));
      const bank = vec3(fog.mul(fog).mul(0.033).add(0.001));
      lit.assign(vec4(mix(lit.rgb, bank, veil.mul(light.oneMinus())), lit.a));
    });
  });
  return lit;
})();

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
  material.outputNode = beastInMist;
  return material;
}
