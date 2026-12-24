import type { Material } from "three";
import type Node from "three/src/nodes/core/Node.js";
import type NodeBuilder from "three/src/nodes/core/NodeBuilder.js";
import MeshStandardNodeMaterial from "three/src/materials/nodes/MeshStandardNodeMaterial.js";
import {
  abs,
  bumpMap,
  clamp,
  diffuseColor,
  dot,
  float,
  floor,
  fract,
  materialMetalness,
  materialRoughness,
  max,
  min,
  mix,
  mx_noise_float,
  normalView,
  normalWorld,
  positionGeometry,
  positionViewDirection,
  positionWorld,
  pow,
  select,
  property,
  sin,
  smoothstep,
  vec2,
  vec3,
} from "three/tsl";
import { settledGraphics } from "../render-profile";
import { groundNoise } from "../terrain/ground-noise";
import { sampleActiveBiomeGroundColor } from "../terrain/terrain-ground-node";

const PROCGEN_MASONRY_KEY = "eternum-procgen-masonry-v2";
const PROCGEN_GILT_KEY = "eternum-procgen-gilt-v1";
const PROCGEN_MATTE_KEY = "-matte";
const GILT_METAL_SHARE = 0.2;
const PROCGEN_MASONRY_FLAG = "procgenMasonryMaterial";
const STONE_ROUGHNESS = 0.84;
const STONE_METALNESS = 0.05;
const METAL_ROUGHNESS = 0.28;
const METAL_METALNESS = 0.76;
const LUMA_WEIGHTS = vec3(0.2126, 0.7152, 0.0722);
const RIM_TINT = vec3(0.98, 0.93, 0.84);
const WARM_SUN_TINT = vec3(0.06, 0.052, 0.032);
const COOL_SHADOW_TINT = vec3(0.84, 0.88, 0.96);
const GRIME_HEIGHT = 0.07;
const COURSES_PER_UNIT = 6;
const BLOCKS_PER_UNIT = 3.2;
const SHINGLE_ROWS_PER_UNIT = 9;
const masonryMetalMask = property("float", "procgenMetalMask", float(0));

interface SharedMasonryNodes {
  macroGrain: Node<"float">;
  microGrain: Node<"float">;
  topMask: Node<"float">;
  slopeMask: Node<"float">;
  downMask: Node<"float">;
  ashlarJoint: Node<"float">;
  blockShift: Node<"float">;
  shingleGroove: Node<"float">;
  reliefHeight: Node<"float">;
}

class ProcgenMasonryNodeMaterial extends MeshStandardNodeMaterial {
  private readonly sharedNodes: SharedMasonryNodes;
  private readonly plain: Node<"float">;

  constructor(
    private readonly gilt = false,
    private readonly matte: Node<"float"> | null = null,
  ) {
    super();
    this.name = gilt ? "Procgen gilt" : "Procgen masonry";
    this.vertexColors = true;
    this.roughness = STONE_ROUGHNESS;
    this.metalness = STONE_METALNESS;
    this.flatShading = false;
    this.userData[PROCGEN_MASONRY_FLAG] = true;
    this.plain = matte ?? float(0);
    this.sharedNodes = createSharedMasonryNodes();
    if (settledGraphics()?.profile.masonryRelief !== false)
      this.normalNode = bumpMap(this.sharedNodes.reliefHeight.mul(this.plain.oneMinus()), float(0.06));
    this.roughnessNode = buildMasonryRoughness(this.sharedNodes, masonryMetalMask);
    this.metalnessNode = buildMasonryMetalness(masonryMetalMask);
  }

  override customProgramCacheKey(): string {
    return `${this.gilt ? PROCGEN_GILT_KEY : PROCGEN_MASONRY_KEY}${this.matte ? PROCGEN_MATTE_KEY : ""}`;
  }

  override setupDiffuseColor(builder: NodeBuilder): void {
    MeshStandardNodeMaterial.prototype.setupDiffuseColor.call(this, builder);
    const metalMask = computeMetalMask(diffuseColor.rgb).mul(this.plain.oneMinus());
    masonryMetalMask.assign(this.gilt ? metalMask.mul(GILT_METAL_SHARE) : metalMask);
    const weathered = applyMasonryWeathering(diffuseColor.rgb, this.sharedNodes, masonryMetalMask);
    diffuseColor.rgb.assign(mix(weathered, diffuseColor.rgb, this.plain));
  }
}

export function isProcgenMasonryMaterial(material: Material | null | undefined): boolean {
  return Boolean(material?.userData?.[PROCGEN_MASONRY_FLAG]);
}

export function createProcgenMasonryMaterial(matte: Node<"float"> | null = null): MeshStandardNodeMaterial {
  return new ProcgenMasonryNodeMaterial(false, matte);
}

export function createProcgenGiltMaterial(): MeshStandardNodeMaterial {
  return new ProcgenMasonryNodeMaterial(true);
}

const isGrainPainted = () => settledGraphics()?.profile.paintedNoise === true;

const grainAt = (at: Node<"vec3">): Node<"float"> =>
  isGrainPainted() ? groundNoise(vec2(at.x.add(at.z), at.y.add(at.x.sub(at.z).mul(0.5)))) : mx_noise_float(at);

function createSharedMasonryNodes(): SharedMasonryNodes {
  const sheared = vec3(
    positionWorld.x.add(positionWorld.y.mul(0.24)),
    positionWorld.y.mul(1.35),
    positionWorld.z.sub(positionWorld.y.mul(0.19)),
  );
  const macroGrain = grainAt(sheared.mul(2.2));
  const microGrain = grainAt(sheared.mul(11.5));
  const topMask = smoothstep(0.62, 0.94, normalWorld.y);
  const slopeMask = smoothstep(0.18, 0.45, normalWorld.y).mul(smoothstep(0.92, 0.68, normalWorld.y));
  const wallMask = smoothstep(0.34, 0.08, abs(normalWorld.y));
  const downMask = smoothstep(-0.08, -0.65, normalWorld.y);

  const courseY = positionWorld.y.mul(COURSES_PER_UNIT).add(macroGrain.mul(0.15));
  const rowIndex = floor(courseY);
  const rowFrac = fract(courseY);
  const alongWall = select(abs(normalWorld.x).greaterThan(abs(normalWorld.z)), positionWorld.z, positionWorld.x);
  const horizCoord = alongWall.mul(BLOCKS_PER_UNIT).add(rowIndex.mul(0.5)).add(microGrain.mul(0.06));
  const colFrac = fract(horizCoord);
  const rowBand = smoothstep(0.0, 0.07, rowFrac).mul(smoothstep(1.0, 0.93, rowFrac));
  const colBand = smoothstep(0.0, 0.05, colFrac).mul(smoothstep(1.0, 0.95, colFrac));
  const ashlarJoint = rowBand.mul(colBand).oneMinus().mul(wallMask);
  const blockShift = fract(sin(rowIndex.mul(12.9898).add(floor(horizCoord).mul(78.233))).mul(43758.5453))
    .sub(0.5)
    .mul(0.16)
    .mul(wallMask);

  const shingleFrac = fract(positionWorld.y.mul(SHINGLE_ROWS_PER_UNIT).add(macroGrain.mul(0.12)));
  const shingleGroove = smoothstep(0.0, 0.14, shingleFrac)
    .mul(smoothstep(1.0, 0.86, shingleFrac))
    .oneMinus()
    .mul(slopeMask);

  const reliefHeight = microGrain
    .mul(0.45)
    .add(macroGrain.mul(0.25))
    .sub(ashlarJoint.mul(0.58))
    .sub(shingleGroove.mul(0.44));

  return {
    macroGrain,
    microGrain,
    topMask,
    slopeMask,
    downMask,
    ashlarJoint,
    blockShift,
    shingleGroove,
    reliefHeight,
  };
}

function computeMetalMask(baseRgb: Node<"vec3">): Node<"float"> {
  const luma = dot(baseRgb, LUMA_WEIGHTS);
  const hi = max(baseRgb.r, max(baseRgb.g, baseRgb.b));
  const lo = min(baseRgb.r, min(baseRgb.g, baseRgb.b));
  const sat = hi.sub(lo).div(max(hi, float(0.0001)));
  const warmMetal = smoothstep(0.16, 0.34, luma)
    .mul(smoothstep(0.24, 0.42, sat))
    .mul(smoothstep(0.12, 0.26, baseRgb.r.sub(baseRgb.b)))
    .mul(smoothstep(0.05, 0.16, baseRgb.g.sub(baseRgb.b)));
  const coolMetal = smoothstep(0.34, 0.52, luma)
    .mul(smoothstep(0.1, 0.2, sat).oneMinus())
    .mul(smoothstep(0.008, 0.035, baseRgb.b.sub(baseRgb.r)));
  return clamp(max(warmMetal, coolMetal), float(0), float(1));
}

function applyMasonryWeathering(
  baseRgb: Node<"vec3">,
  shared: SharedMasonryNodes,
  metalMask: Node<"float">,
): Node<"vec3"> {
  const nonMetal = metalMask.oneMinus();
  const grainDelta = shared.macroGrain.mul(0.11).add(shared.microGrain.mul(0.055)).add(shared.blockShift);
  const stoneMod = float(1).add(grainDelta.mul(nonMetal));
  const crevice = clamp(shared.ashlarJoint.mul(0.72).add(shared.shingleGroove.mul(0.58)), float(0), float(1));
  const creviceShade = mix(float(1), float(0.62), crevice.mul(nonMetal));
  const baseContact = mix(float(0.71), float(1), smoothstep(0.0, 0.36, positionGeometry.y));
  const coolUnder = mix(vec3(1, 1, 1), COOL_SHADOW_TINT, shared.downMask.mul(0.65));
  const shaded = baseRgb.mul(stoneMod).mul(creviceShade).mul(baseContact).mul(coolUnder);
  const grime = smoothstep(GRIME_HEIGHT, 0, positionGeometry.y).mul(nonMetal).mul(0.6);
  const grounded = mix(shaded, sampleActiveBiomeGroundColor(positionWorld.xz, shaded).mul(0.7), grime);
  const sunCatch = grounded.add(WARM_SUN_TINT.mul(shared.topMask.mul(0.85).add(shared.slopeMask.mul(0.35))));
  const fresnel = pow(normalView.dot(positionViewDirection).abs().clamp(0, 1).oneMinus(), float(3.0));
  const rimStrength = mix(float(0.065), float(0.18), metalMask);
  return sunCatch.add(RIM_TINT.mul(fresnel).mul(rimStrength));
}

function buildMasonryRoughness(shared: SharedMasonryNodes, metalMask: Node<"float">): Node<"float"> {
  const stoneRoughness = clamp(
    materialRoughness
      .add(shared.macroGrain.mul(0.09))
      .add(shared.microGrain.mul(0.05))
      .add(shared.ashlarJoint.mul(0.12))
      .sub(shared.topMask.mul(0.08))
      .sub(shared.slopeMask.mul(0.06)),
    float(0.04),
    float(0.98),
  );
  const metalRoughness = clamp(float(METAL_ROUGHNESS).add(shared.microGrain.mul(0.06)), float(0.2), float(0.38));
  return mix(stoneRoughness, metalRoughness, metalMask);
}

function buildMasonryMetalness(metalMask: Node<"float">): Node<"float"> {
  return mix(materialMetalness, float(METAL_METALNESS), metalMask);
}
