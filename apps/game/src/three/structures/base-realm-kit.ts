import { rankName, RealmLevels } from "@bibliothecadao/types";
import {
  BoxGeometry,
  BufferGeometry,
  ConeGeometry,
  CylinderGeometry,
  Float32BufferAttribute,
  LatheGeometry,
  type Material,
  Mesh,
  PlaneGeometry,
  SphereGeometry,
  TorusGeometry,
  Vector2,
  Vector3,
} from "three";
import type { GLTF } from "three/addons/loaders/GLTFLoader.js";
import MeshStandardNodeMaterial from "three/src/materials/nodes/MeshStandardNodeMaterial.js";
import {
  abs,
  attribute,
  clamp,
  float,
  hash,
  instanceIndex,
  max,
  normalView,
  positionViewDirection,
  positionWorld,
  pow,
  sin,
  varying,
} from "three/tsl";
import { mapAnimationTime } from "../effects/endgame/state";
import { createProcgenMasonryMaterial } from "./procgen-masonry-material";
import { troddenEdge, troddenGround } from "./trodden-ground";
import {
  type KitPart,
  assembleRealmKit,
  beamBetween,
  cutStoneBlock,
  dressKitGltf,
  extrudedGable,
  type KitParts,
  piece,
  REALM_KIT_LEVELS,
  type RealmKitBlueprint,
  type RealmKitGeometry,
  type RealmKitParts,
  type RealmKitSides,
  emptyRealmKit,
  type RealmPerimeter,
  type WallSegment,
} from "./realm-kit-primitives";

const BASE_REALM_KIT_PREFIX = "procedural:base-realm:";
const BASE_REALM_GLOW_KEY = "eternum-base-realm-glow-v1";
const BASE_REALM_GLOW_INTENSITY = 1.48;
const TAU = 6.2831853;
const MATTE = "aMatte";

class BaseRealmGlowNodeMaterial extends MeshStandardNodeMaterial {
  constructor() {
    super();
    this.name = "Base realm glow";
    this.roughness = 0.24;
    this.metalness = 0.08;
    this.flatShading = false;
    const glow = varying(attribute("color", "vec3"), "vBaseRealmGlow");
    const phase = varying(hash(instanceIndex).mul(TAU), "vBaseRealmGlowPhase");
    const spatial = positionWorld.x.mul(7.3).add(positionWorld.z.mul(5.9)).add(positionWorld.y.mul(4.1));
    const slowBreath = sin(mapAnimationTime.mul(2.4).add(phase).add(spatial)).mul(0.12);
    const hearthFlicker = sin(mapAnimationTime.mul(5.7).add(phase.mul(1.7)).add(spatial.mul(2.3))).mul(0.06);
    const ndv = clamp(abs(normalView.dot(positionViewDirection)), float(0), float(1));
    const sheen = pow(max(float(0.0001), ndv.oneMinus()), float(2.2)).mul(0.22);
    const strength = float(BASE_REALM_GLOW_INTENSITY).mul(float(1).add(slowBreath).add(hearthFlicker)).add(sheen);
    this.colorNode = glow;
    this.emissiveNode = glow.mul(strength);
  }

  override customProgramCacheKey(): string {
    return BASE_REALM_GLOW_KEY;
  }
}

interface BaseRealmAssetMeta {
  readonly id: string;
  readonly label: string;
  readonly level: RealmLevels;
  readonly wonder: false;
  readonly path: string;
}

const BASE_PALETTE = {
  plaster: "#e6d9be",
  plasterShade: "#d4c3a3",
  rubble: "#8e8676",
  rubbleDark: "#70685b",
  timber: "#5c3c24",
  timberDark: "#3e2717",
  timberLight: "#7e5737",
  thatch: "#d3b579",
  thatchShade: "#b8965a",
  thatchRidge: "#9e7d47",
  fence: "#a88358",
  fenceShade: "#8c6a43",
  earth: "#b89a68",
  canvas: "#c26c44",
  canvasLight: "#e7d8bc",
  canvasShade: "#8c4328",
  iron: "#353538",
  travertine: "#e4d9c3",
  travertineLight: "#f1e9d8",
  terracotta: "#c25e34",
  terracottaLight: "#d47144",
  terracottaShade: "#984523",
  limestone: "#e6e0d2",
  limestoneLight: "#f3efe4",
  limestoneShade: "#c9c1b0",
  imperialMarble: "#ece9e1",
  imperialLight: "#f7f5ef",
  imperialShade: "#cfc9bc",
  slate: "#375068",
  slateLight: "#496682",
  slateShade: "#273b4f",
  tealDome: "#1f7372",
  tealDomeShade: "#165757",
  gold: "#cfa447",
  goldBright: "#e4be64",
  windowAmber: "#ffb94e",
  emberOrange: "#ff7e22",
  flameGold: "#ffd76e",
  stainedRuby: "#e83b4a",
  stainedSapphire: "#3b8fff",
} as const;

export const POINTY_HEX_PERIMETER: readonly (readonly [number, number])[] = [
  [-0.22, 0.68],
  [-0.68, 0.42],
  [-0.68, -0.38],
  [0, -0.74],
  [0.68, -0.38],
  [0.68, 0.42],
  [0.22, 0.68],
];

export const BASE_REALM_PERIMETER: RealmPerimeter = {
  side: { from: POINTY_HEX_PERIMETER[2]!, to: POINTY_HEX_PERIMETER[3]! },
  corner: POINTY_HEX_PERIMETER[3]!,
  gateZ: 0.68,
};

const POINTY_HEX_WALL_SEGMENTS: readonly WallSegment[] = POINTY_HEX_PERIMETER.slice(0, -1).map((from, index) => ({
  from,
  to: POINTY_HEX_PERIMETER[index + 1]!,
}));

const BASE_REALM_META = {
  [RealmLevels.Settlement]: { id: "settlement", label: () => "Timber & Thatch" },
  [RealmLevels.City]: { id: "city", label: () => "Terracotta Forum" },
  [RealmLevels.Kingdom]: { id: "kingdom", label: () => "Twin-Spire Keep" },
  [RealmLevels.Empire]: { id: "empire", label: () => rankName(RealmLevels.Empire) },
} as const satisfies Record<RealmLevels, { readonly id: string; readonly label: () => string }>;

const BASE_REALM_BUILDERS = {
  [RealmLevels.Settlement]: buildSettlement,
  [RealmLevels.City]: buildCity,
  [RealmLevels.Kingdom]: buildKingdom,
  [RealmLevels.Empire]: buildEmpire,
} as const satisfies Record<RealmLevels, (kit: RealmKitSides) => void>;

export const BASE_REALM_KIT_LEVELS = REALM_KIT_LEVELS;

export function baseRealmKitPath(level: RealmLevels): string {
  return `${BASE_REALM_KIT_PREFIX}${level}`;
}

export const BASE_REALM_ASSETS: readonly BaseRealmAssetMeta[] = BASE_REALM_KIT_LEVELS.map((level) => ({
  id: BASE_REALM_META[level].id,
  label: BASE_REALM_META[level].label(),
  level,
  wonder: false,
  path: baseRealmKitPath(level),
}));

export function parseBaseRealmKitPath(path: string): RealmLevels | null {
  if (!path.startsWith(BASE_REALM_KIT_PREFIX)) return null;
  const levelText = path.slice(BASE_REALM_KIT_PREFIX.length);
  if (!/^\d+$/.test(levelText)) return null;
  const level = Number(levelText);
  return BASE_REALM_KIT_LEVELS.some((rank) => rank === level) ? (level as RealmLevels) : null;
}

export function isBaseRealmKitPath(path: string): boolean {
  return parseBaseRealmKitPath(path) !== null;
}

export function createBaseRealmKit(level: RealmLevels): GLTF {
  return assembleRealmKit(baseRealmKitBlueprint(level));
}

export function baseRealmKitBlueprint(level: RealmLevels): RealmKitBlueprint {
  const kit = emptyRealmKit();
  BASE_REALM_BUILDERS[level](kit);
  for (const { geometry } of kit.whole.masonry) if (!geometry.getAttribute(MATTE)) markMatte(geometry, 0);
  return {
    ...kit,
    perimeter: BASE_REALM_PERIMETER,
    dress: (geometry) => dressBaseRealmKit(`base-realm-${BASE_REALM_META[level].id}`, geometry),
  };
}

function dressBaseRealmKit(name: string, geometry: RealmKitGeometry): GLTF {
  const gltf = dressKitGltf(name, geometry);
  gltf.scene.userData.standsOnItsFloor = true;
  if (geometry.smokeAnchors.length > 0) {
    gltf.scene.userData.smokeAnchors = geometry.smokeAnchors;
  }
  const masonryMesh = gltf.scene.getObjectByName(`${name}:masonry`) as Mesh;
  (masonryMesh.material as Material).dispose();
  masonryMesh.material = createProcgenMasonryMaterial(
    varying(attribute<"float">(MATTE, "float")).setInterpolation("flat"),
  );
  const glowMesh = gltf.scene.children.find(
    (child): child is Mesh => child instanceof Mesh && child.name.endsWith(":glow"),
  );
  if (glowMesh) {
    (glowMesh.material as Material).dispose();
    glowMesh.material = new BaseRealmGlowNodeMaterial();
  }
  return gltf;
}

function buildSettlement(kit: RealmKitSides): void {
  addTroddenFloor(kit.keep);
  addTimberPalisade(kit.wall);
  addTimberGatePosts(kit.wall);
  addWallBanners(kit.wall, {
    slots: [
      { x: -0.24, y: 0.36, z: 0.78 },
      { x: 0.24, y: 0.36, z: 0.78 },
    ],
    width: 0.14,
    railColor: BASE_PALETTE.timberDark,
    withPost: true,
  });

  addTimberCottage(kit.keep, {
    x: -0.28,
    z: -0.14,
    width: 0.38,
    depth: 0.5,
    wallHeight: 0.27,
    roofHeight: 0.32,
    yaw: 0.16,
    hasPorch: false,
    smokes: true,
  });
  addTimberCottage(kit.keep, {
    x: 0.28,
    z: -0.1,
    width: 0.36,
    depth: 0.48,
    wallHeight: 0.29,
    roofHeight: 0.33,
    yaw: -0.12,
    hasPorch: true,
    smokes: false,
  });

  addMarketStall(kit.keep, -0.38, 0.32, 0.28, BASE_PALETTE.canvas, BASE_PALETTE.canvasShade);
  addCampfireCourtyard(kit.keep, 0.04, 0.26);
  addCourtyardClutter(kit.keep, 0.46, 0.34);
  addWallBanners(kit.keep, {
    slots: [{ x: 0, y: 1.24, z: -0.36 }],
    width: 0.3,
    railColor: BASE_PALETTE.timber,
    withPost: true,
  });
}

function buildCity(kit: RealmKitSides): void {
  addPavedFloor(kit.keep, ["#efdcb4", "#dec89c", "#f8e9c8"]);
  addPointyHexCurtainWall(kit.wall, {
    height: 0.38,
    thickness: 0.095,
    wallColor: BASE_PALETTE.travertine,
    capColor: BASE_PALETTE.travertineLight,
  });
  addCornerTurrets(kit.wall, {
    height: 0.48,
    width: 0.18,
    wallColor: BASE_PALETTE.travertine,
    capColor: BASE_PALETTE.travertineLight,
  });
  addSouthGatehouse(kit.wall, {
    height: 0.5,
    width: 0.42,
    depth: 0.2,
    wallColor: BASE_PALETTE.travertine,
    capColor: BASE_PALETTE.travertineLight,
  });

  addCityBasilica(kit.keep);
  addCitySideHouse(kit.keep, 0.38, -0.06);
  addMarketStall(kit.keep, -0.34, 0.26, 0.18, BASE_PALETTE.canvas, BASE_PALETTE.canvasLight);
  addMarketStall(kit.keep, 0.36, 0.32, -0.22, BASE_PALETTE.canvasShade, BASE_PALETTE.canvas);
  addChimney(kit.keep, 0.1, 1, -0.34);
  addWallBanners(kit.keep, {
    slots: [
      { x: -0.56, y: 1.36, z: -0.3 },
      { x: 0.52, y: 1.36, z: -0.34 },
    ],
    width: 0.27,
    railColor: BASE_PALETTE.gold,
    withPost: true,
  });

  addWallBanners(kit.wall, {
    slots: [
      { x: -0.38, y: 0.43, z: 0.71 },
      { x: 0.38, y: 0.43, z: 0.71 },
    ],
    width: 0.145,
    railColor: BASE_PALETTE.gold,
  });
}

function buildKingdom(kit: RealmKitSides): void {
  addPavedFloor(kit.keep, ["#d3cfc4", "#bfbbb0", "#e2dfd5"]);
  addPointyHexCurtainWall(kit.wall, {
    height: 0.42,
    thickness: 0.1,
    wallColor: BASE_PALETTE.limestone,
    capColor: BASE_PALETTE.limestoneLight,
  });
  addCornerTurrets(kit.wall, {
    height: 0.54,
    width: 0.185,
    wallColor: BASE_PALETTE.limestone,
    capColor: BASE_PALETTE.limestoneLight,
  });
  addSouthGatehouse(kit.wall, {
    height: 0.64,
    width: 0.48,
    depth: 0.22,
    wallColor: BASE_PALETTE.limestone,
    capColor: BASE_PALETTE.limestoneLight,
    goldBandY: 0.44,
  });

  addKingdomSpireKeep(kit.keep, {
    x: -0.28,
    z: -0.1,
    size: 0.38,
    shaftHeight: 1.32,
    roofHeight: 0.52,
  });
  addKingdomSpireKeep(kit.keep, {
    x: 0.28,
    z: -0.04,
    size: 0.34,
    shaftHeight: 1.06,
    roofHeight: 0.44,
  });
  addCentralKeepHall(kit.keep);
  addBarbicanViaduct(kit.wall);
  addRearSlateHall(kit.keep);
  addChimney(kit.keep, -0.02, 1.04, -0.36);
  addWallBanners(kit.keep, {
    slots: [
      { x: -0.28, y: 1.24, z: 0.13 },
      { x: 0.28, y: 1.0, z: 0.17 },
      { x: 0, y: 0.86, z: 0.15 },
    ],
    width: 0.24,
    railColor: BASE_PALETTE.goldBright,
  });

  addWallBanners(kit.wall, {
    slots: [
      { x: -0.23, y: 0.58, z: 0.805 },
      { x: 0.23, y: 0.58, z: 0.805 },
    ],
    width: 0.15,
    railColor: BASE_PALETTE.goldBright,
  });
}

function buildEmpire(kit: RealmKitSides): void {
  addPavedFloor(kit.keep, ["#fbf6ea", "#eae3d3", "#ffffff"]);
  addPointyHexCurtainWall(kit.wall, {
    height: 0.52,
    thickness: 0.11,
    wallColor: BASE_PALETTE.imperialMarble,
    capColor: BASE_PALETTE.imperialLight,
    goldBandY: 0.34,
  });
  addEmpireCornerBastions(kit.wall);
  addSouthGatehouse(kit.wall, {
    height: 0.68,
    width: 0.5,
    depth: 0.24,
    wallColor: BASE_PALETTE.imperialMarble,
    capColor: BASE_PALETTE.imperialLight,
    goldBandY: 0.48,
  });

  addImperialCitadelDome(kit.keep);
  addImperialSpireTurret(kit.keep, -0.58, -0.14, 1.2);
  addImperialSpireTurret(kit.keep, 0.58, -0.14, 1.2);
  addImperialSpireTurret(kit.keep, 0, -0.58, 1.32);
  addWallBanners(kit.keep, {
    slots: [
      { x: -0.58, y: 1.1, z: 0.03 },
      { x: 0.58, y: 1.1, z: 0.03 },
    ],
    width: 0.24,
    railColor: BASE_PALETTE.goldBright,
  });
  addWallBanners(kit.keep, {
    slots: [
      { x: -0.68, y: 0.74, z: 0.56 },
      { x: 0.68, y: 0.74, z: 0.56 },
    ],
    width: 0.2,
    railColor: BASE_PALETTE.goldBright,
  });
  addChimney(kit.keep, -0.36, 1.0, -0.42);

  addWallBanners(kit.wall, {
    slots: [
      { x: -0.25, y: 0.72, z: 0.825 },
      { x: 0.25, y: 0.72, z: 0.825 },
    ],
    width: 0.165,
    railColor: BASE_PALETTE.goldBright,
  });
}

function markMatte(geometry: BufferGeometry, matte: 0 | 1): BufferGeometry {
  const { count } = geometry.getAttribute("position");
  return geometry.setAttribute(MATTE, new Float32BufferAttribute(new Float32Array(count).fill(matte), 1));
}

function mattePiece(geometry: BufferGeometry, color: string, x = 0, y = 0, z = 0, yaw = 0): KitPart {
  return piece(markMatte(geometry, 1), color, x, y, z, yaw);
}

const FLOOR_REACH = 0.86;
const FLOOR_GATE_REACH = 0.14;
const PAVING = { width: 0.17, depth: 0.13, joint: 0.014, top: 0.05 } as const;

function addTroddenFloor(parts: KitParts): void {
  parts.masonry.push(mattePiece(troddenGround(FLOOR_REACH, FLOOR_GATE_REACH), BASE_PALETTE.earth));
}

function addPavedFloor(parts: KitParts, stones: readonly [string, string, string]): void {
  addTroddenFloor(parts);
  const { width, depth, joint, top } = PAVING;
  for (let row = -8; row <= 8; row++) {
    for (let column = -6; column <= 6; column++) {
      const x = (column + (row % 2 === 0 ? 0 : 0.5)) * width;
      const z = row * depth;
      if (Math.hypot(x, z) > troddenEdge(Math.atan2(x, z), FLOOR_REACH, FLOOR_GATE_REACH) - 0.05) continue;
      const slab = new PlaneGeometry(width - joint, depth - joint).rotateX(-Math.PI / 2);
      const stone = stones[Math.abs(row * 7 + column * 5) % stones.length]!;
      parts.masonry.push(mattePiece(slab, stone, x, top, z));
    }
  }
}

function addChimney(parts: RealmKitParts, x: number, y: number, z: number): void {
  parts.masonry.push(
    piece(cutStoneBlock(0.095, 0.26, 0.095), BASE_PALETTE.rubbleDark, x, y, z),
    piece(cutStoneBlock(0.122, 0.034, 0.122), BASE_PALETTE.rubble, x, y + 0.14, z),
  );
  parts.smokeAnchors.push([x, y + 0.17, z]);
}

function addTimberPalisade(parts: RealmKitParts): void {
  for (let segIdx = 0; segIdx < POINTY_HEX_WALL_SEGMENTS.length; segIdx++) {
    const { from, to } = POINTY_HEX_WALL_SEGMENTS[segIdx]!;
    const dx = to[0] - from[0];
    const dz = to[1] - from[1];
    const length = Math.hypot(dx, dz);
    const yaw = Math.atan2(dx, dz);
    const stakes = Math.max(5, Math.round(length / 0.075));
    for (let i = 0; i <= stakes; i++) {
      const t = i / stakes;
      const sx = from[0] + dx * t;
      const sz = from[1] + dz * t;
      const height = 0.22 + ((i * 5 + segIdx * 3) % 4) * 0.02;
      const color = (i + segIdx) % 2 === 0 ? BASE_PALETTE.fenceShade : BASE_PALETTE.fence;
      parts.masonry.push(
        mattePiece(new CylinderGeometry(0.025, 0.031, height, 6), color, sx, height / 2, sz),
        mattePiece(new ConeGeometry(0.025, 0.055, 6), BASE_PALETTE.fenceShade, sx, height + 0.0275, sz),
      );
    }
    const mx = (from[0] + to[0]) / 2;
    const mz = (from[1] + to[1]) / 2;
    parts.masonry.push(
      mattePiece(new BoxGeometry(0.028, 0.026, length + 0.02), BASE_PALETTE.fenceShade, mx, 0.08, mz, yaw),
      mattePiece(new BoxGeometry(0.028, 0.026, length + 0.02), BASE_PALETTE.fenceShade, mx, 0.18, mz, yaw),
    );
  }
}

function addTimberGatePosts(parts: RealmKitParts): void {
  for (const side of [-1, 1]) {
    parts.masonry.push(
      mattePiece(new CylinderGeometry(0.04, 0.048, 0.36, 7), BASE_PALETTE.fenceShade, side * 0.22, 0.18, 0.68),
      mattePiece(new ConeGeometry(0.044, 0.06, 7), BASE_PALETTE.fenceShade, side * 0.22, 0.39, 0.68),
    );
  }
}

function addTimberCottage(
  parts: RealmKitParts,
  options: {
    x: number;
    z: number;
    width: number;
    depth: number;
    wallHeight: number;
    roofHeight: number;
    yaw: number;
    hasPorch: boolean;
    smokes: boolean;
  },
): void {
  const { x, z, width, depth, wallHeight, roofHeight, yaw, hasPorch, smokes } = options;
  const addLocal = (
    target: KitPart[],
    geometry: BufferGeometry,
    color: string,
    lx = 0,
    ly = 0,
    lz = 0,
    lyaw = 0,
    matte: 0 | 1 = 0,
  ) => {
    geometry.rotateY(lyaw).translate(lx, ly, lz);
    geometry.rotateY(yaw).translate(x, 0, z);
    target.push({ geometry: matte ? markMatte(geometry, matte) : geometry, color });
  };
  const toWorld = (lx: number, ly: number, lz: number): readonly [number, number, number] => {
    const cos = Math.cos(yaw);
    const sin = Math.sin(yaw);
    return [x + lx * cos + lz * sin, ly, z - lx * sin + lz * cos] as const;
  };

  addLocal(parts.masonry, new BoxGeometry(width, wallHeight, depth), BASE_PALETTE.plaster, 0, wallHeight / 2, 0);
  addLocal(parts.masonry, extrudedGable(width, roofHeight * 0.9, depth), BASE_PALETTE.plasterShade, 0, wallHeight, 0);

  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      addLocal(
        parts.masonry,
        new BoxGeometry(0.036, wallHeight, 0.036),
        BASE_PALETTE.timberDark,
        sx * (width / 2 - 0.01),
        wallHeight / 2,
        sz * (depth / 2 - 0.01),
      );
    }
    addLocal(
      parts.masonry,
      new BoxGeometry(0.032, 0.032, depth + 0.02),
      BASE_PALETTE.timberDark,
      sx * (width / 2 - 0.008),
      wallHeight - 0.01,
      0,
    );
    addLocal(
      parts.masonry,
      new BoxGeometry(0.026, 0.026, depth + 0.01),
      BASE_PALETTE.timber,
      sx * (width / 2 - 0.006),
      wallHeight * 0.56,
      0,
    );
    addLocal(
      parts.masonry,
      new BoxGeometry(0.024, wallHeight, 0.024),
      BASE_PALETTE.timber,
      sx * (width / 2 - 0.004),
      wallHeight / 2,
      0,
    );
  }

  for (const sz of [-1, 1]) {
    const faceZ = sz * (depth / 2 + 0.002);
    addLocal(
      parts.masonry,
      new BoxGeometry(width + 0.02, 0.032, 0.03),
      BASE_PALETTE.timberDark,
      0,
      wallHeight - 0.01,
      faceZ,
    );
    addLocal(
      parts.masonry,
      new BoxGeometry(width + 0.01, 0.024, 0.024),
      BASE_PALETTE.timber,
      0,
      wallHeight * 0.56,
      faceZ,
    );
    addLocal(
      parts.masonry,
      beamBetween(
        new Vector3(-width * 0.42, wallHeight, faceZ),
        new Vector3(0, wallHeight + roofHeight * 0.84, faceZ),
        0.024,
      ),
      BASE_PALETTE.timberDark,
    );
    addLocal(
      parts.masonry,
      beamBetween(
        new Vector3(width * 0.42, wallHeight, faceZ),
        new Vector3(0, wallHeight + roofHeight * 0.84, faceZ),
        0.024,
      ),
      BASE_PALETTE.timberDark,
    );
    addLocal(
      parts.masonry,
      beamBetween(new Vector3(-width * 0.36, wallHeight * 0.56, faceZ), new Vector3(0, wallHeight - 0.01, faceZ), 0.02),
      BASE_PALETTE.timber,
    );
    addLocal(
      parts.masonry,
      beamBetween(new Vector3(width * 0.36, wallHeight * 0.56, faceZ), new Vector3(0, wallHeight - 0.01, faceZ), 0.02),
      BASE_PALETTE.timber,
    );
  }

  const overhangX = width + 0.12;
  const overhangZ = depth + 0.11;
  const halfSpan = overhangX / 2;
  const slopeLength = Math.hypot(halfSpan, roofHeight);
  const slopeAngle = Math.atan2(roofHeight, halfSpan);
  for (const side of [-1, 1]) {
    const mainRoof = new BoxGeometry(slopeLength + 0.03, 0.058, overhangZ).rotateZ(-side * slopeAngle);
    addLocal(
      parts.masonry,
      mainRoof,
      side === -1 ? BASE_PALETTE.thatch : BASE_PALETTE.thatchShade,
      side * halfSpan * 0.48,
      wallHeight + roofHeight * 0.47,
      0,
      0,
      1,
    );
    for (let course = 0; course < 2; course++) {
      const frac = 0.25 + course * 0.38;
      const tier = new BoxGeometry(slopeLength * 0.32, 0.032, overhangZ + 0.015).rotateZ(-side * slopeAngle);
      addLocal(
        parts.masonry,
        tier,
        course === 0 ? BASE_PALETTE.thatchShade : BASE_PALETTE.thatch,
        side * halfSpan * (0.2 + frac * 0.72),
        wallHeight + roofHeight * (0.8 - frac * 0.62),
        0,
        0,
        1,
      );
    }
  }
  addLocal(
    parts.masonry,
    new CylinderGeometry(0.036, 0.036, overhangZ + 0.04, 8).rotateX(Math.PI / 2),
    BASE_PALETTE.thatchRidge,
    0,
    wallHeight + roofHeight,
    0,
    0,
    1,
  );

  addLocal(parts.masonry, new BoxGeometry(0.105, 0.165, 0.034), BASE_PALETTE.timber, 0, 0.085, depth / 2 + 0.008);
  addLocal(parts.masonry, new BoxGeometry(0.13, 0.028, 0.044), BASE_PALETTE.timberDark, 0, 0.175, depth / 2 + 0.012);

  addLocal(
    parts.glow,
    new BoxGeometry(0.082, 0.082, 0.022),
    BASE_PALETTE.windowAmber,
    0,
    wallHeight + roofHeight * 0.32,
    depth / 2 + 0.01,
  );
  addLocal(
    parts.masonry,
    new BoxGeometry(0.095, 0.014, 0.03),
    BASE_PALETTE.timberDark,
    0,
    wallHeight + roofHeight * 0.32,
    depth / 2 + 0.014,
  );
  addLocal(
    parts.masonry,
    new BoxGeometry(0.014, 0.095, 0.03),
    BASE_PALETTE.timberDark,
    0,
    wallHeight + roofHeight * 0.32,
    depth / 2 + 0.014,
  );

  const innerSide = x < 0 ? 1 : -1;
  addLocal(
    parts.glow,
    new BoxGeometry(0.022, 0.084, 0.092),
    BASE_PALETTE.windowAmber,
    innerSide * (width / 2 + 0.006),
    wallHeight * 0.64,
    0.04,
  );
  addLocal(
    parts.glow,
    new BoxGeometry(0.022, 0.072, 0.078),
    BASE_PALETTE.windowAmber,
    innerSide * (width / 2 + 0.006),
    wallHeight * 0.64,
    -0.11,
  );

  if (hasPorch) {
    const px = width / 2 + 0.085;
    addLocal(
      parts.masonry,
      new BoxGeometry(0.15, 0.022, 0.24).rotateZ(-0.28),
      BASE_PALETTE.timberLight,
      px,
      wallHeight * 0.68,
      0.04,
    );
    for (const pz of [-0.05, 0.13]) {
      addLocal(
        parts.masonry,
        new CylinderGeometry(0.014, 0.016, wallHeight * 0.62, 6),
        BASE_PALETTE.timberDark,
        px + 0.05,
        wallHeight * 0.31,
        pz,
      );
    }
    addLocal(parts.masonry, new CylinderGeometry(0.036, 0.034, 0.085, 8), BASE_PALETTE.timber, px + 0.01, 0.0425, 0.08);
    addLocal(parts.masonry, new BoxGeometry(0.075, 0.065, 0.075), BASE_PALETTE.timberLight, px + 0.01, 0.0325, -0.02);
  }

  const cx = -width * 0.2;
  const cz = -depth * 0.16;
  const stackBottom = wallHeight + roofHeight * 0.42;
  const stackH = 0.28;
  const capY = stackBottom + stackH + 0.018;
  addLocal(
    parts.masonry,
    cutStoneBlock(0.095, stackH, 0.095),
    BASE_PALETTE.rubbleDark,
    cx,
    stackBottom + stackH / 2,
    cz,
  );
  addLocal(parts.masonry, cutStoneBlock(0.122, 0.034, 0.122), BASE_PALETTE.rubble, cx, capY, cz);
  if (smokes) parts.smokeAnchors.push(toWorld(cx, capY + 0.03, cz));
}

function addMarketStall(
  parts: KitParts,
  x: number,
  z: number,
  yaw: number,
  canopyPrimary: string,
  canopyStripe: string,
): void {
  const addLocal = (geometry: BufferGeometry, color: string, lx = 0, ly = 0, lz = 0, lyaw = 0) => {
    geometry.rotateY(lyaw).translate(lx, ly, lz);
    geometry.rotateY(yaw).translate(x, 0, z);
    parts.masonry.push({ geometry, color });
  };

  for (const sx of [-1, 1]) {
    addLocal(new CylinderGeometry(0.015, 0.018, 0.26, 6), BASE_PALETTE.timberDark, sx * 0.12, 0.13, 0.08);
    addLocal(new CylinderGeometry(0.015, 0.018, 0.21, 6), BASE_PALETTE.timberDark, sx * 0.12, 0.105, -0.08);
  }
  addLocal(new BoxGeometry(0.28, 0.022, 0.22).rotateX(-0.26), canopyPrimary, 0, 0.24, 0);
  addLocal(new BoxGeometry(0.08, 0.025, 0.225).rotateX(-0.26), canopyStripe, 0, 0.242, 0);
  addLocal(new BoxGeometry(0.22, 0.085, 0.09), BASE_PALETTE.timber, 0, 0.0425, 0.01);
  addLocal(new BoxGeometry(0.075, 0.06, 0.065), BASE_PALETTE.timberLight, -0.05, 0.115, 0.01, 0.2);
  addLocal(new CylinderGeometry(0.034, 0.032, 0.075, 8), BASE_PALETTE.timberLight, 0.06, 0.115, 0.01);
}

function addCampfireCourtyard(parts: RealmKitParts, x: number, z: number): void {
  for (let i = 0; i < 9; i++) {
    const angle = (i / 9) * Math.PI * 2;
    parts.masonry.push(
      piece(
        new SphereGeometry(0.028, 7, 5).scale(1.18, 0.62, 0.92),
        i % 2 === 0 ? BASE_PALETTE.rubble : BASE_PALETTE.rubbleDark,
        x + Math.cos(angle) * 0.095,
        0.018,
        z + Math.sin(angle) * 0.095,
      ),
    );
  }
  for (let i = 0; i < 4; i++) {
    const angle = (i / 4) * Math.PI;
    parts.masonry.push(
      piece(
        new CylinderGeometry(0.012, 0.014, 0.145, 6).rotateZ(Math.PI / 2 - 0.25),
        BASE_PALETTE.timberDark,
        x,
        0.032,
        z,
        angle,
      ),
    );
  }
  parts.glow.push(
    piece(new CylinderGeometry(0.068, 0.078, 0.022, 8), BASE_PALETTE.emberOrange, x, 0.012, z),
    piece(new ConeGeometry(0.044, 0.115, 7), BASE_PALETTE.flameGold, x, 0.072, z),
    piece(new ConeGeometry(0.028, 0.082, 6), BASE_PALETTE.emberOrange, x + 0.022, 0.056, z - 0.015),
    piece(new ConeGeometry(0.024, 0.074, 6), BASE_PALETTE.flameGold, x - 0.02, 0.05, z + 0.018),
  );

  parts.masonry.push(
    piece(new BoxGeometry(0.18, 0.022, 0.046), BASE_PALETTE.timberLight, x, 0.048, z + 0.155),
    piece(new BoxGeometry(0.024, 0.044, 0.042), BASE_PALETTE.timberDark, x - 0.06, 0.022, z + 0.155),
    piece(new BoxGeometry(0.024, 0.044, 0.042), BASE_PALETTE.timberDark, x + 0.06, 0.022, z + 0.155),
  );
}

function addCourtyardClutter(parts: KitParts, x: number, z: number): void {
  parts.masonry.push(
    piece(new CylinderGeometry(0.042, 0.04, 0.095, 8), BASE_PALETTE.timber, x, 0.0475, z),
    piece(new TorusGeometry(0.042, 0.007, 5, 10).rotateX(Math.PI / 2), BASE_PALETTE.iron, x, 0.07, z),
    piece(new BoxGeometry(0.085, 0.075, 0.085), BASE_PALETTE.timberLight, x - 0.09, 0.0375, z - 0.04, 0.25),
  );
}

function addPointyHexCurtainWall(
  parts: KitParts,
  options: {
    height: number;
    thickness: number;
    wallColor: string;
    capColor: string;
    goldBandY?: number;
  },
): void {
  const { height, thickness, wallColor, capColor, goldBandY } = options;
  for (const { from, to } of POINTY_HEX_WALL_SEGMENTS) {
    const dx = to[0] - from[0];
    const dz = to[1] - from[1];
    const length = Math.hypot(dx, dz);
    const mx = (from[0] + to[0]) / 2;
    const mz = (from[1] + to[1]) / 2;
    const yaw = Math.atan2(dx, dz);

    parts.masonry.push(
      piece(cutStoneBlock(thickness, height, length + 0.02), wallColor, mx, height / 2, mz, yaw),
      piece(cutStoneBlock(thickness + 0.03, 0.036, length + 0.03), capColor, mx, height + 0.012, mz, yaw),
    );
    if (goldBandY !== undefined) {
      parts.masonry.push(
        piece(cutStoneBlock(thickness + 0.024, 0.026, length + 0.02), BASE_PALETTE.gold, mx, goldBandY, mz, yaw),
      );
    }
    const merlons = Math.max(3, Math.floor(length / 0.14));
    for (let m = 0; m < merlons; m++) {
      const t = (m + 0.5) / merlons;
      const bx = from[0] + dx * t;
      const bz = from[1] + dz * t;
      parts.masonry.push(
        piece(cutStoneBlock(thickness + 0.012, 0.068, 0.076), wallColor, bx, height + 0.058, bz, yaw),
        piece(cutStoneBlock(thickness + 0.022, 0.022, 0.086), capColor, bx, height + 0.098, bz, yaw),
      );
    }
  }
}

function addCornerTurrets(
  parts: KitParts,
  options: {
    height: number;
    width: number;
    wallColor: string;
    capColor: string;
  },
): void {
  const { height, width, wallColor, capColor } = options;
  for (const [px, pz] of POINTY_HEX_PERIMETER) {
    parts.masonry.push(
      piece(cutStoneBlock(width, height, width), wallColor, px, height / 2, pz),
      piece(cutStoneBlock(width + 0.034, 0.04, width + 0.034), capColor, px, height + 0.014, pz),
    );
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        parts.masonry.push(
          piece(
            cutStoneBlock(0.058, 0.068, 0.058),
            wallColor,
            px + sx * (width * 0.36),
            height + 0.06,
            pz + sz * (width * 0.36),
          ),
          piece(
            cutStoneBlock(0.066, 0.02, 0.066),
            capColor,
            px + sx * (width * 0.36),
            height + 0.098,
            pz + sz * (width * 0.36),
          ),
        );
      }
    }
  }
}

function addWallBanners(
  parts: KitParts,
  options: {
    slots: readonly { readonly x: number; readonly y: number; readonly z: number }[];
    width: number;
    railColor: string;
    withPost?: boolean;
  },
): void {
  const { slots, width, railColor, withPost = false } = options;
  for (const { x, y, z } of slots) {
    parts.masonry.push(
      piece(new CylinderGeometry(0.014, 0.014, width + 0.06, 8).rotateZ(Math.PI / 2), railColor, x, y + 0.01, z),
      piece(new SphereGeometry(0.02, 7, 6), BASE_PALETTE.gold, x - (width / 2 + 0.03), y + 0.01, z),
      piece(new SphereGeometry(0.02, 7, 6), BASE_PALETTE.gold, x + (width / 2 + 0.03), y + 0.01, z),
    );
    if (withPost) {
      parts.masonry.push(
        piece(new CylinderGeometry(0.018, 0.024, y + 0.06, 7), railColor, x, (y + 0.06) / 2, z - 0.014),
        piece(new SphereGeometry(0.024, 7, 6), BASE_PALETTE.gold, x, y + 0.072, z - 0.014),
      );
    }
    parts.anchors.push({
      top: [x, y, z + 0.014],
      width,
      facing: 0,
    });
  }
}

function addSouthGatehouse(
  parts: KitParts,
  options: {
    height: number;
    width: number;
    depth: number;
    wallColor: string;
    capColor: string;
    goldBandY?: number;
  },
): void {
  const { height, width, depth, wallColor, capColor, goldBandY } = options;
  const gz = 0.68;
  const faceZ = gz + depth / 2;
  parts.masonry.push(
    piece(cutStoneBlock(width, height, depth), wallColor, 0, height / 2, gz),
    piece(cutStoneBlock(width + 0.05, 0.044, depth + 0.05), capColor, 0, height + 0.012, gz),
    piece(new TorusGeometry(0.11, 0.03, 7, 14, Math.PI), capColor, 0, 0.2, faceZ + 0.005),
    piece(new BoxGeometry(0.2, 0.23, 0.036), BASE_PALETTE.timberDark, 0, 0.115, faceZ - 0.002),
  );
  for (const barX of [-0.06, -0.02, 0.02, 0.06]) {
    parts.masonry.push(piece(new BoxGeometry(0.012, 0.22, 0.016), BASE_PALETTE.iron, barX, 0.12, faceZ + 0.016));
  }
  for (const barY of [0.08, 0.16]) {
    parts.masonry.push(piece(new BoxGeometry(0.18, 0.012, 0.016), BASE_PALETTE.iron, 0, barY, faceZ + 0.016));
  }
  if (goldBandY !== undefined) {
    parts.masonry.push(
      piece(cutStoneBlock(width + 0.032, 0.028, depth + 0.032), BASE_PALETTE.gold, 0, goldBandY, gz),
      piece(cutStoneBlock(0.052, 0.068, 0.036), BASE_PALETTE.goldBright, 0, 0.325, faceZ + 0.014),
    );
    for (const side of [-1, 1]) {
      const px = side * (width * 0.28);
      parts.masonry.push(
        piece(cutStoneBlock(0.044, height * 0.68, 0.036), capColor, px, height * 0.34, faceZ + 0.008),
        piece(cutStoneBlock(0.058, 0.032, 0.046), BASE_PALETTE.gold, px, height * 0.68, faceZ + 0.01),
      );
    }
  }
  for (const mx of [-0.15, 0, 0.15]) {
    parts.masonry.push(
      piece(cutStoneBlock(0.086, 0.07, 0.07), wallColor, mx, height + 0.064, faceZ - 0.022),
      piece(cutStoneBlock(0.096, 0.022, 0.08), capColor, mx, height + 0.104, faceZ - 0.022),
    );
  }
  for (const side of [-1, 1]) {
    const sx = side * (width * 0.34);
    parts.masonry.push(piece(new BoxGeometry(0.024, 0.034, 0.044), BASE_PALETTE.iron, sx, 0.23, faceZ + 0.022));
    parts.glow.push(piece(new SphereGeometry(0.026, 7, 6), BASE_PALETTE.windowAmber, sx, 0.265, faceZ + 0.03));
  }
}

function addCityBasilica(parts: KitParts): void {
  const cx = -0.14;
  const cz = -0.18;
  const width = 0.56;
  const depth = 0.5;
  const wallH = 0.72;
  const roofH = 0.36;

  parts.masonry.push(
    piece(cutStoneBlock(width, wallH, depth), BASE_PALETTE.travertine, cx, wallH / 2, cz),
    piece(cutStoneBlock(width + 0.06, 0.046, depth + 0.06), BASE_PALETTE.travertineLight, cx, wallH + 0.015, cz),
    piece(extrudedGable(width + 0.04, roofH * 0.88, depth + 0.05), BASE_PALETTE.travertineLight, cx, wallH + 0.035, cz),
  );

  for (const sx of [-0.22, -0.075, 0.075, 0.22]) {
    parts.masonry.push(
      piece(
        new CylinderGeometry(0.026, 0.032, 0.34, 9),
        BASE_PALETTE.travertineLight,
        cx + sx,
        0.19,
        cz + depth / 2 + 0.06,
      ),
    );
  }
  parts.masonry.push(
    piece(
      new BoxGeometry(width + 0.02, 0.036, 0.18).rotateX(0.24),
      BASE_PALETTE.terracotta,
      cx,
      0.38,
      cz + depth / 2 + 0.06,
    ),
  );

  const overhangX = width + 0.14;
  const overhangZ = depth + 0.16;
  const halfSpan = overhangX / 2;
  const slopeLen = Math.hypot(halfSpan, roofH);
  const slopeAngle = Math.atan2(roofH, halfSpan);
  for (const side of [-1, 1]) {
    parts.masonry.push(
      piece(
        new BoxGeometry(slopeLen + 0.02, 0.054, overhangZ).rotateZ(-side * slopeAngle),
        side === -1 ? BASE_PALETTE.terracotta : BASE_PALETTE.terracottaShade,
        cx + side * halfSpan * 0.49,
        wallH + 0.035 + roofH * 0.48,
        cz,
      ),
    );
    for (let rib = -3; rib <= 3; rib++) {
      parts.masonry.push(
        piece(
          new BoxGeometry(slopeLen + 0.025, 0.024, 0.024).rotateZ(-side * slopeAngle),
          side === -1 ? BASE_PALETTE.terracottaLight : BASE_PALETTE.terracotta,
          cx + side * halfSpan * 0.49,
          wallH + 0.055 + roofH * 0.48,
          cz + rib * 0.09,
        ),
      );
    }
  }
  parts.masonry.push(
    piece(cutStoneBlock(0.07, 0.052, overhangZ + 0.03), BASE_PALETTE.terracottaShade, cx, wallH + roofH + 0.03, cz),
    piece(
      new CylinderGeometry(0.012, 0.018, 0.15, 6),
      BASE_PALETTE.gold,
      cx,
      wallH + roofH + 0.12,
      cz + overhangZ * 0.35,
    ),
    piece(new SphereGeometry(0.026, 8, 6), BASE_PALETTE.goldBright, cx, wallH + roofH + 0.2, cz + overhangZ * 0.35),
  );

  for (const wx of [-0.14, 0, 0.14]) {
    parts.glow.push(
      piece(new BoxGeometry(0.064, 0.125, 0.024), BASE_PALETTE.windowAmber, cx + wx, 0.56, cz + depth / 2 + 0.008),
    );
  }
  parts.glow.push(
    piece(new BoxGeometry(0.072, 0.14, 0.024), BASE_PALETTE.windowAmber, cx, 0.18, cz + depth / 2 + 0.008),
  );
}

function addCitySideHouse(parts: KitParts, x: number, z: number): void {
  const width = 0.3;
  const depth = 0.42;
  const wallH = 0.52;
  const roofH = 0.24;
  parts.masonry.push(
    piece(cutStoneBlock(width, wallH, depth), BASE_PALETTE.travertine, x, wallH / 2, z),
    piece(cutStoneBlock(width + 0.04, 0.036, depth + 0.04), BASE_PALETTE.travertineLight, x, wallH + 0.01, z),
    piece(extrudedGable(width + 0.06, roofH, depth + 0.08), BASE_PALETTE.terracotta, x, wallH + 0.02, z),
    piece(cutStoneBlock(0.05, 0.035, depth + 0.1), BASE_PALETTE.terracottaShade, x, wallH + roofH + 0.015, z),
  );
  parts.glow.push(piece(new BoxGeometry(0.068, 0.11, 0.024), BASE_PALETTE.windowAmber, x, 0.38, z + depth / 2 + 0.008));
}

function addKingdomSpireKeep(
  parts: KitParts,
  options: { x: number; z: number; size: number; shaftHeight: number; roofHeight: number },
): void {
  const { x, z, size, shaftHeight, roofHeight } = options;
  const crownSize = size + 0.085;
  parts.masonry.push(
    piece(cutStoneBlock(size, shaftHeight, size), BASE_PALETTE.limestone, x, shaftHeight / 2, z),
    piece(cutStoneBlock(size + 0.048, 0.038, size + 0.048), BASE_PALETTE.limestoneLight, x, shaftHeight * 0.44, z),
    piece(cutStoneBlock(size + 0.048, 0.038, size + 0.048), BASE_PALETTE.limestoneLight, x, shaftHeight * 0.74, z),
    piece(cutStoneBlock(crownSize, 0.11, crownSize), BASE_PALETTE.limestone, x, shaftHeight + 0.04, z),
    piece(
      cutStoneBlock(crownSize + 0.03, 0.036, crownSize + 0.03),
      BASE_PALETTE.limestoneShade,
      x,
      shaftHeight - 0.02,
      z,
    ),
    piece(
      cutStoneBlock(crownSize + 0.03, 0.036, crownSize + 0.03),
      BASE_PALETTE.limestoneLight,
      x,
      shaftHeight + 0.1,
      z,
    ),
    piece(
      new ConeGeometry(size * 0.72, roofHeight, 4),
      BASE_PALETTE.slate,
      x,
      shaftHeight + 0.1 + roofHeight / 2,
      z,
      Math.PI / 4,
    ),
    piece(new CylinderGeometry(0.032, 0.05, 0.05, 8), BASE_PALETTE.gold, x, shaftHeight + 0.1 + roofHeight, z),
    piece(new CylinderGeometry(0.009, 0.012, 0.12, 6), BASE_PALETTE.goldBright, x, shaftHeight + 0.17 + roofHeight, z),
    piece(new SphereGeometry(0.022, 8, 6), BASE_PALETTE.goldBright, x, shaftHeight + 0.22 + roofHeight, z),
  );

  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      parts.masonry.push(
        piece(
          cutStoneBlock(0.062, shaftHeight, 0.062),
          BASE_PALETTE.limestoneShade,
          x + sx * (size / 2 - 0.008),
          shaftHeight / 2,
          z + sz * (size / 2 - 0.008),
        ),
        piece(
          beamBetween(
            new Vector3(x + sx * (size * 0.48), shaftHeight + 0.11, z + sz * (size * 0.48)),
            new Vector3(x, shaftHeight + 0.1 + roofHeight, z),
            0.022,
          ),
          BASE_PALETTE.slateLight,
        ),
      );
    }
  }

  for (const edge of [-1, 1]) {
    for (let m = -1; m <= 1; m++) {
      parts.masonry.push(
        piece(
          cutStoneBlock(0.078, 0.075, 0.058),
          BASE_PALETTE.limestone,
          x + m * (crownSize * 0.34),
          shaftHeight + 0.145,
          z + edge * (crownSize / 2 - 0.024),
        ),
        piece(
          cutStoneBlock(0.058, 0.075, 0.078),
          BASE_PALETTE.limestone,
          x + edge * (crownSize / 2 - 0.024),
          shaftHeight + 0.145,
          z + m * (crownSize * 0.34),
        ),
      );
    }
  }

  for (const wy of [shaftHeight * 0.62, shaftHeight * 0.85]) {
    parts.glow.push(
      piece(new BoxGeometry(0.058, 0.125, 0.022), BASE_PALETTE.windowAmber, x, wy, z + size / 2 + 0.008),
      piece(
        new BoxGeometry(0.022, 0.12, 0.058),
        BASE_PALETTE.windowAmber,
        x + (x < 0 ? -1 : 1) * (size / 2 + 0.008),
        wy,
        z,
      ),
    );
  }
}

function addCentralKeepHall(parts: KitParts): void {
  const z = -0.06;
  const hallH = 0.94;
  parts.masonry.push(
    piece(cutStoneBlock(0.36, hallH, 0.32), BASE_PALETTE.limestone, 0, hallH / 2, z),
    piece(cutStoneBlock(0.4, 0.04, 0.36), BASE_PALETTE.limestoneLight, 0, hallH + 0.015, z),
    piece(extrudedGable(0.36, 0.24, 0.34), BASE_PALETTE.slate, 0, hallH + 0.03, z),
    piece(cutStoneBlock(0.05, 0.036, 0.36), BASE_PALETTE.gold, 0, hallH + 0.26, z),
  );
  for (const wx of [-0.08, 0.08]) {
    parts.glow.push(piece(new BoxGeometry(0.054, 0.11, 0.022), BASE_PALETTE.windowAmber, wx, 0.72, z + 0.17));
  }
}

function addBarbicanViaduct(parts: KitParts): void {
  const bx = 0.56;
  const bz = 0.24;
  const bridgeH = 0.52;
  parts.masonry.push(
    piece(cutStoneBlock(0.18, bridgeH, 0.18), BASE_PALETTE.limestone, bx, bridgeH / 2, bz + 0.18),
    piece(cutStoneBlock(0.18, 0.12, 0.42), BASE_PALETTE.limestone, bx, bridgeH - 0.04, bz),
    piece(cutStoneBlock(0.22, 0.036, 0.46), BASE_PALETTE.limestoneLight, bx, bridgeH + 0.035, bz),
    piece(
      new TorusGeometry(0.135, 0.038, 7, 14, Math.PI).rotateY(Math.PI / 2),
      BASE_PALETTE.limestoneShade,
      bx,
      bridgeH - 0.18,
      bz,
    ),
    piece(new BoxGeometry(0.16, 0.026, 0.42), BASE_PALETTE.slateLight, bx, bridgeH + 0.055, bz),
  );
  for (const mz of [bz - 0.14, bz, bz + 0.14]) {
    parts.masonry.push(
      piece(cutStoneBlock(0.05, 0.065, 0.068), BASE_PALETTE.limestone, bx + 0.075, bridgeH + 0.085, mz),
      piece(cutStoneBlock(0.05, 0.065, 0.068), BASE_PALETTE.limestone, bx - 0.075, bridgeH + 0.085, mz),
    );
  }
}

function addRearSlateHall(parts: KitParts): void {
  const z = -0.38;
  const width = 0.66;
  const depth = 0.3;
  const wallH = 0.68;
  const roofH = 0.28;
  parts.masonry.push(
    piece(cutStoneBlock(width, wallH, depth), BASE_PALETTE.limestoneShade, 0, wallH / 2, z),
    piece(cutStoneBlock(width + 0.04, 0.04, depth + 0.04), BASE_PALETTE.limestoneLight, 0, wallH + 0.01, z),
    piece(extrudedGable(depth + 0.07, roofH, width + 0.06), BASE_PALETTE.slateShade, 0, wallH + 0.02, z, Math.PI / 2),
    piece(cutStoneBlock(width + 0.08, 0.038, 0.052), BASE_PALETTE.gold, 0, wallH + roofH + 0.016, z),
  );
}

function addEmpireCornerBastions(parts: KitParts): void {
  for (const [px, pz] of POINTY_HEX_PERIMETER) {
    const height = pz > 0.3 ? 0.78 : 0.64;
    const width = pz > 0.3 ? 0.24 : 0.2;
    parts.masonry.push(
      piece(cutStoneBlock(width, height, width), BASE_PALETTE.imperialMarble, px, height / 2, pz),
      piece(cutStoneBlock(width + 0.032, 0.028, width + 0.032), BASE_PALETTE.gold, px, height * 0.56, pz),
      piece(cutStoneBlock(width + 0.04, 0.042, width + 0.04), BASE_PALETTE.imperialLight, px, height + 0.016, pz),
    );
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        parts.masonry.push(
          piece(
            cutStoneBlock(0.062, 0.074, 0.062),
            BASE_PALETTE.imperialMarble,
            px + sx * (width * 0.36),
            height + 0.068,
            pz + sz * (width * 0.36),
          ),
          piece(
            cutStoneBlock(0.07, 0.022, 0.07),
            BASE_PALETTE.imperialLight,
            px + sx * (width * 0.36),
            height + 0.108,
            pz + sz * (width * 0.36),
          ),
        );
      }
    }
  }
}

function addImperialCitadelDome(parts: RealmKitParts): void {
  const cz = -0.06;
  const baseH = 0.86;
  const drumBottom = 0.82;
  const drumTop = 1.62;
  const drumH = drumTop - drumBottom;
  const domeH = 0.84;

  parts.masonry.push(
    piece(new CylinderGeometry(0.46, 0.51, baseH, 16), BASE_PALETTE.imperialShade, 0, baseH / 2, cz),
    piece(new CylinderGeometry(0.49, 0.5, 0.052, 16), BASE_PALETTE.gold, 0, baseH, cz),
    piece(new CylinderGeometry(0.38, 0.41, drumH, 16), BASE_PALETTE.imperialMarble, 0, drumBottom + drumH / 2, cz),
    piece(new CylinderGeometry(0.42, 0.43, 0.046, 16), BASE_PALETTE.gold, 0, 1.18, cz),
    piece(new CylinderGeometry(0.43, 0.39, 0.11, 16), BASE_PALETTE.imperialLight, 0, drumTop + 0.04, cz),
    piece(new TorusGeometry(0.425, 0.026, 8, 24).rotateX(Math.PI / 2), BASE_PALETTE.goldBright, 0, drumTop + 0.1, cz),
    piece(createImperialDomeGeometry(0.405, domeH, 24), BASE_PALETTE.tealDome, 0, drumTop + 0.1, cz),
    piece(new CylinderGeometry(0.088, 0.11, 0.14, 12), BASE_PALETTE.imperialLight, 0, drumTop + 0.1 + domeH + 0.05, cz),
    piece(new ConeGeometry(0.095, 0.14, 12), BASE_PALETTE.goldBright, 0, drumTop + 0.1 + domeH + 0.18, cz),
    piece(new SphereGeometry(0.042, 10, 8), BASE_PALETTE.goldBright, 0, drumTop + 0.1 + domeH + 0.27, cz),
    piece(new CylinderGeometry(0.011, 0.015, 0.12, 6), BASE_PALETTE.gold, 0, drumTop + 0.1 + domeH + 0.34, cz),
  );

  for (let i = 0; i < 8; i++) {
    const angle = (i / 8) * Math.PI * 2;
    const sin = Math.sin(angle);
    const cos = Math.cos(angle);
    parts.masonry.push(
      piece(
        cutStoneBlock(0.08, baseH + 0.02, 0.12),
        BASE_PALETTE.imperialMarble,
        sin * 0.48,
        (baseH + 0.02) / 2,
        cz + cos * 0.48,
        angle,
      ),
      piece(
        cutStoneBlock(0.052, drumH, 0.058),
        BASE_PALETTE.imperialLight,
        sin * 0.4,
        drumBottom + drumH / 2,
        cz + cos * 0.4,
        angle,
      ),
      piece(
        beamBetween(
          new Vector3(sin * 0.405, drumTop + 0.11, cz + cos * 0.405),
          new Vector3(sin * 0.34, drumTop + 0.48, cz + cos * 0.34),
          0.026,
        ),
        BASE_PALETTE.goldBright,
      ),
      piece(
        beamBetween(
          new Vector3(sin * 0.34, drumTop + 0.48, cz + cos * 0.34),
          new Vector3(sin * 0.17, drumTop + 0.78, cz + cos * 0.17),
          0.024,
        ),
        BASE_PALETTE.goldBright,
      ),
      piece(
        beamBetween(
          new Vector3(sin * 0.17, drumTop + 0.78, cz + cos * 0.17),
          new Vector3(sin * 0.075, drumTop + 0.94, cz + cos * 0.075),
          0.02,
        ),
        BASE_PALETTE.goldBright,
      ),
    );

    const winAngle = angle + Math.PI / 8;
    const wSin = Math.sin(winAngle);
    const wCos = Math.cos(winAngle);
    const glassColor = i % 2 === 0 ? BASE_PALETTE.stainedSapphire : BASE_PALETTE.stainedRuby;
    parts.glow.push(
      piece(new BoxGeometry(0.08, 0.22, 0.024), glassColor, wSin * 0.395, 1.38, cz + wCos * 0.395, winAngle),
      piece(
        new BoxGeometry(0.068, 0.16, 0.024),
        BASE_PALETTE.windowAmber,
        wSin * 0.46,
        0.62,
        cz + wCos * 0.46,
        winAngle,
      ),
    );
    parts.masonry.push(
      piece(
        new TorusGeometry(0.044, 0.015, 6, 10, Math.PI),
        BASE_PALETTE.imperialLight,
        wSin * 0.402,
        1.48,
        cz + wCos * 0.402,
        winAngle,
      ),
    );
  }

  parts.glow.push(
    piece(new CylinderGeometry(0.068, 0.074, 0.1, 10), BASE_PALETTE.windowAmber, 0, drumTop + 0.1 + domeH + 0.05, cz),
  );
}

function addImperialSpireTurret(parts: KitParts, tx: number, tz: number, shaftHeight: number): void {
  const spireH = 0.44;
  parts.masonry.push(
    piece(new CylinderGeometry(0.125, 0.148, shaftHeight, 12), BASE_PALETTE.imperialMarble, tx, shaftHeight / 2, tz),
    piece(new CylinderGeometry(0.15, 0.154, 0.032, 12), BASE_PALETTE.gold, tx, shaftHeight * 0.56, tz),
    piece(new CylinderGeometry(0.158, 0.136, 0.084, 12), BASE_PALETTE.imperialLight, tx, shaftHeight + 0.03, tz),
    piece(
      new TorusGeometry(0.154, 0.017, 6, 14).rotateX(Math.PI / 2),
      BASE_PALETTE.goldBright,
      tx,
      shaftHeight + 0.074,
      tz,
    ),
    piece(createImperialDomeGeometry(0.142, spireH, 14), BASE_PALETTE.tealDomeShade, tx, shaftHeight + 0.07, tz),
    piece(new SphereGeometry(0.026, 8, 6), BASE_PALETTE.goldBright, tx, shaftHeight + 0.09 + spireH, tz),
  );
  const faceAngle = Math.atan2(tx, tz + 0.8);
  parts.glow.push(
    piece(
      new BoxGeometry(0.044, 0.14, 0.022),
      BASE_PALETTE.windowAmber,
      tx + Math.sin(faceAngle) * 0.136,
      shaftHeight * 0.72,
      tz + Math.cos(faceAngle) * 0.136,
      faceAngle,
    ),
  );
}

function createImperialDomeGeometry(radius: number, height: number, radialSegments: number): BufferGeometry {
  const points: Vector2[] = [];
  const steps = 12;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const bulge = Math.sin(t * Math.PI * 0.52);
    const r = Math.max(0.012, radius * Math.cos(t * Math.PI * 0.48) * (1 + 0.08 * bulge));
    points.push(new Vector2(r, t * height));
  }
  const geometry = new LatheGeometry(points, radialSegments);
  geometry.computeVertexNormals();
  return geometry;
}
