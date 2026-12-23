import { DataTexture, LinearFilter, RedFormat, RepeatWrapping, UnsignedByteType } from "three";

const WIDE = 128;
export const TALL_PER_WIDE = 3;
const SPOTS = [
  [3, 1],
  [6, 0.55],
  [12, 0.3],
  [24, 0.14],
] as const;
const smooth = (share: number): number => share * share * (3 - 2 * share);

const seededRandom = (seed: number) => () => {
  seed = (seed * 1_664_525 + 1_013_904_223) >>> 0;
  return seed / 2 ** 32;
};

function mistNoise(): Uint8Array<ArrayBuffer> {
  const random = seededRandom(7);
  const tall = WIDE * TALL_PER_WIDE;
  const sums = new Float32Array(WIDE * tall);
  for (const [across, weight] of SPOTS) {
    const down = across * TALL_PER_WIDE;
    const spots = Float32Array.from({ length: across * down }, random);
    const spot = (column: number, line: number) => spots[(line % down) * across + (column % across)]!;
    for (let y = 0; y < tall; y += 1) {
      const line = Math.floor((y / tall) * down);
      const below = smooth((y / tall) * down - line);
      for (let x = 0; x < WIDE; x += 1) {
        const column = Math.floor((x / WIDE) * across);
        const beside = smooth((x / WIDE) * across - column);
        const upper = spot(column, line) * (1 - beside) + spot(column + 1, line) * beside;
        const lower = spot(column, line + 1) * (1 - beside) + spot(column + 1, line + 1) * beside;
        sums[y * WIDE + x]! += (upper * (1 - below) + lower * below) * weight;
      }
    }
  }
  const least = sums.reduce((one, other) => Math.min(one, other));
  const most = sums.reduce((one, other) => Math.max(one, other));
  return Uint8Array.from(sums, (sum) => Math.round(((sum - least) / (most - least)) * 255));
}

let drawn: DataTexture | null = null;

export const mistPicture = (): DataTexture => (drawn ??= drawMist());

const drawMist = (): DataTexture => {
  const picture = new DataTexture(mistNoise(), WIDE, WIDE * TALL_PER_WIDE, RedFormat, UnsignedByteType);
  picture.wrapS = RepeatWrapping;
  picture.wrapT = RepeatWrapping;
  picture.minFilter = LinearFilter;
  picture.magFilter = LinearFilter;
  picture.needsUpdate = true;
  return picture;
};
