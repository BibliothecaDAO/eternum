import {
  BufferGeometry,
  Color,
  CylinderGeometry,
  Float32BufferAttribute,
  Group,
  Mesh,
  OctahedronGeometry,
  SphereGeometry,
  Vector3,
} from "three";
import type { GLTF } from "three/addons/loaders/GLTFLoader.js";
import { CampGlowNodeMaterial } from "./camp-materials";
import {
  addBox,
  addCylinder as addKitCylinder,
  addTimber as addKitTimber,
  buildQuadGrid,
  buildTriangleGeometry,
  combineBodyParts,
  createProceduralKitRegistry,
  groundGeometriesToZero,
  mergeAndIndexGeometries,
  preparePartGeometry,
  wrapProceduralGltf,
  type SolidKitPart,
} from "./outpost-kit-geometry";
import type { FlagAnchor } from "./flag-anchors";
import { createStoneMaterial } from "./procgen-finish";

const CAMP_KIT_PREFIX = "procedural:camp:";

const CAMP_KIT = createProceduralKitRegistry(CAMP_KIT_PREFIX, ["freed"], createFreedCamp);

export const CAMP_KIT_PATHS = CAMP_KIT.paths;

const PALETTE = {
  chainIron: "#383d42",
  oakPost: "#6c4b2e",
  oakLight: "#8a6440",
  oakDark: "#4b321e",
  ropeHemp: "#b49c74",
  canvasWarm: "#f7efdc",
  canvasShade: "#ebe0c6",
  canvasInside: "#cbb998",
  mossStone: "#7b7f78",
  mossStoneDark: "#5d625c",
  bronze: "#c99a3e",
  sunGold: "#e0b34c",
  goldenFlame: "#ff9b26",
  goldenCore: "#ffe07d",
  lanternGlass: "#ffd36e",
  sparkGold: "#fff0a8",
} as const;

type SolidPart = SolidKitPart;

interface GlowPart {
  readonly geometry: BufferGeometry;
  readonly color: string;
  readonly kind: 0 | 1 | 2;
  readonly seed: number;
}

const FREED_STANDARD_WIDTH = 0.15;

interface CampParts {
  readonly body: SolidPart[];
  readonly glow: GlowPart[];
  readonly anchors: FlagAnchor[];
}

export function isCampKitPath(path: string): boolean {
  return CAMP_KIT.isPath(path);
}

export function resolveProceduralCampKit(path: string): GLTF | null {
  return CAMP_KIT.resolve(path);
}

const CAMP_BODY_FINISH = { tintVariance: 0.02, topWear: 0.022 } as const;

function createFreedCamp(): GLTF {
  const parts: CampParts = { body: [], glow: [], anchors: [] };
  buildFreedCamp(parts);
  const scene = new Group();
  scene.name = "camp-freed";

  const bodyGeometry = combineBodyParts(parts.body, CAMP_BODY_FINISH);
  const glowGeometry = combineGlowParts(parts.glow);
  const lift = groundGeometriesToZero([bodyGeometry, glowGeometry]);

  const bodyMesh = new Mesh(bodyGeometry, createStoneMaterial());
  bodyMesh.name = `${scene.name}:body`;
  scene.add(bodyMesh);

  const glowMesh = new Mesh(glowGeometry, new CampGlowNodeMaterial());
  glowMesh.name = `${scene.name}:glow`;
  scene.add(glowMesh);

  scene.userData.flagAnchors = parts.anchors.map(({ top, width, facing }) => ({
    top: [top[0], top[1] + lift, top[2]] as const,
    width,
    facing,
  }));

  return wrapProceduralGltf(scene);
}

function buildFreedCamp(parts: CampParts): void {
  addFreedRopePerimeter(parts.body);
  addFreedCanvasTent(parts, -0.34, -0.26, 0.35, 0.37, 0.43, 0.58, 0.12);
  addFreedCanvasTent(parts, 0.34, -0.24, 0.35, 0.37, 0.43, -0.58, 0.41);
  addFreedCanvasTent(parts, 0.42, 0.28, 0.28, 0.3, 0.34, -1.18, 0.74);
  addFreedCampfire(parts, 0, 0.08);
  addFreedCookingTripod(parts.body, 0, 0.08);
  addFreedBenches(parts.body);
  addFreedSupplies(parts.body);
  addFreedSupplyCart(parts.body, -0.46, 0.34, 0.65);
  addFreedLanternPosts(parts);
  addFreedAspectStandard(parts, 0.54, -0.44, 1.08);
}

interface TentLook {
  readonly width: number;
  readonly depth: number;
  readonly peak: number;
  readonly outer: string;
  readonly shade: string;
  readonly inside: string;
  readonly pole: string;
  readonly ragged: number;
}

function addTentBody(local: SolidPart[], look: TentLook): void {
  const hw = look.width / 2;
  const hd = look.depth / 2;
  const rows = 5;
  const cols = 6;
  for (const side of [-1, 1]) {
    const slope = buildQuadGrid(
      rows,
      cols,
      (row, col) => {
        const u = row / (rows - 1);
        const t = col / (cols - 1);
        const fold = Math.sin(t * Math.PI * 3) * 0.008 * u;
        const sag = 0.028 * Math.sin(u * Math.PI) * Math.sin(t * Math.PI);
        const flare = u * u * 0.05;
        const tear = row === rows - 1 ? Math.sin(col * 2.6 + side) * look.ragged : 0;
        return [
          side * (hw * u + flare - sag * 0.5 + fold),
          look.peak * (1 - u) + 0.012 * u - sag + tear,
          -hd + t * look.depth,
        ];
      },
      side < 0,
    );
    local.push({ geometry: slope, color: side > 0 ? look.outer : look.shade, smooth: true });
    const inner = buildQuadGrid(
      2,
      3,
      (row, col) => [side * (hw - 0.014) * row, (look.peak - 0.016) * (1 - row) + 0.014 * row, -hd + col * hd],
      side > 0,
    );
    local.push({ geometry: inner, color: look.inside });
    const hem: readonly [number, number, number] = [side * hw * 0.98, 0.012, hd + 0.004];
    const tieBack: readonly [number, number, number] = [side * hw * 0.62, 0.05, hd + 0.11];
    const flap = buildTriangleGeometry([
      [0, look.peak - 0.01, hd + 0.004],
      ...(side < 0 ? [hem, tieBack] : [tieBack, hem]),
    ]);
    local.push({ geometry: flap, color: look.shade });
    const eave: readonly [number, number, number] = [side * (hw + 0.05), 0.02, hd];
    addTimber(local, eave, [side * (hw + 0.12), 0, hd + 0.06], 0.0045, PALETTE.ropeHemp, 3);
    addTimber(local, [side * (hw + 0.05), 0.02, -hd], [side * (hw + 0.12), 0, -hd - 0.06], 0.0045, PALETTE.ropeHemp, 3);
  }
  const back = buildTriangleGeometry([
    [hw, 0.012, -hd],
    [-hw, 0.012, -hd],
    [0, look.peak, -hd],
  ]);
  local.push({ geometry: back, color: look.shade });
  const doorway = buildTriangleGeometry([
    [-hw * 0.7, 0.01, -hd + 0.02],
    [hw * 0.7, 0.01, -hd + 0.02],
    [0, look.peak * 0.85, -hd + 0.02],
  ]);
  local.push({ geometry: doorway, color: look.inside });
  addTimber(local, [0, 0, -hd], [0, look.peak + 0.04, -hd], 0.014, look.pole, 6);
  addTimber(local, [0, 0, hd], [0, look.peak + 0.04, hd], 0.014, look.pole, 6);
  addTimber(local, [0, look.peak + 0.012, -hd - 0.04], [0, look.peak + 0.012, hd + 0.04], 0.013, look.pole, 6);
}

function addFreedRopePerimeter(body: SolidPart[]): void {
  const postCount = 12;
  const radiusX = 0.77;
  const radiusZ = 0.74;
  const posts: Array<[number, number]> = [];
  for (let i = 0; i < postCount; i++) {
    const t = i / (postCount - 1);
    const angle = -Math.PI * 0.84 + t * Math.PI * 1.68;
    const x = Math.sin(angle) * radiusX;
    const z = -Math.cos(angle) * radiusZ;
    posts.push([x, z]);
    addCylinder(body, 0.024, 0.028, 0.21, 5, x, 0.105, z, PALETTE.oakPost);
    addCylinder(body, 0.027, 0.027, 0.02, 5, x, 0.19, z, PALETTE.oakLight, false, true);
  }
  for (let i = 0; i < posts.length - 1; i++) {
    const [x0, z0] = posts[i];
    const [x1, z1] = posts[i + 1];
    addCatenaryRope(body, [x0, 0.165, z0], [x1, 0.165, z1], 0.042, 0.008, PALETTE.ropeHemp);
  }
}

function addCatenaryRope(
  body: SolidPart[],
  start: readonly [number, number, number],
  end: readonly [number, number, number],
  sag: number,
  radius: number,
  color: string,
): void {
  const steps = 2;
  let prev: readonly [number, number, number] = start;
  for (let step = 1; step <= steps; step++) {
    const t = step / steps;
    const next: readonly [number, number, number] = [
      start[0] + (end[0] - start[0]) * t,
      start[1] + (end[1] - start[1]) * t - Math.sin(t * Math.PI) * sag,
      start[2] + (end[2] - start[2]) * t,
    ];
    addTimber(body, prev, next, radius, color, 4);
    prev = next;
  }
}

function addFreedCanvasTent(
  parts: CampParts,
  cx: number,
  cz: number,
  width: number,
  depth: number,
  peak: number,
  yaw: number,
  lanternSeed: number,
): void {
  const local: SolidPart[] = [];
  addTentBody(local, {
    width,
    depth,
    peak,
    outer: PALETTE.canvasWarm,
    shade: PALETTE.canvasShade,
    inside: PALETTE.canvasInside,
    pole: PALETTE.oakPost,
    ragged: 0,
  });
  appendTransformed(parts.body, local, cx, cz, yaw);

  const lanternOffset = new Vector3(0, peak * 0.44, depth * 0.62).applyAxisAngle(new Vector3(0, 1, 0), yaw);
  const globe = new OctahedronGeometry(0.024, 0);
  globe.translate(cx + lanternOffset.x, lanternOffset.y, cz + lanternOffset.z);
  parts.glow.push({ geometry: globe, color: PALETTE.lanternGlass, kind: 0, seed: lanternSeed });
}

function addFreedCampfire(parts: CampParts, cx: number, cz: number): void {
  for (let i = 0; i < 8; i++) {
    const angle = (i * Math.PI * 2) / 8;
    const stone = new SphereGeometry(0.036, 5, 4);
    stone.scale(1.08, 0.64, 0.94);
    stone.translate(cx + Math.cos(angle) * 0.125, 0.02, cz + Math.sin(angle) * 0.125);
    parts.body.push({
      geometry: stone,
      color: i % 2 === 0 ? PALETTE.mossStone : PALETTE.mossStoneDark,
      smooth: true,
    });
  }
  for (let i = 0; i < 4; i++) {
    const angle = (i * Math.PI) / 4 + 0.2;
    const dx = Math.cos(angle) * 0.078;
    const dz = Math.sin(angle) * 0.078;
    addTimber(parts.body, [cx - dx, 0.018, cz - dz], [cx + dx, 0.052, cz + dz], 0.015, PALETTE.oakDark, 4);
  }
  addGlowCone(parts.glow, cx, 0.03, cz, 0.076, 0.15, PALETTE.goldenFlame, 1, 0.08);
  addGlowCone(parts.glow, cx + 0.012, 0.04, cz - 0.012, 0.045, 0.185, PALETTE.goldenCore, 1, 0.46);
  addGlowCone(parts.glow, cx - 0.02, 0.032, cz + 0.014, 0.038, 0.12, PALETTE.goldenFlame, 1, 0.81);

  for (let i = 0; i < 6; i++) {
    const angle = (i * Math.PI * 2) / 6;
    const spark = new OctahedronGeometry(0.013, 0);
    spark.translate(cx + Math.cos(angle) * 0.045, 0.11 + (i % 3) * 0.03, cz + Math.sin(angle) * 0.045);
    parts.glow.push({ geometry: spark, color: PALETTE.sparkGold, kind: 2, seed: i / 6 });
  }
}

function addFreedCookingTripod(body: SolidPart[], cx: number, cz: number): void {
  for (let leg = 0; leg < 3; leg++) {
    const a = (leg / 3) * Math.PI * 2 + 0.5;
    addTimber(body, [cx + Math.cos(a) * 0.155, 0, cz + Math.sin(a) * 0.155], [cx, 0.3, cz], 0.009, PALETTE.oakPost, 4);
  }
  addTimber(body, [cx, 0.29, cz], [cx, 0.2, cz], 0.005, PALETTE.bronze, 4);
  const kettle = new SphereGeometry(0.048, 7, 5);
  kettle.scale(1.06, 0.84, 1.06);
  kettle.translate(cx, 0.175, cz);
  body.push({ geometry: kettle, color: PALETTE.bronze, smooth: true });
}

function addFreedSupplyCart(body: SolidPart[], cx: number, cz: number, yaw: number): void {
  const local: SolidPart[] = [];
  addBox(local, 0.18, 0.032, 0.13, 0, 0.068, 0, PALETTE.oakPost);
  addBox(local, 0.18, 0.046, 0.016, 0, 0.1, 0.06, PALETTE.oakLight);
  addBox(local, 0.18, 0.046, 0.016, 0, 0.1, -0.06, PALETTE.oakLight);
  addBox(local, 0.016, 0.046, 0.13, -0.086, 0.1, 0, PALETTE.oakLight);
  for (const side of [-1, 1]) {
    const wheel = new CylinderGeometry(0.052, 0.052, 0.016, 8);
    wheel.rotateX(Math.PI / 2);
    wheel.translate(-0.01, 0.052, side * 0.078);
    local.push({ geometry: wheel, color: PALETTE.oakDark });
    addTimber(local, [0.08, 0.066, side * 0.042], [0.18, 0.042, side * 0.046], 0.008, PALETTE.oakDark, 4);
  }
  addBox(local, 0.08, 0.056, 0.082, -0.02, 0.112, 0, PALETTE.canvasWarm, 0.18);
  appendTransformed(body, local, cx, cz, yaw);
}

function addFreedBenches(body: SolidPart[]): void {
  addBench(body, -0.23, 0.27, 0.52);
  addBench(body, 0.22, 0.27, -0.52);
}

function addBench(body: SolidPart[], cx: number, cz: number, yaw: number): void {
  const local: SolidPart[] = [];
  addBox(local, 0.22, 0.022, 0.068, 0, 0.062, 0, PALETTE.oakLight);
  addBox(local, 0.024, 0.058, 0.058, -0.08, 0.029, 0, PALETTE.oakPost);
  addBox(local, 0.024, 0.058, 0.058, 0.08, 0.029, 0, PALETTE.oakPost);
  appendTransformed(body, local, cx, cz, yaw);
}

function addFreedSupplies(body: SolidPart[]): void {
  addSupplyChest(body, -0.03, -0.53, 0.2, 0.12, 0.13, 0.06);
  addBarrel(body, 0.14, -0.54, 0.135, 0.046, PALETTE.oakLight, PALETTE.chainIron);
  addBarrel(body, -0.54, 0.04, 0.14, 0.046, PALETTE.oakLight, PALETTE.chainIron);
  addBox(body, 0.13, 0.11, 0.12, -0.51, 0.055, 0.18, PALETTE.oakPost, 0.22);
  addBarrel(body, -0.25, 0.51, 0.135, 0.046, PALETTE.oakLight, PALETTE.chainIron);
  addBarrel(body, -0.15, 0.56, 0.12, 0.042, PALETTE.oakPost, PALETTE.chainIron);
  addSupplyChest(body, 0.56, 0.04, 0.16, 0.11, 0.12, -0.35);
}

function addFreedLanternPosts(parts: CampParts): void {
  const specs: readonly [number, number, number, number][] = [
    [-0.49, -0.08, 0.65, 0.21],
    [0.14, -0.32, -0.3, 0.57],
    [-0.38, 0.42, 0.9, 0.89],
  ];
  for (const [x, z, yaw, seed] of specs) {
    const dirX = Math.sin(yaw);
    const dirZ = Math.cos(yaw);
    const topY = 0.34;
    addTimber(parts.body, [x, 0, z], [x, topY, z], 0.015, PALETTE.oakPost, 5);
    addTimber(
      parts.body,
      [x, topY - 0.02, z],
      [x + dirX * 0.075, topY - 0.01, z + dirZ * 0.075],
      0.01,
      PALETTE.oakDark,
      5,
    );
    const lx = x + dirX * 0.07;
    const lz = z + dirZ * 0.07;
    addCylinder(parts.body, 0.008, 0.028, 0.022, 6, lx, topY - 0.028, lz, PALETTE.bronze);
    addCylinder(parts.body, 0.022, 0.016, 0.014, 6, lx, topY - 0.078, lz, PALETTE.bronze);
    const globe = new OctahedronGeometry(0.024, 0);
    globe.scale(0.85, 1.15, 0.85);
    globe.translate(lx, topY - 0.054, lz);
    parts.glow.push({ geometry: globe, color: PALETTE.lanternGlass, kind: 0, seed });
  }
}

function addFreedAspectStandard(parts: CampParts, poleX: number, poleZ: number, poleHeight: number): void {
  addCylinder(parts.body, 0.015, 0.019, poleHeight, 8, poleX, poleHeight / 2, poleZ, PALETTE.oakPost, true);
  addCylinder(parts.body, 0.025, 0.029, 0.032, 8, poleX, 0.016, poleZ, PALETTE.bronze, true);
  addCylinder(parts.body, 0.022, 0.022, 0.02, 8, poleX, poleHeight * 0.52, poleZ, PALETTE.bronze, true);
  addCylinder(parts.body, 0.003, 0.022, 0.08, 6, poleX, poleHeight + 0.032, poleZ, PALETTE.sunGold);
  const barY = poleHeight - 0.03;
  parts.body.push({
    geometry: new CylinderGeometry(0.008, 0.008, FREED_STANDARD_WIDTH + 0.04, 6)
      .rotateZ(Math.PI / 2)
      .translate(poleX, barY, poleZ + 0.02),
    color: PALETTE.oakPost,
  });
  parts.anchors.push({ top: [poleX, barY - 0.006, poleZ + 0.026], width: FREED_STANDARD_WIDTH, facing: 0 });
}

function addGlowCone(
  target: GlowPart[],
  x: number,
  y: number,
  z: number,
  radius: number,
  height: number,
  color: string,
  kind: 0 | 1 | 2,
  seed: number,
): void {
  const geometry = new CylinderGeometry(0.004, radius, height, 6);
  geometry.translate(x, y + height / 2, z);
  target.push({ geometry, color, kind, seed });
}

function addBarrel(
  target: SolidPart[],
  x: number,
  z: number,
  height: number,
  radius: number,
  woodColor: string,
  bandColor: string,
): void {
  addCylinder(target, radius * 0.9, radius * 0.92, height, 7, x, height * 0.5, z, woodColor, true);
  for (const bandY of [height * 0.24, height * 0.76]) {
    addCylinder(target, radius * 1.03, radius * 1.03, height * 0.09, 7, x, bandY, z, bandColor, true, true);
  }
}

function addSupplyChest(
  target: SolidPart[],
  x: number,
  z: number,
  width: number,
  height: number,
  depth: number,
  yaw: number,
): void {
  addBox(target, width, height * 0.72, depth, x, height * 0.36, z, PALETTE.oakPost, yaw);
  addBox(target, width * 1.03, height * 0.28, depth * 1.03, x, height * 0.86, z, PALETTE.oakLight, yaw);
  for (const offset of [-width * 0.34, width * 0.34]) {
    const ox = Math.cos(yaw) * offset;
    const oz = -Math.sin(yaw) * offset;
    addBox(target, 0.016, height * 1.02, depth * 1.05, x + ox, height * 0.51, z + oz, PALETTE.chainIron, yaw);
  }
  const frontX = Math.sin(yaw) * (depth * 0.53);
  const frontZ = Math.cos(yaw) * (depth * 0.53);
  addBox(target, 0.026, 0.024, 0.012, x + frontX, height * 0.68, z + frontZ, PALETTE.bronze, yaw);
}

function addCylinder(
  target: SolidPart[],
  radiusTop: number,
  radiusBottom: number,
  height: number,
  segments: number,
  x: number,
  y: number,
  z: number,
  color: string,
  smooth = false,
  openEnded = false,
): void {
  addKitCylinder(target, radiusTop, radiusBottom, height, segments, x, y, z, color, smooth, 0, openEnded);
}

function addTimber(
  target: SolidPart[],
  start: readonly [number, number, number],
  end: readonly [number, number, number],
  radius: number,
  color: string,
  segments = 4,
): void {
  addKitTimber(target, start, end, radius, color, segments, true);
}

function appendTransformed(
  target: SolidPart[],
  local: readonly SolidPart[],
  cx: number,
  cz: number,
  yaw: number,
): void {
  for (const part of local) {
    if (yaw !== 0) part.geometry.rotateY(yaw);
    part.geometry.translate(cx, 0, cz);
    target.push(part);
  }
}

function combineGlowParts(parts: readonly GlowPart[]): BufferGeometry {
  const geometries = parts.map(({ geometry, color, kind, seed }) => {
    const prepared = preparePartGeometry(geometry, true);
    const count = prepared.getAttribute("position").count;
    const tint = new Color(color);
    const colors = new Float32Array(count * 3);
    const motion = new Float32Array(count * 2);
    for (let vertex = 0; vertex < count; vertex++) {
      tint.toArray(colors, vertex * 3);
      motion[vertex * 2] = kind;
      motion[vertex * 2 + 1] = seed;
    }
    prepared.setAttribute("color", new Float32BufferAttribute(colors, 3));
    prepared.setAttribute("campMotion", new Float32BufferAttribute(motion, 2));
    return prepared;
  });
  return mergeAndIndexGeometries(
    geometries,
    parts.map((part) => part.geometry),
  );
}
