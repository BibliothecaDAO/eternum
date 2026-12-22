import { BufferGeometry, Color, Float32BufferAttribute, Mesh, MeshStandardMaterial } from "three";

import type { Mood } from "./mood-sky";

const hash = (x: number, z: number) => {
  const value = Math.sin(x * 127.1 + z * 311.7) * 43758.5453;
  return value - Math.floor(value);
};
const noise = (x: number, z: number) => {
  const [ix, iz] = [Math.floor(x), Math.floor(z)];
  const [fx, fz] = [x - ix, z - iz].map((share) => share * share * (3 - 2 * share)) as [number, number];
  const top = hash(ix, iz) * (1 - fx) + hash(ix + 1, iz) * fx;
  const low = hash(ix, iz + 1) * (1 - fx) + hash(ix + 1, iz + 1) * fx;
  return top * (1 - fz) + low * fz;
};
const ridged = (x: number, z: number) => {
  let sum = 0;
  let share = 0.58;
  for (let octave = 0, scale = 1; octave < 5; octave++, scale *= 2.07) {
    sum += (1 - Math.abs(noise(x * scale + octave * 17, z * scale - octave * 9) * 2 - 1)) ** 2 * share;
    share *= 0.48;
  }
  return sum;
};

export function raisePeaks(
  { near, far, snow, tall, from }: NonNullable<Mood["peaks"]>,
  centre: readonly [number, number],
  open: (x: number, z: number) => number,
): Mesh {
  const steps = 110;
  const half = 190;
  const heights = new Float32Array((steps + 1) ** 2);
  const spot = (col: number, row: number): [number, number, number] => {
    const jitter = (seed: number) => (hash(col * 3.1 + seed, row * 1.7) - 0.5) * 1.6;
    const x = centre[0] - half + (col / steps) * half * 2 + jitter(1);
    const z = centre[1] - half + (row / steps) * half * 2 + jitter(5);
    const away = Math.hypot(x - centre[0], z - centre[1]);
    const rise = Math.min(1, Math.max(0, (away - from) / 46));
    const height = rise ** 1.35 * (ridged(x * 0.021, z * 0.021) * 1.15 - 0.16) * tall * open(x, z);
    return [x, rise === 0 ? -1.6 : height - 1.2 + rise * 0.8, z];
  };
  const spots = Array.from({ length: (steps + 1) ** 2 }, (_, index) => {
    const at = spot(index % (steps + 1), Math.floor(index / (steps + 1)));
    heights[index] = at[1];
    return at;
  });
  const positions: number[] = [];
  const colors: number[] = [];
  const [low, high, white] = [near, far, snow].map((hex) => new Color(hex)) as [Color, Color, Color];
  const paint = new Color();
  const face = (a: number, b: number, c: number) => {
    const corners = [spots[a]!, spots[b]!, spots[c]!];
    const middle = (corners[0]![1] + corners[1]![1] + corners[2]![1]) / 3;
    const steep = Math.max(...corners.map(([, y]) => y)) - Math.min(...corners.map(([, y]) => y));
    paint.copy(low).lerp(high, Math.min(1, Math.max(0, middle / (tall * 0.42))));
    if (middle > tall * 0.5 + steep * 0.35) paint.copy(white);
    paint.multiplyScalar(0.9 + hash(a, b) * 0.2);
    for (const corner of corners) {
      positions.push(...corner);
      colors.push(paint.r, paint.g, paint.b);
    }
  };
  for (let row = 0; row < steps; row++)
    for (let col = 0; col < steps; col++) {
      const a = row * (steps + 1) + col;
      const flip = (row + col) % 2 === 0;
      if (flip) {
        face(a, a + steps + 1, a + 1);
        face(a + 1, a + steps + 1, a + steps + 2);
      } else {
        face(a, a + steps + 1, a + steps + 2);
        face(a, a + steps + 2, a + 1);
      }
    }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geometry.setAttribute("color", new Float32BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  const peaks = new Mesh(
    geometry,
    new MeshStandardMaterial({ vertexColors: true, roughness: 0.95, flatShading: true }),
  );
  peaks.name = "Peaks";
  return peaks;
}
