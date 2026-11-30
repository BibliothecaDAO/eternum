import type { MapSiteKind } from "@/config/map-sites";
import {
  AdditiveBlending,
  BoxGeometry,
  BufferGeometry,
  CircleGeometry,
  CylinderGeometry,
  DoubleSide,
  ExtrudeGeometry,
  Float32BufferAttribute,
  Group,
  IcosahedronGeometry,
  LatheGeometry,
  Mesh,
  Path,
  Shape,
  SphereGeometry,
  TorusGeometry,
  Vector2,
  Vector3,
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
import { createStoneMaterial, createTrimMaterial, finishedMesh } from "./procgen-finish";
import { createProcgenMasonryMaterial } from "./procgen-masonry-material";
import { seededRandom } from "../utils/seeded-random";
import { asProceduralGltf, combineParts, cutStoneBlock, type KitPart, piece } from "./realm-kit-primitives";

export const WELL_SITE_MODEL_PATH = "procedural:well-shrine:well";
export const SHRINE_SITE_MODEL_PATH = "procedural:well-shrine:shrine";

export const WELL_SHRINE_PATHS = {
  Well: WELL_SITE_MODEL_PATH,
  Shrine: SHRINE_SITE_MODEL_PATH,
} as const satisfies Record<MapSiteKind, string>;

export const WELL_WATER_LEVEL = 0.345;
export const WELL_WATER_RADIUS = 0.245;

const WELL_WATER_KEY = "eternum-procgen-well-water-v2";
const SHRINE_AURA_KEY = "eternum-procgen-shrine-aura-v2";
const SHRINE_BEAM_KEY = "eternum-procgen-shrine-beam-v1";

const WELL_STONES = ["#8a8b80", "#9c9d90", "#7a7d73", "#a9a99a"];
const WELL_MOSS = "#5d7444";
const WELL_MORTAR = "#3d3f3a";
const WELL_SHAFT = "#141b1e";
const WELL_TIMBER = "#6e4a2c";
const WELL_TIMBER_DARK = "#4d321c";
const WELL_ROPE = "#c4a873";
const WELL_IRON = "#3b3f44";
const WELL_FLAGSTONE = "#8f8c7e";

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
  const stone: KitPart[] = [];
  const trim: KitPart[] = [];
  addWellBasin(stone);
  addWellWindlass(stone, trim);
  addWellBuckets(stone, trim);
  addFlagstones(stone, WELL_FLAGSTONE, 0.5);

  const root = new Group();
  root.name = "well-procgen-kit";
  const water = new CircleGeometry(WELL_WATER_RADIUS, 40).rotateX(-Math.PI / 2).translate(0, WELL_WATER_LEVEL, 0);
  root.add(
    finishedMesh(combineParts(stone), createStoneMaterial(), "well:stone"),
    finishedMesh(combineParts(trim), createTrimMaterial(), "well:trim"),
    finishedMesh(water, new WellWaterNodeMaterial(), "well:water"),
  );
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

function addWellBasin(stone: KitPart[]): void {
  stone.push(
    piece(
      lathe(
        [
          [0.3, 0],
          [0.3, WELL_WATER_LEVEL],
          [0.255, WELL_WATER_LEVEL],
          [0.255, 0.04],
        ],
        32,
      ),
      WELL_MORTAR,
    ),
  );
  stone.push(
    piece(
      lathe(
        [
          [0.25, 0.05],
          [0.25, WELL_WATER_LEVEL],
        ],
        28,
      ),
      WELL_SHAFT,
    ),
  );
  const random = seededRandom(7);
  const courses = [0.05, 0.145, 0.24];
  courses.forEach((y, course) => {
    let angle = course * 0.29;
    while (angle < Math.PI * 2 - 0.2) {
      const width = 0.15 + random() * 0.07;
      const step = width / 0.33;
      const middle = angle + step / 2;
      const tone = random() < 0.2 ? WELL_MOSS : WELL_STONES[Math.floor(random() * WELL_STONES.length)]!;
      const height = 0.088 + random() * 0.012;
      const block = cutStoneBlock(width * 0.94, height, 0.1 + random() * 0.025);
      block.rotateZ((random() - 0.5) * 0.06);
      stone.push(
        piece(
          block,
          tone,
          Math.cos(middle) * 0.318,
          y + height / 2 - 0.045,
          Math.sin(middle) * 0.318,
          Math.PI / 2 - middle,
        ),
      );
      angle += step;
    }
  });
  for (let cap = 0; cap < 9; cap++) {
    const middle = (cap / 9) * Math.PI * 2 + 0.17;
    const block = cutStoneBlock(0.235, 0.06 + random() * 0.014, 0.15);
    block.rotateX((random() - 0.5) * 0.08);
    const tone = cap % 4 === 1 ? WELL_MOSS : WELL_STONES[cap % WELL_STONES.length]!;
    stone.push(piece(block, tone, Math.cos(middle) * 0.31, 0.36, Math.sin(middle) * 0.31, Math.PI / 2 - middle));
  }
  for (let tuft = 0; tuft < 7; tuft++) {
    const angle = tuft * 0.97 + 0.4;
    const radius = 0.05 + random() * 0.03;
    const moss = new SphereGeometry(radius, 7, 4).scale(1, 0.32, 1);
    stone.push(piece(moss, WELL_MOSS, Math.cos(angle) * 0.35, radius * 0.32, Math.sin(angle) * 0.35));
  }
}

function addWellWindlass(stone: KitPart[], trim: KitPart[]): void {
  for (const side of [-1, 1]) {
    const x = side * 0.39;
    stone.push(piece(cutStoneBlock(0.11, 0.06, 0.11), WELL_STONES[2]!, x, 0.03, 0));
    stone.push(piece(cutStoneBlock(0.07, 0.66, 0.07), WELL_TIMBER, x, 0.39, 0));
    stone.push(piece(cutStoneBlock(0.05, 0.08, 0.09), WELL_TIMBER_DARK, x + side * 0.0, 0.74, 0));
    const brace = cutStoneBlock(0.04, 0.24, 0.045);
    brace.rotateZ(-side * 0.62);
    stone.push(piece(brace, WELL_TIMBER_DARK, x - side * 0.075, 0.16, 0));
    for (const y of [0.22, 0.55])
      trim.push(piece(new CylinderGeometry(0.045, 0.045, 0.026, 4).rotateY(Math.PI / 4), WELL_IRON, x, y, 0));
  }
  const axle = new CylinderGeometry(0.024, 0.024, 0.84, 10).rotateZ(Math.PI / 2);
  stone.push(piece(axle, WELL_TIMBER, 0, 0.68, 0));
  const drum = new CylinderGeometry(0.052, 0.052, 0.2, 14).rotateZ(Math.PI / 2);
  stone.push(piece(drum, WELL_TIMBER_DARK, 0, 0.68, 0));
  for (let coil = 0; coil < 6; coil++) {
    const ring = new TorusGeometry(0.056, 0.011, 4, 10).rotateY(Math.PI / 2);
    stone.push(piece(ring, WELL_ROPE, -0.075 + coil * 0.03, 0.68, 0));
  }
  stone.push(piece(new CylinderGeometry(0.009, 0.009, 0.32, 6), WELL_ROPE, 0, 0.47, 0.055));
  trim.push(piece(new CylinderGeometry(0.03, 0.03, 0.03, 10).rotateZ(Math.PI / 2), WELL_IRON, 0.445, 0.68, 0));
  trim.push(piece(cutStoneBlock(0.02, 0.15, 0.03), WELL_IRON, 0.465, 0.62, 0));
  stone.push(piece(new CylinderGeometry(0.014, 0.014, 0.09, 8).rotateZ(Math.PI / 2), WELL_TIMBER, 0.505, 0.555, 0));
}

function addWellBuckets(stone: KitPart[], trim: KitPart[]): void {
  addBucket(stone, trim, new Vector3(0.22, 0.39, -0.22), 0.8);
  addBucket(stone, trim, new Vector3(0.47, 0, 0.34), 1);
}

function addBucket(stone: KitPart[], trim: KitPart[], at: Vector3, size: number): void {
  const height = 0.1 * size;
  stone.push(
    piece(new CylinderGeometry(0.062 * size, 0.05 * size, height, 14), WELL_TIMBER, at.x, at.y + height / 2, at.z),
  );
  for (const lift of [0.2, 0.8]) {
    const hoop = new TorusGeometry(0.06 * size - 0.008 * lift, 0.006, 4, 16).rotateX(Math.PI / 2);
    trim.push(piece(hoop, WELL_IRON, at.x, at.y + height * lift, at.z));
  }
  const bail = new TorusGeometry(0.058 * size, 0.005, 4, 12, Math.PI);
  trim.push(piece(bail, WELL_IRON, at.x, at.y + height, at.z, 0.5));
}

function addFlagstones(stone: KitPart[], tone: string, reach: number): void {
  const random = seededRandom(23);
  for (let slab = 0; slab < 9; slab++) {
    const angle = Math.PI / 2 + (slab - 4) * 0.36 + (random() - 0.5) * 0.12;
    const radius = reach + (slab % 2) * 0.1 + random() * 0.04;
    const size = 0.06 + random() * 0.035;
    const flag = new CylinderGeometry(size, size * 1.08, 0.022, 5 + (slab % 3)).scale(1, 1, 0.75 + random() * 0.3);
    stone.push(
      piece(
        flag,
        slab % 4 === 0 ? WELL_MOSS : tone,
        Math.cos(angle) * radius,
        0.011,
        Math.sin(angle) * radius,
        random() * 3,
      ),
    );
  }
}

function lathe(profile: readonly (readonly [number, number])[], segments: number): BufferGeometry {
  return new LatheGeometry(
    profile.map(([radius, y]) => new Vector2(radius, y)),
    segments,
  );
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
