import { RealmLevels } from "@bibliothecadao/types";
import {
  BoxGeometry,
  type BufferGeometry,
  CylinderGeometry,
  ExtrudeGeometry,
  LatheGeometry,
  Shape,
  SphereGeometry,
  TorusGeometry,
  Vector2,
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
  concrete: "#c3c6c6",
  concreteLight: "#d5d7d5",
  concreteShade: "#a8abab",
  concreteDark: "#878a8a",
  armour: "#4f6ea6",
  armourDark: "#384d7a",
  armourLight: "#7d97cc",
  seam: "#1b2236",
  slit: "#15171c",
  stencil: "#ece9e2",
  grass: "#6a9d36",
  grassDark: "#5a8a2c",
  earth: "#7b5434",
  steel: "#6a707c",
  amber: "#ffb057",
  coral: "#ff6a4d",
  violet: "#9a5cff",
} as const;

type Ground = "pad" | "walled" | "berm";

interface Casemate {
  readonly x: number;
  readonly z: number;
  readonly width: number;
  readonly depth: number;
  readonly height: number;
  readonly yaw: number;
  readonly armoured: boolean;
  readonly cupola: boolean;
  readonly litSlit?: boolean;
}

interface Terrace {
  readonly radius: number;
  readonly height: number;
  readonly stencil: boolean;
  readonly lit?: boolean;
}

interface ProofDome {
  readonly ground: { readonly kind: Ground; readonly radius: number; readonly height: number };
  readonly dugIn: boolean;
  readonly terraces: readonly Terrace[];
  readonly drum: number;
  readonly dome: { readonly radius: number; readonly height: number };
  readonly casemates: readonly Casemate[];
  readonly satellites: readonly (readonly [number, number])[];
  readonly portal: { readonly width: number };
  readonly antennas: number;
}

const OCTAGON_TURN = Math.PI / 8;
const DOME_PANELS = 16;
const DOME_BANDS = [0, 0.42, 0.76] as const;
const PANEL_GAP = 0.014;
const PORTAL_REACH = 0.07;

const atCorner = (index: number, inset: number, casemate: Omit<Casemate, "x" | "z" | "yaw">): Casemate => {
  const [x, z] = POINTY_HEX_PERIMETER[index]!;
  return { ...casemate, x: x * inset, z: z * inset, yaw: Math.atan2(x, z) };
};

const PROOF_DOMES = {
  [RealmLevels.Settlement]: {
    ground: { kind: "pad", radius: 0.8, height: 0.1 },
    dugIn: true,
    terraces: [
      { radius: 0.6, height: 0.3, stencil: true },
      { radius: 0.52, height: 0.22, stencil: false },
    ],
    drum: 0.05,
    dome: { radius: 0.44, height: 0.34 },
    casemates: [-1, 1].map((side) => ({
      x: side * 0.6,
      z: 0.14,
      width: 0.3,
      depth: 0.56,
      height: 0.34,
      yaw: 0,
      armoured: false,
      cupola: false,
      litSlit: true,
    })),
    satellites: [],
    portal: { width: 0.5 },
    antennas: 1,
  },
  [RealmLevels.City]: {
    ground: { kind: "walled", radius: 1, height: 0.06 },
    dugIn: false,
    terraces: [
      { radius: 0.66, height: 0.24, stencil: true },
      { radius: 0.6, height: 0.2, stencil: true },
      { radius: 0.54, height: 0.18, stencil: false },
    ],
    drum: 0.05,
    dome: { radius: 0.48, height: 0.36 },
    casemates: [2, 4].map((index) =>
      atCorner(index, 1.06, { width: 0.3, depth: 0.28, height: 0.36, armoured: false, cupola: false }),
    ),
    satellites: [],
    portal: { width: 0.54 },
    antennas: 2,
  },
  [RealmLevels.Kingdom]: {
    ground: { kind: "berm", radius: 0.86, height: 0.3 },
    dugIn: false,
    terraces: [
      { radius: 0.76, height: 0.3, stencil: true },
      { radius: 0.67, height: 0.26, stencil: true },
      { radius: 0.58, height: 0.2, stencil: false },
    ],
    drum: 0.06,
    dome: { radius: 0.5, height: 0.38 },
    casemates: [1, 2, 3, 4, 5].map((index) =>
      atCorner(index, 1.12, { width: 0.24, depth: 0.2, height: 0.26, armoured: false, cupola: true }),
    ),
    satellites: [
      [-0.5, -0.5],
      [0.5, -0.5],
      [-0.6, 0.35],
      [0.6, 0.35],
    ],
    portal: { width: 0.58 },
    antennas: 2,
  },
  [RealmLevels.Empire]: {
    ground: { kind: "berm", radius: 0.88, height: 0.3 },
    dugIn: true,
    terraces: [
      { radius: 0.8, height: 0.32, stencil: true },
      { radius: 0.7, height: 0.28, stencil: true, lit: true },
      { radius: 0.6, height: 0.22, stencil: false },
    ],
    drum: 0.07,
    dome: { radius: 0.52, height: 0.4 },
    casemates: [
      ...[-1, 1].map((side) => ({
        x: side * 0.66,
        z: 0.56,
        width: 0.34,
        depth: 0.32,
        height: 0.44,
        yaw: side * 0.3,
        armoured: true,
        cupola: false,
      })),
      ...[-1, 1].map((side) => ({
        x: side * 0.72,
        z: -0.46,
        width: 0.28,
        depth: 0.26,
        height: 0.4,
        yaw: side * 2.2,
        armoured: true,
        cupola: true,
      })),
    ],
    satellites: [
      [-0.74, 0.05],
      [0.74, 0.05],
      [-0.39, -0.63],
      [0.39, -0.63],
      [0, -0.74],
    ],
    portal: { width: 0.62 },
    antennas: 3,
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
  const doorway = doorwayOf(design);
  const floor = addGround(parts, design.ground, design.terraces[0]!.radius, doorway);
  for (const casemate of design.casemates) addCasemate(parts, casemate, floor, design.dugIn);
  if (design.dugIn) addBaseBank(parts, design.terraces[0]!, floor, doorway);
  if (design.dugIn && design.ground.kind === "berm") addDoorRamps(parts, doorway, design.terraces[0]!.height);
  const terraceTop = addTerraces(parts, design.terraces, floor);
  const eave = addDrum(parts, design.dome.radius, design.drum, terraceTop);
  const domeTop = addDome(parts, design.dome, eave);
  addCrownVent(parts, design.dome.radius * 0.3, domeTop);
  const topTerrace = design.terraces.at(-1)!.radius;
  addRoofVents(parts, topTerrace, terraceTop);
  addAntennas(parts, design.antennas, topTerrace, terraceTop);
  const firstTerraceTop = floor + design.terraces[0]!.height;
  for (const [x, z] of design.satellites) addSatelliteDome(parts, x, z, firstTerraceTop);
  const door = doorway.width * 0.36;
  addPortal(parts, { ...doorway, floor, top: Math.min(eave - 0.02, floor + 2 * door + 0.1) });
  if (design.ground.kind === "pad") addPadSteps(parts, design.ground, doorway, floor);
}

interface Doorway {
  readonly width: number;
  readonly front: number;
  readonly opening: number;
}

function doorwayOf(design: ProofDome): Doorway {
  const { width } = design.portal;
  return {
    width,
    front: design.terraces[0]!.radius * Math.cos(Math.PI / 8) + PORTAL_REACH,
    opening: width / 2 + 0.2,
  };
}

function addGround(parts: KitParts, ground: ProofDome["ground"], inner: number, doorway: Doorway): number {
  if (ground.kind === "pad") return addPad(parts, ground.radius, ground.height);
  if (ground.kind === "walled") return addWalledLawn(parts, ground.height);
  addBerm(parts, ground.radius, inner, ground.height, doorway);
  return 0;
}

function addPad(parts: KitParts, radius: number, height: number): number {
  parts.masonry.push(
    piece(octagon(radius, radius * 1.02, height * 0.8), PALETTE.earth, 0, height * 0.4, 0),
    piece(octagon(radius * 0.995, radius, height * 0.2), PALETTE.grass, 0, height * 0.9, 0),
  );
  return height;
}

function addPadSteps(parts: KitParts, ground: ProofDome["ground"], doorway: Doorway, floor: number): void {
  const edge = ground.radius * Math.cos(Math.PI / 8);
  const width = doorway.width * 0.7;
  parts.masonry.push(
    piece(
      cutStoneBlock(width, 0.02, edge - doorway.front + 0.02),
      PALETTE.concreteShade,
      0,
      floor - 0.006,
      (edge + doorway.front) / 2,
    ),
  );
  const steps = 3;
  for (let step = 1; step <= steps; step++) {
    const top = floor * (1 - step / (steps + 1));
    parts.masonry.push(
      piece(
        cutStoneBlock(width, top, 0.05).translate(0, top / 2, 0),
        PALETTE.concrete,
        0,
        0,
        edge + 0.025 + (step - 1) * 0.045,
      ),
    );
  }
}

function addWalledLawn(parts: KitParts, lawnHeight: number): number {
  const height = lawnHeight + 0.16;
  const lawn = new Shape(POINTY_HEX_PERIMETER.map(([x, z]) => new Vector2(x * 0.97, -z * 0.97)));
  parts.masonry.push({
    geometry: new ExtrudeGeometry(lawn, { depth: lawnHeight, bevelEnabled: false }).rotateX(-Math.PI / 2),
    color: PALETTE.grass,
  });
  for (let index = 0; index < POINTY_HEX_PERIMETER.length - 1; index++) {
    const [fx, fz] = POINTY_HEX_PERIMETER[index]!;
    const [tx, tz] = POINTY_HEX_PERIMETER[index + 1]!;
    const length = Math.hypot(tx - fx, tz - fz);
    const yaw = Math.atan2(tx - fx, tz - fz);
    const along = (share: number) => [fx + (tx - fx) * share, fz + (tz - fz) * share] as const;
    const [mx, mz] = along(0.5);
    parts.masonry.push(
      piece(cutStoneBlock(0.08, height, length + 0.05).translate(0, height / 2, 0), PALETTE.concrete, mx, 0, mz, yaw),
      piece(
        cutStoneBlock(0.1, 0.03, length + 0.06).translate(0, height + 0.006, 0),
        PALETTE.concreteLight,
        mx,
        0,
        mz,
        yaw,
      ),
    );
    for (const share of [0.33, 0.66]) {
      const [x, z] = along(share);
      parts.masonry.push(
        piece(
          cutStoneBlock(0.11, height + 0.015, 0.07).translate(0, (height + 0.015) / 2, 0),
          PALETTE.concreteShade,
          x,
          0,
          z,
          yaw,
        ),
      );
    }
  }
  return lawnHeight;
}

function addBerm(parts: KitParts, radius: number, inner: number, height: number, doorway: Doorway): void {
  const profile = Array.from({ length: 7 }, (_, step) => {
    const t = step / 6;
    return new Vector2(radius - (radius - inner) * t, height * Math.sin((t * Math.PI) / 2));
  });
  addOpenRing(parts, profile, doorway.opening / radius, 0);
}

function addOpenRing(parts: KitParts, profile: Vector2[], gap: number, floor: number): void {
  const ring = new LatheGeometry(profile, 24, gap, Math.PI * 2 - 2 * gap);
  parts.masonry.push(piece(ring, PALETTE.grass, 0, floor, 0));
  const inner = profile.at(-1)!.x;
  const section = new Shape([...profile, new Vector2(inner, 0)]);
  for (const phi of [gap, -gap]) {
    parts.masonry.push(
      piece(
        new ExtrudeGeometry(section, { depth: 0.004, bevelEnabled: false }).rotateY(phi - Math.PI / 2),
        PALETTE.earth,
        0,
        floor,
        0,
      ),
    );
  }
}

function addBaseBank(parts: KitParts, terrace: Terrace, floor: number, doorway: Doorway): void {
  const height = terrace.height * 0.62;
  const outer = Math.min(terrace.radius * 1.34, 0.84);
  const inner = terrace.radius * 0.96;
  const at = (share: number, rise: number) => new Vector2(outer + (inner - outer) * share, height * rise);
  const profile = [at(0, 0), at(0.45, 0.62), at(0.8, 0.94), at(1, 1)];
  addOpenRing(parts, profile, doorway.opening / outer, floor);
}

function addDoorRamps(parts: KitParts, doorway: Doorway, height: number): void {
  for (const side of [-1, 1]) {
    parts.masonry.push(
      piece(
        new SphereGeometry(1, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2).scale(0.09, height * 0.8, 0.2),
        PALETTE.grass,
        side * (doorway.width / 2 + 0.12),
        0,
        doorway.front - 0.2,
      ),
    );
  }
}

function addCasemate(parts: KitParts, casemate: Casemate, floor: number, dugIn: boolean): void {
  const { x, z, width, depth, yaw, armoured, cupola, litSlit } = casemate;
  const height = casemate.height + floor;
  const lean = armoured ? width * 0.12 : 0;
  const front = depth / 2 + 0.012;
  parts.masonry.push(
    piece(
      chamferedBlock(width, height, depth, height * 0.3, lean),
      armoured ? PALETTE.armour : PALETTE.concrete,
      x,
      0,
      z,
      yaw,
    ),
  );
  const at = { x, z, yaw, out: front };
  addLouvre(parts, at, { width: width * 0.5, height: casemate.height * 0.3, y: floor + casemate.height * 0.42 });
  addPanelSeams(parts, at, width - 2 * lean, height, armoured ? PALETTE.seam : PALETTE.concreteDark);
  if (litSlit) addLitSlits(parts, casemate, floor);
  if (dugIn) addEarthBank(parts, casemate, floor);
  if (cupola) addCupola(parts, x, z, height + 0.012, Math.min(width, depth) * 0.28);
}

function addLitSlits(parts: KitParts, casemate: Casemate, floor: number): void {
  const { x, z, width, depth, height, yaw } = casemate;
  const y = floor + height * 0.74;
  const outward = Math.sign(x) || 1;
  parts.glow.push(
    piece(new BoxGeometry(width * 0.46, 0.016, 0.008).translate(0, y, depth / 2 + 0.014), PALETTE.amber, x, 0, z, yaw),
    piece(
      new BoxGeometry(0.008, 0.016, depth * 0.4).translate(outward * (width / 2 + 0.014), y, 0),
      PALETTE.amber,
      x,
      0,
      z,
      yaw,
    ),
  );
}

function chamferedBlock(width: number, height: number, depth: number, chamfer: number, lean: number): BufferGeometry {
  const half = width / 2 - 0.012;
  const top = height - 0.024;
  const section = new Shape([
    new Vector2(-half, 0),
    new Vector2(half, 0),
    new Vector2(half - lean, top - chamfer),
    new Vector2(half - lean - chamfer, top),
    new Vector2(-half + lean + chamfer, top),
    new Vector2(-half + lean, top - chamfer),
  ]);
  return new ExtrudeGeometry(section, {
    depth: depth - 0.024,
    bevelEnabled: true,
    bevelSize: 0.012,
    bevelThickness: 0.012,
    bevelSegments: 2,
  }).translate(0, 0.012, -depth / 2 + 0.012);
}

interface FacePlace {
  readonly x: number;
  readonly z: number;
  readonly yaw: number;
  readonly out: number;
}

function addLouvre(parts: KitParts, at: FacePlace, louvre: { width: number; height: number; y: number }): void {
  const { width, height, y } = louvre;
  const onFace = (geometry: BufferGeometry, color: string, out: number) =>
    piece(geometry.translate(0, 0, at.out + out), color, at.x, 0, at.z, at.yaw);
  parts.masonry.push(onFace(new BoxGeometry(width, height, 0.012).translate(0, y, 0), PALETTE.slit, -0.004));
  for (let slat = 0; slat < 3; slat++) {
    const slatY = y - height / 2 + (height * (slat + 0.5)) / 3;
    parts.masonry.push(
      onFace(new BoxGeometry(width * 0.94, 0.009, 0.014).translate(0, slatY, 0), PALETTE.steel, 0.002),
    );
  }
}

function addPanelSeams(parts: KitParts, at: FacePlace, width: number, height: number, color: string): void {
  const seam = (geometry: BufferGeometry) => piece(geometry.translate(0, 0, at.out), color, at.x, 0, at.z, at.yaw);
  for (const side of [-1, 1]) {
    parts.masonry.push(
      seam(new BoxGeometry(0.006, height * 0.62, 0.006).translate(side * width * 0.36, height * 0.4, 0)),
    );
  }
  parts.masonry.push(seam(new BoxGeometry(width * 0.82, 0.006, 0.006).translate(0, height * 0.16, 0)));
}

function addEarthBank(parts: KitParts, casemate: Casemate, floor: number): void {
  const { x, z, width, depth, height, yaw } = casemate;
  parts.masonry.push(
    piece(
      new SphereGeometry(1, 14, 6, 0, Math.PI * 2, 0, Math.PI / 2)
        .scale(width * 0.7 + 0.06, height * 0.9, depth * 0.66 + 0.06)
        .translate(0, floor, -depth * 0.34),
      PALETTE.grass,
      x,
      0,
      z,
      yaw,
    ),
  );
}

function addCupola(parts: KitParts, x: number, z: number, y: number, radius: number): void {
  parts.masonry.push(
    piece(new CylinderGeometry(radius * 1.12, radius * 1.18, 0.03, 14), PALETTE.concreteShade, x, y - 0.005, z),
    piece(new SphereGeometry(radius, 14, 7, 0, Math.PI * 2, 0, Math.PI / 2), PALETTE.armour, x, y + 0.01, z),
    piece(new BoxGeometry(radius * 1.1, radius * 0.16, 0.01), PALETTE.slit, x, y + radius * 0.45, z + radius * 0.86),
  );
}

function addSatelliteDome(parts: KitParts, x: number, z: number, y: number): void {
  parts.masonry.push(piece(new CylinderGeometry(0.075, 0.085, 0.05, 12), PALETTE.concrete, x, y + 0.025, z));
  addCupola(parts, x, z, y + 0.05, 0.064);
}

function addTerraces(parts: KitParts, terraces: ProofDome["terraces"], floor: number): number {
  let y = floor;
  for (const [index, { radius, height, stencil, lit }] of terraces.entries()) {
    parts.masonry.push(
      piece(
        octagon(radius * 0.98, radius, height),
        index % 2 ? PALETTE.concreteLight : PALETTE.concrete,
        0,
        y + height / 2,
        0,
      ),
      piece(octagon(radius * 1.006, radius * 1.01, 0.014), PALETTE.concreteDark, 0, y + 0.007, 0),
      piece(octagon(radius * 0.985, radius * 0.985, 0.014), PALETTE.concreteLight, 0, y + height + 0.004, 0),
    );
    addFaceSeams(parts, radius * 0.99, y, height);
    if (stencil) addStencilBand(parts, radius * 0.99, y + height * 0.76);
    if (lit) addLitBand(parts, radius * 0.99, y + height * 0.36);
    else addSlitWindows(parts, radius * 0.99, y + height * 0.4);
    y += height;
  }
  return y;
}

function octagonFaces(radius: number): { apothem: number; face: number; yaws: number[] } {
  return {
    apothem: radius * Math.cos(Math.PI / 8),
    face: 2 * radius * Math.sin(Math.PI / 8),
    yaws: Array.from({ length: 8 }, (_, side) => (side * Math.PI) / 4),
  };
}

function addFaceSeams(parts: KitParts, radius: number, y: number, height: number): void {
  const { apothem, face, yaws } = octagonFaces(radius);
  for (const yaw of yaws) {
    for (const along of [-0.42, 0.42]) {
      parts.masonry.push(
        piece(
          new BoxGeometry(0.005, height * 0.5, 0.005).translate(along * face, y + height * 0.32, apothem + 0.002),
          PALETTE.concreteDark,
          0,
          0,
          0,
          yaw,
        ),
      );
    }
  }
}

function addStencilBand(parts: KitParts, radius: number, y: number): void {
  const { apothem, face, yaws } = octagonFaces(radius);
  for (const [side, yaw] of yaws.entries()) {
    parts.masonry.push(
      piece(new BoxGeometry(face * 0.84, 0.03, 0.008).translate(0, y, apothem + 0.003), PALETTE.slit, 0, 0, 0, yaw),
    );
    const glyphs = 5;
    for (let glyph = 0; glyph < glyphs; glyph++) {
      const along = (glyph - (glyphs - 1) / 2) * ((face * 0.72) / glyphs);
      const wide = (side + glyph) % 3 === 0 ? 0.018 : 0.011;
      parts.masonry.push(
        piece(new BoxGeometry(wide, 0.014, 0.006).translate(along, y, apothem + 0.007), PALETTE.stencil, 0, 0, 0, yaw),
      );
    }
  }
}

function addSlitWindows(parts: KitParts, radius: number, y: number): void {
  const { apothem, face, yaws } = octagonFaces(radius);
  for (const yaw of yaws) {
    for (const along of [-0.22, 0.22]) {
      parts.masonry.push(
        piece(
          new BoxGeometry(face * 0.22, 0.028, 0.008).translate(along * face, y, apothem + 0.003),
          PALETTE.slit,
          0,
          0,
          0,
          yaw,
        ),
      );
      parts.glow.push(
        piece(
          new BoxGeometry(face * 0.18, 0.012, 0.006).translate(along * face, y, apothem + 0.008),
          PALETTE.amber,
          0,
          0,
          0,
          yaw,
        ),
      );
    }
  }
}

function addLitBand(parts: KitParts, radius: number, y: number): void {
  const { apothem, face, yaws } = octagonFaces(radius);
  for (const yaw of yaws) {
    parts.glow.push(
      piece(new BoxGeometry(face * 0.46, 0.012, 0.008).translate(0, y, apothem + 0.003), PALETTE.coral, 0, 0, 0, yaw),
    );
  }
}

function octagon(top: number, bottom: number, height: number): BufferGeometry {
  return new CylinderGeometry(top, bottom, height, 8).rotateY(OCTAGON_TURN);
}

function addDrum(parts: KitParts, domeRadius: number, height: number, y: number): number {
  const radius = domeRadius * 0.98;
  parts.masonry.push(
    piece(new CylinderGeometry(radius, radius, height, 32), PALETTE.concreteShade, 0, y + height / 2, 0),
  );
  const slits = 12;
  for (let index = 0; index < slits; index++) {
    parts.glow.push(
      piece(
        new BoxGeometry(0.06, height * 0.38, 0.01).translate(0, y + height * 0.5, radius + 0.002),
        PALETTE.amber,
        0,
        0,
        0,
        ((index + 0.5) / slits) * Math.PI * 2,
      ),
    );
  }
  return y + height;
}

function addDome(parts: KitParts, dome: ProofDome["dome"], y: number): number {
  const { radius, height } = dome;
  const sphere = (radius * radius + height * height) / (2 * height);
  const reach = Math.asin(radius / sphere);
  const capPoint = (t: number, lift: number) => {
    const angle = reach * (1 - t);
    return new Vector2(
      Math.max(0.0001, (sphere + lift) * Math.sin(angle)),
      (sphere + lift) * Math.cos(angle) - (sphere - height),
    );
  };
  const span = (from: number, to: number, lift: number) =>
    Array.from({ length: 4 }, (_, step) => capPoint(from + ((to - from) * step) / 3, lift));
  parts.masonry.push(
    piece(new LatheGeometry(span(0, 1, 0), 32), PALETTE.seam, 0, y, 0),
    piece(new CylinderGeometry(radius + 0.025, radius + 0.03, 0.024, 32), PALETTE.armourDark, 0, y + 0.008, 0),
  );
  const step = (Math.PI * 2) / DOME_PANELS;
  for (let band = 0; band < DOME_BANDS.length - 1; band++) {
    const from = DOME_BANDS[band]! + 0.012;
    const to = DOME_BANDS[band + 1]! - 0.012;
    const inset = (to - from) * 0.12;
    for (let panel = 0; panel < DOME_PANELS; panel++) {
      const start = panel * step + (band % 2) * (step / 2) + PANEL_GAP;
      const length = step - 2 * PANEL_GAP;
      parts.masonry.push(
        piece(new LatheGeometry(span(from, to, 0.005), 2, start, length), PALETTE.armourLight, 0, y, 0),
        piece(
          new LatheGeometry(span(from + inset, to - inset, 0.009), 2, start + length * 0.08, length * 0.84),
          PALETTE.armour,
          0,
          y,
          0,
        ),
      );
    }
  }
  parts.masonry.push(
    piece(new LatheGeometry(span(DOME_BANDS.at(-1)! + 0.012, 1, 0.006), 16), PALETTE.armourDark, 0, y, 0),
  );
  return y + height;
}

function addCrownVent(parts: KitParts, radius: number, y: number): void {
  parts.masonry.push(piece(new CylinderGeometry(radius, radius * 1.08, 0.03, 24), PALETTE.armourDark, 0, y + 0.008, 0));
  parts.glow.push(
    piece(new TorusGeometry(radius * 0.84, 0.022, 6, 32).rotateX(Math.PI / 2), PALETTE.coral, 0, y + 0.02, 0),
    piece(new CylinderGeometry(radius * 0.6, radius * 0.6, 0.008, 20), PALETTE.violet, 0, y + 0.025, 0),
  );
}

function addRoofVents(parts: KitParts, radius: number, y: number): void {
  for (const side of [-1, 1]) {
    const x = side * radius * 0.7;
    const z = -radius * 0.52;
    parts.masonry.push(
      piece(new CylinderGeometry(0.032, 0.038, 0.11, 10), PALETTE.steel, x, y + 0.055, z),
      piece(new CylinderGeometry(0.056, 0.04, 0.028, 10), PALETTE.armourDark, x, y + 0.12, z),
    );
  }
}

function addAntennas(parts: KitParts, count: number, radius: number, y: number): void {
  const spots = [
    [-0.82, -0.3],
    [0.84, -0.22],
    [0.2, -0.9],
  ] as const;
  for (const [sx, sz] of spots.slice(0, count)) {
    const x = sx * radius;
    const z = sz * radius;
    parts.masonry.push(
      piece(new CylinderGeometry(0.01, 0.015, 0.22, 5), PALETTE.armourDark, x, y + 0.11, z),
      piece(new BoxGeometry(0.07, 0.01, 0.01), PALETTE.armourDark, x, y + 0.18, z),
    );
  }
}

function addPortal(parts: RealmKitParts, portal: Doorway & { readonly floor: number; readonly top: number }): void {
  const { width, front, floor, top } = portal;
  const height = top - floor;
  const depth = PORTAL_REACH + 0.1;
  const chamfer = Math.min(width * 0.22, height * 0.3);
  const outline = new Shape([
    new Vector2(-width / 2, 0),
    new Vector2(width / 2, 0),
    new Vector2(width / 2, height - chamfer),
    new Vector2(width / 2 - chamfer, height),
    new Vector2(-width / 2 + chamfer, height),
    new Vector2(-width / 2, height - chamfer),
  ]);
  parts.masonry.push(
    {
      geometry: new ExtrudeGeometry(outline, {
        depth,
        bevelEnabled: true,
        bevelSize: 0.008,
        bevelThickness: 0.008,
        bevelSegments: 1,
      }).translate(0, floor + 0.008, front - depth - 0.008),
      color: PALETTE.concrete,
    },
    piece(cutStoneBlock(width * 0.5, 0.018, 0.02), PALETTE.concreteDark, 0, top - chamfer * 0.7, front + 0.004),
  );
  const door = Math.min((height - 0.06) / 2, width * 0.36);
  addBlastDoor(parts, { y: floor + door + 0.03, z: front + 0.004, radius: door });
  addBanners(parts, width, floor + height * 0.86, front);
}

function addBlastDoor(parts: KitParts, door: { y: number; z: number; radius: number }): void {
  const { y, z, radius } = door;
  const faceOn = (geometry: BufferGeometry, out: number) => geometry.translate(0, y, z + out);
  parts.masonry.push(
    {
      geometry: faceOn(new CylinderGeometry(radius, radius, 0.024, 32).rotateX(Math.PI / 2), 0.004),
      color: PALETTE.armour,
    },
    { geometry: faceOn(new TorusGeometry(radius, 0.012, 6, 32), 0.012), color: PALETTE.steel },
  );
  for (let bolt = 0; bolt < 8; bolt++) {
    const angle = (bolt / 8) * Math.PI * 2;
    parts.masonry.push({
      geometry: faceOn(
        new BoxGeometry(0.014, 0.014, 0.01).translate(
          Math.cos(angle) * radius * 0.82,
          Math.sin(angle) * radius * 0.82,
          0,
        ),
        0.018,
      ),
      color: PALETTE.steel,
    });
  }
  parts.glow.push({
    geometry: faceOn(new TorusGeometry(radius + 0.018, 0.007, 5, 36), 0.006),
    color: PALETTE.coral,
  });
  const { field, mark } = starknetMarkGeometry(radius * 0.64);
  parts.masonry.push(
    { geometry: faceOn(field, 0.02), color: STARKNET_MARK_FIELD },
    { geometry: faceOn(mark, 0.02), color: STARKNET_MARK_WHITE },
  );
}

function addBanners(parts: KitParts, width: number, top: number, front: number): void {
  const bannerWidth = 0.08;
  for (const side of [-1, 1]) {
    const x = side * (width / 2 + 0.055);
    const z = front - 0.02;
    parts.masonry.push(
      piece(new CylinderGeometry(0.009, 0.012, top + 0.04, 6), PALETTE.armourDark, x, (top + 0.04) / 2, z),
      piece(
        new CylinderGeometry(0.006, 0.006, bannerWidth + 0.03, 5).rotateZ(Math.PI / 2),
        PALETTE.armourDark,
        x,
        top,
        z + 0.012,
      ),
    );
    parts.anchors.push({ top: [x, top, z + 0.022], width: bannerWidth, facing: 0 });
  }
}
