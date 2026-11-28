import {
  BoxGeometry,
  BufferGeometry,
  ConeGeometry,
  CylinderGeometry,
  OctahedronGeometry,
  SphereGeometry,
  TorusGeometry,
  Vector3,
} from "three";
import type { GLTF } from "three/addons/loaders/GLTFLoader.js";
import {
  addChimneySmoke,
  addCornerFieldstones,
  addFlutteringPennant,
  addMotionPiece,
  addTrainingDummy,
  addWeaponRack,
  addWoodBarrel,
  type AnimatedKitPart,
  type AnimatedKitParts,
  assembleAnimatedHearthBuildingGltf,
  clothMotion,
  SHARED_PROP_PALETTE,
  wheatMotion,
  windmillMotion,
} from "./building-motion-material";
import { beamBetween, cutStoneBlock, extrudedGable, piece } from "./realm-kit-primitives";

export const REALM_BUILDING_FAMILIES = ["farm", "workshop", "barracks"] as const;
export type RealmBuildingFamily = (typeof REALM_BUILDING_FAMILIES)[number];

export const REALM_BUILDING_TIERS = [1, 2, 3, 4, 5] as const;
export type RealmBuildingTier = (typeof REALM_BUILDING_TIERS)[number];

const REALM_BUILDING_KIT_PREFIX = "procedural:realm-building:";

const PALETTE = {
  ...SHARED_PROP_PALETTE,
  soilDark: "#5b4024",
  soilRich: "#6e4f2d",
  wheatGold: "#deb042",
  wheatBright: "#f0cb62",
  wheatShade: "#bc8e2f",
  thatchLight: "#e0be80",
  plaster: "#e6dac2",
  plasterShade: "#d0c0a2",
  travertine: "#e1d7c4",
  travertineLight: "#efe7d8",
  travertineShade: "#c2b69f",
  alabaster: "#e7e6e0",
  alabasterLight: "#f4f3ee",
  alabasterShade: "#c6c8c3",
  rubbleLight: "#a79f8f",
  terracotta: "#ba5c32",
  terracottaShade: "#924422",
  terracottaLight: "#cf7246",
  slate: "#3d536a",
  slateShade: "#2b3d4f",
  slateLight: "#546d86",
  tealCrown: "#226564",
  canvas: "#f0e7d4",
  canvasShade: "#d9ccb2",
  crimson: "#a22c2a",
  crimsonDark: "#791f1e",
  bronze: "#aa7840",
  gold: "#d4aa4c",
  goldBright: "#e8c264",
  water: "#4c89a0",
  foliage: "#4f7a36",
  foliageLight: "#6d9a48",
  windowAmber: "#ffc058",
  forgeEmber: "#ff7e22",
  forgeCore: "#ffd66b",
} as const;

type BuildingTierBuilder = (parts: AnimatedKitParts) => void;

const BUILDING_BUILDERS = {
  farm: {
    1: buildFarmTier1,
    2: buildFarmTier2,
    3: buildFarmTier3,
    4: buildFarmTier4,
    5: buildFarmTier5,
  },
  workshop: {
    1: buildWorkshopTier1,
    2: buildWorkshopTier2,
    3: buildWorkshopTier3,
    4: buildWorkshopTier4,
    5: buildWorkshopTier5,
  },
  barracks: {
    1: buildBarracksTier1,
    2: buildBarracksTier2,
    3: buildBarracksTier3,
    4: buildBarracksTier4,
    5: buildBarracksTier5,
  },
} as const satisfies Record<RealmBuildingFamily, Record<RealmBuildingTier, BuildingTierBuilder>>;

export function realmBuildingKitPath(family: RealmBuildingFamily, tier: number): string {
  const clamped = clampTier(tier);
  return `${REALM_BUILDING_KIT_PREFIX}${family}:${clamped}`;
}

export function parseRealmBuildingKitPath(
  path: string,
): { readonly family: RealmBuildingFamily; readonly tier: RealmBuildingTier } | null {
  if (!path.startsWith(REALM_BUILDING_KIT_PREFIX)) return null;
  const [familyText, tierText, extra] = path.slice(REALM_BUILDING_KIT_PREFIX.length).split(":");
  if (extra !== undefined || !familyText || !tierText) return null;
  if (!isBuildingFamily(familyText) || !/^\d+$/.test(tierText)) return null;
  const tier = Number(tierText);
  if (!isBuildingTier(tier)) return null;
  return { family: familyText, tier };
}

export function isRealmBuildingKitPath(path: string): boolean {
  return parseRealmBuildingKitPath(path) !== null;
}

export function createRealmBuildingKit(family: RealmBuildingFamily, tier: RealmBuildingTier): GLTF {
  const parts: AnimatedKitParts = { masonry: [], glow: [] };
  BUILDING_BUILDERS[family][tier](parts);
  return assembleAnimatedHearthBuildingGltf(`realm-building-${family}-${tier}`, parts);
}

export function resolveRealmBuildingKit(path: string): GLTF | null {
  const parsed = parseRealmBuildingKitPath(path);
  return parsed ? createRealmBuildingKit(parsed.family, parsed.tier) : null;
}

function clampTier(tier: number): RealmBuildingTier {
  const rounded = Math.round(tier);
  if (rounded <= 1) return 1;
  if (rounded >= 5) return 5;
  return rounded as RealmBuildingTier;
}

function isBuildingFamily(value: string): value is RealmBuildingFamily {
  return (REALM_BUILDING_FAMILIES as readonly string[]).includes(value);
}

function isBuildingTier(value: number): value is RealmBuildingTier {
  return (REALM_BUILDING_TIERS as readonly number[]).includes(value);
}

function addPastureFenceArc(
  parts: AnimatedKitParts,
  points: readonly (readonly [number, number])[],
  height = 0.125,
): void {
  for (let segIdx = 0; segIdx < points.length - 1; segIdx++) {
    const from = points[segIdx]!;
    const to = points[segIdx + 1]!;
    const dx = to[0] - from[0];
    const dz = to[1] - from[1];
    const length = Math.hypot(dx, dz);
    const yaw = Math.atan2(dx, dz);
    const posts = Math.max(2, Math.round(length / 0.24));
    for (let i = 0; i <= posts; i++) {
      const t = i / posts;
      parts.masonry.push(
        piece(
          new BoxGeometry(0.032, height, 0.032),
          PALETTE.timberDark,
          from[0] + dx * t,
          height / 2,
          from[1] + dz * t,
        ),
      );
    }
    const mx = (from[0] + to[0]) / 2;
    const mz = (from[1] + to[1]) / 2;
    parts.masonry.push(
      piece(new BoxGeometry(0.02, 0.02, length), PALETTE.timber, mx, height * 0.42, mz, yaw),
      piece(new BoxGeometry(0.02, 0.02, length), PALETTE.timberLight, mx, height * 0.82, mz, yaw),
    );
  }
}

function addPalisadeArc(
  parts: AnimatedKitParts,
  points: readonly (readonly [number, number])[],
  wallHeight = 0.23,
): void {
  for (let segIdx = 0; segIdx < points.length - 1; segIdx++) {
    const from = points[segIdx]!;
    const to = points[segIdx + 1]!;
    const dx = to[0] - from[0];
    const dz = to[1] - from[1];
    const length = Math.hypot(dx, dz);
    const yaw = Math.atan2(dx, dz);
    const stakes = Math.max(4, Math.round(length / 0.075));
    for (let i = 0; i <= stakes; i++) {
      const t = i / stakes;
      const sx = from[0] + dx * t;
      const sz = from[1] + dz * t;
      const h = wallHeight + ((i + segIdx) % 3) * 0.02;
      parts.masonry.push(
        piece(
          new CylinderGeometry(0.024, 0.03, h, 7),
          (i + segIdx) % 2 === 0 ? PALETTE.timber : PALETTE.timberLight,
          sx,
          h / 2,
          sz,
        ),
        piece(new ConeGeometry(0.025, 0.052, 7), PALETTE.timberDark, sx, h + 0.026, sz),
      );
    }
    const mx = (from[0] + to[0]) / 2;
    const mz = (from[1] + to[1]) / 2;
    parts.masonry.push(
      piece(new BoxGeometry(0.026, 0.026, length + 0.01), PALETTE.timberDark, mx, wallHeight * 0.36, mz, yaw),
      piece(new BoxGeometry(0.026, 0.026, length + 0.01), PALETTE.timberDark, mx, wallHeight * 0.76, mz, yaw),
    );
  }
}

function addGabledHall(
  parts: AnimatedKitParts,
  options: {
    x: number;
    y?: number;
    z: number;
    width: number;
    depth: number;
    wallHeight: number;
    roofHeight: number;
    yaw?: number;
    wallColor: string;
    gableColor: string;
    footingColor: string;
    roofColor: string;
    roofShade: string;
    roofHighlight?: string;
    timberFramed?: boolean;
    glowWindows?: boolean;
    doorColor?: string;
  },
): void {
  const {
    x,
    y = 0,
    z,
    width,
    depth,
    wallHeight,
    roofHeight,
    yaw = 0,
    wallColor,
    gableColor,
    footingColor,
    roofColor,
    roofShade,
    roofHighlight = roofColor,
    timberFramed = true,
    glowWindows = false,
    doorColor = PALETTE.timberDark,
  } = options;
  const addLocal = (
    target: AnimatedKitPart[],
    geometry: BufferGeometry,
    color: string,
    lx = 0,
    ly = 0,
    lz = 0,
    lyaw = 0,
  ) => {
    geometry.rotateY(lyaw).translate(lx, ly, lz);
    geometry.rotateY(yaw).translate(x, y, z);
    target.push({ geometry, color });
  };

  const footingH = Math.min(0.068, wallHeight * 0.25);
  addLocal(parts.masonry, cutStoneBlock(width + 0.036, footingH, depth + 0.036), footingColor, 0, footingH / 2, 0);
  addLocal(
    parts.masonry,
    new BoxGeometry(width, wallHeight - footingH, depth),
    wallColor,
    0,
    footingH + (wallHeight - footingH) / 2,
    0,
  );
  addLocal(parts.masonry, extrudedGable(width, roofHeight * 0.92, depth), gableColor, 0, wallHeight, 0);

  if (timberFramed) {
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        addLocal(
          parts.masonry,
          new BoxGeometry(0.034, wallHeight, 0.034),
          PALETTE.timberDark,
          sx * (width / 2 - 0.005),
          wallHeight / 2,
          sz * (depth / 2 - 0.005),
        );
      }
      addLocal(
        parts.masonry,
        new BoxGeometry(0.026, 0.026, depth + 0.018),
        PALETTE.timberDark,
        sx * (width / 2 - 0.004),
        wallHeight - 0.012,
        0,
      );
      addLocal(
        parts.masonry,
        new BoxGeometry(0.024, 0.022, depth + 0.012),
        PALETTE.timber,
        sx * (width / 2 - 0.003),
        wallHeight * 0.56,
        0,
      );
    }
    for (const sz of [-1, 1]) {
      addLocal(
        parts.masonry,
        new BoxGeometry(width + 0.018, 0.026, 0.026),
        PALETTE.timberDark,
        0,
        wallHeight - 0.012,
        sz * (depth / 2 - 0.004),
      );
      addLocal(
        parts.masonry,
        new BoxGeometry(width + 0.012, 0.022, 0.022),
        PALETTE.timber,
        0,
        wallHeight * 0.54,
        sz * (depth / 2 - 0.003),
      );
      addLocal(
        parts.masonry,
        new BoxGeometry(0.022, roofHeight * 0.62, 0.024),
        PALETTE.timberDark,
        0,
        wallHeight + roofHeight * 0.34,
        sz * (depth / 2 + 0.002),
      );
    }
  }

  const overhangX = width + 0.095;
  const overhangZ = depth + 0.095;
  const halfSpan = overhangX / 2;
  const slopeLength = Math.hypot(halfSpan, roofHeight);
  const slopeAngle = Math.atan2(roofHeight, halfSpan);
  for (const side of [-1, 1]) {
    const basePlane = new BoxGeometry(slopeLength + 0.025, 0.036, overhangZ).rotateZ(-side * slopeAngle);
    addLocal(
      parts.masonry,
      basePlane,
      side === -1 ? roofColor : roofShade,
      side * (halfSpan * 0.5),
      wallHeight + roofHeight * 0.48,
      0,
    );
    const upperCourse = new BoxGeometry(slopeLength * 0.62, 0.024, overhangZ - 0.012).rotateZ(-side * slopeAngle);
    addLocal(
      parts.masonry,
      upperCourse,
      side === -1 ? roofHighlight : roofColor,
      side * (halfSpan * 0.34),
      wallHeight + roofHeight * 0.68,
      0,
    );
    const eaveTrim = new BoxGeometry(0.026, 0.028, overhangZ + 0.014).rotateZ(-side * slopeAngle);
    addLocal(parts.masonry, eaveTrim, PALETTE.timberDark, side * (halfSpan * 0.96), wallHeight + 0.01, 0);
  }
  addLocal(
    parts.masonry,
    new CylinderGeometry(0.024, 0.024, overhangZ + 0.03, 8).rotateX(Math.PI / 2),
    roofShade,
    0,
    wallHeight + roofHeight - 0.004,
    0,
  );
  const doorW = Math.min(0.115, width * 0.34);
  const doorH = Math.min(0.165, wallHeight * 0.64);
  addLocal(
    parts.masonry,
    new BoxGeometry(doorW + 0.032, doorH + 0.022, 0.028),
    footingColor,
    0,
    doorH / 2 + 0.011,
    depth / 2 + 0.006,
  );
  addLocal(parts.masonry, new BoxGeometry(doorW, doorH, 0.034), doorColor, 0, doorH / 2, depth / 2 + 0.01);
  addLocal(
    parts.masonry,
    new CylinderGeometry(doorW / 2, doorW / 2, 0.036, 8).rotateX(Math.PI / 2),
    doorColor,
    0,
    doorH,
    depth / 2 + 0.01,
  );

  if (glowWindows) {
    addLocal(
      parts.masonry,
      new BoxGeometry(0.088, 0.084, 0.024),
      PALETTE.timberDark,
      0,
      wallHeight + roofHeight * 0.34,
      depth / 2 + 0.004,
    );
    addLocal(
      parts.glow,
      new BoxGeometry(0.064, 0.062, 0.028),
      PALETTE.windowAmber,
      0,
      wallHeight + roofHeight * 0.34,
      depth / 2 + 0.008,
    );
    for (const sx of [-1, 1]) {
      addLocal(
        parts.masonry,
        new BoxGeometry(0.024, 0.088, 0.094),
        PALETTE.timberDark,
        sx * (width / 2 + 0.004),
        wallHeight * 0.64,
        0,
      );
      addLocal(
        parts.glow,
        new BoxGeometry(0.028, 0.066, 0.072),
        PALETTE.windowAmber,
        sx * (width / 2 + 0.007),
        wallHeight * 0.64,
        0,
      );
    }
  }
}

function addRoundTower(
  parts: AnimatedKitParts,
  options: {
    x: number;
    y?: number;
    z: number;
    radiusBottom: number;
    radiusTop: number;
    shaftHeight: number;
    roofHeight: number;
    wallColor: string;
    bandColor: string;
    roofColor: string;
    finialColor?: string;
    segments?: number;
    glowWindow?: boolean;
  },
): void {
  const {
    x,
    y = 0,
    z,
    radiusBottom,
    radiusTop,
    shaftHeight,
    roofHeight,
    wallColor,
    bandColor,
    roofColor,
    finialColor = PALETTE.gold,
    segments = 10,
    glowWindow = false,
  } = options;
  parts.masonry.push(
    piece(
      new CylinderGeometry(radiusBottom + 0.02, radiusBottom + 0.036, 0.065, segments),
      PALETTE.rubbleDark,
      x,
      y + 0.0325,
      z,
    ),
    piece(new CylinderGeometry(radiusTop, radiusBottom, shaftHeight, segments), wallColor, x, y + shaftHeight / 2, z),
    piece(
      new CylinderGeometry(radiusTop + 0.022, radiusTop + 0.022, 0.03, segments),
      bandColor,
      x,
      y + shaftHeight - 0.02,
      z,
    ),
    piece(
      new CylinderGeometry(
        (radiusTop + radiusBottom) * 0.5 + 0.015,
        (radiusTop + radiusBottom) * 0.5 + 0.015,
        0.024,
        segments,
      ),
      bandColor,
      x,
      y + shaftHeight * 0.52,
      z,
    ),
    piece(new ConeGeometry(radiusTop + 0.058, roofHeight, segments), roofColor, x, y + shaftHeight + roofHeight / 2, z),
    piece(new OctahedronGeometry(0.03, 0), finialColor, x, y + shaftHeight + roofHeight + 0.02, z),
  );
  if (glowWindow) {
    parts.masonry.push(
      piece(new BoxGeometry(0.072, 0.1, 0.026), PALETTE.timberDark, x, y + shaftHeight * 0.66, z + radiusTop - 0.004),
    );
    parts.glow.push(
      piece(new BoxGeometry(0.052, 0.08, 0.03), PALETTE.windowAmber, x, y + shaftHeight * 0.66, z + radiusTop),
    );
  }
}

function addSquareTower(
  parts: AnimatedKitParts,
  options: {
    x: number;
    y?: number;
    z: number;
    size: number;
    height: number;
    wallColor: string;
    trimColor: string;
    roofColor?: string;
    roofHeight?: number;
    crenelated?: boolean;
    goldBand?: boolean;
    glowSlits?: boolean;
  },
): void {
  const {
    x,
    y = 0,
    z,
    size,
    height,
    wallColor,
    trimColor,
    roofColor,
    roofHeight = 0.24,
    crenelated = true,
    goldBand = false,
    glowSlits = false,
  } = options;
  const plinthH = 0.072;
  parts.masonry.push(
    piece(cutStoneBlock(size + 0.048, plinthH, size + 0.048), PALETTE.rubbleDark, x, y + plinthH / 2, z),
    piece(new BoxGeometry(size, height, size), wallColor, x, y + height / 2, z),
    piece(cutStoneBlock(size + 0.058, 0.044, size + 0.058), trimColor, x, y + height + 0.022, z),
  );
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      parts.masonry.push(
        piece(
          new BoxGeometry(0.042, height, 0.042),
          trimColor,
          x + sx * (size / 2 - 0.008),
          y + height / 2,
          z + sz * (size / 2 - 0.008),
        ),
      );
    }
  }
  if (goldBand) {
    parts.masonry.push(piece(new BoxGeometry(size + 0.04, 0.026, size + 0.04), PALETTE.gold, x, y + height * 0.72, z));
  }
  if (crenelated) {
    const half = size / 2 + 0.008;
    for (const offset of [-half * 0.62, 0, half * 0.62]) {
      for (const side of [-1, 1]) {
        parts.masonry.push(
          piece(cutStoneBlock(0.056, 0.068, 0.046), trimColor, x + offset, y + height + 0.076, z + side * half),
          piece(cutStoneBlock(0.046, 0.068, 0.056), trimColor, x + side * half, y + height + 0.076, z + offset),
        );
      }
    }
  }
  if (roofColor) {
    parts.masonry.push(
      piece(
        new ConeGeometry(size * 0.72, roofHeight, 4),
        roofColor,
        x,
        y + height + 0.048 + roofHeight / 2,
        z,
        Math.PI / 4,
      ),
      piece(new OctahedronGeometry(0.034, 0), PALETTE.goldBright, x, y + height + 0.048 + roofHeight + 0.022, z),
    );
  }
  if (glowSlits) {
    parts.glow.push(
      piece(new BoxGeometry(0.042, 0.11, 0.022), PALETTE.windowAmber, x, y + height * 0.64, z + size / 2 + 0.006),
      piece(new BoxGeometry(0.022, 0.095, 0.042), PALETTE.windowAmber, x + size / 2 + 0.006, y + height * 0.64, z),
    );
  }
}

function addWindmillSails(
  parts: AnimatedKitParts,
  options: {
    x: number;
    y: number;
    z: number;
    radius: number;
    frameColor?: string;
    sailColor?: string;
    tilt?: number;
    speed?: number;
  },
): void {
  const {
    x,
    y,
    z,
    radius,
    frameColor = PALETTE.timberDark,
    sailColor = PALETTE.canvas,
    tilt = 0.42,
    speed = 1.25,
  } = options;
  const rotor = windmillMotion(x, y, speed);
  parts.masonry.push(
    piece(new CylinderGeometry(0.046, 0.052, 0.068, 8).rotateX(Math.PI / 2), PALETTE.iron, x, y, z),
    piece(new CylinderGeometry(0.026, 0.026, 0.088, 8).rotateX(Math.PI / 2), PALETTE.gold, x, y, z + 0.014),
  );
  for (let i = 0; i < 4; i++) {
    const angle = tilt + (i * Math.PI) / 2;
    const spar = new BoxGeometry(radius, 0.024, 0.022).translate(radius / 2, 0, 0).rotateZ(angle);
    addMotionPiece(parts.masonry, spar, frameColor, rotor, x, y, z + 0.024);
    const sailLen = radius * 0.74;
    const sailW = radius * 0.25;
    const sail = new BoxGeometry(sailLen, sailW, 0.012).translate(radius * 0.56, sailW * 0.44, 0.01).rotateZ(angle);
    addMotionPiece(parts.masonry, sail, i % 2 === 0 ? sailColor : PALETTE.canvasShade, rotor, x, y, z + 0.024);
    const midBar = new BoxGeometry(0.016, sailW + 0.018, 0.018)
      .translate(radius * 0.56, sailW * 0.44, 0.012)
      .rotateZ(angle);
    addMotionPiece(parts.masonry, midBar, frameColor, rotor, x, y, z + 0.024);
    const tipBar = new BoxGeometry(0.016, sailW + 0.018, 0.018)
      .translate(radius * 0.91, sailW * 0.44, 0.012)
      .rotateZ(angle);
    addMotionPiece(parts.masonry, tipBar, frameColor, rotor, x, y, z + 0.024);
  }
}

function addWheatBed(parts: AnimatedKitParts, x: number, z: number, width: number, depth: number, yaw = 0): void {
  const sway = wheatMotion(0.024, 0.016);
  const rows = Math.max(3, Math.round(depth / 0.08));
  for (let i = 0; i < rows; i++) {
    const rz = -depth / 2 + ((i + 0.5) / rows) * depth;
    const furrow = new BoxGeometry(width, 0.022, 0.052).translate(0, 0.011, rz).rotateY(yaw).translate(x, 0, z);
    parts.masonry.push({ geometry: furrow, color: i % 2 === 0 ? PALETTE.soilDark : PALETTE.soilRich });
    const stalkH = 0.092 + (i % 2) * 0.02;
    const wheat = new BoxGeometry(width - 0.02, stalkH, 0.044, 3, 2, 1)
      .translate(0, 0.016 + stalkH / 2, rz)
      .rotateY(yaw)
      .translate(x, 0, z);
    parts.masonry.push({
      geometry: wheat,
      color: i % 2 === 0 ? PALETTE.wheatGold : PALETTE.wheatBright,
      motion: sway,
    });
  }
}

function addHayBale(parts: AnimatedKitParts, x: number, z: number, yaw = 0): void {
  parts.masonry.push(
    piece(new CylinderGeometry(0.052, 0.052, 0.115, 8).rotateZ(Math.PI / 2), PALETTE.wheatShade, x, 0.054, z, yaw),
    piece(new CylinderGeometry(0.054, 0.054, 0.014, 8).rotateZ(Math.PI / 2), PALETTE.timber, x, 0.054, z, yaw),
  );
}

function addOrchardTree(parts: AnimatedKitParts, x: number, z: number, scale = 1): void {
  parts.masonry.push(
    piece(new CylinderGeometry(0.022 * scale, 0.034 * scale, 0.15 * scale, 6), PALETTE.timberDark, x, 0.075 * scale, z),
    piece(new SphereGeometry(0.095 * scale, 7, 5), PALETTE.foliage, x, 0.18 * scale, z),
    piece(
      new SphereGeometry(0.072 * scale, 7, 5),
      PALETTE.foliageLight,
      x + 0.028 * scale,
      0.22 * scale,
      z + 0.02 * scale,
    ),
  );
}

function addChimneyStack(
  parts: AnimatedKitParts,
  options: {
    x: number;
    y?: number;
    z: number;
    width: number;
    height: number;
    stoneColor?: string;
    bandColor?: string;
    glowHearth?: boolean;
  },
): void {
  const {
    x,
    y = 0,
    z,
    width,
    height,
    stoneColor = PALETTE.rubble,
    bandColor = PALETTE.iron,
    glowHearth = true,
  } = options;
  const hearthH = Math.min(0.24, height * 0.42);
  parts.masonry.push(
    piece(cutStoneBlock(width * 1.5, hearthH, width * 1.4), PALETTE.rubbleDark, x, y + hearthH / 2, z),
    piece(new BoxGeometry(width, height - hearthH, width), stoneColor, x, y + hearthH + (height - hearthH) / 2, z),
    piece(cutStoneBlock(width + 0.044, 0.036, width + 0.044), PALETTE.rubbleDark, x, y + height + 0.018, z),
    piece(new BoxGeometry(width + 0.024, 0.024, width + 0.024), bandColor, x, y + height * 0.72, z),
  );
  if (glowHearth) {
    parts.masonry.push(
      piece(
        new BoxGeometry(width * 0.96, hearthH * 0.64, 0.028),
        PALETTE.iron,
        x,
        y + hearthH * 0.36,
        z + width * 0.69,
      ),
    );
    parts.glow.push(
      piece(
        new BoxGeometry(width * 0.72, hearthH * 0.48, 0.034),
        PALETTE.forgeEmber,
        x,
        y + hearthH * 0.36,
        z + width * 0.71,
      ),
      piece(
        new BoxGeometry(width * 0.44, hearthH * 0.28, 0.04),
        PALETTE.forgeCore,
        x,
        y + hearthH * 0.32,
        z + width * 0.72,
      ),
    );
  }
  addChimneySmoke(parts.masonry, x, y + height + 0.055, z, 0.036);
}

function addAnvilStation(parts: AnimatedKitParts, x: number, z: number): void {
  parts.masonry.push(
    piece(new CylinderGeometry(0.054, 0.064, 0.11, 7), PALETTE.timberDark, x, 0.055, z),
    piece(new BoxGeometry(0.11, 0.042, 0.052), PALETTE.iron, x, 0.132, z),
    piece(new ConeGeometry(0.028, 0.075, 5).rotateZ(-Math.PI / 2), PALETTE.steel, x + 0.075, 0.138, z),
    piece(new CylinderGeometry(0.048, 0.044, 0.1, 7), PALETTE.timber, x - 0.13, 0.05, z + 0.05),
    piece(new CylinderGeometry(0.04, 0.04, 0.015, 7), PALETTE.water, x - 0.13, 0.098, z + 0.05),
  );
}

function addCraneArm(parts: AnimatedKitParts, x: number, z: number, mastHeight: number, yaw = 0): void {
  const sway = clothMotion(x, z, 0.045);
  const addLocal = (geometry: BufferGeometry, color: string, animated = false) => {
    geometry.rotateY(yaw).translate(x, 0, z);
    parts.masonry.push(animated ? { geometry, color, motion: sway } : { geometry, color });
  };
  addLocal(new CylinderGeometry(0.065, 0.082, 0.08, 7).translate(0, 0.04, 0), PALETTE.rubbleDark);
  addLocal(new BoxGeometry(0.054, mastHeight, 0.054).translate(0, mastHeight / 2, 0), PALETTE.timberDark);
  addLocal(
    beamBetween(new Vector3(0, mastHeight * 0.88, 0), new Vector3(0.3, mastHeight + 0.08, 0), 0.038),
    PALETTE.timber,
  );
  addLocal(
    beamBetween(new Vector3(0, mastHeight * 0.48, 0), new Vector3(0.18, mastHeight * 0.94, 0), 0.028),
    PALETTE.timberLight,
  );
  addLocal(new CylinderGeometry(0.008, 0.008, 0.22, 5).translate(0.27, mastHeight - 0.05, 0), PALETTE.iron, true);
  addLocal(cutStoneBlock(0.095, 0.09, 0.095).translate(0.27, mastHeight - 0.2, 0), PALETTE.timberLight, true);
}

function addWaterwheel(parts: AnimatedKitParts, x: number, y: number, z: number, radius: number): void {
  parts.masonry.push(
    piece(new BoxGeometry(0.12, 0.055, radius * 2.05), PALETTE.rubbleDark, x, 0.0275, z),
    piece(new BoxGeometry(0.08, 0.022, radius * 1.96), PALETTE.water, x, 0.06, z),
    piece(new TorusGeometry(radius, 0.022, 6, 14).rotateY(Math.PI / 2), PALETTE.timberDark, x, y, z),
    piece(new CylinderGeometry(0.046, 0.046, 0.09, 8).rotateZ(Math.PI / 2), PALETTE.iron, x, y, z),
  );
  for (let i = 0; i < 6; i++) {
    const a = (i * Math.PI) / 3;
    parts.masonry.push(
      piece(new BoxGeometry(0.022, radius * 2, 0.022).rotateX(a), PALETTE.timber, x, y, z),
      piece(
        new BoxGeometry(0.072, 0.046, 0.02).translate(0, radius + 0.01, 0).rotateX(a),
        PALETTE.timberLight,
        x,
        y,
        z,
      ),
    );
  }
}

function addBrazier(parts: AnimatedKitParts, x: number, z: number): void {
  parts.masonry.push(
    piece(new CylinderGeometry(0.036, 0.048, 0.095, 7), PALETTE.rubbleDark, x, 0.0475, z),
    piece(new CylinderGeometry(0.058, 0.034, 0.042, 7), PALETTE.iron, x, 0.11, z),
  );
  parts.glow.push(piece(new OctahedronGeometry(0.042, 0), PALETTE.forgeEmber, x, 0.15, z));
}

function addFirewoodStack(parts: AnimatedKitParts, x: number, z: number, yaw = 0): void {
  for (let row = 0; row < 2; row++) {
    for (let col = 0; col < 3 - row; col++) {
      const log = new CylinderGeometry(0.024, 0.024, 0.16, 6).rotateZ(Math.PI / 2);
      log
        .translate(0, 0.024 + row * 0.04, (col - (2 - row) / 2) * 0.05)
        .rotateY(yaw)
        .translate(x, 0, z);
      parts.masonry.push({ geometry: log, color: row === 0 ? PALETTE.timberDark : PALETTE.timberLight });
    }
  }
}

function buildFarmTier1(parts: AnimatedKitParts): void {
  addPastureFenceArc(parts, [
    [-0.56, 0.26],
    [-0.58, -0.22],
    [-0.12, -0.54],
  ]);
  addWheatBed(parts, -0.26, 0.16, 0.34, 0.38, 0.08);
  addWheatBed(parts, 0.24, 0.28, 0.28, 0.24, -0.06);
  addGabledHall(parts, {
    x: 0.22,
    z: -0.16,
    width: 0.36,
    depth: 0.36,
    wallHeight: 0.24,
    roofHeight: 0.23,
    yaw: -0.14,
    wallColor: PALETTE.plaster,
    gableColor: PALETTE.plasterShade,
    footingColor: PALETTE.rubble,
    roofColor: PALETTE.thatch,
    roofShade: PALETTE.thatchShade,
    roofHighlight: PALETTE.thatchLight,
    glowWindows: true,
  });
  addRoundTower(parts, {
    x: -0.24,
    z: -0.24,
    radiusBottom: 0.14,
    radiusTop: 0.1,
    shaftHeight: 0.44,
    roofHeight: 0.16,
    wallColor: PALETTE.timberLight,
    bandColor: PALETTE.timberDark,
    roofColor: PALETTE.thatchShade,
    finialColor: PALETTE.timberDark,
    segments: 8,
  });
  addWindmillSails(parts, { x: -0.24, y: 0.39, z: -0.11, radius: 0.24, speed: 1.35 });
  addHayBale(parts, 0.42, 0.12, 0.35);
  addWoodBarrel(parts.masonry, -0.02, 0.36, 0.048, 0.105);
  addCornerFieldstones(parts.masonry, 0.02, -0.04, 0.56, 0.48, 5);
}

function buildFarmTier2(parts: AnimatedKitParts): void {
  addPastureFenceArc(parts, [
    [-0.6, 0.28],
    [-0.6, -0.24],
    [0, -0.62],
    [0.56, -0.24],
  ]);
  addWheatBed(parts, -0.3, 0.2, 0.34, 0.36, 0.06);
  addWheatBed(parts, 0.28, 0.24, 0.3, 0.32, -0.06);
  parts.masonry.push(
    piece(cutStoneBlock(0.1, 0.055, 0.44), PALETTE.rubble, 0, 0.0275, 0.22),
    piece(new BoxGeometry(0.062, 0.02, 0.4), PALETTE.water, 0, 0.056, 0.22),
  );
  addGabledHall(parts, {
    x: 0.16,
    z: -0.2,
    width: 0.46,
    depth: 0.38,
    wallHeight: 0.3,
    roofHeight: 0.28,
    wallColor: PALETTE.plaster,
    gableColor: PALETTE.plasterShade,
    footingColor: PALETTE.rubbleDark,
    roofColor: PALETTE.terracotta,
    roofShade: PALETTE.terracottaShade,
    roofHighlight: PALETTE.terracottaLight,
    glowWindows: true,
  });
  addRoundTower(parts, {
    x: -0.28,
    z: -0.22,
    radiusBottom: 0.16,
    radiusTop: 0.115,
    shaftHeight: 0.58,
    roofHeight: 0.2,
    wallColor: PALETTE.plaster,
    bandColor: PALETTE.timberDark,
    roofColor: PALETTE.slate,
    finialColor: PALETTE.gold,
    segments: 8,
  });
  addWindmillSails(parts, { x: -0.28, y: 0.52, z: -0.08, radius: 0.31, speed: 1.25 });
  addHayBale(parts, 0.44, 0.02, -0.3);
  addWoodBarrel(parts.masonry, -0.08, 0.04, 0.048, 0.11);
  addCornerFieldstones(parts.masonry, 0, 0, 0.62, 0.54, 6);
}

function buildFarmTier3(parts: AnimatedKitParts): void {
  addPastureFenceArc(parts, [
    [-0.62, 0.3],
    [-0.62, -0.26],
    [0, -0.64],
    [0.62, -0.26],
  ]);
  addWheatBed(parts, -0.3, 0.24, 0.34, 0.32, 0.05);
  addWheatBed(parts, 0.28, 0.26, 0.32, 0.28, -0.05);
  addGabledHall(parts, {
    x: 0.18,
    z: -0.16,
    width: 0.44,
    depth: 0.38,
    wallHeight: 0.34,
    roofHeight: 0.28,
    wallColor: PALETTE.travertine,
    gableColor: PALETTE.travertineShade,
    footingColor: PALETTE.rubbleDark,
    roofColor: PALETTE.terracotta,
    roofShade: PALETTE.terracottaShade,
    roofHighlight: PALETTE.terracottaLight,
    glowWindows: true,
  });
  addRoundTower(parts, {
    x: -0.28,
    z: -0.2,
    radiusBottom: 0.19,
    radiusTop: 0.135,
    shaftHeight: 0.76,
    roofHeight: 0.28,
    wallColor: PALETTE.travertine,
    bandColor: PALETTE.timberDark,
    roofColor: PALETTE.slate,
    glowWindow: true,
  });
  addWindmillSails(parts, { x: -0.28, y: 0.68, z: -0.03, radius: 0.38, speed: 1.15 });
  addRoundTower(parts, {
    x: 0.46,
    z: -0.26,
    radiusBottom: 0.125,
    radiusTop: 0.12,
    shaftHeight: 0.46,
    roofHeight: 0.18,
    wallColor: PALETTE.rubble,
    bandColor: PALETTE.timber,
    roofColor: PALETTE.thatch,
  });
  addOrchardTree(parts, -0.46, -0.02, 0.9);
  addHayBale(parts, 0.04, 0.34, 0.2);
}

function buildFarmTier4(parts: AnimatedKitParts): void {
  addWheatBed(parts, -0.32, 0.28, 0.32, 0.28, 0.06);
  addWheatBed(parts, 0.32, 0.28, 0.32, 0.28, -0.06);
  addOrchardTree(parts, -0.5, -0.02, 0.95);
  addOrchardTree(parts, 0.5, -0.02, 0.95);
  addOrchardTree(parts, 0, 0.42, 0.85);
  addGabledHall(parts, {
    x: 0.08,
    z: -0.16,
    width: 0.48,
    depth: 0.4,
    wallHeight: 0.4,
    roofHeight: 0.3,
    wallColor: PALETTE.travertine,
    gableColor: PALETTE.travertineLight,
    footingColor: PALETTE.rubbleDark,
    roofColor: PALETTE.terracotta,
    roofShade: PALETTE.terracottaShade,
    roofHighlight: PALETTE.terracottaLight,
    glowWindows: true,
  });
  addRoundTower(parts, {
    x: -0.32,
    z: -0.24,
    radiusBottom: 0.2,
    radiusTop: 0.145,
    shaftHeight: 0.92,
    roofHeight: 0.32,
    wallColor: PALETTE.travertine,
    bandColor: PALETTE.gold,
    roofColor: PALETTE.slate,
    glowWindow: true,
  });
  addWindmillSails(parts, { x: -0.32, y: 0.82, z: -0.05, radius: 0.44, speed: 1.05 });
  addRoundTower(parts, {
    x: 0.4,
    z: -0.26,
    radiusBottom: 0.145,
    radiusTop: 0.14,
    shaftHeight: 0.58,
    roofHeight: 0.22,
    wallColor: PALETTE.travertineLight,
    bandColor: PALETTE.bronze,
    roofColor: PALETTE.terracotta,
  });
  addRoundTower(parts, {
    x: 0.14,
    z: -0.46,
    radiusBottom: 0.125,
    radiusTop: 0.12,
    shaftHeight: 0.54,
    roofHeight: 0.2,
    wallColor: PALETTE.travertine,
    bandColor: PALETTE.bronze,
    roofColor: PALETTE.terracottaShade,
  });
  addCornerFieldstones(parts.masonry, 0, -0.08, 0.62, 0.56, 8);
}

function buildFarmTier5(parts: AnimatedKitParts): void {
  addWheatBed(parts, -0.34, 0.32, 0.28, 0.26, 0.12);
  addWheatBed(parts, 0.34, 0.32, 0.28, 0.26, -0.12);
  addOrchardTree(parts, -0.52, -0.04, 0.92);
  addOrchardTree(parts, 0.52, -0.04, 0.92);
  for (const side of [-1, 1]) {
    addGabledHall(parts, {
      x: side * 0.34,
      z: -0.22,
      width: 0.3,
      depth: 0.4,
      wallHeight: 0.38,
      roofHeight: 0.26,
      yaw: side * -0.16,
      wallColor: PALETTE.alabaster,
      gableColor: PALETTE.travertineLight,
      footingColor: PALETTE.travertineShade,
      roofColor: PALETTE.terracotta,
      roofShade: PALETTE.terracottaShade,
      roofHighlight: PALETTE.terracottaLight,
      glowWindows: true,
    });
  }
  addRoundTower(parts, {
    x: 0,
    z: -0.12,
    radiusBottom: 0.24,
    radiusTop: 0.175,
    shaftHeight: 1.12,
    roofHeight: 0.42,
    wallColor: PALETTE.alabaster,
    bandColor: PALETTE.gold,
    roofColor: PALETTE.tealCrown,
    finialColor: PALETTE.goldBright,
    segments: 8,
    glowWindow: true,
  });
  addWindmillSails(parts, {
    x: 0,
    y: 0.96,
    z: 0.1,
    radius: 0.5,
    frameColor: PALETTE.gold,
    sailColor: PALETTE.canvas,
    speed: 0.95,
  });
  addBrazier(parts, -0.18, 0.5);
  addBrazier(parts, 0.18, 0.5);
  addCornerFieldstones(parts.masonry, 0, -0.06, 0.64, 0.58, 8);
}

function buildWorkshopTier1(parts: AnimatedKitParts): void {
  addGabledHall(parts, {
    x: 0.16,
    z: -0.14,
    width: 0.4,
    depth: 0.38,
    wallHeight: 0.26,
    roofHeight: 0.22,
    wallColor: PALETTE.plaster,
    gableColor: PALETTE.plasterShade,
    footingColor: PALETTE.rubbleDark,
    roofColor: PALETTE.slate,
    roofShade: PALETTE.slateShade,
    roofHighlight: PALETTE.slateLight,
    glowWindows: true,
  });
  addChimneyStack(parts, { x: -0.22, z: -0.2, width: 0.14, height: 0.56, glowHearth: true });
  parts.masonry.push(
    piece(new BoxGeometry(0.32, 0.036, 0.32).rotateZ(0.22), PALETTE.slateShade, -0.24, 0.24, 0.04),
    piece(new BoxGeometry(0.036, 0.26, 0.036), PALETTE.timberDark, -0.36, 0.13, 0.16),
    piece(new BoxGeometry(0.036, 0.26, 0.036), PALETTE.timberDark, -0.12, 0.13, 0.16),
  );
  addAnvilStation(parts, 0.22, 0.26);
  addWeaponRack(parts.masonry, -0.22, 0.34, 0.24);
  addFirewoodStack(parts, 0.44, 0.08, -0.25);
  addCornerFieldstones(parts.masonry, 0, 0, 0.56, 0.5, 5);
}

function buildWorkshopTier2(parts: AnimatedKitParts): void {
  addGabledHall(parts, {
    x: 0.14,
    z: -0.18,
    width: 0.48,
    depth: 0.42,
    wallHeight: 0.32,
    roofHeight: 0.27,
    wallColor: PALETTE.rubbleLight,
    gableColor: PALETTE.plasterShade,
    footingColor: PALETTE.rubbleDark,
    roofColor: PALETTE.slate,
    roofShade: PALETTE.slateShade,
    roofHighlight: PALETTE.slateLight,
    glowWindows: true,
  });
  addChimneyStack(parts, { x: -0.24, z: -0.24, width: 0.16, height: 0.76, glowHearth: true });
  parts.masonry.push(
    piece(new BoxGeometry(0.3, 0.036, 0.32).rotateZ(0.24), PALETTE.timberDark, -0.26, 0.26, 0.02),
    piece(new BoxGeometry(0.16, 0.075, 0.14), PALETTE.iron, -0.32, 0.0375, 0.26),
  );
  addAnvilStation(parts, 0.2, 0.26);
  addWeaponRack(parts.masonry, -0.12, 0.36, 0.12);
  addFlutteringPennant(parts.masonry, {
    x: 0.42,
    y: 0,
    z: -0.12,
    poleHeight: 0.62,
    clothColor: PALETTE.terracotta,
    trimColor: PALETTE.steel,
  });
  addFirewoodStack(parts, 0.44, 0.18, -0.4);
}

function buildWorkshopTier3(parts: AnimatedKitParts): void {
  addGabledHall(parts, {
    x: -0.02,
    z: -0.16,
    width: 0.6,
    depth: 0.44,
    wallHeight: 0.44,
    roofHeight: 0.32,
    wallColor: PALETTE.travertine,
    gableColor: PALETTE.plaster,
    footingColor: PALETTE.rubbleDark,
    roofColor: PALETTE.slate,
    roofShade: PALETTE.slateShade,
    roofHighlight: PALETTE.slateLight,
    glowWindows: true,
  });
  parts.masonry.push(
    piece(new BoxGeometry(0.26, 0.1, 0.16), PALETTE.timberDark, -0.02, 0.76, -0.16),
    piece(new BoxGeometry(0.3, 0.034, 0.2), PALETTE.slateShade, -0.02, 0.82, -0.16),
  );
  addChimneyStack(parts, {
    x: -0.36,
    z: -0.28,
    width: 0.15,
    height: 0.98,
    bandColor: PALETTE.bronze,
    glowHearth: true,
  });
  addChimneyStack(parts, {
    x: 0.32,
    z: -0.28,
    width: 0.14,
    height: 0.88,
    bandColor: PALETTE.bronze,
    glowHearth: false,
  });
  addCraneArm(parts, 0.28, 0.24, 0.56, -2.5);
  addAnvilStation(parts, -0.18, 0.28);
  addWoodBarrel(parts.masonry, -0.42, 0.18, 0.052, 0.12);
  addCornerFieldstones(parts.masonry, 0, -0.04, 0.62, 0.56, 6);
}

function buildWorkshopTier4(parts: AnimatedKitParts): void {
  addGabledHall(parts, {
    x: -0.08,
    z: -0.16,
    width: 0.6,
    depth: 0.48,
    wallHeight: 0.5,
    roofHeight: 0.34,
    wallColor: PALETTE.travertine,
    gableColor: PALETTE.travertineShade,
    footingColor: PALETTE.rubbleDark,
    roofColor: PALETTE.slate,
    roofShade: PALETTE.slateShade,
    roofHighlight: PALETTE.slateLight,
    glowWindows: true,
  });
  parts.masonry.push(
    piece(new BoxGeometry(0.36, 0.14, 0.24), PALETTE.travertineShade, -0.08, 0.86, -0.16),
    piece(new BoxGeometry(0.4, 0.04, 0.28), PALETTE.slateShade, -0.08, 0.94, -0.16),
  );
  parts.glow.push(
    piece(new BoxGeometry(0.28, 0.07, 0.255), PALETTE.forgeCore, -0.08, 0.86, -0.16),
    piece(new BoxGeometry(0.18, 0.14, 0.03), PALETTE.forgeEmber, -0.08, 0.14, 0.09),
  );
  addChimneyStack(parts, {
    x: -0.4,
    z: -0.28,
    width: 0.16,
    height: 1.2,
    stoneColor: PALETTE.travertineShade,
    bandColor: PALETTE.gold,
    glowHearth: true,
  });
  addChimneyStack(parts, {
    x: 0.22,
    z: -0.34,
    width: 0.15,
    height: 1.1,
    stoneColor: PALETTE.travertineShade,
    bandColor: PALETTE.gold,
    glowHearth: false,
  });
  addWaterwheel(parts, 0.36, 0.28, 0.06, 0.22);
  addCraneArm(parts, -0.28, 0.28, 0.62, -0.4);
  addAnvilStation(parts, 0.06, 0.34);
  addCornerFieldstones(parts.masonry, 0, -0.04, 0.64, 0.58, 7);
}

function buildWorkshopTier5(parts: AnimatedKitParts): void {
  for (const side of [-1, 1]) {
    addGabledHall(parts, {
      x: side * 0.36,
      z: -0.16,
      width: 0.28,
      depth: 0.42,
      wallHeight: 0.4,
      roofHeight: 0.24,
      wallColor: PALETTE.travertine,
      gableColor: PALETTE.travertineLight,
      footingColor: PALETTE.rubbleDark,
      roofColor: PALETTE.slate,
      roofShade: PALETTE.slateShade,
      roofHighlight: PALETTE.slateLight,
      glowWindows: true,
    });
    addChimneyStack(parts, {
      x: side * 0.34,
      z: -0.42,
      width: 0.13,
      height: 1.24,
      stoneColor: PALETTE.rubble,
      bandColor: PALETTE.gold,
      glowHearth: false,
    });
  }
  parts.masonry.push(
    piece(new CylinderGeometry(0.32, 0.36, 0.08, 8), PALETTE.rubbleDark, 0, 0.04, -0.1),
    piece(new CylinderGeometry(0.28, 0.33, 0.82, 8), PALETTE.alabaster, 0, 0.46, -0.1),
    piece(new CylinderGeometry(0.31, 0.31, 0.044, 8), PALETTE.gold, 0, 0.88, -0.1),
    piece(new CylinderGeometry(0.33, 0.33, 0.036, 8), PALETTE.bronze, 0, 0.5, -0.1),
    piece(new SphereGeometry(0.28, 10, 7, 0, Math.PI * 2, 0, Math.PI * 0.55), PALETTE.bronze, 0, 0.89, -0.1),
    piece(new CylinderGeometry(0.08, 0.11, 0.18, 8), PALETTE.slate, 0, 1.22, -0.1),
    piece(new ConeGeometry(0.095, 0.22, 8), PALETTE.goldBright, 0, 1.42, -0.1),
  );
  for (let i = 0; i < 4; i++) {
    const yaw = (i * Math.PI) / 2;
    parts.masonry.push(
      piece(new TorusGeometry(0.285, 0.016, 5, 12, Math.PI).rotateY(yaw), PALETTE.gold, 0, 0.89, -0.1),
    );
  }
  parts.glow.push(
    piece(new BoxGeometry(0.18, 0.2, 0.04), PALETTE.forgeEmber, 0, 0.2, 0.21),
    piece(new BoxGeometry(0.11, 0.12, 0.048), PALETTE.forgeCore, 0, 0.18, 0.22),
    piece(new CylinderGeometry(0.09, 0.09, 0.08, 8), PALETTE.forgeCore, 0, 1.21, -0.1),
    piece(new BoxGeometry(0.07, 0.12, 0.03), PALETTE.windowAmber, 0, 0.68, 0.19),
  );
  addCraneArm(parts, -0.32, 0.28, 0.58, -0.35);
  addAnvilStation(parts, 0.28, 0.3);
  addBrazier(parts, -0.18, 0.5);
  addBrazier(parts, 0.18, 0.5);
}

function buildBarracksTier1(parts: AnimatedKitParts): void {
  addPalisadeArc(
    parts,
    [
      [-0.58, 0.12],
      [-0.56, -0.32],
      [0, -0.58],
      [0.54, -0.32],
    ],
    0.2,
  );
  addGabledHall(parts, {
    x: -0.14,
    z: -0.16,
    width: 0.44,
    depth: 0.38,
    wallHeight: 0.26,
    roofHeight: 0.24,
    wallColor: PALETTE.plaster,
    gableColor: PALETTE.plasterShade,
    footingColor: PALETTE.rubbleDark,
    roofColor: PALETTE.terracotta,
    roofShade: PALETTE.terracottaShade,
    roofHighlight: PALETTE.terracottaLight,
    glowWindows: true,
  });
  addSquareTower(parts, {
    x: 0.26,
    z: -0.16,
    size: 0.22,
    height: 0.42,
    wallColor: PALETTE.rubble,
    trimColor: PALETTE.timberDark,
    crenelated: true,
  });
  addFlutteringPennant(parts.masonry, {
    x: 0.26,
    y: 0.44,
    z: -0.16,
    poleHeight: 0.24,
    clothColor: PALETTE.crimson,
    trimColor: PALETTE.gold,
  });
  addWeaponRack(parts.masonry, -0.26, 0.28, 0.24);
  addTrainingDummy(parts.masonry, 0.24, 0.28);
  addWoodBarrel(parts.masonry, 0.04, 0.32, 0.048, 0.11);
  addCornerFieldstones(parts.masonry, 0, -0.04, 0.56, 0.5, 5);
}

function buildBarracksTier2(parts: AnimatedKitParts): void {
  addPalisadeArc(
    parts,
    [
      [-0.6, 0.18],
      [-0.58, -0.34],
      [0, -0.6],
      [0.58, -0.34],
    ],
    0.24,
  );
  addGabledHall(parts, {
    x: -0.1,
    z: -0.18,
    width: 0.52,
    depth: 0.42,
    wallHeight: 0.34,
    roofHeight: 0.26,
    wallColor: PALETTE.rubbleLight,
    gableColor: PALETTE.plasterShade,
    footingColor: PALETTE.rubbleDark,
    roofColor: PALETTE.terracotta,
    roofShade: PALETTE.terracottaShade,
    roofHighlight: PALETTE.terracottaLight,
    glowWindows: true,
  });
  addSquareTower(parts, {
    x: 0.3,
    z: -0.16,
    size: 0.25,
    height: 0.56,
    wallColor: PALETTE.rubble,
    trimColor: PALETTE.timberDark,
    roofColor: PALETTE.slate,
    roofHeight: 0.22,
    crenelated: true,
    glowSlits: true,
  });
  addFlutteringPennant(parts.masonry, {
    x: -0.36,
    y: 0,
    z: -0.22,
    poleHeight: 0.72,
    clothColor: PALETTE.crimson,
    trimColor: PALETTE.gold,
  });
  addWeaponRack(parts.masonry, -0.26, 0.26, 0.22);
  addTrainingDummy(parts.masonry, 0.24, 0.28);
  addWoodBarrel(parts.masonry, 0.02, 0.32, 0.052, 0.12);
}

function buildBarracksTier3(parts: AnimatedKitParts): void {
  addGabledHall(parts, {
    x: -0.12,
    z: -0.18,
    width: 0.56,
    depth: 0.44,
    wallHeight: 0.44,
    roofHeight: 0.28,
    wallColor: PALETTE.travertine,
    gableColor: PALETTE.travertineShade,
    footingColor: PALETTE.rubbleDark,
    roofColor: PALETTE.terracotta,
    roofShade: PALETTE.terracottaShade,
    roofHighlight: PALETTE.terracottaLight,
    glowWindows: true,
  });
  addSquareTower(parts, {
    x: 0.32,
    z: -0.18,
    size: 0.28,
    height: 0.84,
    wallColor: PALETTE.travertine,
    trimColor: PALETTE.travertineLight,
    crenelated: true,
    glowSlits: true,
  });
  addFlutteringPennant(parts.masonry, {
    x: 0.32,
    y: 0.88,
    z: -0.18,
    poleHeight: 0.3,
    clothColor: PALETTE.crimson,
    trimColor: PALETTE.gold,
  });
  addWeaponRack(parts.masonry, -0.28, 0.26, 0.2);
  addTrainingDummy(parts.masonry, 0.22, 0.28);
  addWoodBarrel(parts.masonry, -0.02, 0.34, 0.052, 0.12);
  addCornerFieldstones(parts.masonry, 0, -0.04, 0.62, 0.56, 7);
}

function buildBarracksTier4(parts: AnimatedKitParts): void {
  addGabledHall(parts, {
    x: 0,
    z: -0.24,
    width: 0.66,
    depth: 0.42,
    wallHeight: 0.48,
    roofHeight: 0.3,
    wallColor: PALETTE.alabaster,
    gableColor: PALETTE.alabasterShade,
    footingColor: PALETTE.rubbleDark,
    roofColor: PALETTE.slate,
    roofShade: PALETTE.slateShade,
    roofHighlight: PALETTE.slateLight,
    glowWindows: true,
  });
  for (const side of [-1, 1]) {
    addSquareTower(parts, {
      x: side * 0.36,
      z: -0.06,
      size: 0.26,
      height: 0.94,
      wallColor: PALETTE.alabaster,
      trimColor: PALETTE.alabasterLight,
      roofColor: PALETTE.slate,
      roofHeight: 0.28,
      crenelated: true,
      goldBand: true,
      glowSlits: true,
    });
    addBrazier(parts, side * 0.22, 0.46);
  }
  addFlutteringPennant(parts.masonry, {
    x: -0.36,
    y: 0.94,
    z: 0.08,
    poleHeight: 0.3,
    clothColor: PALETTE.crimson,
    trimColor: PALETTE.goldBright,
  });
  addFlutteringPennant(parts.masonry, {
    x: 0.36,
    y: 0.94,
    z: 0.08,
    poleHeight: 0.3,
    clothColor: PALETTE.crimson,
    trimColor: PALETTE.goldBright,
  });
  addWeaponRack(parts.masonry, -0.24, 0.24, 0.18);
  addTrainingDummy(parts.masonry, 0.22, 0.26);
}

function buildBarracksTier5(parts: AnimatedKitParts): void {
  for (const side of [-1, 1]) {
    addGabledHall(parts, {
      x: side * 0.34,
      z: -0.2,
      width: 0.28,
      depth: 0.42,
      wallHeight: 0.44,
      roofHeight: 0.24,
      wallColor: PALETTE.alabaster,
      gableColor: PALETTE.alabasterLight,
      footingColor: PALETTE.alabasterShade,
      roofColor: PALETTE.slate,
      roofShade: PALETTE.slateShade,
      roofHighlight: PALETTE.slateLight,
      glowWindows: true,
    });
    addRoundTower(parts, {
      x: side * 0.4,
      z: 0.16,
      radiusBottom: 0.15,
      radiusTop: 0.135,
      shaftHeight: 0.72,
      roofHeight: 0.28,
      wallColor: PALETTE.alabaster,
      bandColor: PALETTE.gold,
      roofColor: PALETTE.slate,
      finialColor: PALETTE.goldBright,
      segments: 8,
    });
    addFlutteringPennant(parts.masonry, {
      x: side * 0.4,
      y: 0.72,
      z: 0.3,
      poleHeight: 0.34,
      clothColor: PALETTE.crimson,
      trimColor: PALETTE.goldBright,
    });
    addBrazier(parts, side * 0.22, 0.46);
  }
  addSquareTower(parts, {
    x: 0,
    z: -0.14,
    size: 0.38,
    height: 1.08,
    wallColor: PALETTE.alabasterLight,
    trimColor: PALETTE.alabaster,
    roofColor: PALETTE.slate,
    roofHeight: 0.4,
    crenelated: true,
    goldBand: true,
    glowSlits: true,
  });
  addWeaponRack(parts.masonry, 0, 0.34, 0);
  addCornerFieldstones(parts.masonry, 0, -0.04, 0.64, 0.56, 8);
}
