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
  atan,
  attribute,
  clamp,
  color,
  cos,
  float,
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
const RIFT_RIM_CACHE_KEY = "eternum-procgen-rift-rim-v1";
const RIFT_VORTEX_CACHE_KEY = "eternum-procgen-rift-vortex-v2";
const RIFT_CLEFT_ANGLE = 0.42;

const RIFT_FALLBACK_TURF = "#6c7656";
const RIFT_FALLBACK_EARTH = "#5b5548";
const RIFT_FALLBACK_ROCK = "#443d48";
const RIFT_FALLBACK_ABYSS_WALL = "#231730";

const RIFT_VEIN_BRANCHES: readonly {
  readonly angle: number;
  readonly length: number;
  readonly bend: number;
  readonly width: number;
}[] = [
  { angle: 0.36, length: 0.34, bend: 0.08, width: 0.044 },
  { angle: 1.54, length: 0.28, bend: -0.07, width: 0.036 },
  { angle: 2.74, length: 0.31, bend: 0.065, width: 0.04 },
  { angle: 3.62, length: 0.36, bend: -0.085, width: 0.045 },
  { angle: 5.18, length: 0.29, bend: 0.075, width: 0.038 },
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
    const micro = mx_noise_float(positionWorld.mul(8.5)).mul(0.5).add(0.5);
    const charredBedrock = mix(color("#1e122b"), biomeGround.mul(0.58), topCatch.mul(0.5));
    const surfaceCrust = biomeGround.mul(mix(float(0.84), float(1.08), topCatch)).mul(micro.mul(0.14).add(0.93));
    const blendedAlbedo = mix(charredBedrock, surfaceCrust, biomeBlend);

    const instancePhase = varying(hash(instanceIndex).mul(TAU), "vRiftRimPhase");
    const pulse = sin(mapAnimationTime.mul(2.1).sub(radialT.mul(5.2)).add(phase).add(instancePhase))
      .mul(0.28)
      .add(0.86);
    const rimTint = mix(color("#5512bd"), color("#b23cff"), micro.mul(0.65).add(underglow.mul(0.35)));
    const glow = rimTint.mul(underglow).mul(pulse).mul(0.58);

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
    const isCrystal = smoothstep(float(1.5), float(2.0), partType);
    const isChasm = clamp(float(1).sub(isVein).sub(isCrystal), float(0), float(1));

    const instancePhase = varying(hash(instanceIndex).mul(TAU), "vRiftVortexPhase");
    const r = length(positionGeometry.xz);
    const angle = atan(positionGeometry.z, positionGeometry.x);

    const chasmRipple = sin(r.mul(20).sub(mapAnimationTime.mul(2.8)).add(angle.mul(3)).add(instancePhase))
      .mul(0.011)
      .mul(smoothstep(float(0.45), float(0.05), r))
      .mul(isChasm);
    const crystalClock = mapAnimationTime.mul(2.3).add(phase).add(instancePhase);
    const crystalBob = sin(crystalClock).mul(liftAmp).mul(isCrystal);
    const crystalDriftX = cos(crystalClock.mul(0.75)).mul(0.014).mul(isCrystal);
    const crystalDriftZ = sin(crystalClock.mul(0.85)).mul(0.014).mul(isCrystal);
    const positionNode = positionLocal.add(vec3(crystalDriftX, chasmRipple.add(crystalBob), crystalDriftZ));

    const viewParallax = vec2(positionViewDirection.x, positionViewDirection.z)
      .div(max(abs(positionViewDirection.y), float(0.38)))
      .clamp(-1.25, 1.25);

    const layer1Coord = positionGeometry.xz.sub(viewParallax.mul(0.065));
    const layer2Coord = positionGeometry.xz.sub(viewParallax.mul(0.165));
    const layer3Coord = positionGeometry.xz.sub(viewParallax.mul(0.28));

    const spinA = mapAnimationTime.mul(0.85).add(instancePhase);
    const spinB = mapAnimationTime.mul(-1.15).sub(instancePhase);

    const nearNoise = mx_noise_float(
      vec3(
        layer1Coord.x.mul(5.4).add(cos(spinA).mul(0.45)),
        mapAnimationTime.mul(0.55),
        layer1Coord.y.mul(5.4).add(sin(spinA).mul(0.45)),
      ),
    )
      .mul(0.5)
      .add(0.5);

    const midNoise = mx_noise_float(
      vec3(
        layer2Coord.x.mul(3.6).add(sin(spinB).mul(0.55)),
        mapAnimationTime.mul(-0.38),
        layer2Coord.y.mul(3.6).add(cos(spinB).mul(0.55)),
      ),
    )
      .mul(0.5)
      .add(0.5);

    const deepNoise = mx_noise_float(vec3(layer3Coord.x.mul(2.4), mapAnimationTime.mul(0.22), layer3Coord.y.mul(2.4)))
      .mul(0.5)
      .add(0.5);

    const spiral = sin(angle.mul(3).add(r.mul(12.5)).sub(mapAnimationTime.mul(1.9)).add(nearNoise.mul(2.8)))
      .mul(0.5)
      .add(0.5);
    const depthEye = smoothstep(float(0.32), float(0.0), r);
    const abyssWave = clamp(
      spiral.mul(0.46).add(nearNoise.mul(0.28)).add(midNoise.mul(0.26)).add(depthEye.mul(0.32)),
      float(0),
      float(1),
    );
    const deepFilament = pow(max(float(0.0001), midNoise.mul(deepNoise).mul(1.65).clamp(0, 1)), float(1.7));

    const veinPulse = sin(radialT.mul(13).sub(mapAnimationTime.mul(3.3)).add(phase).add(instancePhase))
      .mul(0.42)
      .add(0.68);
    const veinTipFade = smoothstep(float(1.0), float(0.18), radialT);

    const crystalPulse = sin(crystalClock.mul(1.4)).mul(0.3).add(0.82);

    const obsidianVoid = color("#0a0118");
    const deepIndigo = color("#2c076b");
    const royalViolet = color("#6a1ae0");
    const radiantAmethyst = color("#ae38ff");
    const hotMagenta = color("#e664ff");
    const coreLilac = color("#f0c4ff");

    const chasmBase = mix(obsidianVoid, deepIndigo, smoothstep(float(0.12), float(0.52), abyssWave));
    const chasmMid = mix(chasmBase, royalViolet, smoothstep(float(0.46), float(0.8), abyssWave));
    const chasmHot = mix(
      chasmMid,
      radiantAmethyst,
      clamp(deepFilament.mul(0.82).add(smoothstep(float(0.72), float(0.96), abyssWave).mul(0.5)), float(0), float(1)),
    );
    const chasmColor = mix(chasmHot, hotMagenta, depthEye.mul(deepFilament).mul(0.65));

    const veinColor = mix(royalViolet, hotMagenta, veinPulse.mul(veinTipFade)).add(
      coreLilac.mul(smoothstep(float(0.78), float(1.0), veinPulse).mul(veinTipFade).mul(0.28)),
    );
    const crystalColor = mix(royalViolet, coreLilac, crystalPulse.mul(0.48));

    const composedColor = chasmColor.mul(isChasm).add(veinColor.mul(isVein)).add(crystalColor.mul(isCrystal));
    const nightBoost = float(0.68).add(nightAmount.mul(0.62));
    const chasmEmissive = float(0.18).add(abyssWave.mul(0.42)).add(deepFilament.mul(0.52));
    const veinEmissive = float(0.52).add(veinPulse.mul(0.58)).mul(veinTipFade.mul(0.75).add(0.25));
    const crystalEmissive = float(0.55).add(crystalPulse.mul(0.42));
    const emissiveStrength = chasmEmissive
      .mul(isChasm)
      .add(veinEmissive.mul(isVein))
      .add(crystalEmissive.mul(isCrystal))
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

  buildRiftFracturedCleftRim(rimParts);
  buildRiftCrackShoulders(rimParts);
  buildRiftUpheavedCrags(rimParts);

  buildRiftParallaxChasm(vortexParts);
  buildRiftFissureVeins(vortexParts);
  buildRiftLevitatingShards(vortexParts);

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

function riftCleftInnerRadius(angle: number): number {
  const aligned = angle - RIFT_CLEFT_ANGLE;
  const ellipse = (0.42 * 0.275) / Math.hypot(0.275 * Math.cos(aligned), 0.42 * Math.sin(aligned));
  const jag =
    Math.sin(angle * 3 + 0.55) * 0.044 + Math.cos(angle * 5 - 0.85) * 0.03 + Math.sin(angle * 7 + 1.45) * 0.018;
  return Math.max(0.16, Math.min(0.47, ellipse + jag));
}

function riftCleftOuterRadius(angle: number, innerR: number): number {
  const hexEdge = hexRadiusAtAngle(angle);
  const organic = 0.905 + Math.sin(angle * 4 - 0.6) * 0.032 + Math.cos(angle * 6 + 0.9) * 0.02;
  return Math.min(hexEdge * 0.955, Math.max(innerR + 0.24, hexEdge * organic));
}

function buildRiftFracturedCleftRim(parts: RiftRimPart[]): void {
  const sectors = 32;
  const positions: number[] = [];
  const meta: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];

  const turfColor = new Color(RIFT_FALLBACK_TURF);
  const earthColor = new Color(RIFT_FALLBACK_EARTH);
  const rockColor = new Color(RIFT_FALLBACK_ROCK);
  const abyssColor = new Color(RIFT_FALLBACK_ABYSS_WALL);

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
    positions.push(x, y, z);
    colors.push(c.r, c.g, c.b);
    meta.push(biomeBlend, underglow, radialT, phase);
  };

  for (let s = 0; s < sectors; s++) {
    const angle = (s / sectors) * TAU;
    const cosA = Math.cos(angle);
    const sinA = Math.sin(angle);
    const innerR = riftCleftInnerRadius(angle);
    const outerR = riftCleftOuterRadius(angle, innerR);
    const midR = innerR + (outerR - innerR) * 0.48;
    const crestR = innerR * 1.04;
    const wallR = innerR * 0.88;
    const phase = (s / sectors) * TAU;

    const tooth = Math.sin(angle * 5 + 0.7) * 0.024 + Math.cos(angle * 8 - 0.3) * 0.016;
    const crestY = Math.max(0.095, 0.132 + tooth);
    const midY = crestY * 0.52 + Math.sin(angle * 6 + 1.1) * 0.008;

    pushVertex(cosA * outerR, 0, sinA * outerR, turfColor, 1, 0, 1, phase);
    pushVertex(cosA * midR, midY, sinA * midR, earthColor, 0.96, 0.02, 0.58, phase);
    pushVertex(cosA * crestR, crestY, sinA * crestR, rockColor, 0.74, 0.2, 0.22, phase);
    pushVertex(cosA * wallR, 0.006, sinA * wallR, abyssColor, 0.08, 0.86, 0, phase);
  }

  for (let s = 0; s < sectors; s++) {
    const next = (s + 1) % sectors;
    const a = s * 4;
    const b = next * 4;
    for (let ring = 0; ring < 3; ring++) {
      indices.push(a + ring, a + ring + 1, b + ring + 1);
      indices.push(a + ring, b + ring + 1, b + ring);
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

function clampToUnitHex(x: number, z: number, margin = 0.91): [number, number] {
  const radius = Math.hypot(x, z);
  if (radius < 1e-6) return [x, z];
  const limit = hexRadiusAtAngle(Math.atan2(z, x)) * margin;
  if (radius <= limit) return [x, z];
  const scale = limit / radius;
  return [x * scale, z * scale];
}

function buildRiftCrackShoulders(parts: RiftRimPart[]): void {
  RIFT_VEIN_BRANCHES.forEach((branch, index) => {
    const startR = riftCleftInnerRadius(branch.angle) * 0.98;
    const hexCap = hexRadiusAtAngle(branch.angle) * 0.88;
    const endR = Math.min(hexCap, startR + branch.length);
    const span = Math.max(0.12, endR - startR);
    const segments = 4;

    for (const side of [-1, 1]) {
      const positions: number[] = [];
      const indices: number[] = [];
      const dirX = Math.cos(branch.angle);
      const dirZ = Math.sin(branch.angle);
      const perpX = -dirZ * side;
      const perpZ = dirX * side;

      for (let step = 0; step <= segments; step++) {
        const t = step / segments;
        const along = startR + span * t;
        const wiggle = Math.sin(t * Math.PI * 1.45) * branch.bend;
        const cx = dirX * along + -dirZ * wiggle;
        const cz = dirZ * along + dirX * wiggle;
        const halfGap = branch.width * (1 - t * 0.78) * 0.52;
        const shoulderWidth = (0.072 - t * 0.044) * (1 - t * 0.3);
        const ridgeY = Math.max(0, (1 - t) * 0.068);

        const [x0, z0] = clampToUnitHex(cx + perpX * halfGap, cz + perpZ * halfGap);
        const [x1, z1] = clampToUnitHex(
          cx + perpX * (halfGap + shoulderWidth * 0.42),
          cz + perpZ * (halfGap + shoulderWidth * 0.42),
        );
        const [x2, z2] = clampToUnitHex(cx + perpX * (halfGap + shoulderWidth), cz + perpZ * (halfGap + shoulderWidth));
        positions.push(x0, 0.004, z0);
        positions.push(x1, ridgeY, z1);
        positions.push(x2, 0, z2);
      }

      for (let step = 0; step < segments; step++) {
        const a = step * 3;
        const b = (step + 1) * 3;
        if (side > 0) {
          indices.push(a, a + 1, b + 1, a, b + 1, b);
          indices.push(a + 1, a + 2, b + 2, a + 1, b + 2, b + 1);
        } else {
          indices.push(a, b + 1, a + 1, a, b, b + 1);
          indices.push(a + 1, b + 2, a + 2, a + 1, b + 1, b + 2);
        }
      }

      const geometry = new BufferGeometry();
      geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
      geometry.setIndex(indices);
      geometry.computeVertexNormals();
      parts.push({
        kind: "uniform",
        geometry,
        color: RIFT_FALLBACK_EARTH,
        biomeBlend: 0.92,
        underglow: 0.16,
        radialT: 0.6,
        phase: index * 1.3,
      });
    }
  });
}

function buildRiftUpheavedCrags(parts: RiftRimPart[]): void {
  const crags = [
    { angle: -2.18, rFactor: 1.06, w: 0.145, h: 0.19, d: 0.09, tilt: 0.28, color: RIFT_FALLBACK_ROCK },
    { angle: -1.12, rFactor: 1.08, w: 0.12, h: 0.155, d: 0.082, tilt: 0.34, color: RIFT_FALLBACK_EARTH },
    { angle: -0.22, rFactor: 1.04, w: 0.16, h: 0.215, d: 0.095, tilt: 0.24, color: RIFT_FALLBACK_ROCK },
    { angle: 0.92, rFactor: 1.08, w: 0.13, h: 0.165, d: 0.085, tilt: 0.32, color: RIFT_FALLBACK_TURF },
    { angle: 1.98, rFactor: 1.05, w: 0.15, h: 0.195, d: 0.092, tilt: 0.26, color: RIFT_FALLBACK_ROCK },
    { angle: 2.94, rFactor: 1.07, w: 0.125, h: 0.15, d: 0.08, tilt: 0.35, color: RIFT_FALLBACK_EARTH },
    { angle: -2.86, rFactor: 1.15, w: 0.095, h: 0.11, d: 0.072, tilt: 0.42, color: RIFT_FALLBACK_TURF },
    { angle: 0.42, rFactor: 1.18, w: 0.09, h: 0.105, d: 0.068, tilt: 0.38, color: RIFT_FALLBACK_EARTH },
    { angle: 2.42, rFactor: 1.16, w: 0.088, h: 0.115, d: 0.07, tilt: 0.4, color: RIFT_FALLBACK_TURF },
    { angle: -0.68, rFactor: 1.14, w: 0.092, h: 0.12, d: 0.072, tilt: 0.36, color: RIFT_FALLBACK_ROCK },
  ];

  crags.forEach((spec, index) => {
    const innerR = riftCleftInnerRadius(spec.angle);
    const radius = Math.min(hexRadiusAtAngle(spec.angle) * 0.82, innerR * spec.rFactor);
    const slab = createFracturedCragSlab(spec.w, spec.h, spec.d, index);
    slab.rotateX(-spec.tilt);
    slab.rotateY(-spec.angle + Math.PI * 0.5);
    slab.translate(Math.cos(spec.angle) * radius, 0, Math.sin(spec.angle) * radius);
    const pos = slab.getAttribute("position");
    for (let i = 0; i < pos.count; i++) {
      const [cx, cz] = clampToUnitHex(pos.getX(i), pos.getZ(i), 0.92);
      pos.setXYZ(i, cx, Math.max(0, pos.getY(i)), cz);
    }
    slab.computeVertexNormals();
    parts.push({
      kind: "uniform",
      geometry: slab,
      color: spec.color,
      biomeBlend: index % 2 === 0 ? 0.74 : 0.88,
      underglow: 0.2,
      radialT: 0.3,
      phase: index * 0.9,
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
    [-hw * 0.62 + peakShift, height * 0.92, hd * 0.45],
    [hw * 0.58 + peakShift, height, hd * 0.35],
    [hw * 0.48 + peakShift, height * 0.82, -hd * 0.55],
    [-hw * 0.56 + peakShift, height * 0.76, -hd * 0.5],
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

function buildRiftParallaxChasm(parts: RiftVortexPart[]): void {
  const rings = 7;
  const sectors = 32;
  const positions: number[] = [0, 0.014, 0];
  const indices: number[] = [];

  for (let ring = 1; ring <= rings; ring++) {
    const t = ring / rings;
    for (let s = 0; s < sectors; s++) {
      const angle = (s / sectors) * TAU;
      const maxR = riftCleftInnerRadius(angle) * 0.96;
      const radius = maxR * t;
      const y = 0.014 + Math.pow(t, 1.5) * 0.036 + Math.sin(angle * 3 + t * 4.5) * 0.004 * (1 - t);
      positions.push(Math.cos(angle) * radius, y, Math.sin(angle) * radius);
    }
  }

  for (let s = 0; s < sectors; s++) {
    const next = (s + 1) % sectors;
    indices.push(0, 1 + next, 1 + s);
  }
  for (let ring = 1; ring < rings; ring++) {
    const rowA = 1 + (ring - 1) * sectors;
    const rowB = 1 + ring * sectors;
    for (let s = 0; s < sectors; s++) {
      const next = (s + 1) % sectors;
      indices.push(rowA + s, rowA + next, rowB + next);
      indices.push(rowA + s, rowB + next, rowB + s);
    }
  }

  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  parts.push({ kind: "uniform", geometry, partType: 0, radialT: 0, phase: 0, liftAmp: 0 });
}

function buildRiftFissureVeins(parts: RiftVortexPart[]): void {
  RIFT_VEIN_BRANCHES.forEach((branch, index) => {
    const startR = riftCleftInnerRadius(branch.angle) * 0.9;
    const hexCap = hexRadiusAtAngle(branch.angle) * 0.89;
    const endR = Math.min(hexCap, startR + branch.length);
    const span = Math.max(0.12, endR - startR);
    const segments = 5;
    const dirX = Math.cos(branch.angle);
    const dirZ = Math.sin(branch.angle);
    const perpX = -dirZ;
    const perpZ = dirX;

    const positions: number[] = [];
    const meta: number[] = [];
    const indices: number[] = [];

    for (let step = 0; step <= segments; step++) {
      const t = step / segments;
      const along = startR + span * t;
      const wiggle = Math.sin(t * Math.PI * 1.45) * branch.bend;
      const cx = dirX * along + perpX * wiggle;
      const cz = dirZ * along + perpZ * wiggle;
      const halfW = branch.width * (1 - t * 0.86) * 0.55;
      const y = 0.024 - t * 0.013;

      const [lx, lz] = clampToUnitHex(cx - perpX * halfW, cz - perpZ * halfW);
      const [rx, rz] = clampToUnitHex(cx + perpX * halfW, cz + perpZ * halfW);
      positions.push(lx, y, lz);
      positions.push(rx, y, rz);
      meta.push(1, t, index * 1.27, 0);
      meta.push(1, t, index * 1.27, 0);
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

function buildRiftLevitatingShards(parts: RiftVortexPart[]): void {
  const shards = [
    { x: 0.02, y: 0.31, z: -0.02, rx: 0.036, ry: 0.095, rz: 0.036, amp: 0.034 },
    { x: -0.14, y: 0.24, z: 0.07, rx: 0.024, ry: 0.068, rz: 0.024, amp: 0.028 },
    { x: 0.16, y: 0.26, z: 0.09, rx: 0.022, ry: 0.062, rz: 0.022, amp: 0.026 },
    { x: 0.06, y: 0.39, z: -0.1, rx: 0.02, ry: 0.056, rz: 0.02, amp: 0.032 },
    { x: -0.09, y: 0.36, z: -0.12, rx: 0.018, ry: 0.052, rz: 0.018, amp: 0.03 },
    { x: 0.19, y: 0.19, z: -0.05, rx: 0.017, ry: 0.044, rz: 0.017, amp: 0.022 },
    { x: -0.21, y: 0.2, z: -0.04, rx: 0.018, ry: 0.048, rz: 0.018, amp: 0.024 },
    { x: -0.02, y: 0.18, z: 0.13, rx: 0.015, ry: 0.04, rz: 0.015, amp: 0.02 },
    { x: 0.04, y: 0.42, z: 0.04, rx: 0.014, ry: 0.038, rz: 0.014, amp: 0.036 },
  ];

  shards.forEach((drop, index) => {
    const shard = new OctahedronGeometry(1, 0);
    shard.scale(drop.rx, drop.ry, drop.rz);
    shard.rotateY(index * 0.9);
    shard.translate(drop.x, drop.y, drop.z);
    parts.push({
      kind: "uniform",
      geometry: shard,
      partType: 2,
      radialT: 0.2,
      phase: index * 1.13,
      liftAmp: drop.amp,
    });
  });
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
