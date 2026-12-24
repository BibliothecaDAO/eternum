import { Color } from "three";

import { CANOPY_LIGHT } from "../../src/three/terrain/terrain-canopy-light.ts";
import { boundsOf } from "./light-shape.mjs";
import { mean, mix, normalise } from "./vectors.mjs";

const TILE = { width: 96, height: 160, margin: 4 };
const SAMPLES = 4;
const CANOPY_COLOUR = new Color(CANOPY_LIGHT.colour).toArray();
const SHADE = { least: 0.52, most: 1.12 };
const CONTRAST = 1.18;
const THIN_TIPS = 1.25;
const LOOKED_DOWN = (12 * Math.PI) / 180;

export function farPicture(plant) {
  const half = Math.max(...plant.positions.map(([x]) => Math.abs(x)));
  const standing = (points) => {
    const { least, most } = boundsOf(points);
    return { half, foot: least[1], tall: most[1] - least[1] };
  };
  const drawn = standing(plant.positions.map(seen));
  return { frame: standing(plant.positions), pixels: spreadColour(sharpened(paint(plant, drawn), plant.look)) };
}

const seen = ([x, y, z]) => [
  x,
  y * Math.cos(LOOKED_DOWN) - z * Math.sin(LOOKED_DOWN),
  z * Math.cos(LOOKED_DOWN) + y * Math.sin(LOOKED_DOWN),
];

export function farShape({ half, foot, tall }, tile) {
  const shape = { positions: [], normals: [], colours: [], bend: [], foliage: [], uvs: [], indices: [] };
  for (const [across, out] of [
    [
      [1, 0, 0],
      [0, 0, 1],
    ],
    [
      [-1, 0, 0],
      [0, 0, -1],
    ],
    [
      [0, 0, -1],
      [1, 0, 0],
    ],
    [
      [0, 0, 1],
      [-1, 0, 0],
    ],
  ])
    addSide(shape, { across, out, half, foot, tall, tile });
  return shape;
}

function addSide(shape, { across, out, half, foot, tall, tile }) {
  const first = shape.positions.length;
  for (const [side, up] of [
    [-1, 0],
    [1, 0],
    [1, 1],
    [-1, 1],
  ]) {
    shape.positions.push([across[0] * side * half, foot + up * tall, across[2] * side * half]);
    shape.normals.push(normalise([across[0] * side * 0.55 + out[0], 0.2 + up * 0.6, across[2] * side * 0.55 + out[2]]));
    shape.colours.push([1, 1, 1]);
    shape.bend.push(up);
    shape.foliage.push(0);
    shape.uvs.push([side < 0 ? tile.left : tile.right, up ? tile.top : tile.bottom]);
  }
  shape.indices.push(first, first + 1, first + 2, first, first + 2, first + 3);
}

export function layAtlas(pictures) {
  const [width, height] = [pictures.length * TILE.width, TILE.height];
  const pixels = Buffer.alloc(width * height * 4);
  const tiles = pictures.map((picture, index) => {
    const left = index * TILE.width;
    for (let row = 0; row < TILE.height; row++)
      picture.copy(pixels, (row * width + left) * 4, row * TILE.width * 4, (row + 1) * TILE.width * 4);
    return {
      left: (left + TILE.margin) / width,
      right: (left + TILE.width - TILE.margin) / width,
      top: TILE.margin / height,
      bottom: (TILE.height - TILE.margin) / height,
    };
  });
  return { width, height, pixels, tiles };
}

function paint(plant, { half, foot, tall }) {
  const [wide, high] = [TILE.width * SAMPLES, TILE.height * SAMPLES];
  const inner = { wide: (TILE.width - TILE.margin * 2) * SAMPLES, high: (TILE.height - TILE.margin * 2) * SAMPLES };
  const edge = TILE.margin * SAMPLES;
  const onTile = ([x, y, z]) => [
    edge + (x / half + 1) * 0.5 * inner.wide,
    edge + (1 - (y - foot) / tall) * inner.high,
    z,
  ];
  const depth = new Float64Array(wide * high).fill(-Infinity);
  const colour = new Float64Array(wide * high * 3);
  for (let index = 0; index < plant.positions.length; index += 3) {
    const corners = [0, 1, 2].map((corner) => onTile(seen(plant.positions[index + corner])));
    const tones = [0, 1, 2].map((corner) => toneOf(plant, index + corner));
    fillTriangle(corners, wide, high, (at, shares, near) => {
      if (near <= depth[at]) return;
      depth[at] = near;
      for (let band = 0; band < 3; band++)
        colour[at * 3 + band] = shares.reduce((sum, share, corner) => sum + share * tones[corner][band], 0);
    });
  }
  return settle(depth, colour, wide);
}

function toneOf({ normals, colours, foliage }, index) {
  const up = normals[index][1];
  const canopy = foliage[index] * smooth(CANOPY_LIGHT.from, CANOPY_LIGHT.to, up) * CANOPY_LIGHT.share;
  const shade = SHADE.least + (SHADE.most - SHADE.least) * smooth(-0.7, 0.9, up);
  return mix(colours[index], CANOPY_COLOUR, canopy).map((value) => value * shade);
}

function smooth(from, to, value) {
  const share = Math.min(1, Math.max(0, (value - from) / (to - from)));
  return share * share * (3 - 2 * share);
}

function fillTriangle([a, b, c], wide, high, draw) {
  const area = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  if (area >= 0) return;
  const [left, right] = [Math.min(a[0], b[0], c[0]), Math.max(a[0], b[0], c[0])];
  const [top, bottom] = [Math.min(a[1], b[1], c[1]), Math.max(a[1], b[1], c[1])];
  for (let row = Math.max(0, Math.floor(top)); row < Math.min(high, bottom); row++)
    for (let column = Math.max(0, Math.floor(left)); column < Math.min(wide, right); column++) {
      const [x, y] = [column + 0.5, row + 0.5];
      const first = ((b[0] - x) * (c[1] - y) - (b[1] - y) * (c[0] - x)) / area;
      const second = ((c[0] - x) * (a[1] - y) - (c[1] - y) * (a[0] - x)) / area;
      const third = 1 - first - second;
      if (first < 0 || second < 0 || third < 0) continue;
      draw(row * wide + column, [first, second, third], first * a[2] + second * b[2] + third * c[2]);
    }
}

function settle(depth, colour, wide) {
  const pixels = [];
  for (let row = 0; row < TILE.height; row++)
    for (let column = 0; column < TILE.width; column++) {
      const seen = [];
      for (let down = 0; down < SAMPLES; down++)
        for (let along = 0; along < SAMPLES; along++) {
          const at = (row * SAMPLES + down) * wide + column * SAMPLES + along;
          if (depth[at] > -Infinity) seen.push([colour[at * 3], colour[at * 3 + 1], colour[at * 3 + 2]]);
        }
      const cover = seen.length / SAMPLES ** 2;
      pixels.push({
        cover,
        colour: seen.length ? seen.reduce((a, b) => a.map((v, i) => v + b[i])).map((v) => v / seen.length) : null,
      });
    }
  return pixels;
}

function sharpened(pixels, { farLight = 1, farContrast = CONTRAST }) {
  const painted = pixels.filter(({ colour }) => colour);
  const middle = mean(painted.map(({ colour }) => colour));
  const sharp = (colour) => mix(middle, colour, farContrast).map((value) => Math.max(0, value * farLight));
  return pixels.map(({ cover, colour }) => ({ cover: cover * THIN_TIPS, colour: colour && sharp(colour) }));
}

function spreadColour(pixels) {
  let known = pixels.map(({ colour }) => colour);
  while (known.some((colour) => !colour)) {
    known = known.map((colour, at) => {
      if (colour) return colour;
      const column = at % TILE.width;
      const beside = [column > 0 && at - 1, column < TILE.width - 1 && at + 1, at - TILE.width, at + TILE.width]
        .filter((next) => next !== false)
        .map((next) => known[next])
        .filter(Boolean);
      return beside.length ? beside.reduce((a, b) => a.map((v, i) => v + b[i])).map((v) => v / beside.length) : null;
    });
  }
  return Buffer.from(
    pixels.flatMap(({ cover }, at) => [...known[at].map(toScreen), Math.round(Math.min(1, cover) * 255)]),
  );
}

const toScreen = (value) => {
  const light = Math.min(1, Math.max(0, value));
  return Math.round(255 * (light <= 0.0031308 ? light * 12.92 : 1.055 * light ** (1 / 2.4) - 0.055));
};
