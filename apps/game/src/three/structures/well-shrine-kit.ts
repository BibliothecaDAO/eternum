import type { MapSiteKind } from "@/config/map-sites";
import {
  AdditiveBlending,
  BoxGeometry,
  BufferGeometry,
  CircleGeometry,
  ConeGeometry,
  CylinderGeometry,
  DoubleSide,
  ExtrudeGeometry,
  Float32BufferAttribute,
  Group,
  IcosahedronGeometry,
  Mesh,
  Path,
  Shape,
  SphereGeometry,
  TorusGeometry,
} from "three";
import type { GLTF } from "three/addons/loaders/GLTFLoader.js";
import MeshStandardNodeMaterial from "three/src/materials/nodes/MeshStandardNodeMaterial.js";
import type NodeBuilder from "three/src/nodes/core/NodeBuilder.js";
import {
  attribute,
  bumpMap,
  cos,
  float,
  max,
  mix,
  mx_noise_float,
  normalView,
  positionGeometry,
  positionLocal,
  positionViewDirection,
  positionWorld,
  pow,
  select,
  sin,
  smoothstep,
  vec2,
  vec3,
} from "three/tsl";
import { mapAnimationTime } from "../effects/endgame/state";
import { FrostedStandardNodeMaterial } from "../effects/game-map-material-library";
import { createProcgenGlowMaterial, type ProcgenGlowOptions } from "./procgen-glow-material";
import { createProcgenMasonryMaterial } from "./procgen-masonry-material";
import { asProceduralGltf, combineParts, cutStoneBlock, type KitPart, piece } from "./realm-kit-primitives";

export const WELL_SITE_MODEL_PATH = "procedural:well-shrine:well";
export const SHRINE_SITE_MODEL_PATH = "procedural:well-shrine:shrine";

export const WELL_SHRINE_PATHS = {
  Well: WELL_SITE_MODEL_PATH,
  Shrine: SHRINE_SITE_MODEL_PATH,
} as const satisfies Record<MapSiteKind, string>;

const WELL_WATER_KEY = "eternum-procgen-well-water-v2";
const SHRINE_AURA_KEY = "eternum-procgen-shrine-aura-v2";
const SHRINE_BEAM_KEY = "eternum-procgen-shrine-beam-v1";

const WELL_STONE = "#85887e";
const WELL_STONE_LIGHT = "#a4a698";
const WELL_STONE_DARK = "#5c6058";
const WELL_SHAFT = "#1f2b30";
const WELL_MOSS = "#587041";
const WELL_MOSS_DARK = "#455a33";
const WELL_TIMBER = "#784e2c";
const WELL_TIMBER_LIGHT = "#96663d";
const WELL_TIMBER_DARK = "#52331b";
const WELL_IRON = "#35393e";
const WELL_SHINGLE = "#3f4c58";
const WELL_SHINGLE_ALT = "#4b5a68";
const WELL_SHINGLE_EDGE = "#61717f";
const WELL_ROPE = "#c2a874";
const WELL_BRONZE = "#b98a3e";
const WELL_LANTERN_GLOW_COLOR = "#ffd878";

const SHRINE_MARBLE = "#e4dcc9";
const SHRINE_MARBLE_LIGHT = "#f2ece0";
const SHRINE_MARBLE_SHADE = "#bfb59f";
const SHRINE_MOSS = "#6a7b4d";
const SHRINE_GOLD = "#d8a83e";
const SHRINE_GOLD_BRIGHT = "#f0c85e";
const SHRINE_BRONZE = "#b28130";

const DEEP_WATER_COLOR = vec3(0.04, 0.44, 0.48);
const SHALLOW_WATER_COLOR = vec3(0.16, 0.84, 0.78);
const WATER_CREST_COLOR = vec3(0.76, 0.99, 0.96);
const WATER_CAUSTIC_COLOR = vec3(0.18, 0.78, 0.74);

const AURA_BASE_COLOR = vec3(1.0, 0.88, 0.48);
const AURA_CORE_COLOR = vec3(1.0, 0.98, 0.82);
const AURA_EMISSIVE_COLOR = vec3(1.45, 0.96, 0.28);

const BEAM_COLOR = vec3(1.0, 0.9, 0.56);
const BEAM_EMISSIVE = vec3(1.15, 0.88, 0.36);

const WELL_LANTERN_GLOW: ProcgenGlowOptions = {
  color: WELL_LANTERN_GLOW_COLOR,
  emissive: "#ff9f38",
  emissiveIntensity: 1.8,
  pulseSpeed: 1.5,
  pulseDepth: 0.22,
  fissureWeight: 0.16,
  fissureHotColor: "#fff0b8",
  foldLightWeight: 0.15,
  roughness: 0.22,
  metalness: 0.08,
};

class WellWaterNodeMaterial extends FrostedStandardNodeMaterial {
  constructor() {
    super();
    this.name = "Procgen well water";
    this.roughness = 0.1;
    this.metalness = 0.06;
    this.flatShading = false;
    const radial = vec2(positionGeometry.x, positionGeometry.z).length();
    const swirl = mx_noise_float(positionWorld.mul(8.5).add(vec3(0, mapAnimationTime.mul(0.45), 0)));
    const waveA = sin(radial.mul(44).sub(mapAnimationTime.mul(3.4)));
    const waveB = sin(radial.mul(72).add(mapAnimationTime.mul(2.2)).add(swirl.mul(2.8)));
    const ripple = waveA.mul(0.56).add(waveB.mul(0.44));
    const crest = smoothstep(0.32, 0.92, ripple);
    const caustic = smoothstep(0.42, 0.95, sin(swirl.mul(6.2).add(waveA.mul(1.4))));
    this.normalNode = bumpMap(ripple.add(caustic.mul(0.25)), float(0.032));
    this.colorNode = mix(DEEP_WATER_COLOR, SHALLOW_WATER_COLOR, smoothstep(0.03, 0.24, radial))
      .add(WATER_CREST_COLOR.mul(crest.mul(0.32)))
      .add(WATER_CREST_COLOR.mul(caustic.mul(0.18)));
    this.emissiveNode = WATER_CAUSTIC_COLOR.mul(crest.mul(0.46).add(caustic.mul(0.32)).add(0.26));
  }

  override customProgramCacheKey(): string {
    return WELL_WATER_KEY;
  }
}

class ShrineAuraNodeMaterial extends MeshStandardNodeMaterial {
  constructor() {
    super();
    this.name = "Procgen shrine aura";
    this.roughness = 0.16;
    this.metalness = 0.14;
    this.flatShading = false;

    const pulse = sin(mapAnimationTime.mul(2.4)).mul(0.18).add(1.0);
    const shimmer = sin(positionWorld.y.mul(16.0).sub(mapAnimationTime.mul(3.6)))
      .mul(0.12)
      .add(1.0);
    const ndv = normalView.dot(positionViewDirection).abs().clamp(0, 1);
    const fresnel = pow(max(float(0.0001), ndv.oneMinus()), float(2.0));
    this.colorNode = mix(AURA_BASE_COLOR, AURA_CORE_COLOR, fresnel.mul(0.65));
    this.emissiveNode = AURA_EMISSIVE_COLOR.mul(pulse).mul(shimmer).mul(fresnel.mul(0.7).add(0.95));
  }

  override setupPosition(builder: NodeBuilder): ReturnType<MeshStandardNodeMaterial["setupPosition"]> {
    const spin = attribute("aSpin", "float");
    const isOrb = spin.abs().lessThan(0.05);
    const angle = mapAnimationTime.mul(spin);
    const c = cos(angle);
    const s = sin(angle);
    const rotated = vec3(
      positionGeometry.x.mul(c).sub(positionGeometry.z.mul(s)),
      positionGeometry.y,
      positionGeometry.x.mul(s).add(positionGeometry.z.mul(c)),
    );
    const bob = vec3(
      positionGeometry.x,
      positionGeometry.y.add(sin(mapAnimationTime.mul(2.2)).mul(0.022)),
      positionGeometry.z,
    );
    positionLocal.assign(select(isOrb, bob, rotated));
    return super.setupPosition(builder);
  }

  override customProgramCacheKey(): string {
    return SHRINE_AURA_KEY;
  }
}

class ShrineBeamNodeMaterial extends MeshStandardNodeMaterial {
  constructor() {
    super();
    this.name = "Procgen shrine celestial beam";
    this.roughness = 0.4;
    this.metalness = 0.0;
    this.flatShading = false;
    this.transparent = true;
    this.depthWrite = false;
    this.side = DoubleSide;
    this.blending = AdditiveBlending;

    const ndv = normalView.dot(positionViewDirection).abs().clamp(0, 1);
    const edgeSoft = pow(max(float(0.0001), ndv), float(1.85));
    const bottomFade = smoothstep(0.24, 0.44, positionGeometry.y);
    const topFade = smoothstep(1.22, 0.62, positionGeometry.y);
    const rise = sin(positionGeometry.y.mul(14.0).sub(mapAnimationTime.mul(2.6)))
      .mul(0.16)
      .add(0.84);
    const alpha = edgeSoft.mul(bottomFade).mul(topFade).mul(rise).mul(0.42);

    this.colorNode = BEAM_COLOR;
    this.emissiveNode = BEAM_EMISSIVE.mul(rise);
    this.opacityNode = alpha;
  }

  override customProgramCacheKey(): string {
    return SHRINE_BEAM_KEY;
  }
}

export function createWellKit(): GLTF {
  const masonryParts: KitPart[] = [];
  const lanternParts: KitPart[] = [];
  addWellStoneBody(masonryParts);
  addWellTimberCanopy(masonryParts, lanternParts);
  addWellWindlassAndBucket(masonryParts);

  const root = new Group();
  root.name = "well-procgen-kit";

  const masonryMesh = new Mesh(combineParts(masonryParts), createProcgenMasonryMaterial());
  masonryMesh.name = "well:masonry";

  const waterGeometry = new CircleGeometry(0.264, 28);
  waterGeometry.rotateX(-Math.PI / 2);
  waterGeometry.translate(0, 0.276, 0);
  const waterMesh = new Mesh(waterGeometry, new WellWaterNodeMaterial());
  waterMesh.name = "well:water";

  const lanternMesh = new Mesh(combineParts(lanternParts), createProcgenGlowMaterial(WELL_LANTERN_GLOW));
  lanternMesh.name = "well:lantern";

  root.add(masonryMesh, waterMesh, lanternMesh);
  return asProceduralGltf(root);
}

export function createShrineKit(): GLTF {
  const masonryParts: KitPart[] = [];
  addShrineBaseStones(masonryParts);
  addShrineColumnsAndArchitrave(masonryParts);
  addShrineAltar(masonryParts);

  const root = new Group();
  root.name = "shrine-procgen-kit";

  const masonryMesh = new Mesh(combineParts(masonryParts), createProcgenMasonryMaterial());
  masonryMesh.name = "shrine:masonry";

  const auraMesh = new Mesh(buildShrineAuraGeometry(), new ShrineAuraNodeMaterial());
  auraMesh.name = "shrine:aura";

  const beamGeometry = new CylinderGeometry(0.115, 0.15, 0.98, 20, 1, true);
  beamGeometry.translate(0, 0.73, 0);
  const beamMesh = new Mesh(beamGeometry, new ShrineBeamNodeMaterial());
  beamMesh.name = "shrine:beam";

  root.add(masonryMesh, auraMesh, beamMesh);
  return asProceduralGltf(root);
}

export function isWellShrineKitPath(path: string): boolean {
  return path === WELL_SITE_MODEL_PATH || path === SHRINE_SITE_MODEL_PATH;
}

export function resolveProceduralWellShrineKit(path: string): GLTF | null {
  if (path === WELL_SITE_MODEL_PATH) return createWellKit();
  if (path === SHRINE_SITE_MODEL_PATH) return createShrineKit();
  return null;
}

function addWellStoneBody(parts: KitPart[]): void {
  parts.push(piece(hollowRing(0.355, 0.258, 0.31, 18), WELL_STONE_DARK, 0, 0, 0));
  parts.push(piece(hollowRing(0.266, 0.254, 0.26, 16), WELL_SHAFT, 0, 0.04, 0));

  const courses = [
    { y: 0.045, height: 0.09, count: 10, radius: 0.34, phase: 0 },
    { y: 0.14, height: 0.092, count: 10, radius: 0.338, phase: Math.PI / 10 },
    { y: 0.235, height: 0.09, count: 10, radius: 0.342, phase: 0.08 },
  ];
  for (let c = 0; c < courses.length; c++) {
    const course = courses[c]!;
    for (let i = 0; i < course.count; i++) {
      const angle = course.phase + (i / course.count) * Math.PI * 2;
      const tone = (i + c * 3) % 4 === 0 ? WELL_MOSS : (i + c) % 2 === 0 ? WELL_STONE : WELL_STONE_LIGHT;
      const sx = Math.cos(angle) * course.radius;
      const sz = Math.sin(angle) * course.radius;
      parts.push(piece(cutStoneBlock(0.18, course.height, 0.11), tone, sx, course.y, sz, -angle + Math.PI / 2));
    }
  }

  for (let i = 0; i < 10; i++) {
    const angle = (i / 10) * Math.PI * 2 + Math.PI / 10;
    const tone = i % 3 === 0 ? WELL_MOSS : i % 2 === 0 ? WELL_STONE_LIGHT : WELL_STONE;
    const cx = Math.cos(angle) * 0.348;
    const cz = Math.sin(angle) * 0.348;
    parts.push(piece(cutStoneBlock(0.205, 0.068, 0.155), tone, cx, 0.326, cz, -angle + Math.PI / 2));
  }

  for (let i = 0; i < 8; i++) {
    const angle = (i / 8) * Math.PI * 2 + 0.22;
    const radius = 0.455 + (i % 3) * 0.03;
    const w = 0.085 + (i % 2) * 0.03;
    const d = 0.075 + ((i + 1) % 3) * 0.022;
    const h = 0.022 + (i % 2) * 0.01;
    parts.push(
      piece(
        cutStoneBlock(w, h, d),
        i % 3 === 0 ? WELL_MOSS_DARK : WELL_STONE_DARK,
        Math.cos(angle) * radius,
        h / 2,
        Math.sin(angle) * radius,
        angle * 1.4,
      ),
    );
  }
}

function addWellTimberCanopy(parts: KitPart[], lanternParts: KitPart[]): void {
  for (const side of [-1, 1]) {
    const px = side * 0.365;
    parts.push(piece(new BoxGeometry(0.082, 0.74, 0.082), WELL_TIMBER, px, 0.37, 0));
    parts.push(piece(new BoxGeometry(0.096, 0.044, 0.096), WELL_IRON, px, 0.39, 0));
    parts.push(piece(new BoxGeometry(0.096, 0.044, 0.096), WELL_IRON, px, 0.68, 0));

    const brace = new BoxGeometry(0.048, 0.21, 0.052);
    brace.rotateZ(side * 0.76);
    parts.push(piece(brace, WELL_TIMBER_DARK, side * 0.28, 0.65, 0));
  }

  parts.push(piece(new BoxGeometry(0.84, 0.06, 0.082), WELL_TIMBER_DARK, 0, 0.74, 0));

  const slopeAngle = 0.58;
  const rows = 4;
  for (const slope of [-1, 1]) {
    const under = new BoxGeometry(0.92, 0.03, 0.44);
    under.rotateX(slope * slopeAngle);
    parts.push(piece(under, WELL_TIMBER_DARK, 0, 0.835, slope * 0.185));

    for (let row = 0; row < rows; row++) {
      const t = (row + 0.5) / rows;
      const dist = 0.055 + t * 0.34;
      const ry = 0.945 - dist * Math.sin(slopeAngle) + 0.015;
      const rz = slope * dist * Math.cos(slopeAngle);
      const cols = 6;
      for (let col = 0; col < cols; col++) {
        const cx = -0.375 + (col / (cols - 1)) * 0.75 + (row % 2 === 0 ? 0 : 0.025);
        const shingle = new BoxGeometry(0.125, 0.024, 0.11);
        shingle.rotateX(slope * slopeAngle);
        const tone =
          (row + col) % 3 === 0 ? WELL_SHINGLE_EDGE : (row + col) % 2 === 0 ? WELL_SHINGLE : WELL_SHINGLE_ALT;
        parts.push(piece(shingle, tone, cx, ry, rz));
      }
    }

    for (const side of [-1, 1]) {
      const barge = new BoxGeometry(0.046, 0.056, 0.48);
      barge.rotateX(slope * slopeAngle);
      parts.push(piece(barge, WELL_TIMBER_LIGHT, side * 0.46, 0.855, slope * 0.19));
    }
  }

  parts.push(piece(new BoxGeometry(0.98, 0.066, 0.082), WELL_TIMBER_LIGHT, 0, 0.96, 0));
  parts.push(piece(new BoxGeometry(0.96, 0.024, 0.095), WELL_TIMBER_DARK, 0, 0.925, 0));

  parts.push(piece(new BoxGeometry(0.11, 0.022, 0.022), WELL_IRON, -0.44, 0.64, 0.06));
  parts.push(piece(new CylinderGeometry(0.012, 0.012, 0.055, 6), WELL_IRON, -0.485, 0.61, 0.06));
  parts.push(piece(new ConeGeometry(0.046, 0.036, 6), WELL_IRON, -0.485, 0.57, 0.06));
  parts.push(piece(new CylinderGeometry(0.042, 0.042, 0.016, 6), WELL_IRON, -0.485, 0.485, 0.06));
  lanternParts.push(piece(new CylinderGeometry(0.034, 0.032, 0.072, 6), WELL_LANTERN_GLOW_COLOR, -0.485, 0.525, 0.06));
}

function addWellWindlassAndBucket(parts: KitPart[]): void {
  const axle = new CylinderGeometry(0.026, 0.026, 0.82, 12);
  axle.rotateZ(Math.PI / 2);
  parts.push(piece(axle, WELL_TIMBER, 0, 0.56, 0));

  const ropeCoil = new CylinderGeometry(0.05, 0.05, 0.2, 14);
  ropeCoil.rotateZ(Math.PI / 2);
  parts.push(piece(ropeCoil, WELL_ROPE, 0, 0.56, 0));

  parts.push(piece(new BoxGeometry(0.024, 0.125, 0.024), WELL_IRON, 0.435, 0.515, 0));
  const handle = new CylinderGeometry(0.016, 0.016, 0.1, 10);
  handle.rotateZ(Math.PI / 2);
  parts.push(piece(handle, WELL_TIMBER_LIGHT, 0.48, 0.46, 0));

  parts.push(piece(new CylinderGeometry(0.012, 0.012, 0.285, 8), WELL_ROPE, 0, 0.42, 0));

  const bx = 0.27;
  const bz = 0.42;
  parts.push(piece(new CylinderGeometry(0.068, 0.052, 0.105, 12), WELL_TIMBER, bx, 0.0525, bz));
  parts.push(piece(new CylinderGeometry(0.071, 0.068, 0.014, 12), WELL_IRON, bx, 0.084, bz));
  parts.push(piece(new CylinderGeometry(0.058, 0.055, 0.014, 12), WELL_IRON, bx, 0.026, bz));
  const bail = new TorusGeometry(0.058, 0.008, 6, 14, Math.PI);
  parts.push(piece(bail, WELL_BRONZE, bx, 0.102, bz, 0.4));
}

function addShrineBaseStones(parts: KitPart[]): void {
  for (let i = 0; i < 12; i++) {
    const angle = (i / 12) * Math.PI * 2 + (i % 2) * 0.14;
    const radius = 0.37 + (i % 3) * 0.065;
    const w = 0.095 + (i % 3) * 0.028;
    const d = 0.08 + ((i + 1) % 2) * 0.032;
    const h = 0.02 + (i % 2) * 0.012;
    const tone = i % 4 === 0 ? SHRINE_MOSS : i % 2 === 0 ? SHRINE_MARBLE_SHADE : SHRINE_MARBLE;
    parts.push(piece(cutStoneBlock(w, h, d), tone, Math.cos(angle) * radius, h / 2, Math.sin(angle) * radius, angle));
  }
}

function addShrineColumnsAndArchitrave(parts: KitPart[]): void {
  const columnRadius = 0.37;
  for (let index = 0; index < 6; index++) {
    const angle = (index * Math.PI) / 3 + Math.PI / 6;
    const cx = Math.cos(angle) * columnRadius;
    const cz = Math.sin(angle) * columnRadius;

    parts.push(piece(cutStoneBlock(0.11, 0.044, 0.11), SHRINE_MARBLE_SHADE, cx, 0.022, cz, angle));
    parts.push(piece(new CylinderGeometry(0.048, 0.056, 0.032, 10), SHRINE_MARBLE, cx, 0.056, cz));
    parts.push(piece(new CylinderGeometry(0.034, 0.042, 0.52, 12), SHRINE_MARBLE_LIGHT, cx, 0.33, cz));
    parts.push(piece(new CylinderGeometry(0.045, 0.038, 0.026, 12), SHRINE_GOLD, cx, 0.59, cz));
    parts.push(piece(new CylinderGeometry(0.058, 0.042, 0.05, 10), SHRINE_MARBLE, cx, 0.625, cz));
    parts.push(piece(cutStoneBlock(0.115, 0.032, 0.115), SHRINE_MARBLE_LIGHT, cx, 0.662, cz, angle));
  }

  parts.push(piece(hollowRing(0.43, 0.31, 0.092, 24), SHRINE_MARBLE, 0, 0.675, 0));
  parts.push(piece(hollowRing(0.442, 0.302, 0.024, 24), SHRINE_MARBLE_LIGHT, 0, 0.76, 0));
  parts.push(piece(hollowRing(0.438, 0.304, 0.02, 24), SHRINE_GOLD, 0, 0.672, 0));
  parts.push(piece(hollowRing(0.445, 0.302, 0.018, 24), SHRINE_GOLD_BRIGHT, 0, 0.78, 0));

  for (let i = 0; i < 12; i++) {
    const angle = (i / 12) * Math.PI * 2;
    const rx = Math.cos(angle) * 0.434;
    const rz = Math.sin(angle) * 0.434;
    parts.push(piece(new BoxGeometry(0.085, 0.036, 0.016), SHRINE_GOLD, rx, 0.722, rz, -angle + Math.PI / 2));
  }
}

function addShrineAltar(parts: KitPart[]): void {
  parts.push(piece(new CylinderGeometry(0.155, 0.19, 0.055, 8), SHRINE_MARBLE_SHADE, 0, 0.0275, 0));
  parts.push(piece(new CylinderGeometry(0.11, 0.135, 0.18, 8), SHRINE_MARBLE_LIGHT, 0, 0.145, 0));
  parts.push(piece(new CylinderGeometry(0.155, 0.125, 0.048, 8), SHRINE_MARBLE, 0, 0.255, 0));
  parts.push(piece(new CylinderGeometry(0.145, 0.135, 0.02, 12), SHRINE_GOLD_BRIGHT, 0, 0.288, 0));
  parts.push(piece(new CylinderGeometry(0.115, 0.09, 0.022, 12), SHRINE_BRONZE, 0, 0.296, 0));

  for (let index = 0; index < 4; index++) {
    const angle = (index * Math.PI) / 2 + Math.PI / 4;
    const rx = Math.cos(angle) * 0.125;
    const rz = Math.sin(angle) * 0.125;
    parts.push(piece(new BoxGeometry(0.024, 0.18, 0.024), SHRINE_GOLD, rx, 0.145, rz, angle));
  }
}

function buildShrineAuraGeometry(): BufferGeometry {
  const entries: { geometry: BufferGeometry; spin: number }[] = [];

  const orb = new IcosahedronGeometry(0.082, 2);
  orb.translate(0, 0.425, 0);
  entries.push({ geometry: orb, spin: 0 });

  const innerRing = new TorusGeometry(0.185, 0.011, 8, 32);
  innerRing.rotateX(Math.PI / 2);
  innerRing.translate(0, 0.165, 0);
  entries.push({ geometry: innerRing, spin: 1.05 });

  const outerRing = new TorusGeometry(0.245, 0.009, 8, 36);
  outerRing.rotateX(Math.PI / 2);
  outerRing.translate(0, 0.235, 0);
  entries.push({ geometry: outerRing, spin: -0.72 });

  for (let i = 0; i < 8; i++) {
    const angle = (i / 8) * Math.PI * 2;
    const tick = new BoxGeometry(0.028, 0.012, 0.014);
    tick.rotateY(-angle);
    tick.translate(Math.cos(angle) * 0.245, 0.235, Math.sin(angle) * 0.245);
    entries.push({ geometry: tick, spin: -0.72 });
  }

  for (let i = 0; i < 6; i++) {
    const angle = (i / 6) * Math.PI * 2;
    const mote = new SphereGeometry(0.014, 6, 6);
    mote.translate(Math.cos(angle) * 0.145, 0.34 + (i % 3) * 0.11, Math.sin(angle) * 0.145);
    entries.push({ geometry: mote, spin: 0.85 });
  }

  const parts: KitPart[] = entries.map(({ geometry, spin }) => {
    const count = geometry.getAttribute("position").count;
    const spins = new Float32Array(count);
    spins.fill(spin);
    geometry.setAttribute("aSpin", new Float32BufferAttribute(spins, 1));
    return { geometry, color: SHRINE_GOLD_BRIGHT };
  });
  return combineParts(parts);
}

function hollowRing(
  outerRadius: number,
  innerRadius: number,
  height: number,
  segments: number,
  phase = 0,
): BufferGeometry {
  const shape = new Shape();
  for (let index = 0; index <= segments; index++) {
    const angle = phase + (index / segments) * Math.PI * 2;
    const x = Math.cos(angle) * outerRadius;
    const y = Math.sin(angle) * outerRadius;
    if (index === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  const hole = new Path();
  for (let index = 0; index <= segments; index++) {
    const angle = phase - (index / segments) * Math.PI * 2;
    const x = Math.cos(angle) * innerRadius;
    const y = Math.sin(angle) * innerRadius;
    if (index === 0) hole.moveTo(x, y);
    else hole.lineTo(x, y);
  }
  shape.holes.push(hole);
  const geometry = new ExtrudeGeometry(shape, { depth: height, bevelEnabled: false, curveSegments: 1 });
  geometry.rotateX(-Math.PI / 2);
  return geometry;
}
