import {
  BoxGeometry,
  BufferGeometry,
  ConeGeometry,
  CylinderGeometry,
  Float32BufferAttribute,
  IcosahedronGeometry,
  OctahedronGeometry,
  SphereGeometry,
} from "three";
import type { GLTF } from "three/addons/loaders/GLTFLoader.js";
import { seededRandom } from "../utils/seeded-random";
import {
  type AnimatedKitParts,
  assembleAnimatedSupportBuildingGltf,
  SHARED_PROP_PALETTE,
  wheatMotion,
} from "./building-motion-material";
import { piece } from "./realm-kit-primitives";

const NATURE_PLACES = ["pond", "garden", "meadow", "orchard", "grove", "pasture"] as const;
type NaturePlace = (typeof NATURE_PLACES)[number];

export const NATURE_PATHS = {
  pond: "procedural:nature:pond",
  garden: "procedural:nature:garden",
  meadow: "procedural:nature:meadow",
  orchard: "procedural:nature:orchard",
  grove: "procedural:nature:grove",
  pasture: "procedural:nature:pasture",
} as const satisfies Record<NaturePlace, string>;

const NATURE_KIT_PATH = /^procedural:nature:([a-z]+)(?:@(\d+))?$/;
export const HEX_EDGES = 6;
const JOINS_DRAWN_HERE = 3;
const CENTRE_SPAN = Math.sqrt(3);

const PALETTE = {
  ...SHARED_PROP_PALETTE,
  water: "#6fb9cf",
  waterDeep: "#4f9fbb",
  waterLight: "#a3d8e4",
  bank: "#7c6a48",
  reed: "#6f8f3a",
  reedDark: "#4f6c2a",
  cattail: "#6b4428",
  lily: "#4f8a3c",
  lilyFlower: "#f2d7e4",
  leaf: "#4d7e37",
  leafLight: "#6a9a45",
  leafDark: "#355f2b",
  oak: "#3f6b30",
  pine: "#2f5a36",
  birchBark: "#e7e1d2",
  bark: "#5d4128",
  apple: "#c8372c",
  appleGold: "#e2a43a",
  grass: "#7fa246",
  grassLight: "#9bb955",
  grassDry: "#b7b25b",
  poppy: "#d23a2e",
  cornflower: "#5d79d6",
  daisy: "#f4f1e6",
  buttercup: "#f2cb3a",
  violet: "#9a66c8",
  rose: "#e0567f",
  roseLight: "#f7b3c6",
  lavender: "#8d6fd1",
  lavenderLight: "#bfaaf0",
  box: "#5f9a3c",
  paving: "#f6f0e2",
  pavingShade: "#ebe2d0",
  straw: "#e6c46e",
  strawShade: "#c9a352",
  wool: "#f1ece0",
  muzzle: "#2e2722",
  horse: "#7a4b2c",
  horseDark: "#4a2d1a",
  stone: "#a59d8d",
  stoneLight: "#c9c1ae",
} as const;

const FLOWERS = [PALETTE.poppy, PALETTE.cornflower, PALETTE.daisy, PALETTE.buttercup, PALETTE.violet] as const;

const BUILDERS = {
  pond: buildPond,
  garden: buildGarden,
  meadow: buildMeadow,
  orchard: buildOrchard,
  grove: buildGrove,
  pasture: buildPasture,
} as const satisfies Record<NaturePlace, (parts: AnimatedKitParts, joins: number) => void>;

const JOINS = {
  pond: joinPond,
  meadow: joinMeadow,
  orchard: joinOrchard,
  grove: joinGrove,
  pasture: joinPasture,
} as const satisfies Record<Exclude<NaturePlace, "garden">, (parts: AnimatedKitParts) => void>;

export function joinedNaturePath(path: string, joins: number): string {
  return `${path}@${joins}`;
}

function parseNaturePath(path: string): { place: NaturePlace; joins: number } | null {
  const [, id, mask] = NATURE_KIT_PATH.exec(path) ?? [];
  const place = NATURE_PLACES.find((known) => known === id);
  const joins = Number(mask ?? 0);
  return place && joins < 1 << HEX_EDGES ? { place, joins } : null;
}

export function isNatureKitPath(path: string): boolean {
  return parseNaturePath(path) !== null;
}

export function resolveNatureKit(path: string): GLTF | null {
  const parsed = parseNaturePath(path);
  if (!parsed) return null;
  const parts: AnimatedKitParts = { masonry: [], glow: [] };
  const { place, joins } = parsed;
  BUILDERS[place](parts, joins);
  if (place !== "garden") {
    for (let edge = 0; edge < JOINS_DRAWN_HERE; edge++) if (isJoined(joins, edge)) addJoin(parts, JOINS[place], edge);
  }
  return assembleAnimatedSupportBuildingGltf(`nature-${place}-${joins}`, parts, 0);
}

function addJoin(parts: AnimatedKitParts, drawJoin: (parts: AnimatedKitParts) => void, edge: number): void {
  const join: AnimatedKitParts = { masonry: [], glow: [] };
  drawJoin(join);
  const angle = edgeAngle(edge);
  for (const part of join.masonry) {
    part.geometry
      .rotateY(-angle)
      .translate((Math.cos(angle) * CENTRE_SPAN) / 2, 0, (Math.sin(angle) * CENTRE_SPAN) / 2);
    parts.masonry.push(part);
  }
}

function blob(radius: number, wobble: number, seed: number, segments = 28): BufferGeometry {
  const random = seededRandom(seed);
  const disc = new CylinderGeometry(radius, radius, 1, segments, 1);
  const position = disc.getAttribute("position");
  const offsets = Array.from({ length: segments }, () => 1 + (random() - 0.5) * wobble);
  for (let index = 0; index < position.count; index++) {
    const x = position.getX(index);
    const z = position.getZ(index);
    const length = Math.hypot(x, z);
    if (length < 1e-6) continue;
    const angle = Math.atan2(z, x);
    const slot = ((Math.round((angle / (Math.PI * 2)) * segments) % segments) + segments) % segments;
    const scale = offsets[slot]!;
    position.setXYZ(index, x * scale, position.getY(index), z * scale);
  }
  disc.computeVertexNormals();
  return disc;
}

function slab(geometry: BufferGeometry, height: number): BufferGeometry {
  return geometry.scale(1, height, 1).translate(0, height / 2, 0);
}

const PLOT_REACH = 0.7;

function insidePlot(x: number, z: number, margin = 0): boolean {
  const reach = PLOT_REACH - margin;
  const ax = Math.abs(x);
  const az = Math.abs(z);
  return az <= reach && az * 0.5 + ax * (Math.sqrt(3) / 2) <= reach;
}

function addTuft(parts: AnimatedKitParts, x: number, z: number, height: number, color: string, radius = 0.03): void {
  parts.masonry.push({
    ...piece(new ConeGeometry(radius, height, 4, 1, true).translate(0, height / 2, 0), color, x, 0, z),
    motion: wheatMotion(0.02, 0.01),
    matte: true,
  });
}

function addFlower(parts: AnimatedKitParts, x: number, z: number, y: number, color: string, size = 0.018): void {
  parts.masonry.push({ ...piece(new OctahedronGeometry(size, 0), color, x, y, z), matte: true });
}

function addRock(parts: AnimatedKitParts, x: number, z: number, size: number, yaw: number, color: string): void {
  parts.masonry.push(piece(new IcosahedronGeometry(size, 0).scale(1.2, 0.6, 0.9), color, x, size * 0.6, z, yaw));
}

function addBush(parts: AnimatedKitParts, x: number, z: number, size: number, color: string): void {
  parts.masonry.push({
    ...piece(new IcosahedronGeometry(size, 1).scale(1.2, 0.75, 1), color, x, size * 0.75, z),
    matte: true,
  });
}

function addReeds(parts: AnimatedKitParts, x: number, z: number, seed: number): void {
  const random = seededRandom(seed);
  for (let index = 0; index < 9; index++) {
    const angle = random() * Math.PI * 2;
    const reach = random() * 0.07;
    const height = 0.13 + random() * 0.1;
    const rx = x + Math.cos(angle) * reach;
    const rz = z + Math.sin(angle) * reach;
    parts.masonry.push({
      ...piece(
        new ConeGeometry(0.01, height, 3).translate(0, height / 2, 0),
        index % 2 ? PALETTE.reed : PALETTE.reedDark,
        rx,
        0,
        rz,
      ),
      motion: wheatMotion(0.025, 0.02),
    });
    if (index % 3 === 0) {
      parts.masonry.push({
        ...piece(new CylinderGeometry(0.013, 0.013, 0.05, 5), PALETTE.cattail, rx, height - 0.015, rz),
        motion: wheatMotion(0.025, 0.02),
      });
    }
  }
}

function addLily(parts: AnimatedKitParts, x: number, z: number, radius: number, flower: boolean): void {
  parts.masonry.push(piece(new CylinderGeometry(radius, radius, 0.006, 9, 1), PALETTE.lily, x, 0.04, z));
  if (flower) addFlower(parts, x + radius * 0.2, z, 0.05, PALETTE.lilyFlower, 0.018);
}

export const POND_WATER_Y = 0.038;
export const POND_JETTY = { x: -0.3, z: 0.36 } as const;

function addWater(parts: AnimatedKitParts, geometry: () => BufferGeometry): void {
  parts.masonry.push(piece(slab(geometry().scale(1.1, 1, 1.1), 0.026), PALETTE.bank, 0, 0, 0));
  parts.masonry.push(piece(slab(geometry(), 0.036), PALETTE.water, 0, 0, 0));
  parts.masonry.push(piece(slab(geometry().scale(0.6, 1, 0.6), POND_WATER_Y), PALETTE.waterDeep, 0, 0, 0));
}

function buildPond(parts: AnimatedKitParts): void {
  addWater(parts, () => blob(0.6, 0.16, 41).scale(1, 1, 0.92));
  addLily(parts, 0.18, 0.14, 0.055, true);
  addLily(parts, 0.27, 0.05, 0.04, false);
  addLily(parts, -0.22, -0.2, 0.05, true);
  addLily(parts, -0.12, 0.28, 0.04, false);
  addLily(parts, 0.1, -0.3, 0.045, false);
  addReeds(parts, -0.6, 0.1, 3);
  addReeds(parts, 0.48, -0.38, 5);
  addReeds(parts, 0.1, -0.6, 7);
  addReeds(parts, 0.6, 0.22, 8);
  addRock(parts, 0.6, -0.08, 0.06, 0.4, PALETTE.stone);
  addRock(parts, 0.52, 0.36, 0.045, 1.2, PALETTE.stoneLight);
  addRock(parts, -0.44, -0.46, 0.055, 2.1, PALETTE.stone);
  addBush(parts, -0.52, -0.3, 0.06, PALETTE.leaf);
  addJetty(parts);
}

function addJetty(parts: AnimatedKitParts): void {
  const { x, z } = POND_JETTY;
  for (let plank = 0; plank < 6; plank++) {
    parts.masonry.push(
      piece(
        new BoxGeometry(0.17, 0.016, 0.045),
        plank % 2 ? PALETTE.timberLight : PALETTE.timber,
        x,
        0.055,
        z + plank * 0.05,
      ),
    );
  }
  for (const px of [x - 0.08, x + 0.08]) {
    for (const pz of [z, z + 0.24]) {
      parts.masonry.push(piece(new CylinderGeometry(0.014, 0.014, 0.1, 5), PALETTE.timberDark, px, 0.05, pz));
    }
  }
}

function joinPond(parts: AnimatedKitParts): void {
  addWater(parts, () => blob(0.5, 0.1, 43).scale(CENTRE_SPAN * 0.5, 1, 1.15));
  addLily(parts, 0.05, -0.1, 0.05, true);
  addReeds(parts, 0, 0.42, 9);
}

const EDGE_APOTHEM = CENTRE_SPAN / 2;
const GARDEN_APOTHEM = 0.72;
const GARDEN_PATH_HALF = 0.095;
const GARDEN_COURT = 0.3;
const GARDEN_BEDS = [
  [PALETTE.rose, PALETTE.roseLight],
  [PALETTE.lavender, PALETTE.lavenderLight],
] as const;

const edgeAngle = (edge: number): number => (edge * Math.PI) / 3;

const isJoined = (joins: number, edge: number): boolean => (joins & (1 << (edge % HEX_EDGES))) !== 0;

function buildGarden(parts: AnimatedKitParts, joins: number): void {
  addCourt(parts);
  addFountain(parts);
  for (let edge = 0; edge < HEX_EDGES; edge++) {
    addStonePath(parts, edge, isJoined(joins, edge) ? EDGE_APOTHEM : GARDEN_APOTHEM);
    addCornerBed(parts, edge, joins);
  }
}

function addCourt(parts: AnimatedKitParts): void {
  const stones = 12;
  for (let stone = 0; stone < stones; stone++) {
    const arc = (Math.PI * 2) / stones;
    const wedge = new CylinderGeometry(GARDEN_COURT - 0.02, GARDEN_COURT - 0.02, 0.024, 2, 1, false, 0.02, arc - 0.04);
    const colour = stone % 2 ? PALETTE.paving : PALETTE.pavingShade;
    parts.masonry.push(piece(wedge, colour, 0, 0.012, 0, stone * arc));
  }
}

function addFountain(parts: AnimatedKitParts): void {
  parts.masonry.push(
    piece(new CylinderGeometry(0.15, 0.16, 0.075, 12), PALETTE.paving, 0, 0.038, 0),
    piece(new CylinderGeometry(0.122, 0.122, 0.008, 12), PALETTE.water, 0, 0.078, 0),
    piece(new CylinderGeometry(0.024, 0.036, 0.13, 6), PALETTE.pavingShade, 0, 0.13, 0),
    piece(new CylinderGeometry(0.075, 0.03, 0.035, 10), PALETTE.paving, 0, 0.2, 0),
    piece(new CylinderGeometry(0.06, 0.06, 0.008, 10), PALETTE.waterLight, 0, 0.218, 0),
  );
}

function addStonePath(parts: AnimatedKitParts, edge: number, end: number): void {
  const random = seededRandom(200 + edge);
  const angle = edgeAngle(edge);
  const stones = Math.round((end - GARDEN_COURT) / 0.14);
  const length = (end - GARDEN_COURT) / stones;
  for (let stone = 0; stone < stones; stone++) {
    const reach = GARDEN_COURT + (stone + 0.5) * length;
    const slabStone = new BoxGeometry(length - 0.018, 0.022, 0.135 + random() * 0.02);
    const yaw = -angle + (random() - 0.5) * 0.12;
    const colour = random() > 0.5 ? PALETTE.paving : PALETTE.pavingShade;
    parts.masonry.push(piece(slabStone, colour, Math.cos(angle) * reach, 0.011, Math.sin(angle) * reach, yaw));
  }
}

interface GroundPoint {
  readonly x: number;
  readonly z: number;
}

const onEdge = (edge: number, reach: number, across: number): GroundPoint => {
  const angle = edgeAngle(edge);
  return {
    x: Math.cos(angle) * reach - Math.sin(angle) * across,
    z: Math.sin(angle) * reach + Math.cos(angle) * across,
  };
};

interface BedBorder {
  readonly from: GroundPoint;
  readonly to: GroundPoint;
  readonly open: boolean;
}

function cornerBedBorders(corner: number, joins: number): BedBorder[] {
  const next = corner + 1;
  const near = isJoined(joins, corner) ? EDGE_APOTHEM : GARDEN_APOTHEM;
  const far = isJoined(joins, next) ? EDGE_APOTHEM : GARDEN_APOTHEM;
  const outline = [
    onEdge(corner, GARDEN_COURT, GARDEN_PATH_HALF),
    onEdge(corner, near, GARDEN_PATH_HALF),
    onEdge(corner, near, (far - near / 2) / (Math.sqrt(3) / 2)),
    onEdge(next, far, -GARDEN_PATH_HALF),
    onEdge(next, GARDEN_COURT, -GARDEN_PATH_HALF),
  ];
  const open = [false, isJoined(joins, corner), isJoined(joins, next), false, false];
  return outline.map((from, index) => ({ from, to: outline[(index + 1) % outline.length]!, open: open[index]! }));
}

const insideBy = ({ from, to }: BedBorder, point: GroundPoint): number =>
  ((to.x - from.x) * (point.z - from.z) - (to.z - from.z) * (point.x - from.x)) /
  Math.hypot(to.x - from.x, to.z - from.z);

function addCornerBed(parts: AnimatedKitParts, corner: number, joins: number): void {
  const borders = cornerBedBorders(corner, joins);
  parts.masonry.push({ ...piece(bedMound(borders, 0.05), PALETTE.leafDark), matte: true });
  for (const border of borders) if (!border.open) addBoxEdging(parts, border);
  addBlooms(parts, borders, corner);
  const angle = edgeAngle(corner + 0.5);
  addTopiary(parts, Math.cos(angle) * 0.52, Math.sin(angle) * 0.52);
}

function bedMound(borders: readonly BedBorder[], height: number): BufferGeometry {
  const triangles = borders.slice(1, -1).flatMap(({ from, to }) => [borders[0]!.from, to, from]);
  return new BufferGeometry().setAttribute(
    "position",
    new Float32BufferAttribute(
      triangles.flatMap(({ x, z }) => [x, height, z]),
      3,
    ),
  );
}

function addBoxEdging(parts: AnimatedKitParts, { from, to }: BedBorder): void {
  const length = Math.hypot(to.x - from.x, to.z - from.z);
  const yaw = -Math.atan2(to.z - from.z, to.x - from.x);
  const hedge = new BoxGeometry(length + 0.045, 0.085, 0.05);
  parts.masonry.push({
    ...piece(hedge, PALETTE.box, (from.x + to.x) / 2, 0.042, (from.z + to.z) / 2, yaw),
    matte: true,
  });
}

function addBlooms(parts: AnimatedKitParts, borders: readonly BedBorder[], corner: number): void {
  const random = seededRandom(300 + corner);
  const [bloom, bloomLight] = GARDEN_BEDS[corner % GARDEN_BEDS.length]!;
  const spacing = 0.066;
  const rowStep = (spacing * Math.sqrt(3)) / 2;
  for (let row = -15; row <= 15; row++) {
    for (let column = -15; column <= 15; column++) {
      const point = {
        x: (column + (row % 2 ? 0.5 : 0)) * spacing + (random() - 0.5) * 0.014,
        z: row * rowStep + (random() - 0.5) * 0.014,
      };
      if (borders.some((border) => insideBy(border, point) < (border.open ? 0 : 0.05))) continue;
      const size = 0.034 + random() * 0.008;
      parts.masonry.push({
        ...piece(
          new SphereGeometry(size, 5, 2, 0, Math.PI * 2, 0, Math.PI / 2),
          random() > 0.35 ? bloom : bloomLight,
          point.x,
          0.056 + random() * 0.016,
          point.z,
          random() * Math.PI,
        ),
        matte: true,
      });
    }
  }
}

function addTopiary(parts: AnimatedKitParts, x: number, z: number): void {
  parts.masonry.push(
    { ...piece(new ConeGeometry(0.075, 0.24, 8), PALETTE.oak, x, 0.17, z), matte: true },
    { ...piece(new IcosahedronGeometry(0.03, 0), PALETTE.oak, x, 0.3, z), matte: true },
  );
}

function scatterMeadow(
  parts: AnimatedKitParts,
  inside: (x: number, z: number) => boolean,
  seed: number,
  flowers: number,
): void {
  const random = seededRandom(seed);
  const grass = [PALETTE.grass, PALETTE.grassLight, PALETTE.grassDry] as const;
  for (let x = -1; x <= 1; x += 0.06) {
    for (let z = -0.8; z <= 0.8; z += 0.06) {
      const tx = x + (random() - 0.5) * 0.04;
      const tz = z + (random() - 0.5) * 0.04;
      if (!inside(tx, tz)) continue;
      addTuft(parts, tx, tz, 0.07 + random() * 0.06, grass[Math.floor(random() * grass.length)]!, 0.034);
      if (random() < flowers) {
        const colour = FLOWERS[Math.floor(random() * FLOWERS.length)]!;
        addFlower(parts, tx + 0.012, tz + 0.01, 0.09 + random() * 0.05, colour, 0.02);
      }
    }
  }
}

function buildMeadow(parts: AnimatedKitParts): void {
  scatterMeadow(parts, (x, z) => insidePlot(x, z, 0.04) && Math.hypot(x - 0.24, z + 0.2) > 0.15, 71, 0.5);
  addSkep(parts, 0.2, -0.22);
  addSkep(parts, 0.34, -0.1);
  addSkep(parts, 0.1, -0.08);
  addRock(parts, -0.34, 0.34, 0.055, 0.7, PALETTE.stone);
}

function addSkep(parts: AnimatedKitParts, x: number, z: number): void {
  parts.masonry.push(piece(new CylinderGeometry(0.065, 0.065, 0.03, 8), PALETTE.timber, x, 0.015, z));
  for (let ring = 0; ring < 4; ring++) {
    const radius = 0.065 - ring * 0.013;
    parts.masonry.push(
      piece(
        new CylinderGeometry(radius - 0.008, radius, 0.034, 10),
        ring % 2 ? PALETTE.strawShade : PALETTE.straw,
        x,
        0.047 + ring * 0.031,
        z,
      ),
    );
  }
  parts.masonry.push(piece(new BoxGeometry(0.026, 0.018, 0.012), PALETTE.muzzle, x, 0.045, z + 0.062));
}

function joinMeadow(parts: AnimatedKitParts): void {
  const half = CENTRE_SPAN / 2;
  scatterMeadow(parts, (x, z) => Math.abs(x) < half - 0.5 && Math.abs(z) < 0.4, 73, 0.5);
}

function addFruitTree(parts: AnimatedKitParts, x: number, z: number, height: number, seed: number): void {
  const random = seededRandom(seed);
  parts.masonry.push(piece(new CylinderGeometry(0.024, 0.034, height * 0.55, 6), PALETTE.bark, x, height * 0.27, z));
  const crown = height * 0.34;
  parts.masonry.push({
    ...piece(new IcosahedronGeometry(crown, 1).scale(1, 0.82, 1), PALETTE.leaf, x, height * 0.7, z),
    matte: true,
  });
  parts.masonry.push({
    ...piece(
      new IcosahedronGeometry(crown * 0.7, 1),
      PALETTE.leafLight,
      x - crown * 0.3,
      height * 0.82,
      z + crown * 0.2,
    ),
    matte: true,
  });
  for (let fruit = 0; fruit < 11; fruit++) {
    const angle = random() * Math.PI * 2;
    const lift = (random() - 0.3) * crown * 0.9;
    addFlower(
      parts,
      x + Math.cos(angle) * crown * 0.92,
      z + Math.sin(angle) * crown * 0.92,
      height * 0.7 + lift,
      random() > 0.25 ? PALETTE.apple : PALETTE.appleGold,
      0.022,
    );
  }
}

function buildOrchard(parts: AnimatedKitParts): void {
  const trees: readonly [number, number][] = [
    [-0.34, -0.4],
    [0, -0.46],
    [0.34, -0.4],
    [-0.5, 0],
    [0.5, 0],
    [-0.32, 0.4],
    [0.02, 0.46],
    [0.34, 0.4],
  ];
  trees.forEach(([x, z], index) => addFruitTree(parts, x, z, 0.46 + (index % 3) * 0.04, 80 + index));
  addCrate(parts, 0.1, 0.02);
  addCrate(parts, 0.2, 0.1);
  addLadder(parts, -0.12, 0.04);
  scatterMeadow(parts, (x, z) => insidePlot(x, z, 0.1) && Math.abs(z) < 0.2 && Math.abs(x) > 0.3, 82, 0.1);
}

function addCrate(parts: AnimatedKitParts, x: number, z: number): void {
  parts.masonry.push(piece(new BoxGeometry(0.09, 0.055, 0.075), PALETTE.timberLight, x, 0.028, z, 0.3));
  for (let apple = 0; apple < 4; apple++) {
    addFlower(
      parts,
      x - 0.022 + (apple % 2) * 0.04,
      z - 0.015 + Math.floor(apple / 2) * 0.03,
      0.062,
      PALETTE.apple,
      0.018,
    );
  }
}

function addLadder(parts: AnimatedKitParts, x: number, z: number): void {
  for (const side of [-1, 1]) {
    parts.masonry.push(piece(new BoxGeometry(0.014, 0.3, 0.014), PALETTE.timber, x + side * 0.035, 0.14, z));
  }
  for (let rung = 0; rung < 5; rung++) {
    parts.masonry.push(piece(new BoxGeometry(0.07, 0.01, 0.01), PALETTE.timberLight, x, 0.04 + rung * 0.06, z));
  }
}

function joinOrchard(parts: AnimatedKitParts): void {
  addFruitTree(parts, 0, -0.3, 0.48, 91);
  addFruitTree(parts, 0, 0.3, 0.46, 92);
}

function addOak(parts: AnimatedKitParts, x: number, z: number, height: number, seed: number): void {
  const random = seededRandom(seed);
  parts.masonry.push(piece(new CylinderGeometry(0.028, 0.042, height * 0.5, 6), PALETTE.bark, x, height * 0.25, z));
  const crown = height * 0.3;
  const tones = [PALETTE.oak, PALETTE.leafDark, PALETTE.leaf] as const;
  for (let lobe = 0; lobe < 4; lobe++) {
    const angle = random() * Math.PI * 2;
    const reach = lobe === 0 ? 0 : crown * 0.55;
    parts.masonry.push({
      ...piece(
        new IcosahedronGeometry(crown * (lobe === 0 ? 1 : 0.72), 1),
        tones[lobe % tones.length]!,
        x + Math.cos(angle) * reach,
        height * 0.68 + (lobe === 0 ? 0 : (random() - 0.2) * crown * 0.6),
        z + Math.sin(angle) * reach,
      ),
      matte: true,
    });
  }
}

function addPine(parts: AnimatedKitParts, x: number, z: number, height: number): void {
  parts.masonry.push(piece(new CylinderGeometry(0.018, 0.026, height * 0.3, 5), PALETTE.bark, x, height * 0.15, z));
  for (let tier = 0; tier < 3; tier++) {
    const radius = height * (0.22 - tier * 0.05);
    const tall = height * 0.36;
    parts.masonry.push({
      ...piece(new ConeGeometry(radius, tall, 7), PALETTE.pine, x, height * 0.3 + tier * height * 0.2 + tall / 2, z),
      matte: true,
    });
  }
}

function addBirch(parts: AnimatedKitParts, x: number, z: number, height: number): void {
  parts.masonry.push(piece(new CylinderGeometry(0.016, 0.02, height * 0.7, 6), PALETTE.birchBark, x, height * 0.35, z));
  parts.masonry.push({
    ...piece(new SphereGeometry(height * 0.2, 7, 5).scale(0.9, 1.4, 0.9), PALETTE.leafLight, x, height * 0.75, z),
    matte: true,
  });
}

function addLogPile(parts: AnimatedKitParts, x: number, z: number, yaw: number): void {
  const logs: readonly [number, number][] = [
    [-0.04, 0.024],
    [0.04, 0.024],
    [0, 0.064],
  ];
  for (const [offset, y] of logs) {
    parts.masonry.push(
      piece(
        new CylinderGeometry(0.024, 0.024, 0.2, 7).rotateZ(Math.PI / 2).translate(0, y, offset),
        PALETTE.timberLight,
        x,
        0,
        z,
        yaw,
      ),
    );
  }
}

function buildGrove(parts: AnimatedKitParts): void {
  addOak(parts, -0.2, -0.32, 0.7, 101);
  addOak(parts, 0.26, -0.4, 0.64, 102);
  addPine(parts, 0.5, -0.04, 0.72);
  addPine(parts, -0.52, -0.06, 0.66);
  addPine(parts, 0.04, -0.56, 0.6);
  addOak(parts, -0.32, 0.3, 0.58, 103);
  addBirch(parts, 0.14, -0.08, 0.6);
  addBirch(parts, 0.38, 0.34, 0.52);
  addOak(parts, 0.06, 0.48, 0.5, 104);
  addBirch(parts, -0.12, 0.1, 0.5);
  addLogPile(parts, 0.1, 0.2, 0.4);
  addBush(parts, -0.48, 0.46, 0.07, PALETTE.leafDark);
  addBush(parts, 0.56, -0.34, 0.06, PALETTE.leaf);
  addBush(parts, -0.06, -0.24, 0.06, PALETTE.leafDark);
}

function joinGrove(parts: AnimatedKitParts): void {
  addOak(parts, 0, -0.26, 0.62, 111);
  addPine(parts, 0.04, 0.28, 0.64);
  addBirch(parts, -0.08, 0.02, 0.52);
}

function addSheep(parts: AnimatedKitParts, x: number, z: number, yaw: number): void {
  const body = new SphereGeometry(0.065, 8, 6).scale(1.35, 0.95, 1);
  parts.masonry.push(piece(body, PALETTE.wool, x, 0.085, z, yaw));
  const cos = Math.cos(yaw);
  const sin = Math.sin(yaw);
  parts.masonry.push(
    piece(new SphereGeometry(0.032, 6, 5).scale(1.3, 1, 1), PALETTE.muzzle, x + cos * 0.095, 0.1, z - sin * 0.095, yaw),
  );
  for (const [lx, lz] of [
    [0.045, 0.032],
    [0.045, -0.032],
    [-0.045, 0.032],
    [-0.045, -0.032],
  ] as const) {
    parts.masonry.push(
      piece(
        new BoxGeometry(0.016, 0.05, 0.016),
        PALETTE.muzzle,
        x + lx * cos + lz * sin,
        0.025,
        z - lx * sin + lz * cos,
      ),
    );
  }
}

function addHorse(parts: AnimatedKitParts, x: number, z: number, yaw: number, coat: string): void {
  const cos = Math.cos(yaw);
  const sin = Math.sin(yaw);
  const at = (along: number, across: number) =>
    [x + along * cos + across * sin, z - along * sin + across * cos] as const;
  parts.masonry.push(piece(new BoxGeometry(0.2, 0.085, 0.08), coat, x, 0.15, z, yaw));
  const [nx, nz] = at(0.11, 0);
  parts.masonry.push(piece(new BoxGeometry(0.055, 0.12, 0.055).rotateZ(-0.6), coat, nx, 0.21, nz, yaw));
  const [hx, hz] = at(0.155, 0);
  parts.masonry.push(piece(new BoxGeometry(0.085, 0.042, 0.05), PALETTE.horseDark, hx, 0.255, hz, yaw));
  const [tx, tz] = at(-0.11, 0);
  parts.masonry.push(piece(new BoxGeometry(0.016, 0.09, 0.022).rotateZ(0.4), PALETTE.horseDark, tx, 0.13, tz, yaw));
  for (const [along, across] of [
    [0.08, 0.028],
    [0.08, -0.028],
    [-0.08, 0.028],
    [-0.08, -0.028],
  ] as const) {
    const [lx, lz] = at(along, across);
    parts.masonry.push(piece(new BoxGeometry(0.022, 0.11, 0.022), PALETTE.horseDark, lx, 0.055, lz));
  }
}

function addTrough(parts: AnimatedKitParts, x: number, z: number, yaw: number): void {
  parts.masonry.push(piece(new BoxGeometry(0.22, 0.055, 0.08), PALETTE.timber, x, 0.028, z, yaw));
  parts.masonry.push(piece(new BoxGeometry(0.19, 0.008, 0.058), PALETTE.water, x, 0.056, z, yaw));
}

function addHayBale(parts: AnimatedKitParts, x: number, z: number): void {
  parts.masonry.push(
    piece(new CylinderGeometry(0.07, 0.07, 0.1, 10).rotateZ(Math.PI / 2), PALETTE.straw, x, 0.07, z, 0.5),
  );
}

function buildPasture(parts: AnimatedKitParts): void {
  scatterMeadow(parts, (x, z) => insidePlot(x, z, 0.04) && random01(x, z) < 0.55, 121, 0.12);
  addSheep(parts, -0.3, -0.26, 0.4);
  addSheep(parts, -0.08, -0.4, 2.2);
  addSheep(parts, -0.42, 0.06, 3.6);
  addSheep(parts, 0.02, 0.4, 1.1);
  addSheep(parts, -0.22, 0.3, 5.2);
  addHorse(parts, 0.32, -0.2, 0.3, PALETTE.horse);
  addHorse(parts, 0.22, 0.22, 2.6, PALETTE.horseDark);
  addTrough(parts, 0.5, 0.12, Math.PI / 2);
  addHayBale(parts, -0.46, 0.4);
}

function random01(x: number, z: number): number {
  const value = Math.sin(x * 127.1 + z * 311.7) * 43758.5453;
  return value - Math.floor(value);
}

function joinPasture(parts: AnimatedKitParts): void {
  addSheep(parts, -0.06, -0.14, 0.8);
  addSheep(parts, 0.1, 0.18, 2.8);
  scatterMeadow(parts, (x, z) => Math.abs(x) < 0.3 && Math.abs(z) < 0.4 && random01(x, z) < 0.22, 123, 0.15);
}
