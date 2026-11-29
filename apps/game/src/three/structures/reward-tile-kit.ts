import {
  BoxGeometry,
  BufferGeometry,
  Color,
  CylinderGeometry,
  DoubleSide,
  ExtrudeGeometry,
  Float32BufferAttribute,
  Group,
  Matrix4,
  Mesh,
  OctahedronGeometry,
  Quaternion,
  Shape,
  TorusGeometry,
  Vector3,
} from "three";
import type { GLTF } from "three/addons/loaders/GLTFLoader.js";
import { mergeGeometries, mergeVertices } from "three/addons/utils/BufferGeometryUtils.js";
import type Node from "three/src/nodes/core/Node.js";
import MeshStandardNodeMaterial from "three/src/materials/nodes/MeshStandardNodeMaterial.js";
import {
  abs,
  attribute,
  clamp,
  color,
  cos,
  float,
  fract,
  hash,
  instanceIndex,
  length,
  materialReference,
  max,
  mix,
  mx_noise_float,
  normalLocal,
  positionGeometry,
  positionLocal,
  positionViewDirection,
  positionWorld,
  pow,
  sin,
  smoothstep,
  varying,
  vec2,
  vec3,
} from "three/tsl";
import { mapAnimationTime } from "../effects/endgame/state";
import { FrostedStandardNodeMaterial } from "../effects/game-map-material-library";
import { sampleActiveBiomeGroundColor } from "../terrain/terrain-ground-node";
import { createProcgenMasonryMaterial } from "./procgen-masonry-material";

export const PROCEDURAL_RIFT_PATH = "procedural:reward-tile:rift";
export const PROCEDURAL_CHEST_PATH = "procedural:reward-tile:chest";

export const REWARD_RIFT_HEIGHT = 0.48;
export const REWARD_CHEST_HEIGHT = 0.9;

interface ColoredPart {
  readonly geometry: BufferGeometry;
  readonly color: string;
}

type RiftRimPart =
  | {
      readonly kind: "baked";
      readonly geometry: BufferGeometry;
    }
  | {
      readonly kind: "uniform";
      readonly geometry: BufferGeometry;
      readonly color: string;
      readonly biomeBlend: number;
      readonly underglow: number;
      readonly radialT: number;
      readonly phase: number;
    };

type RiftVortexPart =
  | {
      readonly kind: "baked";
      readonly geometry: BufferGeometry;
    }
  | {
      readonly kind: "uniform";
      readonly geometry: BufferGeometry;
      readonly partType: 0 | 2;
      readonly radialT: number;
      readonly phase: number;
      readonly liftAmp: number;
    };

const TAU = Math.PI * 2;
const HEX_APOTHEM = Math.sqrt(3) / 2;
const RIFT_RIM_CACHE_KEY = "eternum-procgen-rift-rim-v2";
const RIFT_VORTEX_CACHE_KEY = "eternum-procgen-rift-vortex-v3";
const RIFT_BREACH_ANGLE = -0.52;
const RIFT_DIR_X = Math.cos(RIFT_BREACH_ANGLE);
const RIFT_DIR_Z = Math.sin(RIFT_BREACH_ANGLE);
const RIFT_PERP_X = -RIFT_DIR_Z;
const RIFT_PERP_Z = RIFT_DIR_X;

const RIFT_FALLBACK_TURF = "#6c7656";
const RIFT_FALLBACK_SCORCH = "#382a2c";
const RIFT_FALLBACK_ROCK = "#3d313d";
const RIFT_FALLBACK_ABYSS_WALL = "#200f2e";

const RIFT_SIDE_CRACKS: readonly {
  readonly t: number;
  readonly side: -1 | 1;
  readonly angleOffset: number;
  readonly length: number;
  readonly bend: number;
  readonly width: number;
}[] = [
  { t: -0.44, side: 1, angleOffset: 0.25, length: 0.34, bend: 0.06, width: 0.042 },
  { t: 0.14, side: 1, angleOffset: -0.22, length: 0.36, bend: -0.055, width: 0.045 },
  { t: -0.18, side: -1, angleOffset: -0.28, length: 0.35, bend: 0.058, width: 0.044 },
  { t: 0.42, side: -1, angleOffset: 0.2, length: 0.32, bend: -0.05, width: 0.04 },
];

const ENAMEL_MAIN = "#6b4b94";
const ENAMEL_DEEP = "#553878";
const ENAMEL_LID = "#7453a0";
const ENAMEL_CROWN = "#8260ae";
const GOLD_MAIN = "#e5b54b";
const GOLD_BRIGHT = "#f5d06e";
const BRONZE_DEEP = "#6c4b28";
const CYAN_BASE = "#3ed0e4";
const CYAN_MID = "#76eefb";
const CYAN_HIGHLIGHT = "#d6fdff";
const LID_SEAM_VIOLET = "#9454d6";

let sharedRiftRimNodes: { colorNode: Node<"vec3">; emissiveNode: Node<"vec3"> } | null = null;

function getSharedRiftRimNodes(): { colorNode: Node<"vec3">; emissiveNode: Node<"vec3"> } {
  if (!sharedRiftRimNodes) {
    const rimMeta = attribute<"vec4">("aRiftRim", "vec4");
    const fallbackTint = attribute<"vec3">("aRiftFallback", "vec3");
    const biomeBlend = rimMeta.x;
    const underglow = rimMeta.y;
    const radialT = rimMeta.z;
    const phase = rimMeta.w;

    const biomeGround = sampleActiveBiomeGroundColor(positionWorld.xz, fallbackTint);
    const topCatch = smoothstep(float(0.18), float(0.84), normalLocal.y);
    const micro = mx_noise_float(positionWorld.mul(10.5)).mul(0.5).add(0.5);
    const charredBedrock = mix(color("#1b1024"), biomeGround.mul(0.36), topCatch.mul(0.45));
    const surfaceCrust = biomeGround.mul(mix(float(0.86), float(1.06), topCatch)).mul(micro.mul(0.14).add(0.93));
    const blendedAlbedo = mix(charredBedrock, surfaceCrust, biomeBlend);

    const instancePhase = varying(hash(instanceIndex).mul(TAU), "vRiftRimPhase");
    const pulse = sin(mapAnimationTime.mul(2.2).sub(radialT.mul(5.8)).add(phase).add(instancePhase))
      .mul(0.24)
      .add(0.88);
    const rimTint = mix(color("#7a1ee8"), color("#f06cff"), micro.mul(0.45).add(underglow.mul(0.55)));
    const glow = rimTint.mul(underglow).mul(pulse).mul(0.92);

    sharedRiftRimNodes = {
      colorNode: blendedAlbedo,
      emissiveNode: glow,
    };
  }
  return sharedRiftRimNodes;
}

class EssenceRiftRimMaterial extends FrostedStandardNodeMaterial {
  constructor() {
    super({ roughness: 0.92, metalness: 0.02 });
    this.name = "Essence rift cleft rim";
    const nodes = getSharedRiftRimNodes();
    this.colorNode = nodes.colorNode;
    this.emissiveNode = nodes.emissiveNode;
  }

  override customProgramCacheKey(): string {
    return RIFT_RIM_CACHE_KEY;
  }
}

let sharedRiftVortexNodes: {
  positionNode: Node<"vec3">;
  colorNode: Node<"vec3">;
  emissiveNode: Node<"vec3">;
} | null = null;

function getSharedRiftVortexNodes(): {
  positionNode: Node<"vec3">;
  colorNode: Node<"vec3">;
  emissiveNode: Node<"vec3">;
} {
  if (!sharedRiftVortexNodes) {
    const partMeta = attribute<"vec4">("aRiftPart", "vec4");
    const partType = partMeta.x;
    const radialT = partMeta.y;
    const phase = partMeta.z;
    const liftAmp = partMeta.w;
    const nightAmount = materialReference("riftNightAmount", "float") as unknown as Node<"float">;

    const isVein = smoothstep(float(0.5), float(1.0), partType).mul(smoothstep(float(1.5), float(1.0), partType));
    const isParticle = smoothstep(float(1.5), float(2.0), partType);
    const isChasm = clamp(float(1).sub(isVein).sub(isParticle), float(0), float(1));

    const instancePhase = varying(hash(instanceIndex).mul(TAU), "vRiftVortexPhase");
    const along = positionGeometry.x.mul(RIFT_DIR_X).add(positionGeometry.z.mul(RIFT_DIR_Z));
    const across = positionGeometry.x.mul(RIFT_PERP_X).add(positionGeometry.z.mul(RIFT_PERP_Z));
    const r = length(positionGeometry.xz);

    const chasmRipple = sin(along.mul(14).sub(mapAnimationTime.mul(2.9)).add(across.mul(18)).add(instancePhase))
      .mul(0.01)
      .mul(smoothstep(float(1.0), float(0.1), radialT))
      .mul(isChasm);

    const particleCycle = fract(mapAnimationTime.mul(0.34).add(phase).add(instancePhase.mul(0.159)));
    const particleRise = particleCycle.mul(liftAmp).sub(liftAmp.mul(0.35)).mul(isParticle);
    const particleSwirl = particleCycle.mul(TAU).add(phase.mul(TAU)).add(instancePhase);
    const particleDriftX = cos(particleSwirl).mul(0.022).mul(particleCycle).mul(isParticle);
    const particleDriftZ = sin(particleSwirl).mul(0.022).mul(particleCycle).mul(isParticle);
    const positionNode = positionLocal.add(vec3(particleDriftX, chasmRipple.add(particleRise), particleDriftZ));

    const viewParallax = vec2(positionViewDirection.x, positionViewDirection.z)
      .div(max(abs(positionViewDirection.y), float(0.38)))
      .clamp(-1.25, 1.25);

    const layer1Coord = positionGeometry.xz.sub(viewParallax.mul(0.065));
    const layer2Coord = positionGeometry.xz.sub(viewParallax.mul(0.175));
    const layer3Coord = positionGeometry.xz.sub(viewParallax.mul(0.3));

    const flowA = mapAnimationTime.mul(0.75).add(instancePhase);
    const flowB = mapAnimationTime.mul(-1.05).sub(instancePhase);

    const nearNoise = mx_noise_float(
      vec3(
        layer1Coord.x.mul(6.2).add(cos(flowA).mul(0.35)),
        mapAnimationTime.mul(0.6),
        layer1Coord.y.mul(6.2).add(sin(flowA).mul(0.35)),
      ),
    )
      .mul(0.5)
      .add(0.5);

    const midNoise = mx_noise_float(
      vec3(
        layer2Coord.x.mul(4.1).add(sin(flowB).mul(0.45)),
        mapAnimationTime.mul(-0.42),
        layer2Coord.y.mul(4.1).add(cos(flowB).mul(0.45)),
      ),
    )
      .mul(0.5)
      .add(0.5);

    const deepNoise = mx_noise_float(vec3(layer3Coord.x.mul(2.8), mapAnimationTime.mul(0.26), layer3Coord.y.mul(2.8)))
      .mul(0.5)
      .add(0.5);

    const seamHotness = smoothstep(float(0.95), float(0.0), radialT);
    const surgeWave = sin(along.mul(8.5).sub(mapAnimationTime.mul(2.4)).add(nearNoise.mul(3.1)))
      .mul(0.5)
      .add(0.5);
    const centerSurge = smoothstep(float(0.92), float(0.12), r);
    const abyssWave = clamp(
      seamHotness.mul(0.58).add(surgeWave.mul(0.24)).add(nearNoise.mul(0.22)).add(midNoise.mul(0.18)),
      float(0),
      float(1),
    );
    const deepFilament = pow(max(float(0.0001), midNoise.mul(deepNoise).mul(1.75).clamp(0, 1)), float(1.55));
    const coreSpine = smoothstep(float(0.42), float(0.0), radialT)
      .mul(nearNoise.mul(0.45).add(0.55))
      .mul(centerSurge.mul(0.35).add(0.65));

    const veinPulse = sin(radialT.mul(13).sub(mapAnimationTime.mul(3.4)).add(phase).add(instancePhase))
      .mul(0.42)
      .add(0.68);
    const veinTipFade = smoothstep(float(1.0), float(0.12), radialT);

    const particleEnvelope = smoothstep(float(0.0), float(0.18), particleCycle).mul(
      smoothstep(float(1.0), float(0.62), particleCycle),
    );
    const particlePulse = sin(particleSwirl.mul(1.8)).mul(0.25).add(0.85);

    const obsidianVoid = color("#130226");
    const deepIndigo = color("#3b098c");
    const royalViolet = color("#7c1ef0");
    const radiantAmethyst = color("#c842ff");
    const hotMagenta = color("#f574ff");
    const coreLilac = color("#ffe2ff");

    const chasmBase = mix(obsidianVoid, deepIndigo, smoothstep(float(0.08), float(0.42), abyssWave));
    const chasmMid = mix(chasmBase, royalViolet, smoothstep(float(0.34), float(0.68), abyssWave));
    const chasmBright = mix(
      chasmMid,
      radiantAmethyst,
      clamp(deepFilament.mul(0.65).add(smoothstep(float(0.58), float(0.88), abyssWave).mul(0.75)), float(0), float(1)),
    );
    const chasmHot = mix(chasmBright, hotMagenta, clamp(coreSpine.mul(1.15), float(0), float(1)));
    const chasmColor = mix(chasmHot, coreLilac, smoothstep(float(0.38), float(0.92), coreSpine).mul(0.82));

    const veinColor = mix(royalViolet, hotMagenta, veinPulse.mul(veinTipFade)).add(
      coreLilac.mul(smoothstep(float(0.72), float(1.0), veinPulse).mul(veinTipFade).mul(0.35)),
    );
    const particleColor = mix(radiantAmethyst, coreLilac, particlePulse.mul(0.72));

    const composedColor = chasmColor.mul(isChasm).add(veinColor.mul(isVein)).add(particleColor.mul(isParticle));
    const nightBoost = float(0.72).add(nightAmount.mul(0.62));
    const chasmEmissive = float(0.26).add(abyssWave.mul(0.52)).add(coreSpine.mul(0.85)).add(deepFilament.mul(0.4));
    const veinEmissive = float(0.62).add(veinPulse.mul(0.62)).mul(veinTipFade.mul(0.75).add(0.25));
    const particleEmissive = float(0.85).add(particlePulse.mul(0.65)).mul(particleEnvelope.mul(0.85).add(0.15));
    const emissiveStrength = chasmEmissive
      .mul(isChasm)
      .add(veinEmissive.mul(isVein))
      .add(particleEmissive.mul(isParticle))
      .mul(nightBoost);

    sharedRiftVortexNodes = {
      positionNode,
      colorNode: composedColor,
      emissiveNode: composedColor.mul(emissiveStrength),
    };
  }
  return sharedRiftVortexNodes;
}

class EssenceRiftLiquidMaterial extends MeshStandardNodeMaterial {
  riftNightAmount = 0;
  readonly nightAmount: { value: number };

  constructor() {
    super({ roughness: 0.2, metalness: 0.08, side: DoubleSide });
    this.name = "Living liquid";
    this.nightAmount = {
      get value() {
        return material.riftNightAmount;
      },
      set value(next: number) {
        material.riftNightAmount = next;
      },
    };
    const material = this;
    this.userData.nightAmount = this.nightAmount;
    const nodes = getSharedRiftVortexNodes();
    this.positionNode = nodes.positionNode;
    this.colorNode = nodes.colorNode;
    this.emissiveNode = nodes.emissiveNode;
  }

  override customProgramCacheKey(): string {
    return RIFT_VORTEX_CACHE_KEY;
  }
}

export function isProceduralRewardTilePath(path: string): boolean {
  return path === PROCEDURAL_RIFT_PATH || path === PROCEDURAL_CHEST_PATH;
}

export function resolveProceduralRewardTileKit(path: string): GLTF | null {
  if (path === PROCEDURAL_RIFT_PATH) return createEssenceRiftKit();
  if (path === PROCEDURAL_CHEST_PATH) return createArcaneChestKit();
  return null;
}

export function createEssenceRiftKit(): GLTF {
  const rimParts: RiftRimPart[] = [];
  const vortexParts: RiftVortexPart[] = [];

  buildRiftBreachBanks(rimParts);
  buildRiftCanyonTeeth(rimParts);
  buildRiftBankRubble(rimParts);

  buildRiftBreachTrench(vortexParts);
  buildRiftSideCracks(vortexParts);
  buildRiftSubgroundParticles(vortexParts);

  const scene = new Group();
  scene.name = "procedural-essence-rift";

  const rimMesh = new Mesh(combineRiftRimParts(rimParts), new EssenceRiftRimMaterial());
  rimMesh.name = "essence-rift:masonry";
  rimMesh.castShadow = true;
  rimMesh.receiveShadow = true;
  scene.add(rimMesh);

  const vortexGeometry = combineRiftVortexParts(vortexParts);
  const vortexMesh = new Mesh(vortexGeometry, new EssenceRiftLiquidMaterial());
  vortexMesh.name = "essence-rift:vortex";
  vortexMesh.receiveShadow = true;
  scene.add(vortexMesh);

  return wrapKitGltf(scene);
}

export function createArcaneChestKit(): GLTF {
  const chestParts: ColoredPart[] = [];

  buildCofferBaseAndWalls(chestParts);
  buildCofferDomedLid(chestParts);
  buildCofferTrimAndStraps(chestParts);
  buildCofferClaspAndGem(chestParts);
  buildCofferHandlesAndHinges(chestParts);

  const scene = new Group();
  scene.name = "procedural-arcane-chest";

  const chestBody = new Group();
  chestBody.name = "ChestBody";

  const chestMesh = new Mesh(combineColoredParts(chestParts), createProcgenMasonryMaterial());
  chestMesh.name = "arcane-chest:body";
  chestMesh.castShadow = true;
  chestMesh.receiveShadow = true;
  chestBody.add(chestMesh);
  scene.add(chestBody);

  return wrapKitGltf(scene);
}

function rayDistanceToUnitHex(px: number, pz: number, vx: number, vz: number, margin = 0.94): number {
  const limit = HEX_APOTHEM * margin;
  let maxDist = 2;
  for (let k = 0; k < 6; k++) {
    const a = (k * Math.PI) / 3;
    const nx = Math.cos(a);
    const nz = Math.sin(a);
    const denom = nx * vx + nz * vz;
    if (denom > 1e-6) {
      const dist = (limit - (nx * px + nz * pz)) / denom;
      if (dist < maxDist) maxDist = dist;
    }
  }
  return Math.max(0, maxDist);
}

const RIFT_BREACH_SPAN =
  Math.min(
    rayDistanceToUnitHex(0, 0, RIFT_DIR_X, RIFT_DIR_Z, 0.93),
    rayDistanceToUnitHex(0, 0, -RIFT_DIR_X, -RIFT_DIR_Z, 0.93),
  ) * 0.985;

function riftBreachStation(t: number): {
  readonly cx: number;
  readonly cz: number;
  readonly halfCleft: number;
} {
  const along = t * RIFT_BREACH_SPAN;
  const wobble = (Math.sin(t * 4.2 + 0.35) * 0.044 + Math.cos(t * 8.4 - 0.65) * 0.022) * (1 - t * t * 0.65);
  const cx = RIFT_DIR_X * along + RIFT_PERP_X * wobble;
  const cz = RIFT_DIR_Z * along + RIFT_PERP_Z * wobble;
  const jag = Math.sin(t * 12.5) * 0.02 + Math.cos(t * 21.0) * 0.014;
  const halfCleft = Math.max(0.022, 0.23 - 0.195 * Math.pow(Math.abs(t), 1.55) + jag * (1 - Math.abs(t) * 0.65));
  return { cx, cz, halfCleft };
}

function clampToUnitHex(x: number, z: number, margin = 0.94): [number, number] {
  const radius = Math.hypot(x, z);
  if (radius < 1e-6) return [x, z];
  const limit = hexRadiusAtAngle(Math.atan2(z, x)) * margin;
  if (radius <= limit) return [x, z];
  const scale = limit / radius;
  return [x * scale, z * scale];
}

function buildRiftBreachBanks(parts: RiftRimPart[]): void {
  const steps = 28;
  const turfColor = new Color(RIFT_FALLBACK_TURF);
  const scorchColor = new Color(RIFT_FALLBACK_SCORCH);
  const rockColor = new Color(RIFT_FALLBACK_ROCK);
  const abyssColor = new Color(RIFT_FALLBACK_ABYSS_WALL);

  for (const side of [-1, 1] as const) {
    const positions: number[] = [];
    const colors: number[] = [];
    const meta: number[] = [];
    const indices: number[] = [];

    const pushVertex = (
      x: number,
      y: number,
      z: number,
      c: Color,
      biomeBlend: number,
      underglow: number,
      radialT: number,
      phase: number,
    ) => {
      const [clampedX, clampedZ] = clampToUnitHex(x, z, 0.94);
      positions.push(clampedX, y, clampedZ);
      colors.push(c.r, c.g, c.b);
      meta.push(biomeBlend, underglow, radialT, phase);
    };

    for (let s = 0; s <= steps; s++) {
      const u = s / steps;
      const t = u * 2 - 1;
      const { cx, cz, halfCleft } = riftBreachStation(t);
      const reach = rayDistanceToUnitHex(cx, cz, RIFT_PERP_X * side, RIFT_PERP_Z * side, 0.94);
      const tipFade = Math.max(0.14, 1 - Math.pow(Math.abs(t), 2.4) * 0.8);
      const lipD = Math.min(reach * 0.5, halfCleft);
      const wallD = lipD * 0.74;
      const outerD = Math.max(lipD + 0.012, reach);
      const midD = lipD + (outerD - lipD) * 0.32;
      const tooth = Math.sin(t * 15 + side * 0.9) * 0.032 + Math.cos(t * 25 - side * 1.4) * 0.02;
      const crestY = Math.max(0.012, Math.min(outerD - midD, (0.142 + tooth) * tipFade));
      const midY = crestY * 0.42 + Math.sin(t * 9 + side) * 0.006 * tipFade;
      const phase = u * TAU + (side > 0 ? 0 : Math.PI);

      pushVertex(cx + RIFT_PERP_X * side * outerD, 0, cz + RIFT_PERP_Z * side * outerD, turfColor, 1, 0, 1, phase);
      pushVertex(
        cx + RIFT_PERP_X * side * midD,
        midY,
        cz + RIFT_PERP_Z * side * midD,
        scorchColor,
        0.72,
        0,
        0.48,
        phase,
      );
      pushVertex(
        cx + RIFT_PERP_X * side * lipD,
        crestY,
        cz + RIFT_PERP_Z * side * lipD,
        rockColor,
        0.06,
        0.16 * tipFade,
        0.14,
        phase,
      );
      pushVertex(
        cx + RIFT_PERP_X * side * wallD,
        0.006,
        cz + RIFT_PERP_Z * side * wallD,
        abyssColor,
        0,
        0.96,
        0,
        phase,
      );
    }

    for (let s = 0; s < steps; s++) {
      const a = s * 4;
      const b = (s + 1) * 4;
      for (let k = 0; k < 3; k++) {
        if (side > 0) {
          indices.push(a + k, b + k, b + k + 1);
          indices.push(a + k, b + k + 1, a + k + 1);
        } else {
          indices.push(a + k, a + k + 1, b + k + 1);
          indices.push(a + k, b + k + 1, b + k);
        }
      }
    }

    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
    geometry.setAttribute("aRiftFallback", new Float32BufferAttribute(colors, 3));
    geometry.setAttribute("aRiftRim", new Float32BufferAttribute(meta, 4));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    parts.push({ kind: "baked", geometry });
  }
}

function buildRiftCanyonTeeth(parts: RiftRimPart[]): void {
  const teethPerSide = 14;
  for (const side of [-1, 1] as const) {
    for (let i = 0; i < teethPerSide; i++) {
      const u = (i + 0.5) / teethPerSide;
      const t = (u * 2 - 1) * 0.88;
      const { cx, cz, halfCleft } = riftBreachStation(t);
      const reach = rayDistanceToUnitHex(cx, cz, RIFT_PERP_X * side, RIFT_PERP_Z * side, 0.92);
      const lipD = Math.min(reach * 0.68, halfCleft * 0.96);
      const centerWeight = 1 - Math.abs(t) * 0.48;
      const seed = i * 3 + (side > 0 ? 1 : 2);
      const w = (0.082 + ((seed * 13) % 5) * 0.012) * centerWeight;
      const h = (0.145 + ((seed * 17) % 6) * 0.022) * centerWeight;
      const d = (0.064 + ((seed * 11) % 4) * 0.011) * centerWeight;
      const tooth = createFracturedCragSlab(w, h, d, seed);
      const leanInward = side * (0.32 + ((seed * 7) % 4) * 0.05);
      tooth.rotateX(leanInward);
      tooth.rotateY(-RIFT_BREACH_ANGLE + (((seed * 5) % 5) - 2) * 0.14);
      const tx = cx + RIFT_PERP_X * side * lipD;
      const tz = cz + RIFT_PERP_Z * side * lipD;
      tooth.translate(tx, 0, tz);
      const pos = tooth.getAttribute("position");
      for (let v = 0; v < pos.count; v++) {
        const [clampedX, clampedZ] = clampToUnitHex(pos.getX(v), pos.getZ(v), 0.92);
        pos.setXYZ(v, clampedX, Math.max(0.002, pos.getY(v)), clampedZ);
      }
      tooth.computeVertexNormals();
      parts.push({
        kind: "uniform",
        geometry: tooth,
        color: seed % 2 === 0 ? RIFT_FALLBACK_ROCK : RIFT_FALLBACK_ABYSS_WALL,
        biomeBlend: 0.06,
        underglow: 0.36 * centerWeight,
        radialT: 0.14,
        phase: u * TAU,
      });
    }
  }
}

function buildRiftBankRubble(parts: RiftRimPart[]): void {
  const rubbleSpecs = [
    { t: -0.62, side: 1 as const, dFrac: 0.42, w: 0.085, h: 0.068, d: 0.072 },
    { t: -0.34, side: 1 as const, dFrac: 0.54, w: 0.11, h: 0.082, d: 0.085 },
    { t: -0.08, side: 1 as const, dFrac: 0.36, w: 0.095, h: 0.078, d: 0.076 },
    { t: 0.22, side: 1 as const, dFrac: 0.58, w: 0.105, h: 0.074, d: 0.082 },
    { t: 0.48, side: 1 as const, dFrac: 0.44, w: 0.08, h: 0.062, d: 0.068 },
    { t: -0.52, side: -1 as const, dFrac: 0.48, w: 0.092, h: 0.07, d: 0.074 },
    { t: -0.24, side: -1 as const, dFrac: 0.34, w: 0.115, h: 0.086, d: 0.088 },
    { t: 0.06, side: -1 as const, dFrac: 0.56, w: 0.098, h: 0.076, d: 0.08 },
    { t: 0.34, side: -1 as const, dFrac: 0.42, w: 0.088, h: 0.066, d: 0.072 },
    { t: 0.58, side: -1 as const, dFrac: 0.5, w: 0.076, h: 0.056, d: 0.065 },
    { t: -0.42, side: 1 as const, dFrac: 0.72, w: 0.064, h: 0.044, d: 0.058 },
    { t: 0.04, side: 1 as const, dFrac: 0.74, w: 0.068, h: 0.048, d: 0.062 },
    { t: 0.36, side: 1 as const, dFrac: 0.7, w: 0.062, h: 0.042, d: 0.056 },
    { t: -0.36, side: -1 as const, dFrac: 0.72, w: 0.066, h: 0.046, d: 0.06 },
    { t: 0.18, side: -1 as const, dFrac: 0.74, w: 0.07, h: 0.05, d: 0.062 },
    { t: -0.14, side: -1 as const, dFrac: 0.66, w: 0.06, h: 0.04, d: 0.054 },
  ];

  rubbleSpecs.forEach((spec, index) => {
    const { cx, cz, halfCleft } = riftBreachStation(spec.t);
    const reach = rayDistanceToUnitHex(cx, cz, RIFT_PERP_X * spec.side, RIFT_PERP_Z * spec.side, 0.9);
    const dist = halfCleft + Math.max(0.05, reach - halfCleft) * spec.dFrac;
    const chunk = createFracturedCragSlab(spec.w, spec.h, spec.d, index + 19);
    chunk.rotateY(index * 1.17);
    chunk.rotateZ(((index % 3) - 1) * 0.18);
    chunk.translate(cx + RIFT_PERP_X * spec.side * dist, 0, cz + RIFT_PERP_Z * spec.side * dist);
    const pos = chunk.getAttribute("position");
    for (let v = 0; v < pos.count; v++) {
      const [clampedX, clampedZ] = clampToUnitHex(pos.getX(v), pos.getZ(v), 0.91);
      pos.setXYZ(v, clampedX, Math.max(0, pos.getY(v)), clampedZ);
    }
    chunk.computeVertexNormals();
    parts.push({
      kind: "uniform",
      geometry: chunk,
      color: index % 2 === 0 ? RIFT_FALLBACK_SCORCH : RIFT_FALLBACK_ROCK,
      biomeBlend: 0.52 + spec.dFrac * 0.36,
      underglow: Math.max(0, (1 - spec.dFrac) * 0.12),
      radialT: spec.dFrac,
      phase: index * 0.83,
    });
  });
}

function createFracturedCragSlab(width: number, height: number, depth: number, seed: number): BufferGeometry {
  const hw = width * 0.5;
  const hd = depth * 0.5;
  const peakShift = (((seed * 7) % 5) - 2) * width * 0.08;
  const baseRing: Array<[number, number, number]> = [
    [-hw, 0, hd],
    [hw, 0, hd],
    [hw * 0.88, 0, -hd],
    [-hw * 0.86, 0, -hd],
  ];
  const topRing: Array<[number, number, number]> = [
    [-hw * 0.52 + peakShift, height * 0.9, hd * 0.4],
    [hw * 0.48 + peakShift, height, hd * 0.32],
    [hw * 0.42 + peakShift, height * 0.8, -hd * 0.48],
    [-hw * 0.46 + peakShift, height * 0.74, -hd * 0.44],
  ];

  const positions: number[] = [];
  for (const [x, y, z] of [...baseRing, ...topRing]) positions.push(x, y, z);
  const indices: number[] = [0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7, 4, 5, 6, 4, 6, 7];
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function buildRiftBreachTrench(parts: RiftVortexPart[]): void {
  const steps = 28;
  const crossOffsets = [-1, -0.48, 0, 0.48, 1];
  const cols = crossOffsets.length;
  const positions: number[] = [];
  const meta: number[] = [];
  const indices: number[] = [];

  for (let s = 0; s <= steps; s++) {
    const u = s / steps;
    const t = u * 2 - 1;
    const { cx, cz, halfCleft } = riftBreachStation(t);
    for (const cross of crossOffsets) {
      const absC = Math.abs(cross);
      const d = cross * halfCleft * 0.96;
      const [x, z] = clampToUnitHex(cx + RIFT_PERP_X * d, cz + RIFT_PERP_Z * d, 0.935);
      const y = 0.014 + absC * absC * 0.032 + Math.sin(t * 7.5 + cross * 2.1) * 0.003 * (1 - absC);
      positions.push(x, y, z);
      meta.push(0, absC, u * TAU, 0);
    }
  }

  for (let s = 0; s < steps; s++) {
    const rowA = s * cols;
    const rowB = (s + 1) * cols;
    for (let c = 0; c < cols - 1; c++) {
      indices.push(rowA + c, rowA + c + 1, rowB + c + 1);
      indices.push(rowA + c, rowB + c + 1, rowB + c);
    }
  }

  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geometry.setAttribute("aRiftPart", new Float32BufferAttribute(meta, 4));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  parts.push({ kind: "baked", geometry });
}

function buildRiftSideCracks(parts: RiftVortexPart[]): void {
  RIFT_SIDE_CRACKS.forEach((branch, index) => {
    const { cx: startBaseX, cz: startBaseZ, halfCleft } = riftBreachStation(branch.t);
    const angle = Math.atan2(RIFT_PERP_Z * branch.side, RIFT_PERP_X * branch.side) + branch.angleOffset;
    const dirX = Math.cos(angle);
    const dirZ = Math.sin(angle);
    const perpX = -dirZ;
    const perpZ = dirX;
    const startX = startBaseX + RIFT_PERP_X * branch.side * halfCleft * 0.72;
    const startZ = startBaseZ + RIFT_PERP_Z * branch.side * halfCleft * 0.72;
    const maxSpan = rayDistanceToUnitHex(startX, startZ, dirX, dirZ, 0.9);
    const span = Math.min(branch.length, Math.max(0.1, maxSpan));
    const segments = 5;

    const positions: number[] = [];
    const meta: number[] = [];
    const indices: number[] = [];

    for (let step = 0; step <= segments; step++) {
      const frac = step / segments;
      const along = span * frac;
      const wiggle = Math.sin(frac * Math.PI * 1.5) * branch.bend;
      const px = startX + dirX * along + perpX * wiggle;
      const pz = startZ + dirZ * along + perpZ * wiggle;
      const halfW = branch.width * (1 - frac * 0.82) * 0.56;
      const y = 0.122 * Math.pow(1 - frac, 1.35) + 0.012;

      const [lx, lz] = clampToUnitHex(px - perpX * halfW, pz - perpZ * halfW, 0.91);
      const [rx, rz] = clampToUnitHex(px + perpX * halfW, pz + perpZ * halfW, 0.91);
      positions.push(lx, y, lz);
      positions.push(rx, y, rz);
      meta.push(1, frac, index * 1.41, 0);
      meta.push(1, frac, index * 1.41, 0);
    }

    for (let step = 0; step < segments; step++) {
      const a = step * 2;
      const b = a + 2;
      indices.push(a, a + 1, b + 1, a, b + 1, b);
    }

    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
    geometry.setAttribute("aRiftPart", new Float32BufferAttribute(meta, 4));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    parts.push({ kind: "baked", geometry });
  });
}

function buildRiftSubgroundParticles(parts: RiftVortexPart[]): void {
  const count = 34;
  for (let i = 0; i < count; i++) {
    const u = (i + 0.5) / count;
    const t = (u * 2 - 1) * 0.84;
    const { cx, cz, halfCleft } = riftBreachStation(t);
    const seedA = Math.sin(i * 12.9898 + 4.1414) * 43758.5453;
    const randA = seedA - Math.floor(seedA);
    const seedB = Math.sin(i * 78.233 + 1.2345) * 43758.5453;
    const randB = seedB - Math.floor(seedB);
    const lateral = (randA * 2 - 1) * halfCleft * 0.62;
    const [px, pz] = clampToUnitHex(cx + RIFT_PERP_X * lateral, cz + RIFT_PERP_Z * lateral, 0.88);
    const isHeroShard = i % 5 === 0;
    const rx = isHeroShard ? 0.017 + randB * 0.008 : 0.009 + randB * 0.006;
    const ry = isHeroShard ? 0.036 + randB * 0.018 : 0.015 + randB * 0.012;
    const restY = 0.09 + randB * 0.32;
    const liftAmp = 0.22 + randA * 0.16;

    const mote = new OctahedronGeometry(1, 0);
    mote.scale(rx, ry, rx);
    mote.rotateY(i * 0.9);
    mote.translate(px, restY, pz);
    parts.push({
      kind: "uniform",
      geometry: mote,
      partType: 2,
      radialT: Math.abs(lateral) / Math.max(0.05, halfCleft),
      phase: randA,
      liftAmp,
    });
  }
}

function combineRiftRimParts(parts: readonly RiftRimPart[]): BufferGeometry {
  const normalized: BufferGeometry[] = [];
  const scratchColor = new Color();

  for (const part of parts) {
    const nonIndexed = part.geometry.index ? part.geometry.toNonIndexed() : part.geometry.clone();
    part.geometry.dispose();
    if (!nonIndexed.getAttribute("normal")) nonIndexed.computeVertexNormals();
    const count = nonIndexed.getAttribute("position").count;

    if (part.kind === "uniform") {
      const colors = new Float32Array(count * 3);
      scratchColor.set(part.color);
      for (let i = 0; i < count; i++) {
        colors[i * 3] = scratchColor.r;
        colors[i * 3 + 1] = scratchColor.g;
        colors[i * 3 + 2] = scratchColor.b;
      }
      nonIndexed.setAttribute("aRiftFallback", new Float32BufferAttribute(colors, 3));

      const rim = new Float32Array(count * 4);
      const pos = nonIndexed.getAttribute("position");
      for (let i = 0; i < count; i++) {
        const y = pos.getY(i);
        const grounded = Math.max(0, Math.min(1, y / 0.14));
        rim[i * 4] = part.biomeBlend * (0.5 + 0.5 * grounded);
        rim[i * 4 + 1] = part.underglow * (1 - grounded * 0.45);
        rim[i * 4 + 2] = part.radialT;
        rim[i * 4 + 3] = part.phase;
      }
      nonIndexed.setAttribute("aRiftRim", new Float32BufferAttribute(rim, 4));
    }

    for (const key of Object.keys(nonIndexed.attributes)) {
      if (key !== "position" && key !== "normal" && key !== "aRiftFallback" && key !== "aRiftRim") {
        nonIndexed.deleteAttribute(key);
      }
    }
    normalized.push(nonIndexed);
  }

  const merged = mergeGeometries(normalized, false);
  for (const geometry of normalized) geometry.dispose();
  if (!merged) throw new Error("Failed to merge procedural rift rim geometry");
  const welded = mergeVertices(merged, 1e-4);
  merged.dispose();
  welded.computeBoundingBox();
  welded.computeBoundingSphere();
  return welded;
}

function combineRiftVortexParts(parts: readonly RiftVortexPart[]): BufferGeometry {
  const normalized: BufferGeometry[] = [];
  for (const part of parts) {
    const nonIndexed = part.geometry.index ? part.geometry.toNonIndexed() : part.geometry.clone();
    part.geometry.dispose();
    if (!nonIndexed.getAttribute("normal")) nonIndexed.computeVertexNormals();
    const count = nonIndexed.getAttribute("position").count;

    if (part.kind === "uniform") {
      const meta = new Float32Array(count * 4);
      for (let i = 0; i < count; i++) {
        meta[i * 4] = part.partType;
        meta[i * 4 + 1] = part.radialT;
        meta[i * 4 + 2] = part.phase;
        meta[i * 4 + 3] = part.liftAmp;
      }
      nonIndexed.setAttribute("aRiftPart", new Float32BufferAttribute(meta, 4));
    }

    for (const key of Object.keys(nonIndexed.attributes)) {
      if (key !== "position" && key !== "normal" && key !== "aRiftPart") {
        nonIndexed.deleteAttribute(key);
      }
    }
    normalized.push(nonIndexed);
  }
  const merged = mergeGeometries(normalized, false);
  for (const geometry of normalized) geometry.dispose();
  if (!merged) throw new Error("Failed to merge procedural reward vortex geometry");
  const welded = mergeVertices(merged, 1e-4);
  merged.dispose();
  welded.computeBoundingBox();
  welded.computeBoundingSphere();
  return welded;
}

function buildCofferBaseAndWalls(parts: ColoredPart[]): void {
  const lowerFootprint = createOctagonPoints(0.98, 0.66, 0.11);
  const upperFootprint = createOctagonPoints(1.03, 0.7, 0.12);

  parts.push({
    geometry: createLoftedOctagon(lowerFootprint, 0.065, upperFootprint, 0.515),
    color: ENAMEL_MAIN,
  });

  const basePlinth = createOctagonPrism(0.96, 0.64, 0.1, 0.05, 0.085);
  parts.push({ geometry: basePlinth, color: ENAMEL_DEEP });

  for (const x of [-0.34, 0.34]) {
    for (const z of [-0.23, 0.23]) {
      const foot = new BoxGeometry(0.155, 0.072, 0.145);
      foot.translate(x, 0.036, z);
      parts.push({ geometry: foot, color: GOLD_MAIN });
    }
  }

  const seam = createOctagonPrism(1.045, 0.715, 0.125, 0.518, 0.538);
  parts.push({ geometry: seam, color: LID_SEAM_VIOLET });
}

function buildCofferDomedLid(parts: ColoredPart[]): void {
  const tier0 = createOctagonPoints(1.065, 0.73, 0.13);
  const tier1 = createOctagonPoints(1.025, 0.7, 0.13);
  const tier2 = createOctagonPoints(0.86, 0.55, 0.115);
  const tier3 = createOctagonPoints(0.68, 0.39, 0.09);

  parts.push({ geometry: createLoftedOctagon(tier0, 0.54, tier1, 0.625), color: ENAMEL_MAIN });
  parts.push({ geometry: createLoftedOctagon(tier1, 0.625, tier2, 0.815), color: ENAMEL_LID });
  parts.push({ geometry: createLoftedOctagon(tier2, 0.815, tier3, 0.875), color: ENAMEL_CROWN });
  parts.push({ geometry: createOctagonPrism(0.68, 0.39, 0.09, 0.862, 0.878), color: ENAMEL_CROWN });
}

function buildCofferTrimAndStraps(parts: ColoredPart[]): void {
  const bodyOutline = createOctagonPoints(1.045, 0.712, 0.12);
  for (const y of [0.095, 0.135, 0.49, 0.535]) {
    addOctagonFrame(parts, bodyOutline, y, 0.022, y === 0.535 ? GOLD_BRIGHT : GOLD_MAIN);
  }

  for (const [x, z] of bodyOutline) {
    const post = new CylinderGeometry(0.024, 0.026, 0.455, 6);
    post.translate(x, 0.315, z);
    parts.push({ geometry: post, color: GOLD_MAIN });
  }

  for (const x of [-0.34, 0.34]) {
    for (const z of [-0.352, 0.352]) {
      const pilaster = new BoxGeometry(0.088, 0.395, 0.038);
      pilaster.translate(x, 0.305, z);
      parts.push({ geometry: pilaster, color: GOLD_MAIN });

      const rivetTop = new OctahedronGeometry(0.024, 0);
      rivetTop.scale(0.85, 1.25, 0.6);
      rivetTop.translate(x, 0.455, z + Math.sign(z) * 0.022);
      parts.push({ geometry: rivetTop, color: GOLD_BRIGHT });

      const rivetBot = new OctahedronGeometry(0.024, 0);
      rivetBot.scale(0.85, 1.25, 0.6);
      rivetBot.translate(x, 0.155, z + Math.sign(z) * 0.022);
      parts.push({ geometry: rivetBot, color: GOLD_BRIGHT });
    }
  }

  const lidBase = createOctagonPoints(1.072, 0.738, 0.13);
  const lidCrown = createOctagonPoints(0.692, 0.402, 0.092);
  addOctagonFrame(parts, lidBase, 0.548, 0.018, GOLD_BRIGHT);
  addOctagonFrame(parts, lidCrown, 0.878, 0.016, GOLD_BRIGHT);

  for (const x of [-0.22, 0.22]) {
    const profile: Array<[number, number]> = [
      [0.372, 0.548],
      [0.354, 0.628],
      [0.282, 0.818],
      [0.202, 0.882],
      [-0.202, 0.882],
      [-0.282, 0.818],
      [-0.354, 0.628],
      [-0.372, 0.548],
    ];
    for (let i = 0; i < profile.length - 1; i++) {
      const [z0, y0] = profile[i];
      const [z1, y1] = profile[i + 1];
      const p0 = new Vector3(x, y0, z0);
      const p1 = new Vector3(x, y1, z1);
      parts.push({ geometry: createBeam(p0, p1, 0.068, 0.024), color: GOLD_MAIN });
      parts.push({
        geometry: createBeam(
          p0.clone().add(new Vector3(-0.032, 0.004, 0)),
          p1.clone().add(new Vector3(-0.032, 0.004, 0)),
          0.014,
          0.016,
        ),
        color: GOLD_BRIGHT,
      });
      parts.push({
        geometry: createBeam(
          p0.clone().add(new Vector3(0.032, 0.004, 0)),
          p1.clone().add(new Vector3(0.032, 0.004, 0)),
          0.014,
          0.016,
        ),
        color: GOLD_BRIGHT,
      });
    }
  }
}

function buildCofferClaspAndGem(parts: ColoredPart[]): void {
  const claspY = 0.395;

  const bronzeBack = createDiamondPrism(0.325, 0.485, 0.048);
  bronzeBack.translate(0, claspY, 0.365);
  parts.push({ geometry: bronzeBack, color: BRONZE_DEEP });

  const goldBezel = createDiamondPrism(0.285, 0.43, 0.056);
  goldBezel.translate(0, claspY, 0.388);
  parts.push({ geometry: goldBezel, color: GOLD_BRIGHT });

  const gemBase = createDiamondPrism(0.215, 0.325, 0.036);
  gemBase.translate(0, claspY, 0.418);
  parts.push({ geometry: gemBase, color: CYAN_BASE });

  const gemMid = createDiamondPrism(0.155, 0.24, 0.034);
  gemMid.translate(0, claspY + 0.008, 0.435);
  parts.push({ geometry: gemMid, color: CYAN_MID });

  const gemTable = createDiamondPrism(0.075, 0.135, 0.02);
  gemTable.translate(-0.014, claspY + 0.022, 0.452);
  parts.push({ geometry: gemTable, color: CYAN_HIGHLIGHT });
}

function buildCofferHandlesAndHinges(parts: ColoredPart[]): void {
  for (const side of [-1, 1]) {
    const plate = new BoxGeometry(0.042, 0.125, 0.11);
    plate.translate(side * 0.532, 0.385, 0);
    parts.push({ geometry: plate, color: GOLD_MAIN });

    const pin = new OctahedronGeometry(0.032, 0);
    pin.translate(side * 0.558, 0.395, 0);
    parts.push({ geometry: pin, color: GOLD_BRIGHT });

    const ring = new TorusGeometry(0.082, 0.017, 6, 14);
    ring.rotateY(Math.PI / 2);
    ring.translate(side * 0.562, 0.305, 0);
    parts.push({ geometry: ring, color: GOLD_MAIN });
  }

  for (const x of [-0.29, 0.29]) {
    const leaf = new BoxGeometry(0.13, 0.13, 0.034);
    leaf.translate(x, 0.52, -0.365);
    parts.push({ geometry: leaf, color: GOLD_MAIN });

    const barrel = new CylinderGeometry(0.024, 0.024, 0.13, 8);
    barrel.rotateZ(Math.PI / 2);
    barrel.translate(x, 0.545, -0.385);
    parts.push({ geometry: barrel, color: GOLD_BRIGHT });
  }
}

function hexRadiusAtAngle(angle: number): number {
  const sector = ((((angle + Math.PI / 6) % (Math.PI / 3)) + Math.PI / 3) % (Math.PI / 3)) - Math.PI / 6;
  return Math.sqrt(3) / 2 / Math.cos(sector);
}

function createOctagonPoints(width: number, depth: number, chamfer: number): Array<[number, number]> {
  const hx = width * 0.5;
  const hz = depth * 0.5;
  return [
    [hx - chamfer, -hz],
    [hx, -hz + chamfer],
    [hx, hz - chamfer],
    [hx - chamfer, hz],
    [-hx + chamfer, hz],
    [-hx, hz - chamfer],
    [-hx, -hz + chamfer],
    [-hx + chamfer, -hz],
  ];
}

function createOctagonPrism(
  width: number,
  depth: number,
  chamfer: number,
  bottomY: number,
  topY: number,
): BufferGeometry {
  const pts = createOctagonPoints(width, depth, chamfer);
  const shape = new Shape();
  pts.forEach(([x, z], idx) => {
    if (idx === 0) shape.moveTo(x, -z);
    else shape.lineTo(x, -z);
  });
  shape.closePath();
  const extrude = new ExtrudeGeometry(shape, { depth: topY - bottomY, bevelEnabled: false });
  extrude.rotateX(-Math.PI / 2);
  extrude.translate(0, bottomY, 0);
  return extrude;
}

function createLoftedOctagon(
  lower: readonly [number, number][],
  lowerY: number,
  upper: readonly [number, number][],
  upperY: number,
): BufferGeometry {
  const n = lower.length;
  const positions: number[] = [];
  for (const [x, z] of lower) positions.push(x, lowerY, z);
  for (const [x, z] of upper) positions.push(x, upperY, z);

  const indices: number[] = [];
  for (let i = 0; i < n; i++) {
    const next = (i + 1) % n;
    indices.push(i, n + next, next);
    indices.push(i, n + i, n + next);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function addOctagonFrame(
  parts: ColoredPart[],
  outline: readonly [number, number][],
  y: number,
  thickness: number,
  hexColor: string,
): void {
  for (let i = 0; i < outline.length; i++) {
    const [x0, z0] = outline[i];
    const [x1, z1] = outline[(i + 1) % outline.length];
    parts.push({
      geometry: createBeam(new Vector3(x0, y, z0), new Vector3(x1, y, z1), thickness, thickness),
      color: hexColor,
    });
  }
}

function createDiamondPrism(width: number, height: number, depth: number): BufferGeometry {
  const shape = new Shape();
  shape.moveTo(0, height * 0.5);
  shape.lineTo(width * 0.5, 0);
  shape.lineTo(0, -height * 0.5);
  shape.lineTo(-width * 0.5, 0);
  shape.closePath();
  const geometry = new ExtrudeGeometry(shape, {
    depth: depth * 0.6,
    bevelEnabled: true,
    bevelSegments: 1,
    steps: 1,
    bevelSize: width * 0.08,
    bevelThickness: depth * 0.25,
  });
  geometry.translate(0, 0, -depth * 0.3);
  return geometry;
}

function createBeam(start: Vector3, end: Vector3, width: number, thickness: number): BufferGeometry {
  const delta = new Vector3().subVectors(end, start);
  const lengthSpan = delta.length();
  const geometry = new BoxGeometry(width, thickness, lengthSpan);
  const mid = new Vector3().addVectors(start, end).multiplyScalar(0.5);
  const quat = new Quaternion().setFromUnitVectors(new Vector3(0, 0, 1), delta.clone().normalize());
  const matrix = new Matrix4().compose(mid, quat, new Vector3(1, 1, 1));
  geometry.applyMatrix4(matrix);
  return geometry;
}

function combineColoredParts(parts: readonly ColoredPart[]): BufferGeometry {
  const normalized: BufferGeometry[] = [];
  const scratchColor = new Color();

  for (const part of parts) {
    const nonIndexed = part.geometry.index ? part.geometry.toNonIndexed() : part.geometry.clone();
    part.geometry.dispose();
    if (!nonIndexed.getAttribute("normal")) nonIndexed.computeVertexNormals();
    for (const key of Object.keys(nonIndexed.attributes)) {
      if (key !== "position" && key !== "normal") nonIndexed.deleteAttribute(key);
    }
    const vertexCount = nonIndexed.getAttribute("position").count;
    const colors = new Float32Array(vertexCount * 3);
    scratchColor.set(part.color);
    for (let i = 0; i < vertexCount; i++) {
      colors[i * 3] = scratchColor.r;
      colors[i * 3 + 1] = scratchColor.g;
      colors[i * 3 + 2] = scratchColor.b;
    }
    nonIndexed.setAttribute("color", new Float32BufferAttribute(colors, 3));
    normalized.push(nonIndexed);
  }

  const merged = mergeGeometries(normalized, false);
  for (const geometry of normalized) geometry.dispose();
  if (!merged) throw new Error("Failed to merge procedural reward tile geometry");
  const welded = mergeVertices(merged, 1e-4);
  merged.dispose();
  welded.computeBoundingBox();
  welded.computeBoundingSphere();
  return welded;
}

function wrapKitGltf(scene: Group): GLTF {
  return {
    animations: [],
    scene,
    scenes: [scene],
    cameras: [],
    asset: { version: "2.0" },
    parser: {} as GLTF["parser"],
    userData: {},
  };
}
