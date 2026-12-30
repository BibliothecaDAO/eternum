import { rankName, RealmLevels } from "@bibliothecadao/types";
import {
  BoxGeometry,
  BufferGeometry,
  ConeGeometry,
  CylinderGeometry,
  ExtrudeGeometry,
  Float32BufferAttribute,
  OctahedronGeometry,
  Shape,
  SphereGeometry,
  TorusGeometry,
} from "three";
import { type Material, Mesh } from "three";
import type { GLTF } from "three/addons/loaders/GLTFLoader.js";
import { words } from "@/ui/design-system/kit/words";
import { createProcgenGiltMaterial } from "./procgen-masonry-material";
import {
  cutStoneBlock,
  dressKitGltf,
  type KitParts,
  piece,
  REALM_KIT_LEVELS,
  type RealmKitBlueprint,
  type RealmKitGeometry,
  type RealmKitSides,
  emptyRealmKit,
  type RealmPerimeter,
  type WallSegment,
} from "./realm-kit-primitives";

const DEVCON_REALM_VARIANTS = ["devcon", "golden"] as const;
export type DevconRealmVariant = (typeof DEVCON_REALM_VARIANTS)[number];

const DEVCON_REALM_KIT_PREFIX = "procedural:devcon-realm:";

const DEVCON_SKIN_NAMES = {
  get devcon() {
    return words.cosmetics.devcon;
  },
  get golden() {
    return words.cosmetics.goldenDevcon;
  },
} as const satisfies Record<DevconRealmVariant, string>;

interface DevconPalette {
  readonly wall: string;
  readonly wallShade: string;
  readonly trim: string;
  readonly trimLight: string;
  readonly roof: string;
  readonly gold: string;
  readonly timber: string;
  readonly door: string;
  readonly window: string;
  readonly canvas: string;
  readonly water: string;
  readonly banner: string;
  readonly crystal: string;
}

const DEVCON_PALETTES = {
  devcon: {
    wall: "#c65f3e",
    wallShade: "#a84b31",
    trim: "#efe6d2",
    trimLight: "#f6f0e2",
    roof: "#1f8a83",
    gold: "#d9a640",
    timber: "#6b4228",
    door: "#5a3520",
    window: "#2c3f6e",
    canvas: "#e2b649",
    water: "#3f90c8",
    banner: "#1d2b5e",
    crystal: "#a9a0ff",
  },
  golden: {
    wall: "#e6d2a6",
    wallShade: "#d4bd8f",
    trim: "#f1e6cc",
    trimLight: "#f8f1e0",
    roof: "#e9a826",
    gold: "#e9a826",
    timber: "#7a5032",
    door: "#5a3520",
    window: "#2c3f6e",
    canvas: "#e9c45e",
    water: "#3f90c8",
    banner: "#1d2b5e",
    crystal: "#a9a0ff",
  },
} as const satisfies Record<DevconRealmVariant, DevconPalette>;

const DEVCON_REALM_BUILDERS = {
  [RealmLevels.Settlement]: buildDevconSettlement,
  [RealmLevels.City]: buildDevconCity,
  [RealmLevels.Kingdom]: buildDevconKingdom,
  [RealmLevels.Empire]: buildDevconEmpire,
} as const satisfies Record<RealmLevels, (kit: RealmKitSides, palette: DevconPalette) => void>;

const FORT_OUTLINE: readonly (readonly [number, number])[] = [
  [-0.22, 0.64],
  [-0.56, 0.64],
  [-0.7, 0.44],
  [-0.7, -0.4],
  [-0.52, -0.66],
  [0.52, -0.66],
  [0.7, -0.4],
  [0.7, 0.44],
  [0.56, 0.64],
  [0.22, 0.64],
];

const FORT_PERIMETER: RealmPerimeter = {
  side: { from: FORT_OUTLINE[2]!, to: FORT_OUTLINE[3]! },
  corner: FORT_OUTLINE[3]!,
  gateZ: 0.64,
};

const FORT_WALLS: readonly WallSegment[] = FORT_OUTLINE.slice(0, -1).map((from, index) => ({
  from,
  to: FORT_OUTLINE[index + 1]!,
}));

const WALL_THICKNESS = 0.1;
const GATE_Z = FORT_PERIMETER.gateZ;

export function devconRealmKitPath(variant: DevconRealmVariant, level: RealmLevels): string {
  return `${DEVCON_REALM_KIT_PREFIX}${variant}:${level}`;
}

export const DEVCON_REALM_ASSETS = DEVCON_REALM_VARIANTS.flatMap((variant) =>
  REALM_KIT_LEVELS.map((level) => ({
    id: variant === "golden" ? `devcon-golden-${level}` : `devcon-${level}`,
    label: `${DEVCON_SKIN_NAMES[variant]} · ${rankName(level)}`,
    level,
    wonder: false as const,
    devcon: variant,
    path: devconRealmKitPath(variant, level),
  })),
);

export function parseDevconRealmKitPath(path: string): { variant: DevconRealmVariant; level: RealmLevels } | null {
  if (!path.startsWith(DEVCON_REALM_KIT_PREFIX)) return null;
  const [variantText, levelText, extra] = path.slice(DEVCON_REALM_KIT_PREFIX.length).split(":");
  const variant = DEVCON_REALM_VARIANTS.find((each) => each === variantText);
  const level = REALM_KIT_LEVELS.find((rank) => String(rank) === levelText);
  return extra === undefined && variant && level !== undefined ? { variant, level } : null;
}

export function devconRealmKitBlueprint(variant: DevconRealmVariant, level: RealmLevels): RealmKitBlueprint {
  const kit = emptyRealmKit();
  DEVCON_REALM_BUILDERS[level](kit, DEVCON_PALETTES[variant]);
  return {
    ...kit,
    perimeter: FORT_PERIMETER,
    dress: (geometry): GLTF => dressDevconKit(`devcon-realm-${variant}-${level}`, geometry, variant),
  };
}

function dressDevconKit(name: string, geometry: RealmKitGeometry, variant: DevconRealmVariant): GLTF {
  const gltf = dressKitGltf(name, geometry);
  if (variant !== "golden") return gltf;
  const masonry = gltf.scene.children.find(
    (child): child is Mesh => child instanceof Mesh && child.name.endsWith(":masonry"),
  )!;
  (masonry.material as Material).dispose();
  masonry.material = createProcgenGiltMaterial();
  return gltf;
}

function buildDevconSettlement(kit: RealmKitSides, palette: DevconPalette): void {
  addFortWall(kit.wall, palette, { height: 0.32, merlonEvery: 0.2 });
  addCornerPiers(kit.wall, palette, { height: 0.4, width: 0.17 });
  addGate(kit.wall, palette, { height: 0.42, width: 0.36, steps: 2 });

  addPlasterHouse(kit.keep, palette, { x: -0.22, z: -0.2, width: 0.4, depth: 0.32, height: 0.3 });
  addPlasterHouse(kit.keep, palette, { x: 0.3, z: 0.02, width: 0.24, depth: 0.22, height: 0.22 });
  addCanvasShade(kit.keep, palette, { x: -0.06, z: 0.18, width: 0.32, depth: 0.22, height: 0.26 });
  addWatchKiosk(kit.keep, palette, { x: 0.28, z: -0.3 });
  addStair(kit.keep, palette.wall, { x: -0.5, z: 0.12, y: 0, width: 0.12, rise: 0.3, steps: 6, yaw: Math.PI });
  addCrates(kit.keep, palette, 0.22, 0.36);
  addEthBanner(kit.keep, palette, { x: -0.38, z: 0.44, y: 0, poleHeight: 0.62 });
}

function buildDevconCity(kit: RealmKitSides, palette: DevconPalette): void {
  addFortWall(kit.wall, palette, { height: 0.38, merlonEvery: 0.16 });
  addCornerPiers(kit.wall, palette, { height: 0.46, width: 0.17 });
  addGate(kit.wall, palette, { height: 0.48, width: 0.4, steps: 3 });

  addTier(kit.keep, palette, {
    width: 0.82,
    depth: 0.6,
    y: 0,
    height: 0.26,
    z: -0.1,
    color: palette.wall,
    merlons: true,
  });
  addHall(kit.keep, palette, { width: 0.58, depth: 0.4, y: 0.26, height: 0.34, z: -0.14, windows: 3 });
  addHipRoof(kit.keep, palette, { x: 0, z: -0.14, y: 0.6, halfX: 0.38, halfZ: 0.28, height: 0.4 });
  addPavilion(kit.keep, palette, { x: -0.33, z: 0.12, y: 0.26, size: 0.16, postHeight: 0.16, roofHeight: 0.16 });
  addPavilion(kit.keep, palette, { x: 0.33, z: 0.12, y: 0.26, size: 0.16, postHeight: 0.16, roofHeight: 0.16 });
  addPool(kit.keep, palette, { x: 0, z: 0.4, width: 0.3, depth: 0.14 });
  addStair(kit.keep, palette.trim, { x: 0, z: 0.25, y: 0, width: 0.18, rise: 0.26, steps: 6, yaw: 0 });
  addEthBanner(kit.keep, palette, { x: 0.2, z: 0.02, y: 0.26, poleHeight: 0.62 });
}

function buildDevconKingdom(kit: RealmKitSides, palette: DevconPalette): void {
  addFortWall(kit.wall, palette, { height: 0.42, merlonEvery: 0.15 });
  addCornerPiers(kit.wall, palette, { height: 0.52, width: 0.18 });
  addGate(kit.wall, palette, { height: 0.54, width: 0.42, steps: 3 });

  addTier(kit.keep, palette, {
    width: 0.86,
    depth: 0.72,
    y: 0,
    height: 0.32,
    z: -0.08,
    color: palette.wall,
    merlons: true,
  });
  addTier(kit.keep, palette, {
    width: 0.62,
    depth: 0.52,
    y: 0.32,
    height: 0.32,
    z: -0.12,
    color: palette.wall,
    merlons: false,
  });
  addArchRow(kit.keep, palette, { y: 0.4, z: 0.14, span: 0.44, count: 3, size: 0.08 });
  addBalustrade(kit.keep, palette.trimLight, { x: 0, z: 0.15, y: 0.64, length: 0.62 });
  addHall(kit.keep, palette, { width: 0.4, depth: 0.32, y: 0.64, height: 0.6, z: -0.14, windows: 3 });
  addHipRoof(kit.keep, palette, { x: 0, z: -0.14, y: 1.24, halfX: 0.31, halfZ: 0.26, height: 0.48 });
  for (const side of [-1, 1]) {
    addRoofedTower(kit.keep, palette, { x: side * 0.33, z: 0.12, y: 0.32, size: 0.15, height: 0.5, roofHeight: 0.24 });
    addPavilion(kit.keep, palette, {
      x: side * 0.24,
      z: -0.34,
      y: 0.64,
      size: 0.12,
      postHeight: 0.14,
      roofHeight: 0.14,
    });
  }
  addStair(kit.keep, palette.trim, { x: 0, z: 0.4, y: 0, width: 0.18, rise: 0.32, steps: 7, yaw: 0 });
  addEthBanner(kit.keep, palette, { x: -0.36, z: -0.3, y: 0.32, poleHeight: 0.66 });
}

function buildDevconEmpire(kit: RealmKitSides, palette: DevconPalette): void {
  addFortWall(kit.wall, palette, { height: 0.5, merlonEvery: 0.14 });
  addCornerPiers(kit.wall, palette, { height: 0.62, width: 0.19 });
  addGate(kit.wall, palette, { height: 0.64, width: 0.46, steps: 4 });

  addTier(kit.keep, palette, {
    width: 0.92,
    depth: 0.8,
    y: 0,
    height: 0.4,
    z: -0.06,
    color: palette.wall,
    merlons: true,
  });
  addTier(kit.keep, palette, {
    width: 0.7,
    depth: 0.6,
    y: 0.4,
    height: 0.36,
    z: -0.1,
    color: palette.wall,
    merlons: true,
  });
  addArchRow(kit.keep, palette, { y: 0.48, z: 0.2, span: 0.52, count: 4, size: 0.08 });
  addTier(kit.keep, palette, {
    width: 0.5,
    depth: 0.44,
    y: 0.76,
    height: 0.34,
    z: -0.12,
    color: palette.wall,
    merlons: true,
  });
  addColonnade(kit.keep, palette, { width: 0.44, depth: 0.36, y: 1.1, height: 0.44, z: -0.12 });
  addHipRoof(kit.keep, palette, { x: 0, z: -0.12, y: 1.54, halfX: 0.44, halfZ: 0.37, height: 0.36 });
  addHall(kit.keep, palette, { width: 0.28, depth: 0.24, y: 1.76, height: 0.26, z: -0.12, windows: 1 });
  addHipRoof(kit.keep, palette, { x: 0, z: -0.12, y: 2.02, halfX: 0.27, halfZ: 0.23, height: 0.54 });
  for (const side of [-1, 1]) {
    addPavilion(kit.keep, palette, { x: side * 0.38, z: 0.26, y: 0.4, size: 0.13, postHeight: 0.16, roofHeight: 0.16 });
    addPavilion(kit.keep, palette, {
      x: side * 0.28,
      z: 0.12,
      y: 0.76,
      size: 0.12,
      postHeight: 0.15,
      roofHeight: 0.15,
    });
  }
  addStair(kit.keep, palette.trim, { x: 0, z: 0.46, y: 0, width: 0.2, rise: 0.4, steps: 9, yaw: 0 });
  addStair(kit.keep, palette.trim, { x: 0, z: 0.25, y: 0.4, width: 0.16, rise: 0.36, steps: 8, yaw: 0 });
  addEthBanner(kit.keep, palette, { x: -0.38, z: -0.36, y: 0.4, poleHeight: 0.74 });
  addEthBanner(kit.keep, palette, { x: 0.38, z: -0.36, y: 0.4, poleHeight: 0.74 });
}

function addFortWall(parts: KitParts, palette: DevconPalette, options: { height: number; merlonEvery: number }): void {
  const { height, merlonEvery } = options;
  for (const { from, to } of FORT_WALLS) {
    const dx = to[0] - from[0];
    const dz = to[1] - from[1];
    const length = Math.hypot(dx, dz);
    const yaw = Math.atan2(dx, dz);
    const at = (t: number) => [from[0] + dx * t, from[1] + dz * t] as const;
    const [mx, mz] = at(0.5);
    parts.masonry.push(
      piece(cutStoneBlock(WALL_THICKNESS + 0.03, 0.07, length + 0.02), palette.wallShade, mx, 0.035, mz, yaw),
      piece(cutStoneBlock(WALL_THICKNESS, height, length + 0.02), palette.wall, mx, height / 2, mz, yaw),
      piece(cutStoneBlock(WALL_THICKNESS + 0.03, 0.034, length + 0.03), palette.trim, mx, height + 0.01, mz, yaw),
    );
    const buttresses = Math.max(1, Math.round(length / 0.3));
    for (let b = 0; b < buttresses; b++) {
      const [bx, bz] = at((b + 0.5) / buttresses);
      parts.masonry.push(
        piece(cutStoneBlock(WALL_THICKNESS + 0.05, height * 0.72, 0.08), palette.wallShade, bx, height * 0.36, bz, yaw),
        piece(cutStoneBlock(WALL_THICKNESS + 0.06, 0.026, 0.09), palette.trim, bx, height * 0.72, bz, yaw),
      );
    }
    const merlons = Math.max(2, Math.floor(length / merlonEvery));
    for (let m = 0; m < merlons; m++) {
      const [px, pz] = at((m + 0.5) / merlons);
      parts.masonry.push(
        piece(cutStoneBlock(WALL_THICKNESS + 0.01, 0.07, 0.07), palette.trim, px, height + 0.06, pz, yaw),
      );
    }
  }
}

function addCornerPiers(parts: KitParts, palette: DevconPalette, options: { height: number; width: number }): void {
  const { height, width } = options;
  for (const [px, pz] of FORT_OUTLINE) {
    parts.masonry.push(
      piece(cutStoneBlock(width + 0.03, 0.08, width + 0.03), palette.wallShade, px, 0.04, pz),
      piece(cutStoneBlock(width, height, width), palette.wall, px, height / 2, pz),
      piece(cutStoneBlock(width + 0.03, 0.036, width + 0.03), palette.trim, px, height + 0.012, pz),
    );
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        parts.masonry.push(
          piece(
            cutStoneBlock(0.05, 0.06, 0.05),
            palette.trim,
            px + sx * width * 0.34,
            height + 0.056,
            pz + sz * width * 0.34,
          ),
        );
      }
    }
  }
}

function addGate(
  parts: KitParts,
  palette: DevconPalette,
  options: { height: number; width: number; steps: number },
): void {
  const { height, width, steps } = options;
  const depth = 0.18;
  const faceZ = GATE_Z + depth / 2;
  const doorHeight = Math.min(0.26, height * 0.6);
  parts.masonry.push(
    piece(cutStoneBlock(width, height, depth), palette.wall, 0, height / 2, GATE_Z),
    piece(cutStoneBlock(width + 0.04, 0.04, depth + 0.04), palette.trim, 0, height + 0.014, GATE_Z),
    piece(
      cutStoneBlock(width * 0.62, doorHeight + 0.05, 0.03),
      palette.trim,
      0,
      (doorHeight + 0.05) / 2,
      faceZ + 0.006,
    ),
    piece(
      new BoxGeometry(width * 0.42, doorHeight - 0.03, 0.02),
      palette.door,
      0,
      (doorHeight - 0.03) / 2,
      faceZ + 0.018,
    ),
    piece(
      new TorusGeometry(width * 0.21, 0.018, 6, 14, Math.PI),
      palette.trimLight,
      0,
      doorHeight - 0.03,
      faceZ + 0.02,
    ),
  );
  for (const sx of [-0.25, 0, 0.25]) {
    parts.masonry.push(
      piece(new SphereGeometry(0.008, 5, 4), palette.gold, sx * width * 0.42, doorHeight * 0.45, faceZ + 0.03),
    );
  }
  for (const mx of [-1, 0, 1]) {
    parts.masonry.push(
      piece(cutStoneBlock(0.07, 0.07, 0.07), palette.trim, mx * width * 0.36, height + 0.06, faceZ - 0.03),
    );
  }
  const rise = 0.035;
  const stepDepth = 0.05;
  for (let step = 0; step < steps; step++) {
    parts.masonry.push(
      piece(
        cutStoneBlock(width * 0.5 + (steps - step) * 0.02, rise * (step + 1), stepDepth),
        palette.trim,
        0,
        (rise * (step + 1)) / 2,
        faceZ + 0.04 + (steps - step - 1) * stepDepth,
      ),
    );
  }
}

function addTier(
  parts: KitParts,
  palette: DevconPalette,
  options: { width: number; depth: number; y: number; height: number; z: number; color: string; merlons: boolean },
): void {
  const { width, depth, y, height, z, color, merlons } = options;
  parts.masonry.push(
    piece(cutStoneBlock(width, height, depth), color, 0, y + height / 2, z),
    piece(cutStoneBlock(width + 0.03, 0.03, depth + 0.03), palette.trimLight, 0, y + height + 0.008, z),
  );
  if (!merlons) return;
  const top = y + height + 0.05;
  const count = Math.max(3, Math.round(width / 0.11));
  for (let m = 0; m < count; m++) {
    const x = -width / 2 + (width * (m + 0.5)) / count;
    parts.masonry.push(piece(cutStoneBlock(0.055, 0.06, 0.05), palette.trim, x, top, z + depth / 2 - 0.02));
  }
  const rows = Math.max(2, Math.round(depth / 0.12));
  for (const side of [-1, 1]) {
    for (let m = 0; m < rows; m++) {
      const mz = z - depth / 2 + (depth * (m + 0.5)) / rows;
      parts.masonry.push(piece(cutStoneBlock(0.05, 0.06, 0.055), palette.trim, side * (width / 2 - 0.02), top, mz));
    }
  }
}

function addHall(
  parts: KitParts,
  palette: DevconPalette,
  options: { width: number; depth: number; y: number; height: number; z: number; windows: number },
): void {
  const { width, depth, y, height, z, windows } = options;
  parts.masonry.push(
    piece(cutStoneBlock(width, height, depth), palette.trim, 0, y + height / 2, z),
    piece(cutStoneBlock(width + 0.02, 0.026, depth + 0.02), palette.wall, 0, y + height * 0.62, z),
  );
  const size = Math.min(0.08, height * 0.3);
  addArchRow(parts, palette, { y: y + height * 0.12, z: z + depth / 2, span: width * 0.66, count: windows, size });
}

function addArchRow(
  parts: KitParts,
  palette: DevconPalette,
  options: { y: number; z: number; span: number; count: number; size: number },
): void {
  const { y, z, span, count, size } = options;
  for (let index = 0; index < count; index++) {
    const x = count === 1 ? 0 : -span / 2 + (span * index) / (count - 1);
    parts.masonry.push(
      piece(new BoxGeometry(size, size * 1.2, 0.016), palette.window, x, y + size * 0.6, z + 0.004),
      piece(
        new CylinderGeometry(size / 2, size / 2, 0.016, 10, 1, false, -Math.PI / 2, Math.PI).rotateX(Math.PI / 2),
        palette.window,
        x,
        y + size * 1.2,
        z + 0.004,
      ),
      piece(new TorusGeometry(size / 2 + 0.008, 0.008, 5, 10, Math.PI), palette.trimLight, x, y + size * 1.2, z + 0.01),
    );
  }
}

function addColonnade(
  parts: KitParts,
  palette: DevconPalette,
  options: { width: number; depth: number; y: number; height: number; z: number },
): void {
  const { width, depth, y, height, z } = options;
  parts.masonry.push(
    piece(cutStoneBlock(width * 0.72, height, depth * 0.66), palette.trim, 0, y + height / 2, z),
    piece(cutStoneBlock(width + 0.03, 0.03, depth + 0.03), palette.wall, 0, y + height - 0.015, z),
  );
  addArchRow(parts, palette, { y: y + 0.05, z: z + depth * 0.33, span: width * 0.4, count: 3, size: 0.08 });
  for (const sx of [-1, -0.34, 0.34, 1]) {
    for (const sz of [-1, 1]) {
      parts.masonry.push(
        piece(
          new CylinderGeometry(0.018, 0.022, height - 0.03, 8),
          palette.trimLight,
          (sx * width) / 2.1,
          y + (height - 0.03) / 2,
          z + (sz * depth) / 2.1,
        ),
      );
    }
  }
  addBalustrade(parts, palette.door, { x: 0, z: z + depth / 2 + 0.01, y, length: width });
  parts.glow.push(
    piece(new BoxGeometry(width * 0.5, 0.012, 0.012), palette.gold, 0, y + height - 0.05, z + depth * 0.34),
  );
}

function addHipRoof(
  parts: KitParts,
  palette: DevconPalette,
  options: { x: number; z: number; y: number; halfX: number; halfZ: number; height: number },
): void {
  const { x, z, y, halfX, halfZ, height } = options;
  parts.masonry.push(
    piece(pagodaRoofGeometry(halfX, halfZ, height), palette.roof, x, y, z),
    piece(cutStoneBlock(halfX * 2 - 0.05, 0.02, halfZ * 2 - 0.05), palette.gold, x, y + 0.002, z),
  );
  addFinial(parts, palette, x, y + height, z, Math.max(0.022, halfX * 0.12));
}

function addPavilion(
  parts: KitParts,
  palette: DevconPalette,
  options: { x: number; z: number; y: number; size: number; postHeight: number; roofHeight: number },
): void {
  const { x, z, y, size, postHeight, roofHeight } = options;
  const half = size / 2;
  parts.masonry.push(
    piece(cutStoneBlock(size * 0.78, postHeight, size * 0.78), palette.trim, x, y + postHeight / 2, z),
  );
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      parts.masonry.push(
        piece(
          new CylinderGeometry(0.011, 0.013, postHeight, 6),
          palette.trimLight,
          x + sx * half * 0.9,
          y + postHeight / 2,
          z + sz * half * 0.9,
        ),
      );
    }
  }
  parts.masonry.push(
    piece(pagodaRoofGeometry(half + 0.025, half + 0.025, roofHeight), palette.roof, x, y + postHeight, z),
  );
  addFinial(parts, palette, x, y + postHeight + roofHeight, z, 0.016);
}

function addRoofedTower(
  parts: KitParts,
  palette: DevconPalette,
  options: { x: number; z: number; y: number; size: number; height: number; roofHeight: number },
): void {
  const { x, z, y, size, height, roofHeight } = options;
  parts.masonry.push(
    piece(cutStoneBlock(size, height, size), palette.wall, x, y + height / 2, z),
    piece(cutStoneBlock(size + 0.03, 0.03, size + 0.03), palette.trim, x, y + height * 0.55, z),
    piece(cutStoneBlock(size + 0.03, 0.03, size + 0.03), palette.trim, x, y + height + 0.01, z),
  );
  addArchRow(parts, palette, { y: y + height * 0.66, z: z + size / 2, span: 0, count: 1, size: 0.06 });
  parts.masonry.push(
    piece(pagodaRoofGeometry(size / 2 + 0.04, size / 2 + 0.04, roofHeight), palette.roof, x, y + height + 0.025, z),
  );
  addFinial(parts, palette, x, y + height + 0.025 + roofHeight, z, 0.02);
}

function addWatchKiosk(parts: KitParts, palette: DevconPalette, options: { x: number; z: number }): void {
  const { x, z } = options;
  parts.masonry.push(piece(cutStoneBlock(0.16, 0.32, 0.16), palette.wall, x, 0.16, z));
  addPavilion(parts, palette, { x, z, y: 0.32, size: 0.15, postHeight: 0.13, roofHeight: 0.16 });
}

function addFinial(parts: KitParts, palette: DevconPalette, x: number, y: number, z: number, radius: number): void {
  parts.masonry.push(
    piece(new SphereGeometry(radius, 8, 6), palette.gold, x, y + radius * 0.6, z),
    piece(new ConeGeometry(radius * 0.45, radius * 2.2, 6), palette.gold, x, y + radius * 2.4, z),
  );
}

function addPlasterHouse(
  parts: KitParts,
  palette: DevconPalette,
  options: { x: number; z: number; width: number; depth: number; height: number },
): void {
  const { x, z, width, depth, height } = options;
  const face = z + depth / 2;
  parts.masonry.push(
    piece(cutStoneBlock(width, height, depth), palette.trim, x, height / 2, z),
    piece(cutStoneBlock(width + 0.03, 0.03, depth + 0.03), palette.wall, x, height + 0.012, z),
    piece(new BoxGeometry(0.07, 0.13, 0.012), palette.door, x - width * 0.18, 0.065, face + 0.006),
    piece(new BoxGeometry(0.06, 0.05, 0.012), palette.window, x + width * 0.2, 0.15, face + 0.006),
    piece(new BoxGeometry(width + 0.06, 0.016, 0.1), palette.timber, x, height * 0.72, face + 0.05),
  );
  for (const sx of [-1, 1]) {
    parts.masonry.push(
      piece(
        new BoxGeometry(0.016, height * 0.72, 0.016),
        palette.timber,
        x + (sx * (width + 0.04)) / 2,
        (height * 0.72) / 2,
        face + 0.09,
      ),
    );
  }
  for (const sx of [-1, 0, 1]) {
    parts.masonry.push(
      piece(cutStoneBlock(0.05, 0.05, 0.05), palette.wall, x + sx * width * 0.36, height + 0.05, z - depth * 0.3),
    );
  }
}

function addCanvasShade(
  parts: KitParts,
  palette: DevconPalette,
  options: { x: number; z: number; width: number; depth: number; height: number },
): void {
  const { x, z, width, depth, height } = options;
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const postHeight = sz < 0 ? height : height * 0.82;
      parts.masonry.push(
        piece(
          new CylinderGeometry(0.009, 0.011, postHeight, 6),
          palette.timber,
          x + (sx * width) / 2,
          postHeight / 2,
          z + (sz * depth) / 2,
        ),
      );
    }
  }
  const tilt = Math.atan2(height * 0.18, depth);
  parts.masonry.push(
    piece(new BoxGeometry(width + 0.02, 0.008, depth + 0.03).rotateX(tilt), palette.canvas, x, height * 0.91, z),
    piece(new BoxGeometry(0.16, 0.06, 0.08), palette.timber, x, 0.03, z),
  );
}

function addPool(
  parts: KitParts,
  palette: DevconPalette,
  options: { x: number; z: number; width: number; depth: number },
): void {
  const { x, z, width, depth } = options;
  parts.masonry.push(
    piece(cutStoneBlock(width + 0.05, 0.05, 0.03), palette.trimLight, x, 0.025, z - depth / 2),
    piece(cutStoneBlock(width + 0.05, 0.05, 0.03), palette.trimLight, x, 0.025, z + depth / 2),
    piece(cutStoneBlock(0.03, 0.05, depth), palette.trimLight, x - width / 2, 0.025, z),
    piece(cutStoneBlock(0.03, 0.05, depth), palette.trimLight, x + width / 2, 0.025, z),
  );
  parts.glow.push(piece(new BoxGeometry(width - 0.01, 0.012, depth - 0.01), palette.water, x, 0.034, z));
}

function addStair(
  parts: KitParts,
  color: string,
  options: { x: number; z: number; y: number; width: number; rise: number; steps: number; yaw: number },
): void {
  const { x, z, y, width, rise, steps, yaw } = options;
  const stepRise = rise / steps;
  const stepDepth = 0.035;
  for (let step = 0; step < steps; step++) {
    const along = (steps - step - 1) * stepDepth - (steps * stepDepth) / 2;
    const height = stepRise * (step + 1);
    parts.masonry.push(
      piece(
        cutStoneBlock(width, height, stepDepth),
        color,
        x + Math.sin(yaw) * along,
        y + height / 2,
        z + Math.cos(yaw) * along,
        yaw,
      ),
    );
  }
}

function addBalustrade(
  parts: KitParts,
  color: string,
  options: { x: number; z: number; y: number; length: number },
): void {
  const { x, z, y, length } = options;
  const posts = Math.max(4, Math.round(length / 0.04));
  for (let index = 0; index <= posts; index++) {
    parts.masonry.push(
      piece(new BoxGeometry(0.01, 0.04, 0.01), color, x - length / 2 + (length * index) / posts, y + 0.02, z),
    );
  }
  parts.masonry.push(piece(new BoxGeometry(length + 0.01, 0.01, 0.016), color, x, y + 0.044, z));
}

function addCrates(parts: KitParts, palette: DevconPalette, x: number, z: number): void {
  parts.masonry.push(
    piece(new BoxGeometry(0.07, 0.06, 0.07), palette.timber, x, 0.03, z, 0.3),
    piece(new BoxGeometry(0.06, 0.05, 0.06), palette.timber, x + 0.08, 0.025, z + 0.02, -0.2),
    piece(new CylinderGeometry(0.03, 0.03, 0.07, 8), palette.door, x + 0.02, 0.095, z),
  );
}

function addEthBanner(
  parts: KitParts,
  palette: DevconPalette,
  options: { x: number; z: number; y: number; poleHeight: number },
): void {
  const { x, z, y, poleHeight } = options;
  const top = y + poleHeight;
  const bannerWidth = 0.12;
  const bannerHeight = 0.2;
  const bannerX = x + bannerWidth / 2 + 0.006;
  parts.masonry.push(
    piece(new CylinderGeometry(0.01, 0.013, poleHeight, 7), palette.gold, x, y + poleHeight / 2, z),
    piece(new SphereGeometry(0.018, 7, 6), palette.gold, x, top + 0.01, z),
    piece(
      new CylinderGeometry(0.007, 0.007, bannerWidth + 0.04, 6).rotateZ(Math.PI / 2),
      palette.gold,
      bannerX,
      top - 0.02,
      z,
    ),
    piece(hangingBannerGeometry(bannerWidth, bannerHeight), palette.banner, bannerX, top - 0.02, z),
  );
  parts.glow.push(
    piece(
      new OctahedronGeometry(0.034, 0).scale(0.62, 1.35, 0.3),
      palette.crystal,
      bannerX,
      top - 0.02 - bannerHeight * 0.42,
      z + 0.01,
    ),
  );
}

function hangingBannerGeometry(width: number, height: number): BufferGeometry {
  const half = width / 2;
  const shape = new Shape();
  shape.moveTo(-half, 0);
  shape.lineTo(half, 0);
  shape.lineTo(half, -height);
  shape.lineTo(0, -height * 0.82);
  shape.lineTo(-half, -height);
  shape.closePath();
  return new ExtrudeGeometry(shape, { depth: 0.006, bevelEnabled: false }).translate(0, 0, -0.003);
}

function pagodaRoofGeometry(halfX: number, halfZ: number, height: number): BufferGeometry {
  const rings = 8;
  const perSide = 8;
  const loop = perSide * 4;
  const eave = height * 0.08;
  const flare = height * 0.3;
  const ridge = Math.max(0, halfX - halfZ);
  const positions: number[] = [];
  const ringAt = (t: number, drop: number, inset: number) => {
    const shrink = Math.max(0.06, Math.pow(1 - t, 1.25)) * inset;
    for (let index = 0; index < loop; index++) {
      const [ux, uz] = squareLoopPoint(index / loop);
      const corner = Math.pow(Math.min(Math.abs(ux), Math.abs(uz)), 3);
      const lift = flare * corner * Math.pow(1 - t, 3);
      positions.push(ux * (ridge + (halfX - ridge) * shrink), height * t + lift - drop, uz * halfZ * shrink);
    }
  };
  ringAt(0, eave, 0.94);
  for (let ring = 0; ring <= rings; ring++) ringAt(ring / rings, 0, 1);
  const indices: number[] = [];
  for (let ring = 0; ring <= rings; ring++) {
    for (let index = 0; index < loop; index++) {
      const a = ring * loop + index;
      const b = ring * loop + ((index + 1) % loop);
      indices.push(a, b, b + loop, a, b + loop, a + loop);
    }
  }
  const underside = positions.length / 3;
  positions.push(0, -eave, 0);
  for (let index = 0; index < loop; index++) indices.push((index + 1) % loop, index, underside);
  const top = positions.length / 3;
  const topRing = (rings + 1) * loop;
  positions.push(0, height + height * 0.02, 0);
  for (let index = 0; index < loop; index++) indices.push(topRing + index, topRing + ((index + 1) % loop), top);
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function squareLoopPoint(u: number): readonly [number, number] {
  const side = Math.floor(u * 4) % 4;
  const along = u * 4 - Math.floor(u * 4);
  const s = -1 + 2 * along;
  if (side === 0) return [s, 1];
  if (side === 1) return [1, -s];
  if (side === 2) return [-s, -1];
  return [-1, s];
}
