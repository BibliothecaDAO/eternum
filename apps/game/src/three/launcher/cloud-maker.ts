import { DataUtils } from "three";
import { NOISE } from "./ground-file";

const fraction = (value: number): number => value - Math.floor(value);
const quintic = (share: number): number => share ** 3 * (share * (share * 6 - 15) + 10);

const latticeValue = (() => {
  const known = new Map<number, number>();
  return (column: number, line: number): number => {
    const key = column * 4096 + line;
    const held = known.get(key);
    if (held !== undefined) return held;
    const x = fraction(column * 123.34);
    const y = fraction(line * 456.21);
    const mixed = x * (x + 45.32) + y * (y + 45.32);
    const value = fraction((x + mixed) * (y + mixed));
    known.set(key, value);
    return value;
  };
})();

const smoothNoise = (x: number, y: number): number => {
  const [column, line] = [Math.floor(x), Math.floor(y)];
  const [across, down] = [quintic(x - column), quintic(y - line)];
  const above = latticeValue(column, line) * (1 - across) + latticeValue(column + 1, line) * across;
  const below = latticeValue(column, line + 1) * (1 - across) + latticeValue(column + 1, line + 1) * across;
  return above * (1 - down) + below * down;
};

const cloudyNoise = (atX: number, atY: number): number => {
  let [x, y, strength, sum] = [atX, atY, 0.5, 0];
  for (let octave = 0; octave < 5; octave += 1) {
    sum += strength * smoothNoise(x, y);
    [x, y] = [(0.8 * x - 0.6 * y) * 2.03 + 7.1, (0.6 * x + 0.8 * y) * 2.03 + 7.1];
    strength *= 0.46;
  }
  return sum;
};

export const cloudPixels = () => {
  const { pixels, span } = NOISE;
  const spotOf = (pixel: number) => ((pixel + 0.5) * span) / pixels - 1;
  return Uint16Array.from({ length: pixels * pixels }, (_, at) =>
    DataUtils.toHalfFloat(cloudyNoise(spotOf(at % pixels), spotOf(Math.floor(at / pixels)))),
  );
};
