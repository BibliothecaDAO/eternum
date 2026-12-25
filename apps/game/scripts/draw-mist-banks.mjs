import { execFileSync } from "node:child_process";

const OUT = new URL("../public/images/launcher/", import.meta.url).pathname;
const SIZE = { width: 768, height: 384 };
const LIT = [255, 214, 168];
const MIDDLE = [206, 166, 188];
const SHADE = [112, 92, 170];
const OCTAVES = 5;
const BANKS = [11, 47, 83];

const mixed = (from, to, share) => from + (to - from) * share;
const clamped = (value) => Math.min(1, Math.max(0, value));
const smooth = (from, to, value) => {
  const share = clamped((value - from) / (to - from));
  return share * share * (3 - 2 * share);
};

const randomAt = (x, y, seed) => {
  const mixedBits = Math.imul(x * 374761393 + y * 668265263 + seed * 144665, 1274126177);
  return ((mixedBits ^ (mixedBits >>> 15)) >>> 0) / 2 ** 32;
};

const noiseAt = (x, y, seed) => {
  const [left, top] = [Math.floor(x), Math.floor(y)];
  const [across, down] = [smooth(0, 1, x - left), smooth(0, 1, y - top)];
  const corner = (right, below) => randomAt(left + right, top + below, seed);
  return mixed(mixed(corner(0, 0), corner(1, 0), across), mixed(corner(0, 1), corner(1, 1), across), down);
};

const billowsAt = (x, y, seed) => {
  let [sum, weight, whole] = [0, 0.5, 0];
  for (let octave = 0; octave < OCTAVES; octave += 1) {
    const step = 2 ** octave;
    sum += weight * noiseAt(x * step, y * step, seed + octave);
    whole += weight;
    weight *= 0.5;
  }
  return sum / whole;
};

const thicknessAt = (x, y, seed) => {
  const bent = billowsAt(x * 2.5, y * 3, seed + 20) - 0.5;
  const billows = billowsAt(x * 3 + bent * 1.5, y * 5 + bent, seed) - 0.5;
  const reach = 1 - Math.hypot((x - 0.5) * 2, (y - 0.5) * 2);
  const edge = smooth(0, 0.35, reach);
  return { edge, body: reach * 0.8 + billows * 1.9 + 0.12, billows };
};

const colourAt = (x, y, seed, { billows }) => {
  const above = thicknessAt(x + 0.015, y - 0.045, seed).billows;
  const lit = clamped(0.52 + (billows - above) * 1.7 + (0.5 - y) * 0.7);
  const [from, to, share] = lit < 0.5 ? [SHADE, MIDDLE, lit * 2] : [MIDDLE, LIT, lit * 2 - 1];
  return from.map((channel, at) => mixed(channel, to[at], share));
};

const drawBank = (seed) => {
  const pixels = Buffer.alloc(SIZE.width * SIZE.height * 4);
  for (let row = 0; row < SIZE.height; row += 1)
    for (let column = 0; column < SIZE.width; column += 1) {
      const [x, y] = [column / SIZE.width, row / SIZE.height];
      const thickness = thicknessAt(x, y, seed);
      const at = (row * SIZE.width + column) * 4;
      colourAt(x, y, seed, thickness).forEach((channel, offset) => (pixels[at + offset] = channel));
      pixels[at + 3] = thickness.edge * smooth(-0.1, 0.9, thickness.body) * 255;
    }
  return pixels;
};

BANKS.forEach((seed, index) => {
  const raw = ["-size", `${SIZE.width}x${SIZE.height}`, "-depth", "8", "rgba:-"];
  const file = `${OUT}mist-${index + 1}.webp`;
  execFileSync("magick", [...raw, "-quality", "50", file], { input: drawBank(seed) });
});
