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

type Bunker = Omit<Casemate, "x" | "z" | "yaw">;

interface Terrace {
  readonly radius: number;
  readonly height: number;
  readonly stencil: boolean;
  readonly lit?: boolean;
}

interface BlastWall {
  readonly height: number;
  readonly thickness: number;
  readonly buttresses: boolean;
  readonly banked: boolean;
  readonly armourBand: boolean;
  readonly corner: Bunker;
  readonly gate: { readonly pylon: Bunker };
}

interface ProofDome {
  readonly plinth: { readonly radius: number; readonly height: number };
  readonly banks: boolean;
  readonly terraces: readonly Terrace[];
  readonly drum: number;
  readonly dome: { readonly radius: number; readonly height: number };
  readonly portal: { readonly width: number };
  readonly antennas: number;
  readonly wall: BlastWall;
}

const OCTAGON_TURN = Math.PI / 8;
const DOME_PANELS = 16;
const DOME_BANDS = [0, 0.42, 0.76] as const;
const PANEL_GAP = 0.014;
const PORTAL_REACH = 0.05;
const WALL_CORNERS = [1, 2, 3, 4, 5] as const;
const SLAB_LENGTH = 0.14;

const PROOF_DOMES = {
  [RealmLevels.Settlement]: {
    plinth: { radius: 0.6, height: 0.06 },
    banks: true,
    terraces: [
      { radius: 0.5, height: 0.3, stencil: true },
      { radius: 0.43, height: 0.24, stencil: false },
    ],
    drum: 0.05,
    dome: { radius: 0.37, height: 0.38 },
    portal: { width: 0.42 },
    antennas: 1,
    wall: {
      height: 0.14,
      thickness: 0.07,
      buttresses: false,
      banked: true,
      armourBand: false,
      corner: { width: 0.18, depth: 0.16, height: 0.22, armoured: false, cupola: false, litSlit: true },
      gate: { pylon: { width: 0.13, depth: 0.18, height: 0.3, armoured: false, cupola: false } },
    },
  },
  [RealmLevels.City]: {
    plinth: { radius: 0.6, height: 0.06 },
    banks: false,
    terraces: [
      { radius: 0.53, height: 0.26, stencil: true },
      { radius: 0.47, height: 0.22, stencil: true },
      { radius: 0.41, height: 0.18, stencil: false },
    ],
    drum: 0.05,
    dome: { radius: 0.37, height: 0.38 },
    portal: { width: 0.44 },
    antennas: 2,
    wall: {
      height: 0.22,
      thickness: 0.08,
      buttresses: true,
      banked: false,
      armourBand: false,
      corner: { width: 0.21, depth: 0.19, height: 0.3, armoured: false, cupola: false, litSlit: true },
      gate: { pylon: { width: 0.13, depth: 0.2, height: 0.38, armoured: false, cupola: false } },
    },
  },
  [RealmLevels.Kingdom]: {
    plinth: { radius: 0.6, height: 0.07 },
    banks: true,
    terraces: [
      { radius: 0.55, height: 0.3, stencil: true },
      { radius: 0.48, height: 0.26, stencil: true },
      { radius: 0.42, height: 0.2, stencil: false },
    ],
    drum: 0.06,
    dome: { radius: 0.38, height: 0.42 },
    portal: { width: 0.46 },
    antennas: 2,
    wall: {
      height: 0.28,
      thickness: 0.09,
      buttresses: true,
      banked: true,
      armourBand: false,
      corner: { width: 0.23, depth: 0.21, height: 0.36, armoured: false, cupola: true },
      gate: { pylon: { width: 0.13, depth: 0.22, height: 0.46, armoured: false, cupola: true } },
    },
  },
  [RealmLevels.Empire]: {
    plinth: { radius: 0.6, height: 0.07 },
    banks: true,
    terraces: [
      { radius: 0.56, height: 0.32, stencil: true },
      { radius: 0.49, height: 0.28, stencil: true, lit: true },
      { radius: 0.43, height: 0.24, stencil: false },
    ],
    drum: 0.07,
    dome: { radius: 0.39, height: 0.46 },
    portal: { width: 0.48 },
    antennas: 3,
    wall: {
      height: 0.32,
      thickness: 0.1,
      buttresses: true,
      banked: true,
      armourBand: true,
      corner: { width: 0.25, depth: 0.23, height: 0.42, armoured: true, cupola: true },
      gate: { pylon: { width: 0.14, depth: 0.24, height: 0.52, armoured: true, cupola: true } },
    },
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
  buildBlastWall(parts, PROOF_DOMES[level].wall, PROOF_DOMES[level].portal.width + 0.06);
  return {
    parts,
    perimeter: BASE_REALM_PERIMETER,
    assemble: (kept) => assembleKitGltf(`starknet-realm-${level}`, kept),
  };
}

function buildProofDome(parts: RealmKitParts, design: ProofDome): void {
  const doorway = doorwayOf(design);
  const floor = addPlinth(parts, design.plinth);
  const base = design.terraces[0]!;
  if (design.banks) {
    addBaseBank(parts, base, design.plinth.radius, floor, doorway);
    addDoorRamps(parts, doorway, floor, base.height);
  }
  const terraceTop = addTerraces(parts, design.terraces, floor);
  const eave = addDrum(parts, design.dome.radius, design.drum, terraceTop);
  const domeTop = addDome(parts, design.dome, eave);
  addCrownVent(parts, design.dome.radius * 0.3, domeTop);
  const rim = {
    radius: (base.radius * Math.cos(Math.PI / 8) + design.terraces[1]!.radius) / 2,
    y: floor + base.height,
  };
  addRoofVents(parts, rim.radius, rim.y);
  addAntennas(parts, design.antennas, rim.radius, rim.y);
  const door = doorway.width * 0.36;
  addPortal(parts, { ...doorway, floor, top: Math.min(eave - 0.02, floor + 2 * door + 0.1) });
  addPlinthStep(parts, design.plinth, doorway, floor);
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
    opening: width / 2 + 0.06,
  };
}

function addPlinth(parts: KitParts, plinth: ProofDome["plinth"]): number {
  const { radius, height } = plinth;
  parts.masonry.push(
    piece(octagon(radius, radius * 1.02, height * 0.8), PALETTE.earth, 0, height * 0.4, 0),
    piece(octagon(radius * 0.995, radius, height * 0.2), PALETTE.grass, 0, height * 0.9, 0),
  );
  return height;
}

function addPlinthStep(parts: KitParts, plinth: ProofDome["plinth"], doorway: Doorway, floor: number): void {
  const edge = plinth.radius * Math.cos(Math.PI / 8);
  const width = doorway.width * 0.7;
  parts.masonry.push(
    piece(
      cutStoneBlock(width, 0.016, edge - doorway.front + 0.02),
      PALETTE.concreteShade,
      0,
      floor - 0.004,
      (edge + doorway.front) / 2,
    ),
    piece(cutStoneBlock(width, floor / 2, 0.04).translate(0, floor / 4, 0), PALETTE.concrete, 0, 0, edge + 0.018),
  );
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

function addBaseBank(parts: KitParts, terrace: Terrace, outer: number, floor: number, doorway: Doorway): void {
  const height = terrace.height * 0.62;
  const inner = terrace.radius * 0.96;
  const at = (share: number, rise: number) => new Vector2(outer + (inner - outer) * share, height * rise);
  const profile = [at(0, 0), at(0.45, 0.62), at(0.8, 0.94), at(1, 1)];
  addOpenRing(parts, profile, doorway.opening / outer, floor);
}

function addDoorRamps(parts: KitParts, doorway: Doorway, floor: number, height: number): void {
  for (const side of [-1, 1]) {
    parts.masonry.push(
      piece(
        new SphereGeometry(1, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2).scale(0.05, height * 0.5, 0.08),
        PALETTE.grass,
        side * (doorway.width / 2 + 0.05),
        floor,
        doorway.front - 0.09,
      ),
    );
  }
}

function buildBlastWall(parts: RealmKitParts, wall: BlastWall, opening: number): void {
  const ring = gatedRing(opening / 2 + wall.gate.pylon.width / 2);
  for (let index = 0; index < ring.length - 1; index++) addWallRun(parts, wall, ring[index]!, ring[index + 1]!);
  for (const index of WALL_CORNERS) {
    const [x, z] = POINTY_HEX_PERIMETER[index]!;
    addCasemate(parts, { ...wall.corner, x, z, yaw: Math.atan2(x, z) }, 0, true);
  }
  addGateway(parts, wall.gate, opening);
}

function gatedRing(reach: number): (readonly [number, number])[] {
  const ring = [...POINTY_HEX_PERIMETER];
  const toPylon = (end: readonly [number, number], next: readonly [number, number]) => {
    const t = (Math.abs(end[0]) - reach) / (Math.abs(end[0]) - Math.abs(next[0]));
    return [end[0] + (next[0] - end[0]) * t, end[1] + (next[1] - end[1]) * t] as const;
  };
  ring[0] = toPylon(ring[0]!, ring[1]!);
  ring[ring.length - 1] = toPylon(ring.at(-1)!, ring.at(-2)!);
  return ring;
}

function addWallRun(
  parts: KitParts,
  wall: BlastWall,
  from: readonly [number, number],
  to: readonly [number, number],
): void {
  const [fx, fz] = from;
  const [tx, tz] = to;
  const length = Math.hypot(tx - fx, tz - fz);
  const yaw = Math.atan2(tx - fx, tz - fz);
  const along = (share: number) => [fx + (tx - fx) * share, fz + (tz - fz) * share] as const;
  const [mx, mz] = along(0.5);
  const { height, thickness } = wall;
  const run = (geometry: BufferGeometry, color: string, x = mx, z = mz) => piece(geometry, color, x, 0, z, yaw);
  parts.masonry.push(
    run(chamferedBlock(thickness, height, length + 0.04, thickness * 0.3, thickness * 0.14), PALETTE.concrete),
    run(new BoxGeometry(thickness * 0.7, 0.024, length + 0.05).translate(0, height + 0.008, 0), PALETTE.concreteLight),
  );
  const slabs = Math.max(2, Math.round(length / SLAB_LENGTH));
  for (let slab = 1; slab < slabs; slab++) {
    parts.masonry.push(
      run(
        new BoxGeometry(thickness + 0.006, height * 0.86, 0.006).translate(
          0,
          height * 0.45,
          (slab / slabs - 0.5) * length,
        ),
        PALETTE.concreteDark,
      ),
    );
  }
  if (wall.armourBand) {
    parts.masonry.push(
      run(new BoxGeometry(thickness * 0.94, 0.04, length + 0.03).translate(0, height * 0.6, 0), PALETTE.armour),
    );
  }
  if (wall.buttresses) {
    for (const share of [0.3, 0.7]) {
      const [x, z] = along(share);
      parts.masonry.push(
        run(
          cutStoneBlock(thickness * 1.9, height * 0.82, 0.07).translate(0, (height * 0.82) / 2, 0),
          PALETTE.concreteShade,
          x,
          z,
        ),
      );
    }
  }
  if (wall.banked) {
    const reach = thickness / 2 + height * 0.5;
    const bank = new Shape([
      new Vector2(-reach, 0),
      new Vector2(reach, 0),
      new Vector2(thickness * 0.5, height * 0.62),
      new Vector2(-thickness * 0.5, height * 0.62),
    ]);
    parts.masonry.push(
      run(
        new ExtrudeGeometry(bank, { depth: length * 0.92, bevelEnabled: false }).translate(0, 0, -length * 0.46),
        PALETTE.grass,
      ),
    );
  }
}

function addGateway(parts: RealmKitParts, gate: BlastWall["gate"], opening: number): void {
  const { pylon } = gate;
  const z = BASE_REALM_PERIMETER.gateZ + 0.04;
  const reach = opening / 2 + pylon.width / 2;
  for (const side of [-1, 1]) {
    addCasemate(parts, { ...pylon, x: side * reach, z, yaw: 0 }, 0, false);
    parts.masonry.push(
      piece(
        new BoxGeometry(0.05, pylon.height * 0.66, 0.02).translate(0, pylon.height * 0.33, 0),
        PALETTE.armourDark,
        side * (opening / 2 - 0.022),
        0,
        z - pylon.depth / 2 + 0.03,
      ),
    );
  }
  parts.masonry.push(piece(new BoxGeometry(opening, 0.012, 0.03), PALETTE.steel, 0, 0.006, z));
  parts.glow.push(
    ...[-1, 1].map((side) =>
      piece(new BoxGeometry(0.03, 0.03, 0.03), PALETTE.coral, side * reach, pylon.height + 0.04, z + pylon.depth * 0.3),
    ),
  );
  addBanners(parts, 2 * reach - 0.11, pylon.height * 0.92, z + pylon.depth / 2 + 0.012);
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
    bevelSegments: 1,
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
      new SphereGeometry(1, 10, 4, 0, Math.PI * 2, 0, Math.PI / 2)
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
    const glyphs = 4;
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
    piece(new TorusGeometry(radius * 0.84, 0.022, 4, 24).rotateX(Math.PI / 2), PALETTE.coral, 0, y + 0.02, 0),
    piece(new CylinderGeometry(radius * 0.6, radius * 0.6, 0.008, 20), PALETTE.violet, 0, y + 0.025, 0),
  );
}

function addRoofVents(parts: KitParts, radius: number, y: number): void {
  for (const angle of [-2.4, 2.4]) {
    const x = Math.sin(angle) * radius;
    const z = Math.cos(angle) * radius;
    parts.masonry.push(
      piece(new CylinderGeometry(0.03, 0.036, 0.1, 10), PALETTE.steel, x, y + 0.05, z),
      piece(new CylinderGeometry(0.052, 0.038, 0.026, 10), PALETTE.armourDark, x, y + 0.11, z),
    );
  }
}

function addAntennas(parts: KitParts, count: number, radius: number, y: number): void {
  const angles = [-1.75, 1.85, 3.0];
  for (const angle of angles.slice(0, count)) {
    const x = Math.sin(angle) * radius;
    const z = Math.cos(angle) * radius;
    parts.masonry.push(
      piece(new CylinderGeometry(0.01, 0.015, 0.3, 5), PALETTE.armourDark, x, y + 0.15, z),
      piece(new BoxGeometry(0.07, 0.01, 0.01), PALETTE.armourDark, x, y + 0.25, z),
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
}

function addBlastDoor(parts: KitParts, door: { y: number; z: number; radius: number }): void {
  const { y, z, radius } = door;
  const faceOn = (geometry: BufferGeometry, out: number) => geometry.translate(0, y, z + out);
  parts.masonry.push(
    {
      geometry: faceOn(new CylinderGeometry(radius, radius, 0.024, 32).rotateX(Math.PI / 2), 0.004),
      color: PALETTE.armour,
    },
    { geometry: faceOn(new TorusGeometry(radius, 0.012, 4, 24), 0.012), color: PALETTE.steel },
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
    geometry: faceOn(new TorusGeometry(radius + 0.018, 0.007, 4, 28), 0.006),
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
