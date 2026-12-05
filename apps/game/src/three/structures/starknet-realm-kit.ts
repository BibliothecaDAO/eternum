import { RealmLevels } from "@bibliothecadao/types";
import {
  BufferGeometry,
  CatmullRomCurve3,
  CylinderGeometry,
  ExtrudeGeometry,
  LatheGeometry,
  Shape,
  SphereGeometry,
  TorusGeometry,
  TubeGeometry,
  BoxGeometry,
  Vector2,
  Vector3,
} from "three";
import type { GLTF } from "three/addons/loaders/GLTFLoader.js";
import { BASE_REALM_PERIMETER, POINTY_HEX_PERIMETER } from "./base-realm-kit";
import {
  assembleKitGltf,
  cutStoneBlock,
  type KitParts,
  piece,
  REALM_KIT_LEVELS,
  type RealmKitBlueprint,
  type RealmKitParts,
} from "./realm-kit-primitives";
import { STARKNET_MARK_FIELD, STARKNET_MARK_WHITE, starknetMarkGeometry } from "./starknet-mark";

const STARKNET_REALM_KIT_PREFIX = "procedural:starknet-realm:";

const PALETTE = {
  concrete: "#a9a69f",
  concreteLight: "#bebbb3",
  concreteShade: "#8c8982",
  concreteDark: "#6e6c67",
  steel: "#5f646b",
  steelDark: "#3f434a",
  slit: "#1d1e21",
  white: "#f0f0ee",
  coral: "#ff7a59",
  violet: "#9a5cff",
} as const;

interface Casemate {
  readonly x: number;
  readonly z: number;
  readonly width: number;
  readonly depth: number;
  readonly height: number;
  readonly yaw: number;
  readonly cupola: boolean;
  readonly armour: boolean;
}

interface Cupola {
  readonly radius: number;
  readonly height: number;
  readonly dome: number;
}

interface ProofDome {
  readonly glacis: number;
  readonly casemates: readonly Casemate[];
  readonly terraces: readonly { readonly radius: number; readonly height: number }[];
  readonly drum: { readonly radius: number; readonly height: number; readonly hashBand: boolean };
  readonly dome: { readonly radius: number; readonly height: number };
  readonly cupolas: readonly Cupola[];
  readonly gate: { readonly width: number; readonly height: number };
  readonly mast: number;
}

const GATE_FRONT = BASE_REALM_PERIMETER.gateZ + 0.04;
const GATE_BACK = 0.3;
const FACE_FRONT = Math.PI / 8;

const perimeterCasemates = (options: { width: number; height: number; cupola: boolean }): Casemate[] =>
  POINTY_HEX_PERIMETER.slice(1, -1).map(([x, z]) => ({
    x,
    z,
    width: options.width,
    depth: options.width * 0.86,
    height: options.height,
    yaw: Math.atan2(x, z),
    cupola: options.cupola,
    armour: false,
  }));

const PROOF_DOMES = {
  [RealmLevels.Settlement]: {
    glacis: 0.1,
    casemates: [-1, 1].map((side) => ({
      x: side * 0.44,
      z: 0.2,
      width: 0.3,
      depth: 0.26,
      height: 0.22,
      yaw: 0,
      cupola: false,
      armour: false,
    })),
    terraces: [{ radius: 0.44, height: 0.1 }],
    drum: { radius: 0.36, height: 0.12, hashBand: false },
    dome: { radius: 0.36, height: 0.32 },
    cupolas: [{ radius: 0.1, height: 0.04, dome: 0 }],
    gate: { width: 0.34, height: 0.26 },
    mast: 0.14,
  },
  [RealmLevels.City]: {
    glacis: 0.16,
    casemates: perimeterCasemates({ width: 0.17, height: 0.24, cupola: false }),
    terraces: [
      { radius: 0.54, height: 0.14 },
      { radius: 0.47, height: 0.14 },
    ],
    drum: { radius: 0.4, height: 0.2, hashBand: true },
    dome: { radius: 0.4, height: 0.46 },
    cupolas: [{ radius: 0.13, height: 0.06, dome: 0 }],
    gate: { width: 0.4, height: 0.34 },
    mast: 0.2,
  },
  [RealmLevels.Kingdom]: {
    glacis: 0.2,
    casemates: perimeterCasemates({ width: 0.19, height: 0.28, cupola: true }),
    terraces: [
      { radius: 0.58, height: 0.15 },
      { radius: 0.51, height: 0.13 },
      { radius: 0.45, height: 0.12 },
    ],
    drum: { radius: 0.42, height: 0.3, hashBand: true },
    dome: { radius: 0.44, height: 0.62 },
    cupolas: [{ radius: 0.18, height: 0.14, dome: 0.16 }],
    gate: { width: 0.44, height: 0.4 },
    mast: 0.38,
  },
  [RealmLevels.Empire]: {
    glacis: 0.24,
    casemates: [
      ...perimeterCasemates({ width: 0.2, height: 0.32, cupola: true }).slice(1, -1),
      ...[-1, 1].map((side) => ({
        x: side * 0.48,
        z: 0.36,
        width: 0.26,
        depth: 0.28,
        height: 0.38,
        yaw: side * 0.6,
        cupola: true,
        armour: true,
      })),
    ],
    terraces: [
      { radius: 0.62, height: 0.17 },
      { radius: 0.55, height: 0.15 },
      { radius: 0.49, height: 0.14 },
      { radius: 0.44, height: 0.12 },
    ],
    drum: { radius: 0.42, height: 0.34, hashBand: true },
    dome: { radius: 0.44, height: 0.66 },
    cupolas: [
      { radius: 0.24, height: 0.22, dome: 0.26 },
      { radius: 0.1, height: 0.12, dome: 0 },
    ],
    gate: { width: 0.5, height: 0.48 },
    mast: 0.62,
  },
} as const satisfies Record<RealmLevels, ProofDome>;

function starknetRealmKitPath(level: RealmLevels): string {
  return `${STARKNET_REALM_KIT_PREFIX}${level}`;
}

export const STARKNET_REALM_KIT_PATHS = REALM_KIT_LEVELS.map(starknetRealmKitPath);

export function parseStarknetRealmKitPath(path: string): RealmLevels | null {
  if (!path.startsWith(STARKNET_REALM_KIT_PREFIX)) return null;
  const levelText = path.slice(STARKNET_REALM_KIT_PREFIX.length);
  return REALM_KIT_LEVELS.find((rank) => String(rank) === levelText) ?? null;
}

export function resolveStarknetRealmKit(path: string): GLTF | null {
  const level = parseStarknetRealmKitPath(path);
  if (level === null) return null;
  const blueprint = starknetRealmKitBlueprint(level);
  return blueprint.assemble(blueprint.parts);
}

function starknetRealmKitBlueprint(level: RealmLevels): RealmKitBlueprint {
  const parts: RealmKitParts = { masonry: [], glow: [], anchors: [], smokeAnchors: [] };
  buildProofDome(parts, PROOF_DOMES[level]);
  return {
    parts,
    perimeter: BASE_REALM_PERIMETER,
    assemble: (kept) => assembleKitGltf(`starknet-realm-${level}`, kept),
  };
}

function buildProofDome(parts: RealmKitParts, design: ProofDome): void {
  addGlacis(parts, design.glacis);
  for (const casemate of design.casemates) addCasemate(parts, casemate);
  const terraceTop = addTerraces(parts, design.terraces);
  const drumTop = addDrum(parts, design.drum, terraceTop);
  const domeTop = addDome(parts, design.dome, drumTop);
  const crownTop = addCupolas(parts, design.cupolas, design.dome, drumTop, domeTop);
  addProofVent(parts, design.cupolas.at(-1)!.radius, crownTop);
  addMast(parts, crownTop, design.mast);
  addVents(parts, design.terraces.at(-1)!.radius, terraceTop);
  addGateBunker(parts, design.gate);
}

function addGlacis(parts: KitParts, height: number): void {
  for (let index = 0; index < POINTY_HEX_PERIMETER.length - 1; index++) {
    const [fx, fz] = POINTY_HEX_PERIMETER[index]!;
    const [tx, tz] = POINTY_HEX_PERIMETER[index + 1]!;
    const length = Math.hypot(tx - fx, tz - fz);
    const yaw = Math.atan2(tx - fx, tz - fz);
    parts.masonry.push(
      piece(glacisGeometry(0.07, height, length + 0.04), PALETTE.concreteShade, (fx + tx) / 2, 0, (fz + tz) / 2, yaw),
      piece(
        cutStoneBlock(0.08, 0.022, length + 0.05),
        PALETTE.concreteLight,
        (fx + tx) / 2,
        height + 0.008,
        (fz + tz) / 2,
        yaw,
      ),
    );
  }
  for (const [x, z] of POINTY_HEX_PERIMETER) {
    parts.masonry.push(piece(cutStoneBlock(0.12, height + 0.05, 0.12), PALETTE.concrete, x, (height + 0.05) / 2, z));
  }
}

function glacisGeometry(thickness: number, height: number, length: number): BufferGeometry {
  const top = thickness / 2;
  const foot = top + height * 0.25;
  const section = new Shape();
  section.moveTo(-foot, 0);
  section.lineTo(foot, 0);
  section.lineTo(top, height);
  section.lineTo(-top, height);
  section.closePath();
  return new ExtrudeGeometry(section, { depth: length, bevelEnabled: false }).translate(0, 0, -length / 2);
}

function addCasemate(parts: KitParts, casemate: Casemate): void {
  const { x, z, width, depth, height, yaw, cupola, armour } = casemate;
  const body = armour ? PALETTE.steelDark : PALETTE.concrete;
  const slitCount = width > 0.24 ? 2 : 1;
  parts.masonry.push(
    piece(cutStoneBlock(width, height, depth).translate(0, height / 2, 0), body, x, 0, z, yaw),
    piece(
      cutStoneBlock(width + 0.04, 0.04, depth + 0.04).translate(0, height + 0.012, 0),
      PALETTE.concreteLight,
      x,
      0,
      z,
      yaw,
    ),
  );
  for (let slit = 0; slit < slitCount; slit++) {
    const offset = slitCount === 1 ? 0 : (slit - 0.5) * width * 0.46;
    parts.masonry.push(
      piece(
        new BoxGeometry(width * (slitCount === 1 ? 0.56 : 0.34), 0.026, 0.012).translate(
          offset,
          height * 0.62,
          depth / 2 + 0.004,
        ),
        PALETTE.slit,
        x,
        0,
        z,
        yaw,
      ),
    );
  }
  if (!cupola) return;
  const radius = Math.min(width, depth) * 0.3;
  parts.masonry.push(
    piece(new CylinderGeometry(radius, radius, 0.03, 14).translate(0, height + 0.045, 0), PALETTE.steelDark, x, 0, z),
    piece(
      new SphereGeometry(radius, 14, 6, 0, Math.PI * 2, 0, Math.PI / 2).translate(0, height + 0.06, 0),
      PALETTE.steel,
      x,
      0,
      z,
    ),
  );
}

function addTerraces(parts: KitParts, terraces: ProofDome["terraces"]): number {
  let y = 0;
  for (const { radius, height } of terraces) {
    parts.masonry.push(
      piece(octagonalSlab(radius * 0.97, radius, height), PALETTE.concrete, 0, y + height / 2, 0),
      piece(octagonalSlab(radius * 0.99, radius * 0.99, 0.022), PALETTE.concreteLight, 0, y + height + 0.006, 0),
    );
    y += height;
  }
  return y;
}

function octagonalSlab(top: number, bottom: number, height: number): BufferGeometry {
  return new CylinderGeometry(top, bottom, height, 8).rotateY(FACE_FRONT);
}

function addDrum(parts: KitParts, drum: ProofDome["drum"], y: number): number {
  const { radius, height, hashBand } = drum;
  parts.masonry.push(
    piece(new CylinderGeometry(radius, radius * 1.03, height, 28), PALETTE.concreteShade, 0, y + height / 2, 0),
    piece(new TorusGeometry(radius + 0.004, 0.014, 5, 32).rotateX(Math.PI / 2), PALETTE.steelDark, 0, y + height, 0),
  );
  const slits = 12;
  for (let index = 0; index < slits; index++) {
    const angle = ((index + 0.5) / slits) * Math.PI * 2;
    parts.masonry.push(
      piece(
        new BoxGeometry(0.07, 0.022, 0.014).translate(0, y + height * 0.62, radius + 0.002),
        PALETTE.slit,
        0,
        0,
        0,
        angle,
      ),
    );
  }
  if (hashBand) addHashBand(parts, radius, y + height * 0.26);
  return y + height;
}

function addHashBand(parts: KitParts, radius: number, y: number): void {
  parts.masonry.push(
    piece(new TorusGeometry(radius + 0.01, 0.006, 4, 36).rotateX(Math.PI / 2), PALETTE.steelDark, 0, y, 0),
  );
  const blocks = 18;
  for (let index = 0; index < blocks; index++) {
    parts.masonry.push(
      piece(
        cutStoneBlock(0.04, 0.04, 0.02).translate(0, y, radius + 0.012),
        PALETTE.white,
        0,
        0,
        0,
        (index / blocks) * Math.PI * 2,
      ),
    );
  }
}

function addDome(parts: RealmKitParts, dome: ProofDome["dome"], y: number): number {
  const { radius, height } = dome;
  const profile = Array.from({ length: 13 }, (_, step) => {
    const t = (step / 12) * (Math.PI / 2);
    return new Vector2(Math.max(0.0001, radius * Math.cos(t)), height * Math.sin(t));
  });
  parts.masonry.push(
    piece(new LatheGeometry(profile, 32), PALETTE.steel, 0, y, 0),
    piece(new TorusGeometry(radius, 0.02, 6, 36).rotateX(Math.PI / 2), PALETTE.steelDark, 0, y + 0.006, 0),
  );
  for (let rib = 0; rib < 8; rib++) {
    const azimuth = ((rib + 0.5) / 8) * Math.PI * 2;
    const meridian = Array.from({ length: 9 }, (_, step) => {
      const t = (step / 8) * 1.32;
      const reach = (radius + 0.006) * Math.cos(t);
      return new Vector3(reach * Math.sin(azimuth), y + (height + 0.006) * Math.sin(t), reach * Math.cos(azimuth));
    });
    parts.masonry.push(piece(new TubeGeometry(new CatmullRomCurve3(meridian), 14, 0.011, 4), PALETTE.steelDark));
  }
  const seam = 0.62;
  parts.masonry.push(
    piece(
      new TorusGeometry(radius * Math.cos(seam) + 0.004, 0.009, 4, 36).rotateX(Math.PI / 2),
      PALETTE.steelDark,
      0,
      y + height * Math.sin(seam),
      0,
    ),
  );
  addDomeRoundel(parts, dome, y);
  return y + height;
}

function addDomeRoundel(parts: RealmKitParts, dome: ProofDome["dome"], y: number): void {
  const { radius, height } = dome;
  const t = 0.5;
  const normal = new Vector2(Math.cos(t) / radius, Math.sin(t) / height).normalize();
  const lift = 0.02;
  addRoundel(parts, {
    x: 0,
    y: y + height * Math.sin(t) + normal.y * lift,
    z: radius * Math.cos(t) + normal.x * lift,
    tilt: Math.asin(normal.y),
    radius: radius * 0.36,
  });
}

function addRoundel(
  parts: RealmKitParts,
  options: { x: number; y: number; z: number; tilt: number; radius: number },
): void {
  const { x, y, z, tilt, radius } = options;
  const facing = (geometry: BufferGeometry, out: number) =>
    geometry.translate(0, 0, out).rotateX(-tilt).translate(x, y, z);
  parts.masonry.push(
    {
      geometry: facing(new CylinderGeometry(radius + 0.024, radius + 0.03, 0.05, 28).rotateX(Math.PI / 2), -0.02),
      color: PALETTE.steelDark,
    },
    { geometry: facing(new TorusGeometry(radius + 0.008, 0.014, 6, 32), 0.006), color: PALETTE.steel },
  );
  const { field, mark } = starknetMarkGeometry(radius);
  parts.masonry.push(
    { geometry: facing(field, 0.006), color: STARKNET_MARK_FIELD },
    { geometry: facing(mark, 0.006), color: STARKNET_MARK_WHITE },
  );
}

function addCupolas(
  parts: KitParts,
  cupolas: readonly Cupola[],
  dome: ProofDome["dome"],
  drumTop: number,
  domeTop: number,
): number {
  let under = { radius: dome.radius, height: dome.height, base: drumTop, top: domeTop };
  for (const { radius, height, dome: cap } of cupolas) {
    const seat = under.base + under.height * Math.sqrt(Math.max(0, 1 - (radius / under.radius) ** 2));
    const top = under.top + height;
    parts.masonry.push(
      piece(new CylinderGeometry(radius, radius, top - seat, 24), PALETTE.concrete, 0, (seat + top) / 2, 0),
      piece(new TorusGeometry(radius + 0.004, 0.012, 5, 28).rotateX(Math.PI / 2), PALETTE.steelDark, 0, top, 0),
    );
    if (cap > 0) {
      const profile = Array.from({ length: 9 }, (_, step) => {
        const t = (step / 8) * (Math.PI / 2);
        return new Vector2(Math.max(0.0001, radius * Math.cos(t)), cap * Math.sin(t));
      });
      parts.masonry.push(piece(new LatheGeometry(profile, 24), PALETTE.steel, 0, top, 0));
      under = { radius, height: cap, base: top, top: top + cap };
    } else {
      under = { radius, height: 0, base: top, top };
    }
  }
  return under.top;
}

function addProofVent(parts: KitParts, radius: number, y: number): void {
  parts.glow.push(
    piece(new TorusGeometry(radius * 0.72, 0.016, 6, 28).rotateX(Math.PI / 2), PALETTE.coral, 0, y + 0.012, 0),
    piece(new CylinderGeometry(radius * 0.42, radius * 0.42, 0.012, 20), PALETTE.violet, 0, y + 0.008, 0),
  );
}

function addMast(parts: KitParts, y: number, height: number): void {
  parts.masonry.push(
    piece(new CylinderGeometry(0.008, 0.014, height, 6), PALETTE.steelDark, 0, y + height / 2, 0),
    piece(new SphereGeometry(0.016, 8, 6), PALETTE.white, 0, y + height, 0),
  );
  for (const at of [0.45, 0.75].filter((share) => share * height > 0.08)) {
    parts.masonry.push(piece(new BoxGeometry(height * 0.22, 0.008, 0.008), PALETTE.steelDark, 0, y + height * at, 0));
  }
  parts.masonry.push(
    piece(new CylinderGeometry(0.012, 0.012, height * 0.5, 6), PALETTE.steelDark, 0.07, y + height * 0.25, -0.02),
    piece(new BoxGeometry(0.03, 0.026, 0.05), PALETTE.steelDark, 0.07, y + height * 0.5, -0.01),
  );
}

function addVents(parts: KitParts, radius: number, y: number): void {
  for (const side of [-1, 1]) {
    const x = side * radius * 0.62;
    const z = -radius * 0.55;
    parts.masonry.push(
      piece(new CylinderGeometry(0.022, 0.026, 0.08, 10), PALETTE.steel, x, y + 0.04, z),
      piece(new CylinderGeometry(0.04, 0.03, 0.02, 10), PALETTE.steelDark, x, y + 0.09, z),
    );
  }
}

function addGateBunker(parts: RealmKitParts, gate: ProofDome["gate"]): void {
  const { width, height } = gate;
  const depth = GATE_FRONT - GATE_BACK;
  const middle = (GATE_FRONT + GATE_BACK) / 2;
  const hatch = Math.min(height * 0.36, width * 0.3);
  parts.masonry.push(
    piece(cutStoneBlock(width, height, depth), PALETTE.concrete, 0, height / 2, middle),
    piece(cutStoneBlock(width + 0.06, 0.05, depth + 0.06), PALETTE.concreteLight, 0, height + 0.02, middle),
    piece(cutStoneBlock(width * 0.62, 0.03, 0.14), PALETTE.concreteShade, 0, 0.015, GATE_FRONT + 0.06),
  );
  addRoundel(parts, { x: 0, y: hatch + 0.04, z: GATE_FRONT + 0.012, tilt: 0, radius: hatch });
  for (const side of [-1, 1]) {
    parts.masonry.push(
      piece(
        new BoxGeometry(0.03, height * 0.5, 0.02),
        PALETTE.white,
        side * (width / 2 - 0.035),
        height * 0.4,
        GATE_FRONT + 0.004,
      ),
    );
  }
  addBanners(parts, width, height);
}

function addBanners(parts: KitParts, width: number, height: number): void {
  const bannerWidth = 0.1;
  const top = height * 0.92;
  for (const side of [-1, 1]) {
    const x = side * (width / 2 + 0.08);
    const z = GATE_FRONT + 0.02;
    parts.masonry.push(
      piece(new CylinderGeometry(0.012, 0.016, top + 0.06, 7), PALETTE.steelDark, x, (top + 0.06) / 2, z - 0.014),
      piece(
        new CylinderGeometry(0.008, 0.008, bannerWidth + 0.04, 6).rotateZ(Math.PI / 2),
        PALETTE.steelDark,
        x,
        top + 0.01,
        z,
      ),
    );
    parts.anchors.push({ top: [x, top, z + 0.014], width: bannerWidth, facing: 0 });
  }
}
