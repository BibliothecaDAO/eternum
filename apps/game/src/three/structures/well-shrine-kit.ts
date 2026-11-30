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
  Group,
  LatheGeometry,
  OctahedronGeometry,
  Shape,
  SphereGeometry,
  TorusGeometry,
  Vector2,
  Vector3,
} from "three";
import type { GLTF } from "three/addons/loaders/GLTFLoader.js";
import MeshStandardNodeMaterial from "three/src/materials/nodes/MeshStandardNodeMaterial.js";
import {
  bumpMap,
  float,
  max,
  mix,
  mx_noise_float,
  normalView,
  positionGeometry,
  positionViewDirection,
  positionWorld,
  pow,
  sin,
  smoothstep,
  vec2,
  vec3,
} from "three/tsl";
import { mapAnimationTime } from "../effects/endgame/state";
import { FrostedStandardNodeMaterial } from "../effects/game-map-material-library";
import { createStoneMaterial, createTrimMaterial, finishedMesh } from "./procgen-finish";
import { createProcgenGlowMaterial, type ProcgenGlowOptions } from "./procgen-glow-material";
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

const ALTAR_GRANITE = ["#7d7a76", "#8e8b85", "#6c6a66", "#9a958c"];
const ALTAR_SLATE = "#3d4b66";
const ALTAR_GOLD = "#d8a83e";
const ALTAR_BRONZE = "#9c6a2c";
const ALTAR_IRON = "#33363b";
const ALTAR_IVORY = "#efe4c8";
const ALTAR_LAUREL = "#58753c";
const ALTAR_FLAGSTONE = "#8b877c";
const ALTAR_GLOW: ProcgenGlowOptions = {
  color: "#ffe9a8",
  emissive: "#ffb43c",
  emissiveIntensity: 1.9,
  pulseSpeed: 0.7,
  pulseDepth: 0.18,
  fissureWeight: 0.12,
  fissureHotColor: "#fff6d8",
  foldLightWeight: 0.2,
  roughness: 0.3,
  metalness: 0.1,
};
export const SHRINE_SIGIL_HEIGHT = 0.6;
export const SHRINE_BOWL_HEIGHT = 0.4;
export const SHRINE_STONE_FRONT = -0.03;

const DEEP_WATER_COLOR = vec3(0.04, 0.44, 0.48);
const SHALLOW_WATER_COLOR = vec3(0.16, 0.84, 0.78);
const WATER_CREST_COLOR = vec3(0.76, 0.99, 0.96);
const WATER_CAUSTIC_COLOR = vec3(0.18, 0.78, 0.74);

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
  const stone: KitPart[] = [];
  const trim: KitPart[] = [];
  const glow: KitPart[] = [];
  addAltarDais(stone, trim);
  addOathStone(stone, glow);
  addOfferingTable(stone, trim, glow);
  addTorches(stone, trim, glow);
  addPostsAndChains(stone, trim);
  addOfferings(stone, trim, glow);
  addFlagstones(stone, ALTAR_FLAGSTONE, 0.6);

  const root = new Group();
  root.name = "shrine-procgen-kit";
  const shimmer = new CylinderGeometry(0.03, 0.07, 0.62, 16, 1, true).translate(0, SHRINE_BOWL_HEIGHT + 0.32, 0.13);
  root.add(
    finishedMesh(combineParts(stone), createStoneMaterial(), "shrine:stone"),
    finishedMesh(combineParts(trim), createTrimMaterial(), "shrine:trim"),
    finishedMesh(combineParts(glow), createProcgenGlowMaterial(ALTAR_GLOW), "shrine:glow"),
    finishedMesh(shimmer, new ShrineBeamNodeMaterial(), "shrine:beam"),
  );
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

function addAltarDais(stone: KitPart[], trim: KitPart[]): void {
  for (const [radius, y, count] of [
    [0.5, 0, 14],
    [0.4, 0.08, 11],
  ] as const) {
    for (let block = 0; block < count; block += 1) {
      const angle = (block / count) * Math.PI * 2;
      const width = ((Math.PI * 2 * radius) / count) * 0.96;
      const slab = cutStoneBlock(width, 0.078, 0.14).rotateY(-angle - Math.PI / 2);
      const at = radius - 0.07;
      stone.push(piece(slab, ALTAR_GRANITE[block % 4], Math.cos(angle) * at, y + 0.039, Math.sin(angle) * at));
    }
    stone.push(piece(new CylinderGeometry(radius - 0.12, radius - 0.12, 0.076, 20), ALTAR_GRANITE[2], 0, y + 0.038, 0));
    trim.push(piece(new TorusGeometry(radius - 0.002, 0.01, 4, 48).rotateX(Math.PI / 2), ALTAR_GOLD, 0, y + 0.078, 0));
  }
  for (let step = 0; step < 2; step += 1) {
    stone.push(
      piece(
        cutStoneBlock(0.3 - step * 0.05, 0.075, 0.1),
        ALTAR_GRANITE[step + 1],
        0,
        0.038 + step * 0.078,
        0.56 - step * 0.09,
      ),
    );
  }
}

function addOathStone(stone: KitPart[], glow: KitPart[]): void {
  const base = 0.16;
  stone.push(piece(cutStoneBlock(0.38, 0.06, 0.2), ALTAR_GRANITE[3], 0, base + 0.03, SHRINE_STONE_FRONT - 0.07));
  const tablet = new Shape();
  tablet.moveTo(-0.14, 0);
  tablet.lineTo(0.14, 0);
  tablet.lineTo(0.13, 0.56);
  tablet.absarc(0, 0.56, 0.13, 0, Math.PI, false);
  tablet.lineTo(-0.14, 0);
  const monolith = new ExtrudeGeometry(tablet, {
    depth: 0.1,
    bevelEnabled: true,
    bevelSize: 0.018,
    bevelThickness: 0.018,
    bevelSegments: 1,
    curveSegments: 10,
  }).translate(0, base + 0.06, SHRINE_STONE_FRONT - 0.118);
  stone.push(piece(monolith, ALTAR_SLATE));
  const face = SHRINE_STONE_FRONT + 0.004;
  const sigil = (geometry: BufferGeometry, x: number, y: number) => glow.push(piece(geometry, ALTAR_GOLD, x, y, face));
  sigil(new ConeGeometry(0.014, 0.3, 4).rotateZ(Math.PI), 0, SHRINE_SIGIL_HEIGHT - 0.02);
  sigil(new BoxGeometry(0.1, 0.016, 0.012), 0, SHRINE_SIGIL_HEIGHT + 0.13);
  sigil(new BoxGeometry(0.018, 0.05, 0.012), 0, SHRINE_SIGIL_HEIGHT + 0.16);
  sigil(new ConeGeometry(0.02, 0.06, 6), 0, SHRINE_SIGIL_HEIGHT + 0.22);
  for (const side of [-1, 1]) {
    sigil(
      new TorusGeometry(0.075, 0.008, 4, 12, Math.PI * 0.75).rotateZ(side > 0 ? -Math.PI * 0.42 : Math.PI * 0.67),
      0,
      SHRINE_SIGIL_HEIGHT - 0.01,
    );
  }
}

function addOfferingTable(stone: KitPart[], trim: KitPart[], glow: KitPart[]): void {
  const top = SHRINE_BOWL_HEIGHT - 0.05;
  stone.push(piece(cutStoneBlock(0.32, top - 0.16, 0.17), ALTAR_GRANITE[1], 0, (top + 0.16) / 2, 0.13));
  stone.push(piece(cutStoneBlock(0.36, 0.03, 0.2), ALTAR_GRANITE[3], 0, top - 0.015, 0.13));
  trim.push(piece(new BoxGeometry(0.24, 0.012, 0.004), ALTAR_GOLD, 0, top - 0.08, 0.217));
  trim.push(
    piece(
      lathe(
        [
          [0, 0],
          [0.05, 0],
          [0.06, 0.012],
          [0.1, 0.035],
          [0.118, 0.06],
          [0.104, 0.062],
          [0.085, 0.045],
        ],
        20,
      ),
      ALTAR_BRONZE,
      0,
      top,
      0.13,
    ),
  );
  glow.push(piece(new CircleGeometry(0.088, 20).rotateX(-Math.PI / 2), ALTAR_GOLD, 0, top + 0.05, 0.13));
}

function addTorches(stone: KitPart[], trim: KitPart[], glow: KitPart[]): void {
  for (const side of [-1, 1]) {
    const x = side * 0.27;
    const z = -0.02;
    stone.push(piece(cutStoneBlock(0.07, 0.04, 0.07), ALTAR_GRANITE[0], x, 0.18, z));
    trim.push(piece(new CylinderGeometry(0.011, 0.015, 0.46, 6), ALTAR_IRON, x, 0.43, z));
    trim.push(
      piece(
        lathe(
          [
            [0.012, 0],
            [0.045, 0.03],
            [0.055, 0.06],
          ],
          8,
        ),
        ALTAR_IRON,
        x,
        0.66,
        z,
      ),
    );
    glow.push(piece(new ConeGeometry(0.04, 0.13, 7).translate(0, 0.065, 0), ALTAR_GOLD, x, 0.69, z));
    glow.push(piece(new ConeGeometry(0.022, 0.08, 6).translate(0, 0.04, 0), ALTAR_IVORY, x + 0.012, 0.75, z));
  }
}

function addPostsAndChains(stone: KitPart[], trim: KitPart[]): void {
  const angles = [Math.PI * 0.22, Math.PI * 0.78, Math.PI * 1.22, Math.PI * 1.78];
  const tops = angles.map((angle) => {
    const at = new Vector3(Math.cos(angle) * 0.44, 0, Math.sin(angle) * 0.44);
    stone.push(piece(cutStoneBlock(0.07, 0.22, 0.07), ALTAR_GRANITE[3], at.x, 0.19, at.z, -angle));
    trim.push(piece(new OctahedronGeometry(0.035, 0).scale(1, 0.8, 1), ALTAR_GOLD, at.x, 0.32, at.z));
    return at.setY(0.27);
  });
  for (const [from, to] of [
    [1, 2],
    [2, 3],
    [3, 0],
  ] as const) {
    addChain(trim, tops[from]!, tops[to]!);
  }
}

function addChain(trim: KitPart[], from: Vector3, to: Vector3): void {
  const links = 9;
  const along = Math.atan2(to.z - from.z, to.x - from.x);
  for (let link = 1; link < links; link += 1) {
    const t = link / links;
    const at = from.clone().lerp(to, t);
    at.y -= Math.sin(t * Math.PI) * 0.08;
    const ring = new TorusGeometry(0.014, 0.004, 4, 8).rotateY(-along + (link % 2) * (Math.PI / 2));
    trim.push(piece(ring, ALTAR_GOLD, at.x, at.y, at.z));
  }
}

function addOfferings(stone: KitPart[], trim: KitPart[], glow: KitPart[]): void {
  for (const [x, z, height] of [
    [-0.17, 0.3, 0.06],
    [-0.12, 0.33, 0.045],
    [0.15, 0.31, 0.055],
    [0.2, 0.28, 0.04],
  ] as const) {
    stone.push(piece(new CylinderGeometry(0.011, 0.012, height, 6), ALTAR_IVORY, x, 0.16 + height / 2, z));
    glow.push(piece(new ConeGeometry(0.008, 0.022, 5), ALTAR_GOLD, x, 0.17 + height, z));
  }
  for (const side of [-1, 1]) {
    trim.push(
      piece(new TorusGeometry(0.045, 0.012, 5, 12).rotateX(Math.PI / 2 - 0.3), ALTAR_LAUREL, side * 0.22, 0.03, 0.62),
    );
  }
}
