import { BoxGeometry, CylinderGeometry, DodecahedronGeometry, Matrix4, OctahedronGeometry } from "three";
import type { TerrainSurface } from "../terrain/terrain-surface";
import { combineParts, piece, type KitPart } from "./realm-kit-primitives";

const leather = "#60301f";
const mane = "#35212a";
const flax = "#ffda8b";
const muzzle = "#f4ddbc";

const rounded = (x: number, y: number, z: number) => new DodecahedronGeometry(1).scale(x, y, z);

function donkeyHead(coat: string): KitPart[] {
  const parts = [
    piece(rounded(0.13, 0.25, 0.125).rotateZ(-0.49), coat, 0.3, 0.54),
    piece(rounded(0.048, 0.21, 0.06).rotateZ(-0.49), mane, 0.2, 0.61),
    piece(rounded(0.205, 0.145, 0.14).rotateZ(-0.54), coat, 0.45, 0.69),
    piece(rounded(0.119, 0.095, 0.117), muzzle, 0.58, 0.61),
    piece(new CylinderGeometry(0.12, 0.125, 0.036, 8).rotateZ(1.02), leather, 0.535, 0.64),
  ];
  for (const side of [-1, 1]) {
    const ear = (width: number, length: number) =>
      new OctahedronGeometry(1)
        .scale(width, length, 0.05)
        .rotateZ(0.25)
        .rotateX(side * 0.4);
    parts.push(
      piece(ear(0.067, 0.177), mane, 0.36, 0.88, side * 0.106),
      piece(ear(0.048, 0.13), "#e8a37b", 0.39, 0.89, side * 0.12),
      piece(rounded(0.054, 0.047, 0.025), muzzle, 0.467, 0.717, side * 0.115),
      piece(rounded(0.032, 0.037, 0.019), "#150f1a", 0.478, 0.72, side * 0.133),
      piece(new OctahedronGeometry(0.021), mane, 0.662, 0.637, side * 0.055),
    );
  }
  return parts;
}

export function donkeyBust(coat: string) {
  return [
    piece(rounded(0.397, 0.208, 0.192), coat, -0.035, 0.399),
    piece(rounded(0.26, 0.094, 0.155), muzzle, -0.025, 0.303),
    ...donkeyHead(coat),
  ];
}

function packDonkey(coat: string) {
  const parts = [
    ...donkeyBust(coat),
    piece(new CylinderGeometry(0.024, 0.015, 0.26, 5).rotateZ(-0.39), mane, -0.429, 0.342),
    piece(new OctahedronGeometry(1).scale(0.05, 0.1, 0.046), mane, -0.48, 0.197),
    piece(new BoxGeometry(0.49, 0.31, 0.45), "#137678", -0.056, 0.534),
    piece(new CylinderGeometry(0.116, 0.116, 0.415, 8).rotateX(Math.PI / 2), flax, -0.086, 0.667),
  ];
  for (const side of [-1, 1]) {
    for (const end of [-1, 1]) {
      const x = end * 0.234 - 0.025 + side * 0.032;
      const z = side * 0.106;
      parts.push(
        piece(new CylinderGeometry(0.068, 0.038, 0.336, 6), coat, x, 0.213, z),
        piece(new CylinderGeometry(0.043, 0.053, 0.074, 6), mane, x + 0.01, 0.037, z),
      );
    }
    parts.push(
      piece(rounded(0.161, 0.151, 0.122), "#df9943", -0.05, 0.454, side * 0.222),
      piece(rounded(0.15, 0.081, 0.115), flax, -0.05, 0.534, side * 0.235),
      piece(new BoxGeometry(0.041, 0.184, 0.026), leather, -0.05, 0.486, side * 0.33),
      piece(new CylinderGeometry(0.12, 0.12, 0.036, 8).rotateX(Math.PI / 2), leather, -0.086, 0.667, side * 0.128),
    );
  }
  return parts;
}

export const GATE_QUEUE = [
  { offset: -0.94, depth: 0.83, yaw: 0.32, coat: "#947765" },
  { offset: 0.94, depth: 1.07, yaw: Math.PI - 0.4, coat: "#83747b" },
  { offset: -0.98, depth: 2.03, yaw: 0.56, coat: "#776969" },
  { offset: 0.98, depth: 2.27, yaw: Math.PI - 0.62, coat: "#a77859" },
];

const prototypes = new Map<string, ReturnType<typeof combineParts>>();

export function waitingDonkeys(x: number, z: number, surface: TerrainSurface, count: number) {
  return GATE_QUEUE.slice(0, count).map(({ offset, depth, yaw, coat }) => {
    const pose = new Matrix4()
      .makeRotationY(yaw)
      .setPosition(x + offset, surface.sampleHeight(x + offset, z + depth), z + depth);
    let prototype = prototypes.get(coat);
    if (!prototype) {
      prototype = combineParts(packDonkey(coat)).scale(0.86, 0.86, 0.86);
      prototypes.set(coat, prototype);
    }
    return { geometry: prototype.clone().applyMatrix4(pose), pose };
  });
}
