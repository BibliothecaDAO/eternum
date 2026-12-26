import {
  BoxGeometry,
  BufferGeometry,
  Color,
  CylinderGeometry,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  Mesh,
  MeshStandardMaterial,
  SphereGeometry,
  TorusGeometry,
} from "three";

import { combineParts, type KitPart, piece } from "@/three/structures/realm-kit-primitives";

import { hangLantern } from "./lantern";
import { speckleAt } from "./speckle";

const OAK = "#7a4f2d";
const OAK_LIT = "#7a5030";
const DARK_OAK = "#4a2f1d";
const WORN_OAK = "#553621";
const PALE_OAK = "#94683c";
const IRON = "#4b4a52";
const GOLD = "#dda844";
const COIN = "#ffcf5a";
const LINEN = "#e2d3b1";
const WARES = ["#7c4fd0", "#2f8f86", "#c7472f", GOLD, "#3f6fc4", LINEN];
const CLOTH = ["#7d3a9c", "#f0e2c4"].map((hex) => new Color(hex));

const AWNING = { over: 0.7, deep: 2.35, drop: 0.7, stripes: 9, height: 2.82, back: -1.05 } as const;
const STRIPE_STEPS = 6;
const DOWN_STEPS = 12;
const HEAP = 26;

const goods = (parts: KitPart[]): Mesh => {
  const material = new MeshStandardMaterial({ vertexColors: true, roughness: 0.82, flatShading: true });
  const mesh = new Mesh(combineParts(parts), material);
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
};
const block = (color: string, [wide, tall, deep]: readonly [number, number, number], x: number, y: number, z: number) =>
  piece(new BoxGeometry(wide, tall, deep), color, x, y, z);
const acrossIn = (count: number, wide: number) =>
  Array.from({ length: count }, (_, index) => ({ index, x: -wide / 2 + (index + 0.5) * (wide / count) }));

const frameOf = (wide: number): KitPart[] => {
  const half = wide / 2;
  const posts = [-half, half].flatMap((x) => [
    block(DARK_OAK, [0.13, 2.75, 0.13], x, 1.37, -0.95),
    block(DARK_OAK, [0.13, 2.2, 0.13], x, 1.1, 0.75),
    block(GOLD, [0.2, 0.16, 0.2], x, 0.08, 0.75),
    piece(new SphereGeometry(0.11, 10, 8), GOLD, x, 2.86, -0.95),
  ]);
  return [
    ...posts,
    block(OAK, [wide + 0.3, 0.1, 0.1], 0, 2.7, -0.95),
    block(OAK, [wide + 0.3, 0.1, 0.1], 0, 2.12, 0.75),
    ...acrossIn(9, wide).map(({ index, x }) =>
      block(index % 2 ? OAK : OAK_LIT, [wide / 9 - 0.02, 0.82, 0.08], x, 0.43, 0.62),
    ),
    ...acrossIn(8, wide).map(({ index, x }) =>
      block(index % 2 ? DARK_OAK : WORN_OAK, [wide / 8 - 0.02, 2.5, 0.06], x, 1.3, -1),
    ),
    block(PALE_OAK, [wide + 0.25, 0.1, 0.95], 0, 0.88, 0.3),
    block(GOLD, [wide + 0.27, 0.05, 0.05], 0, 0.88, 0.79),
  ];
};

const wareOn = (shelf: number, x: number): KitPart[] => {
  const color = WARES[Math.floor(speckleAt(x, shelf) * WARES.length)]!;
  const tall = 0.16 + speckleAt(x + 1, shelf) * 0.16;
  const isFlask = speckleAt(x + 2, shelf) < 0.5;
  return isFlask
    ? [
        piece(new CylinderGeometry(0.05, 0.1, tall, 8), color, x, shelf + tall / 2, -0.75),
        piece(new CylinderGeometry(0.035, 0.035, 0.09, 7), GOLD, x, shelf + tall + 0.03, -0.75),
      ]
    : [
        block(color, [0.2, tall, 0.16], x, shelf + tall / 2, -0.75),
        block(GOLD, [0.21, 0.035, 0.17], x, shelf + tall * 0.6, -0.75),
      ];
};

const shelvesOf = (wide: number): KitPart[] =>
  [1.35, 1.95].flatMap((height) => [
    block(PALE_OAK, [wide - 0.2, 0.07, 0.4], 0, height, -0.78),
    ...acrossIn(Math.floor((wide - 0.5) / 0.27), wide - 0.5).flatMap(({ x }) => wareOn(height + 0.035, x)),
  ]);

const coinsOnTheCounter = (wide: number): KitPart[] =>
  Array.from({ length: HEAP }, (_, coin) => {
    const [turn, out] = [speckleAt(coin, 1) * Math.PI * 2, speckleAt(coin, 2) * 0.2];
    const height = 0.94 + (0.2 - out) * speckleAt(coin, 3) * 0.5;
    const shape = new CylinderGeometry(0.05, 0.05, 0.014, 10);
    return piece(shape, COIN, wide / 2 - 0.55 + Math.cos(turn) * out, height, 0.42 + Math.sin(turn) * out);
  });

const awningOver = (wide: number): Mesh => {
  const { stripes, deep, drop } = AWNING;
  const across = stripes * STRIPE_STEPS;
  const [spots, paint, faces]: [number[], number[], number[]] = [[], [], []];
  const quad = (corners: readonly (readonly [number, number, number])[], stripe: number) => {
    const first = spots.length / 3;
    const color = CLOTH[stripe % 2]!;
    for (const corner of corners) {
      spots.push(...corner);
      paint.push(color.r, color.g, color.b);
    }
    faces.push(first, first + 1, first + 2, first, first + 2, first + 3);
  };
  const clothAt = (step: number, down: number, isEnd: boolean): readonly [number, number, number] => {
    const inStripe = isEnd ? 1 : (step % STRIPE_STEPS) / STRIPE_STEPS;
    const share = down / DOWN_STEPS;
    const sag = Math.sin(share * Math.PI) * 0.16 + Math.sin(inStripe * Math.PI) * 0.05 * share;
    return [(step / across - 0.5) * wide, -share * drop - sag, share * deep];
  };
  const fringeAt = (step: number, isEnd: boolean, hangs: boolean): readonly [number, number, number] => {
    const curve = Math.sin((isEnd ? 1 : (step % STRIPE_STEPS) / STRIPE_STEPS) * Math.PI);
    const y = -drop - curve * 0.05 - (hangs ? 0.2 + curve * 0.2 : 0);
    return [(step / across - 0.5) * wide, y, deep + (hangs ? 0.02 : 0)];
  };
  for (let step = 0; step < across; step++) {
    const stripe = Math.floor(step / STRIPE_STEPS);
    for (let down = 0; down < DOWN_STEPS; down++)
      quad(
        [
          clothAt(step, down, false),
          clothAt(step, down + 1, false),
          clothAt(step + 1, down + 1, (step + 1) % STRIPE_STEPS === 0),
          clothAt(step + 1, down, (step + 1) % STRIPE_STEPS === 0),
        ],
        stripe,
      );
    const isEnd = (step + 1) % STRIPE_STEPS === 0;
    quad(
      [
        fringeAt(step, false, false),
        fringeAt(step, false, true),
        fringeAt(step + 1, isEnd, true),
        fringeAt(step + 1, isEnd, false),
      ],
      stripe,
    );
  }
  const shape = new BufferGeometry();
  shape.setAttribute("position", new Float32BufferAttribute(spots, 3));
  shape.setAttribute("color", new Float32BufferAttribute(paint, 3));
  shape.setIndex(faces);
  shape.computeVertexNormals();
  const cloth = new Mesh(shape, new MeshStandardMaterial({ vertexColors: true, roughness: 0.9, side: DoubleSide }));
  cloth.castShadow = cloth.receiveShadow = true;
  return cloth;
};

export const marketStall = (wide: number): Group => {
  const group = new Group();
  group.add(goods([...frameOf(wide), ...shelvesOf(wide), ...coinsOnTheCounter(wide)]));
  const cloth = awningOver(wide + AWNING.over);
  cloth.position.set(0, AWNING.height, AWNING.back);
  const lantern = hangLantern(1);
  lantern.position.set(-wide / 2 - 0.25, 0.75, 0.9);
  lantern.rotation.y = Math.PI;
  group.add(cloth, lantern);
  return group;
};

export const marketBarrel = (): Mesh => {
  const staves = [0.3, 0.355, 0.375, 0.355, 0.3];
  const hoops = [
    [0.07, 0.325],
    [0.26, 0.372],
    [0.58, 0.372],
    [0.77, 0.325],
  ] as const;
  return goods([
    ...staves
      .slice(1)
      .map((top, ring) =>
        piece(new CylinderGeometry(top, staves[ring], 0.21, 14, 1, true), OAK, 0, 0.105 + ring * 0.21, 0),
      ),
    piece(new CylinderGeometry(0.285, 0.285, 0.03, 14), PALE_OAK, 0, 0.81, 0),
    ...hoops.map(([y, radius]) => piece(new CylinderGeometry(radius, radius, 0.055, 14, 1, true), IRON, 0, y, 0)),
  ]);
};

export const marketCrate = (): Mesh => {
  const sides = [-0.31, 0.31];
  return goods([
    block(OAK, [0.64, 0.64, 0.64], 0, 0.35, 0),
    ...sides.flatMap((x) => sides.map((z) => block(PALE_OAK, [0.1, 0.7, 0.1], x, 0.35, z))),
    ...[0.05, 0.65].flatMap((y) =>
      sides.flatMap((side) => [
        block(PALE_OAK, [0.7, 0.1, 0.09], 0, y, side),
        block(PALE_OAK, [0.09, 0.1, 0.7], side, y, 0),
      ]),
    ),
    piece(new BoxGeometry(0.08, 0.78, 0.05).rotateZ(0.8), PALE_OAK, 0, 0.35, 0.33),
  ]);
};

export const fragmentSack = (): Mesh =>
  goods([
    piece(new SphereGeometry(0.34, 12, 9).scale(1, 0.95, 1), "#cbb48a", 0, 0.27, 0),
    piece(new TorusGeometry(0.23, 0.055, 7, 14).rotateX(Math.PI / 2), LINEN, 0, 0.52, 0),
    piece(new SphereGeometry(0.22, 10, 6).scale(1, 0.5, 1), "#8a4fd0", 0, 0.53, 0),
  ]);
