import { DataTexture, LinearFilter, NearestFilter, RepeatWrapping, RGBAFormat, UnsignedByteType } from "three";
import type Node from "three/src/nodes/core/Node.js";
import {
  Fn,
  Loop,
  dot,
  float,
  floor,
  int,
  ivec2,
  max,
  mix,
  select,
  texture,
  textureLoad,
  uint,
  uvec4,
  vec2,
  vec3,
} from "three/tsl";

import { settledGraphics } from "../render-profile";

const EVENED = 0.6616;
const CELLS_ACROSS = 512;
const HASH_START = 0xdeadbeef + (2 << 2) + 13;
const HASH_STEPS = [
  { changed: 2, by: 1, turn: 14 },
  { changed: 0, by: 2, turn: 11 },
  { changed: 1, by: 0, turn: 25 },
  { changed: 2, by: 1, turn: 16 },
  { changed: 0, by: 2, turn: 4 },
  { changed: 1, by: 0, turn: 14 },
  { changed: 2, by: 1, turn: 24 },
] as const;

function cellHash(col: number, row: number): number {
  const parts: [number, number, number] = [HASH_START + col, HASH_START + row, HASH_START];
  for (const { changed, by, turn } of HASH_STEPS) {
    const other = parts[by];
    parts[changed] = (parts[changed] ^ other) - ((other << turn) | (other >>> (32 - turn)));
  }
  return parts[2] & 7;
}

const cellHashNode = Fn(([col, row]: [Node<"int">, Node<"int">]) => {
  const parts: [Node<"uint">, Node<"uint">, Node<"uint">] = [
    uint(HASH_START).add(uint(col)).toVar(),
    uint(HASH_START).add(uint(row)).toVar(),
    uint(HASH_START),
  ];
  for (const { changed, by, turn } of HASH_STEPS) {
    const other = parts[by];
    const turned = other.shiftLeft(uint(turn)).bitOr(other.shiftRight(uint(32 - turn)));
    parts[changed] = parts[changed].bitXor(other).sub(turned).toVar();
  }
  return parts[2].bitAnd(uint(7));
}).setLayout({
  name: "groundCellHash",
  type: "uint",
  inputs: [
    { name: "col", type: "int" },
    { name: "row", type: "int" },
  ],
});

let cornerHashes: DataTexture | null = null;

function cornerHashTexture(): DataTexture {
  if (cornerHashes) return cornerHashes;
  const wrapped = (cell: number) => ((cell + CELLS_ACROSS / 2) & (CELLS_ACROSS - 1)) - CELLS_ACROSS / 2;
  const own = new Uint8Array(CELLS_ACROSS ** 2);
  const slot = (col: number, row: number) => (row & (CELLS_ACROSS - 1)) * CELLS_ACROSS + (col & (CELLS_ACROSS - 1));
  for (let row = 0; row < CELLS_ACROSS; row += 1)
    for (let col = 0; col < CELLS_ACROSS; col += 1) own[slot(col, row)] = cellHash(wrapped(col), wrapped(row));
  const texels = new Uint8Array(CELLS_ACROSS ** 2 * 4);
  for (let row = 0; row < CELLS_ACROSS; row += 1)
    for (let col = 0; col < CELLS_ACROSS; col += 1)
      texels.set(
        [own[slot(col, row)]!, own[slot(col + 1, row)]!, own[slot(col, row + 1)]!, own[slot(col + 1, row + 1)]!],
        slot(col, row) * 4,
      );
  cornerHashes = new DataTexture(texels, CELLS_ACROSS, CELLS_ACROSS, RGBAFormat, UnsignedByteType);
  cornerHashes.name = "ground-corner-hashes";
  cornerHashes.magFilter = NearestFilter;
  cornerHashes.minFilter = NearestFilter;
  cornerHashes.generateMipmaps = false;
  cornerHashes.needsUpdate = true;
  return cornerHashes;
}

const lookedUpHashes = (col: Node<"int">, row: Node<"int">): Node<"uvec4"> => {
  const cell = ivec2(col.bitAnd(int(CELLS_ACROSS - 1)), row.bitAnd(int(CELLS_ACROSS - 1)));
  return uvec4(textureLoad(cornerHashTexture(), cell).mul(255).round());
};

const workedOutHashes = Fn(([col, row]: [Node<"int">, Node<"int">]) =>
  uvec4(
    cellHashNode(col, row),
    cellHashNode(col.add(1), row),
    cellHashNode(col, row.add(1)),
    cellHashNode(col.add(1), row.add(1)),
  ),
).setLayout({
  name: "groundCornerHashes",
  type: "uvec4",
  inputs: [
    { name: "col", type: "int" },
    { name: "row", type: "int" },
  ],
});

const cornerLean = (hash: Node<"uint">): Node<"vec2"> => {
  const gentle = select(hash.bitAnd(uint(1)).equal(uint(0)), float(1), float(-1));
  const steep = select(hash.bitAnd(uint(2)).equal(uint(0)), float(2), float(-2));
  return select(hash.bitAnd(uint(4)).equal(uint(0)), vec2(gentle, steep), vec2(steep, gentle)).toVar();
};

const workedOutNoise = Fn(([at]: [Node<"vec2">]) => {
  const corner = floor(at).toVar();
  const within = at.sub(corner).toVar();
  const col = int(corner.x).toVar();
  const row = int(corner.y).toVar();
  const fromMiddle = corner.add(0.5).abs();
  const isLookedUp = max(fromMiddle.x, fromMiddle.y).lessThan(CELLS_ACROSS / 2 - 1);
  const hashes = select(isLookedUp, lookedUpHashes(col, row), workedOutHashes(col, row)).toVar();
  const ease = within
    .mul(within)
    .mul(within)
    .mul(within.mul(within.mul(6).sub(15)).add(10))
    .toVar();
  const easing = within
    .mul(within)
    .mul(30)
    .mul(within.mul(within.sub(2)).add(1));

  const nearLeft = cornerLean(hashes.x);
  const nearRight = cornerLean(hashes.y);
  const farLeft = cornerLean(hashes.z);
  const farRight = cornerLean(hashes.w);
  const a = dot(nearLeft, within).toVar();
  const b = dot(nearRight, within.sub(vec2(1, 0))).toVar();
  const c = dot(farLeft, within.sub(vec2(0, 1))).toVar();
  const d = dot(farRight, within.sub(vec2(1, 1))).toVar();

  const height = mix(mix(a, b, ease.x), mix(c, d, ease.x), ease.y);
  const lean = mix(mix(nearLeft, nearRight, ease.x), mix(farLeft, farRight, ease.x), ease.y).add(
    easing.mul(vec2(mix(b.sub(a), d.sub(c), ease.y), mix(c.sub(a), d.sub(b), ease.x))),
  );
  return vec3(height, lean).mul(EVENED);
}).setLayout({ name: "groundNoiseWithLean", type: "vec3", inputs: [{ name: "at", type: "vec2" }] });

const PAINTED_CELLS = 32;
const PAINTED_TEXELS = 256;
const PAINTED_REACH = 4;

const leanOf = (hash: number): readonly [number, number] => {
  const gentle = hash & 1 ? -1 : 1;
  const steep = hash & 2 ? -2 : 2;
  return hash & 4 ? [steep, gentle] : [gentle, steep];
};
const between = (from: number, to: number, share: number): number => from + (to - from) * share;

function noiseOver(x: number, y: number, cellsAcross: number): readonly [number, number, number] {
  const [col, row] = [Math.floor(x), Math.floor(y)];
  const [u, v] = [x - col, y - row];
  const wrap = (cell: number) => ((cell % cellsAcross) + cellsAcross) % cellsAcross;
  const leanAt = (right: number, far: number) => leanOf(cellHash(wrap(col + right), wrap(row + far)));
  const [nearLeft, nearRight, farLeft, farRight] = [leanAt(0, 0), leanAt(1, 0), leanAt(0, 1), leanAt(1, 1)];
  const a = nearLeft[0] * u + nearLeft[1] * v;
  const b = nearRight[0] * (u - 1) + nearRight[1] * v;
  const c = farLeft[0] * u + farLeft[1] * (v - 1);
  const d = farRight[0] * (u - 1) + farRight[1] * (v - 1);
  const ease = (share: number) => share ** 3 * (share * (share * 6 - 15) + 10);
  const easing = (share: number) => share ** 2 * 30 * (share * (share - 2) + 1);
  const [across, along] = [ease(u), ease(v)];
  const over = (one: number, two: number, three: number, four: number) =>
    between(between(one, two, across), between(three, four, across), along);
  return [
    over(a, b, c, d) * EVENED,
    (over(nearLeft[0], nearRight[0], farLeft[0], farRight[0]) + easing(u) * between(b - a, d - c, along)) * EVENED,
    (over(nearLeft[1], nearRight[1], farLeft[1], farRight[1]) + easing(v) * between(c - a, d - b, across)) * EVENED,
  ];
}

export const groundNoiseAt = (x: number, y: number): number => noiseOver(x, y, PAINTED_CELLS)[0];

let paintedNoise: DataTexture | null = null;

function paintedNoiseTexture(): DataTexture {
  if (paintedNoise) return paintedNoise;
  const texels = new Uint8Array(PAINTED_TEXELS ** 2 * 4);
  const cell = (texel: number) => ((texel + 0.5) / PAINTED_TEXELS) * PAINTED_CELLS;
  for (let row = 0; row < PAINTED_TEXELS; row += 1)
    for (let col = 0; col < PAINTED_TEXELS; col += 1)
      noiseOver(cell(col), cell(row), PAINTED_CELLS).forEach((value, channel) => {
        texels[(row * PAINTED_TEXELS + col) * 4 + channel] = Math.round((value / PAINTED_REACH / 2 + 0.5) * 255);
      });
  paintedNoise = new DataTexture(texels, PAINTED_TEXELS, PAINTED_TEXELS, RGBAFormat, UnsignedByteType);
  paintedNoise.name = "ground-painted-noise";
  paintedNoise.wrapS = RepeatWrapping;
  paintedNoise.wrapT = RepeatWrapping;
  paintedNoise.magFilter = LinearFilter;
  paintedNoise.minFilter = LinearFilter;
  paintedNoise.generateMipmaps = false;
  paintedNoise.needsUpdate = true;
  return paintedNoise;
}

const lookedUpNoise = (at: Node<"vec2">): Node<"vec3"> =>
  texture(paintedNoiseTexture(), at.div(PAINTED_CELLS))
    .level(float(0))
    .xyz.sub(0.5)
    .mul(PAINTED_REACH * 2);

const noiseWithLean = (at: Node<"vec2">): Node<"vec3"> =>
  settledGraphics()?.profile.paintedNoise ? lookedUpNoise(at) : (workedOutNoise(at) as unknown as Node<"vec3">);

export interface NoiseWithLean {
  height: Node<"float">;
  lean: Node<"vec2">;
}

export function groundNoiseWithLean(at: Node<"vec2">): NoiseWithLean {
  const noise = noiseWithLean(at).toVar();
  return { height: noise.x, lean: noise.yz };
}

export const groundNoise = (at: Node<"vec2">): Node<"float"> => noiseWithLean(at).x;

const fractalNoise = Fn(([at, octaves]: [Node<"vec2">, Node<"int">]) => {
  const point = vec2(at).toVar();
  const share = float(1).toVar();
  const sum = float(0).toVar();
  Loop(octaves, () => {
    sum.addAssign(groundNoise(point).mul(share));
    share.mulAssign(0.5);
    point.mulAssign(2);
  });
  return sum;
}).setLayout({
  name: "groundFractalNoise",
  type: "float",
  inputs: [
    { name: "at", type: "vec2" },
    { name: "octaves", type: "int" },
  ],
});

export const groundFractalNoise = (at: Node<"vec2">, octaves: number): Node<"float"> =>
  fractalNoise(at, int(octaves)) as unknown as Node<"float">;
