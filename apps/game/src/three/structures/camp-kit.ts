import {
  BufferGeometry,
  Color,
  CylinderGeometry,
  Float32BufferAttribute,
  Group,
  Mesh,
  OctahedronGeometry,
  Quaternion,
  SphereGeometry,
  Vector3,
} from "three";
import type { GLTF } from "three/addons/loaders/GLTFLoader.js";
import {
  createCampGlowMaterial,
  createCampSmokeMaterial,
  createCampWarPennantMaterial,
  type CampStyle,
} from "./camp-materials";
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

interface CampMight {
  readonly stakes: number;
  readonly stakeRise: number;
  readonly ribPairs: number;
  readonly towers: number;
  readonly pennants: number;
  readonly warGear: boolean;
}

const CAMP_MIGHTS = {
  "ring-1": { stakes: 11, stakeRise: 0.75, ribPairs: 0, towers: 0, pennants: 0, warGear: false },
  "ring-2": { stakes: 22, stakeRise: 1, ribPairs: 0, towers: 0, pennants: 1, warGear: true },
  "ring-3": { stakes: 22, stakeRise: 1.4, ribPairs: 0, towers: 1, pennants: 2, warGear: true },
  dark: { stakes: 26, stakeRise: 1.8, ribPairs: 3, towers: 2, pennants: 3, warGear: true },
} as const satisfies Record<string, CampMight>;

type CampKind = keyof typeof CAMP_MIGHTS | "freed";

const CAMP_KIT = createProceduralKitRegistry(
  CAMP_KIT_PREFIX,
  [...(Object.keys(CAMP_MIGHTS) as (keyof typeof CAMP_MIGHTS)[]), "freed"] satisfies CampKind[],
  createCampKit,
);

export const CAMP_KIT_PATHS = CAMP_KIT.paths;

const PALETTE = {
  stakeBark: "#5b4130",
  stakeBarkDark: "#443023",
  stakeTip: "#cdb994",
  chainIron: "#383d42",
  darkHide: "#7d2c22",
  darkHideShade: "#5c1f19",
  darkHideInside: "#1a1512",
  bone: "#cfc4ad",
  bleachedBone: "#f3ead2",
  skullShade: "#a99e89",
  sootStone: "#464546",
  sootStoneDark: "#323133",
  charredLog: "#281e18",
  crimsonFlame: "#d93616",
  emberCore: "#ff6a1f",
  warRed: "#8f1b1b",
  warRedShade: "#591313",
  warCharcoal: "#241b1a",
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

interface ClothPart {
  readonly geometry: BufferGeometry;
  readonly wave: readonly number[];
  readonly colors?: readonly string[];
}

interface SmokePart {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly radius: number;
  readonly seed: number;
  readonly maxRise: number;
}

const FREED_STANDARD_WIDTH = 0.15;

interface CampParts {
  readonly body: SolidPart[];
  readonly glow: GlowPart[];
  readonly cloth: ClothPart[];
  readonly smoke: SmokePart[];
  readonly anchors: FlagAnchor[];
}

export function isCampKitPath(path: string): boolean {
  return CAMP_KIT.isPath(path);
}

export function resolveProceduralCampKit(path: string): GLTF | null {
  return CAMP_KIT.resolve(path);
}

function createCampKit(kind: CampKind): GLTF {
  const parts: CampParts = { body: [], glow: [], cloth: [], smoke: [], anchors: [] };
  if (kind === "freed") buildFreedCamp(parts);
  else buildOccupiedCamp(parts, CAMP_MIGHTS[kind]);
  return assembleCampGltf(kind, kind === "freed" ? "freed" : "occupied", parts);
}

function assembleCampGltf(kind: CampKind, style: CampStyle, parts: CampParts): GLTF {
  const scene = new Group();
  scene.name = `camp-${kind}`;

  const bodyGeometry = combineBodyParts(parts.body, { tintVariance: 0.02, topWear: 0.022 });
  const glowGeometry = combineGlowParts(parts.glow);
  const clothGeometry = parts.cloth.length > 0 ? combineClothParts(parts.cloth) : null;
  const smokeGeometry = parts.smoke.length > 0 ? buildSmokeGeometry(parts.smoke) : null;

  const lift = groundGeometriesToZero(
    clothGeometry ? [bodyGeometry, glowGeometry, clothGeometry] : [bodyGeometry, glowGeometry],
  );
  if (lift !== 0) smokeGeometry?.translate(0, lift, 0);

  const bodyMesh = new Mesh(bodyGeometry, createStoneMaterial());
  bodyMesh.name = `${scene.name}:body`;
  scene.add(bodyMesh);

  const glowMesh = new Mesh(glowGeometry, createCampGlowMaterial(style));
  glowMesh.name = `${scene.name}:glow`;
  scene.add(glowMesh);

  if (clothGeometry) {
    const clothMesh = new Mesh(clothGeometry, createCampWarPennantMaterial());
    clothMesh.name = `${scene.name}:cloth`;
    scene.add(clothMesh);
  }
  scene.userData.flagAnchors = parts.anchors.map(({ top, width, facing }) => ({
    top: [top[0], top[1] + lift, top[2]] as const,
    width,
    facing,
  }));

  if (smokeGeometry) {
    const smokeMesh = new Mesh(smokeGeometry, createCampSmokeMaterial());
    smokeMesh.name = `${scene.name}:smoke`;
    scene.add(smokeMesh);
  }

  return wrapProceduralGltf(scene);
}

const PENNANT_POLES = [
  [0.54, -0.44, 1.06],
  [-0.3, -0.66, 1.16],
  [0.14, -0.72, 1.3],
] as const;
const TOWER_PLACES = [-0.56, 0.56] as const;

function buildOccupiedCamp(parts: CampParts, might: CampMight): void {
  addOccupiedPalisade(parts.body, might);
  addOccupiedGateBraziers(parts);
  addOccupiedHideTent(parts.body, 0.36, -0.32, -0.68);
  addOccupiedFirepit(parts, -0.46, 0.29);
  addOccupiedCauldronTripod(parts.body, -0.46, 0.29);
  if (might.warGear) {
    addOccupiedTrophyRack(parts.body, -0.38, -0.3, 0.58);
    addOccupiedSpoils(parts.body);
    addOccupiedWarDrum(parts.body, 0.46, 0.34);
  }
  for (const [x, z, height] of PENNANT_POLES.slice(0, might.pennants)) addOccupiedWarPennant(parts, x, z, height);
  for (const x of TOWER_PLACES.slice(0, might.towers)) addOccupiedWatchtower(parts, x, -0.36);
  for (let pair = 0; pair < might.ribPairs; pair++) addOccupiedRibs(parts.body, pair);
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

function addOccupiedWatchtower(parts: CampParts, cx: number, cz: number): void {
  const deckY = 0.7;
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      addTimber(
        parts.body,
        [cx + sx * 0.16, 0, cz + sz * 0.13],
        [cx + sx * 0.11, deckY, cz + sz * 0.09],
        0.02,
        PALETTE.stakeBark,
        5,
      );
      addTimber(
        parts.body,
        [cx + sx * 0.12, deckY, cz + sz * 0.1],
        [cx + sx * 0.12, deckY + 0.13, cz + sz * 0.1],
        0.014,
        PALETTE.stakeTip,
        4,
      );
    }
    addTimber(
      parts.body,
      [cx - sx * 0.15, 0.14, cz + 0.12],
      [cx + sx * 0.12, 0.54, cz + 0.1],
      0.012,
      PALETTE.stakeBarkDark,
      4,
    );
  }
  addBox(parts.body, 0.34, 0.04, 0.29, cx, deckY, cz, PALETTE.stakeBarkDark);
  addBox(parts.body, 0.3, 0.07, 0.02, cx, deckY + 0.08, cz + 0.12, PALETTE.darkHide);
  addCylinder(parts.body, 0.07, 0.045, 0.06, 7, cx, deckY + 0.06, cz, PALETTE.chainIron, true);
  addGlowCone(parts.glow, cx, deckY + 0.08, cz, 0.06, 0.2, PALETTE.crimsonFlame, 1, 0.33 + cx);
  addGlowCone(parts.glow, cx, deckY + 0.08, cz, 0.036, 0.25, PALETTE.emberCore, 1, 0.71 + cx);
}

function addOccupiedRibs(body: SolidPart[], pair: number): void {
  const z = -0.5 + pair * 0.36;
  const size = 1.08 - pair * 0.14;
  const bends = [
    [0.76, 0, 0.06],
    [0.9, 0.42, 0.054],
    [0.86, 0.82, 0.044],
    [0.74, 1.04, 0.032],
    [0.56, 1.18, 0.016],
  ] as const;
  for (const side of [-1, 1]) {
    for (const [index, [x, y, radius]] of bends.slice(0, -1).entries()) {
      const [nextX, nextY] = bends[index + 1]!;
      addTimber(
        body,
        [side * x, y * size, z],
        [side * nextX, nextY * size, z],
        radius,
        index === 0 ? PALETTE.bone : PALETTE.bleachedBone,
        6,
      );
    }
  }
}

function addOccupiedPalisade(body: SolidPart[], { stakes, stakeRise }: CampMight): void {
  const stakeCount = stakes;
  const radiusX = 0.76;
  const radiusZ = 0.73;
  const points: Array<[number, number, number]> = [];
  for (let i = 0; i < stakeCount; i++) {
    const t = i / (stakeCount - 1);
    const angle = -Math.PI * 0.82 + t * Math.PI * 1.64;
    const jitter = Math.sin(i * 7.13) * 0.025;
    const x = Math.sin(angle) * (radiusX + jitter);
    const z = -Math.cos(angle) * (radiusZ + jitter);
    const rise = z > 0 ? Math.min(1, stakeRise) : stakeRise;
    const height = (0.42 + ((i * 5) % 4) * 0.05 + Math.sin(i * 3.7) * 0.03) * rise;
    const tiltOut = 0.04 + (i % 3) * 0.02;
    const topX = x + Math.sin(angle) * height * tiltOut;
    const topZ = z - Math.cos(angle) * height * tiltOut;
    addJaggedStake(body, x, z, topX, topZ, height, (0.029 + (i % 2) * 0.004) * Math.sqrt(rise), i);
    points.push([x, z, height]);
  }
  for (let i = 0; i < points.length - 1; i++) {
    const [x0, z0] = points[i];
    const [x1, z1] = points[i + 1];
    addTimber(body, [x0, 0.15, z0], [x1, 0.16, z1], 0.009, PALETTE.chainIron, 4);
    addTimber(body, [x0, 0.27, z0], [x1, 0.255, z1], 0.01, PALETTE.stakeBarkDark, 4);
  }
  for (const side of [-1, 1]) {
    addTimber(body, [side * 0.34, 0, 0.64], [side * 0.29, 0.32, 0.72], 0.018, PALETTE.stakeBark, 4);
    addTimber(body, [side * 0.29, 0.32, 0.72], [side * 0.27, 0.39, 0.75], 0.008, PALETTE.stakeTip, 4);
  }
}

function addJaggedStake(
  body: SolidPart[],
  x0: number,
  z0: number,
  topX: number,
  topZ: number,
  height: number,
  radius: number,
  index: number,
): void {
  const shaftFrac = 0.76;
  const midX = x0 + (topX - x0) * shaftFrac;
  const midZ = z0 + (topZ - z0) * shaftFrac;
  const midY = height * shaftFrac;
  addTimber(
    body,
    [x0, 0, z0],
    [midX, midY, midZ],
    radius,
    index % 2 === 0 ? PALETTE.stakeBark : PALETTE.stakeBarkDark,
    6,
  );
  const tipLength = Math.hypot(topX - midX, height - midY, topZ - midZ);
  const cone = new CylinderGeometry(0.002, radius * 0.96, tipLength, 6, 1, true);
  const dir = new Vector3(topX - midX, height - midY, topZ - midZ).normalize();
  cone.applyQuaternion(new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), dir));
  cone.translate((midX + topX) / 2, (midY + height) / 2, (midZ + topZ) / 2);
  body.push({ geometry: cone, color: PALETTE.stakeTip });
}

function addOccupiedHideTent(body: SolidPart[], cx: number, cz: number, yaw: number): void {
  const local: SolidPart[] = [];
  addTentBody(local, {
    width: 0.5,
    depth: 0.46,
    peak: 0.52,
    outer: PALETTE.darkHide,
    shade: PALETTE.darkHideShade,
    inside: PALETTE.darkHideInside,
    pole: PALETTE.stakeBark,
    ragged: 0.03,
  });
  for (const side of [-1, 1]) {
    addTimber(local, [side * 0.05, 0.5, 0.25], [side * 0.11, 0.62, 0.29], 0.012, PALETTE.stakeBark, 5);
    addTimber(local, [side * 0.05, 0.5, -0.25], [side * 0.11, 0.6, -0.29], 0.012, PALETTE.stakeBark, 5);
  }
  for (const zStrap of [-0.12, 0.04]) {
    addBox(local, 0.034, 0.016, 0.02, 0.13, 0.24, zStrap, PALETTE.bone, 0.32);
    addBox(local, 0.034, 0.016, 0.02, -0.13, 0.24, zStrap, PALETTE.bone, -0.32);
  }
  const skull = new SphereGeometry(0.03, 8, 6).scale(0.95, 1.1, 0.85).translate(0, 0.5, 0.25);
  local.push({ geometry: skull, color: PALETTE.bone, smooth: true });
  appendTransformed(body, local, cx, cz, yaw);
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

function addOccupiedTrophyRack(body: SolidPart[], cx: number, cz: number, yaw: number): void {
  const local: SolidPart[] = [];
  addTimber(local, [-0.18, 0, 0], [-0.17, 0.44, 0.01], 0.016, PALETTE.stakeBark, 5);
  addTimber(local, [0.18, 0, 0], [0.17, 0.46, -0.01], 0.016, PALETTE.stakeBark, 5);
  addTimber(local, [-0.24, 0.39, 0], [0.24, 0.41, 0], 0.014, PALETTE.stakeBarkDark, 5);

  for (const [tx, ty] of [
    [-0.1, 0.31],
    [0.01, 0.3],
    [0.11, 0.32],
  ]) {
    const shield = new CylinderGeometry(0.044, 0.044, 0.014, 7);
    shield.rotateX(Math.PI / 2);
    shield.translate(tx, ty, 0.018);
    local.push({ geometry: shield, color: tx < 0 ? PALETTE.chainIron : PALETTE.stakeBarkDark });
    const skull = new SphereGeometry(0.022, 6, 5);
    skull.scale(0.95, 1.1, 0.85);
    skull.translate(tx, ty + 0.004, 0.028);
    local.push({ geometry: skull, color: PALETTE.bone, smooth: true });
  }
  addTimber(local, [-0.21, 0, 0.09], [-0.08, 0.48, 0.02], 0.01, PALETTE.stakeTip, 5);
  addBox(local, 0.28, 0.024, 0.11, 0, 0.11, 0.08, PALETTE.stakeBarkDark);
  addBox(local, 0.026, 0.11, 0.09, -0.11, 0.055, 0.08, PALETTE.stakeBark);
  addBox(local, 0.026, 0.11, 0.09, 0.11, 0.055, 0.08, PALETTE.stakeBark);
  appendTransformed(body, local, cx, cz, yaw);
}

function addOccupiedFirepit(parts: CampParts, cx: number, cz: number): void {
  for (let i = 0; i < 7; i++) {
    const angle = (i * Math.PI * 2) / 7;
    const stone = new SphereGeometry(0.036, 5, 4);
    stone.scale(1.12, 0.62, 0.94);
    stone.translate(cx + Math.cos(angle) * 0.105, 0.02, cz + Math.sin(angle) * 0.105);
    parts.body.push({
      geometry: stone,
      color: i % 2 === 0 ? PALETTE.sootStone : PALETTE.sootStoneDark,
      smooth: true,
    });
  }
  for (let i = 0; i < 3; i++) {
    const angle = (i * Math.PI) / 3 + 0.3;
    const dx = Math.cos(angle) * 0.07;
    const dz = Math.sin(angle) * 0.07;
    addTimber(parts.body, [cx - dx, 0.018, cz - dz], [cx + dx, 0.048, cz + dz], 0.016, PALETTE.charredLog, 4);
  }
  addGlowCone(parts.glow, cx, 0.028, cz, 0.068, 0.11, PALETTE.crimsonFlame, 1, 0.14);
  addGlowCone(parts.glow, cx + 0.014, 0.036, cz - 0.01, 0.042, 0.14, PALETTE.emberCore, 1, 0.58);
  addGlowCone(parts.glow, cx - 0.018, 0.03, cz + 0.012, 0.036, 0.095, PALETTE.crimsonFlame, 1, 0.87);

  for (let i = 0; i < 5; i++) {
    parts.smoke.push({
      x: cx + Math.sin(i * 2.1) * 0.022,
      y: 0.13 + i * 0.02,
      z: cz + Math.cos(i * 2.1) * 0.022,
      radius: 0.08 + (i % 3) * 0.028,
      seed: i / 5,
      maxRise: 0.68,
    });
  }
}

function addOccupiedSpoils(body: SolidPart[]): void {
  addBarrel(body, 0.54, 0.02, 0.14, 0.048, PALETTE.stakeBark, PALETTE.chainIron);
  addBarrel(body, 0.57, -0.1, 0.125, 0.044, PALETTE.stakeBarkDark, PALETTE.chainIron);
  addBarrel(body, -0.57, -0.05, 0.14, 0.046, PALETTE.stakeBark, PALETTE.chainIron);
  addBox(body, 0.15, 0.11, 0.12, 0.48, 0.055, 0.15, PALETTE.stakeBarkDark, 0.35);
  addTimber(body, [-0.38, 0.012, 0.38], [-0.29, 0.012, 0.42], 0.008, PALETTE.bone, 4);
  addTimber(body, [0.34, 0.012, 0.36], [0.41, 0.012, 0.3], 0.008, PALETTE.skullShade, 4);
}

function addOccupiedGateBraziers(parts: CampParts): void {
  for (const [index, side] of [-1, 1].entries()) {
    const bx = side * 0.44;
    const bz = 0.54;
    for (let leg = 0; leg < 3; leg++) {
      const a = (leg / 3) * Math.PI * 2 + side * 0.4;
      addTimber(
        parts.body,
        [bx + Math.cos(a) * 0.052, 0, bz + Math.sin(a) * 0.052],
        [bx + Math.cos(a) * 0.018, 0.22, bz + Math.sin(a) * 0.018],
        0.009,
        PALETTE.chainIron,
        4,
      );
    }
    addCylinder(parts.body, 0.062, 0.038, 0.056, 7, bx, 0.22, bz, PALETTE.chainIron, true);
    addGlowCone(parts.glow, bx, 0.23, bz, 0.046, 0.105, PALETTE.crimsonFlame, 1, 0.25 + index * 0.45);
    addGlowCone(parts.glow, bx, 0.24, bz, 0.026, 0.125, PALETTE.emberCore, 1, 0.62 + index * 0.28);
  }
}

function addOccupiedCauldronTripod(body: SolidPart[], cx: number, cz: number): void {
  for (let leg = 0; leg < 3; leg++) {
    const a = (leg / 3) * Math.PI * 2 + 0.35;
    addTimber(
      body,
      [cx + Math.cos(a) * 0.145, 0, cz + Math.sin(a) * 0.145],
      [cx, 0.31, cz],
      0.01,
      PALETTE.stakeBark,
      4,
    );
  }
  addTimber(body, [cx, 0.3, cz], [cx, 0.19, cz], 0.006, PALETTE.chainIron, 4);
  const pot = new SphereGeometry(0.058, 7, 5);
  pot.scale(1.08, 0.85, 1.08);
  pot.translate(cx, 0.155, cz);
  body.push({ geometry: pot, color: PALETTE.chainIron, smooth: true });
}

function addOccupiedWarDrum(body: SolidPart[], cx: number, cz: number): void {
  addCylinder(body, 0.072, 0.076, 0.115, 8, cx, 0.065, cz, PALETTE.stakeBarkDark, true);
  addCylinder(body, 0.068, 0.068, 0.012, 8, cx, 0.124, cz, PALETTE.bone, true);
  addCylinder(body, 0.078, 0.078, 0.014, 8, cx, 0.098, cz, PALETTE.chainIron, true, true);
  addTimber(body, [cx - 0.045, 0.132, cz - 0.02], [cx + 0.05, 0.138, cz + 0.03], 0.006, PALETTE.bone, 4);
}

function addOccupiedWarPennant(parts: CampParts, poleX: number, poleZ: number, poleHeight: number): void {
  addTimber(parts.body, [poleX, 0, poleZ], [poleX - 0.015, poleHeight, poleZ + 0.01], 0.018, PALETTE.stakeBarkDark, 6);
  addCylinder(parts.body, 0.025, 0.027, 0.026, 6, poleX, 0.013, poleZ, PALETTE.chainIron);
  addCylinder(parts.body, 0.003, 0.022, 0.095, 5, poleX - 0.015, poleHeight + 0.045, poleZ + 0.01, PALETTE.chainIron);
  const topY = poleHeight - 0.04;
  addTimber(parts.body, [poleX - 0.05, topY, poleZ], [poleX + 0.06, topY + 0.01, poleZ], 0.01, PALETTE.chainIron, 5);

  const clothWidth = 0.3;
  const clothHeight = 0.2;
  const rows = 5;
  const cols = 7;
  const positions: number[] = [];
  const waves: number[] = [];
  const colors: string[] = [];
  for (let row = 0; row < rows; row++) {
    const v = row / (rows - 1);
    for (let col = 0; col < cols; col++) {
      const u = col / (cols - 1);
      const notch = col === cols - 1 ? Math.sin(v * Math.PI) * 0.075 : 0;
      const tatter = row === rows - 1 ? Math.sin(u * Math.PI * 3.5) * 0.016 : 0;
      const x = poleX - 0.015 - u * clothWidth + notch;
      const y = topY - 0.02 - v * clothHeight * (1 - u * 0.22) + tatter;
      const z = poleZ + 0.01 + Math.sin(u * Math.PI * 1.4) * 0.024 * u;
      positions.push(x, y, z);
      waves.push(u);
      const isEdge = row === 0 || row === rows - 1 || col === cols - 1;
      const isEmblem = Math.abs(u - 0.38) < 0.14 && Math.abs(v - 0.48) < 0.22;
      colors.push(
        isEmblem ? PALETTE.bone : isEdge ? PALETTE.warCharcoal : u > 0.65 ? PALETTE.warRedShade : PALETTE.warRed,
      );
    }
  }
  const indices: number[] = [];
  for (let row = 0; row < rows - 1; row++) {
    for (let col = 0; col < cols - 1; col++) {
      const a = row * cols + col;
      const b = a + 1;
      const c = a + cols;
      const d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  parts.cloth.push({ geometry, wave: waves, colors });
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

function combineClothParts(parts: readonly ClothPart[]): BufferGeometry {
  const geometries = parts.map(({ geometry, wave, colors }) => {
    const base = geometry.clone();
    base.setAttribute("campWave", new Float32BufferAttribute(wave, 1));
    {
      const vertexColors = new Float32Array(wave.length * 3);
      const tmp = new Color();
      for (let i = 0; i < wave.length; i++) {
        tmp.set(colors?.[i] ?? PALETTE.warRed).toArray(vertexColors, i * 3);
      }
      base.setAttribute("color", new Float32BufferAttribute(vertexColors, 3));
    }
    const prepared = base.index ? base.toNonIndexed() : base;
    if (prepared !== base) base.dispose();
    if (!prepared.getAttribute("normal")) prepared.computeVertexNormals();
    prepared.deleteAttribute("uv");
    return prepared;
  });
  return mergeAndIndexGeometries(
    geometries,
    parts.map((part) => part.geometry),
  );
}

function buildSmokeGeometry(wisps: readonly SmokePart[]): BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const attrs: number[] = [];
  const indices: number[] = [];
  for (const [index, wisp] of wisps.entries()) {
    const yaw = index * 1.15;
    const c = Math.cos(yaw);
    const s = Math.sin(yaw);
    const start = positions.length / 3;
    for (const [ox, oy, u, v] of [
      [-1, -1, 0, 0],
      [1, -1, 1, 0],
      [-1, 1, 0, 1],
      [1, 1, 1, 1],
    ]) {
      positions.push(wisp.x + ox * wisp.radius * c, wisp.y + oy * wisp.radius, wisp.z + ox * wisp.radius * s);
      uvs.push(u, v);
      attrs.push(wisp.seed, wisp.maxRise);
    }
    indices.push(start, start + 1, start + 2, start + 1, start + 3, start + 2);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geometry.setAttribute("uv", new Float32BufferAttribute(uvs, 2));
  geometry.setAttribute("campSmoke", new Float32BufferAttribute(attrs, 2));
  geometry.setIndex(indices);
  return geometry;
}
