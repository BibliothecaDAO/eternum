import type { HexPosition } from "@bibliothecadao/types";

type LandNumber = 0 | 1 | 2 | 3;
type Steps = { q: number; r: number };
type Point = { x: number; y: number };
type Stroke = { from: Point; to: Point; startWidth: number; endWidth: number };
type Branching = {
  count: number;
  bend: number;
  forks: number;
  startWidth: number;
  endWidth: number;
};
type LandAt = (steps: Steps) => LandNumber;

const FULL_TURN = Math.PI * 2;
const LANDS_REACH = 60;
const NEIGHBOURS: readonly Steps[] = [
  { q: 1, r: 0 },
  { q: 0, r: 1 },
  { q: -1, r: 1 },
  { q: -1, r: 0 },
  { q: 0, r: -1 },
  { q: 1, r: -1 },
];

const GLADE_GAPS = [9.5, 7.2] as const;
const CRACK_PATTERNS = [
  { count: 3, bend: 0.45, forks: 2, startWidth: 1.4, endWidth: 0.45 },
  { count: 6, bend: 0.7, forks: 0, startWidth: 1, endWidth: 0.3 },
  { count: 2, bend: 0.4, forks: 2, startWidth: 1.6, endWidth: 0.7 },
] as const satisfies readonly Branching[];

const VEIL_LAND = { mushrooms: 0, roots: 1, blooms: 2, springs: 3 } as const satisfies Record<string, LandNumber>;
const HOLLOW_LAND = { flats: 0, brokenIce: 1, meltwater: 2, snow: 3 } as const satisfies Record<string, LandNumber>;

export function stepsFrom(centre: HexPosition, hex: HexPosition): Steps {
  const column = ({ col, row }: HexPosition) => col - (row + Math.abs(row % 2)) / 2;
  return { q: column(hex) - column(centre), r: hex.row - centre.row };
}

export const distanceInSteps = ({ q, r }: Steps): number => Math.max(Math.abs(q), Math.abs(r), Math.abs(q + r));

export const landSeed = (...parts: readonly number[]): number =>
  parts.reduce((seed, part) => Math.floor(hash(part % 2 ** 31, Math.floor(part / 2 ** 31), seed) * 2 ** 31), 1) + 1;

export function gladeLands(seed: number): LandAt {
  const clearings = scatteredPoints(seed, pick(seed, GLADE_GAPS));
  return withoutLoneTiles((steps) => {
    const { index, seam } = nearestOf(clearings, swayed(pointOf(steps), 6, 4, seed + 31));
    if (seam < 1.9) return VEIL_LAND.roots;
    if (seam < 3.6) return VEIL_LAND.mushrooms;
    return index === 0 || hash(index, 3, seed) < 0.55 ? VEIL_LAND.blooms : VEIL_LAND.springs;
  });
}

export function crackLands(seed: number): LandAt {
  const cracks = branches(seed, pick(seed, CRACK_PATTERNS));
  const floes = scatteredPoints(seed + 900, 6.2).slice(1);
  return withoutLoneTiles((steps) => {
    const point = pointOf(steps);
    const away = distanceToStrokes(point, cracks);
    const sway = (wave(point, 8, seed + 20) - 0.5) * 4 * Math.min(2.4, Math.max(0.35, away / 2.6));
    if (away + sway < 0) return HOLLOW_LAND.meltwater;
    if (away + sway < 1.5) return HOLLOW_LAND.brokenIce;
    if (away <= 2.4) return HOLLOW_LAND.flats;
    const { seam } = nearestOf(floes, swayed(point, 5, 3, seed + 41));
    if (seam < 0.8 && away > 4.5) return HOLLOW_LAND.brokenIce;
    return seam > 1.9 ? HOLLOW_LAND.snow : HOLLOW_LAND.flats;
  });
}

function withoutLoneTiles(sample: LandAt): LandAt {
  const width = LANDS_REACH * 2 + 1;
  const samples = new Uint8Array(width * width);
  const landAt: LandAt = (steps) => {
    const { q, r } = steps;
    if (Math.abs(q) > LANDS_REACH || Math.abs(r) > LANDS_REACH) return sample(steps);
    const index = (r + LANDS_REACH) * width + q + LANDS_REACH;
    const known = samples[index];
    if (known) return (known - 1) as LandNumber;
    const land = sample(steps);
    samples[index] = land + 1;
    return land;
  };
  return (steps) => {
    const own = landAt(steps);
    const beside = NEIGHBOURS.map(({ q, r }) => landAt({ q: steps.q + q, r: steps.r + r }));
    if (beside.includes(own)) return own;
    const count = (land: LandNumber) => beside.filter((other) => other === land).length;
    return beside.reduce((most, land) => (count(land) > count(most) ? land : most));
  };
}

export const pointOf = ({ q, r }: Steps): Point => ({ x: q + r / 2, y: (r * Math.sqrt(3)) / 2 });

const pick = <Choice>(seed: number, choices: readonly Choice[]): Choice => choices[seed % choices.length]!;

function hash(a: number, b: number, seed: number): number {
  let mixed = Math.imul(a, 374761393) ^ Math.imul(b, 668265263) ^ Math.imul(seed, 1274126177);
  mixed = Math.imul(mixed ^ (mixed >>> 13), 1274126177);
  mixed = Math.imul(mixed ^ (mixed >>> 16), 2246822519);
  return ((mixed ^ (mixed >>> 15)) >>> 0) / 2 ** 32;
}

export function landNoise(x: number, y: number, seed: number): number {
  const soft = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);
  const [col, row] = [Math.floor(x), Math.floor(y)];
  const [across, down] = [soft(x - col), soft(y - row)];
  const between = (from: number, to: number, share: number) => from + (to - from) * share;
  return between(
    between(hash(col, row, seed), hash(col + 1, row, seed), across),
    between(hash(col, row + 1, seed), hash(col + 1, row + 1, seed), across),
    down,
  );
}

const wave = ({ x, y }: Point, size: number, seed: number): number =>
  landNoise(x / size + 40, y / size + 40, seed) * 0.7 +
  landNoise((x / size) * 2 + 9, (y / size) * 2 + 9, seed + 1) * 0.3;

const swayed = (point: Point, size: number, by: number, seed: number): Point => ({
  x: point.x + (wave(point, size, seed) - 0.5) * by,
  y: point.y + (wave(point, size, seed + 6) - 0.5) * by,
});

function draws(seed: number): (low: number, high: number) => number {
  let drawn = 0;
  return (low, high) => low + (high - low) * hash(++drawn, 7919, seed);
}

const moved = ({ x, y }: Point, heading: number, by: number): Point => ({
  x: x + Math.cos(heading) * by,
  y: y + Math.sin(heading) * by,
});

function scatteredPoints(seed: number, gap: number): Point[] {
  const draw = draws(seed + 5);
  const points: Point[] = [{ x: 0, y: 0 }];
  for (let tries = 0; tries < 4_000; tries++) {
    const next = moved({ x: 0, y: 0 }, draw(0, FULL_TURN), LANDS_REACH * Math.sqrt(draw(0, 1)));
    if (points.every(({ x, y }) => Math.hypot(next.x - x, next.y - y) > gap)) points.push(next);
  }
  return points;
}

function nearestOf(points: readonly Point[], { x, y }: Point): { index: number; seam: number } {
  let [nearest, second, index] = [Infinity, Infinity, 0];
  for (const [at, point] of points.entries()) {
    const away = Math.hypot(x - point.x, y - point.y);
    if (away < nearest) [nearest, second, index] = [away, nearest, at];
    else if (away < second) second = away;
  }
  return { index, seam: second - nearest };
}

function branches(seed: number, { count, bend, forks, startWidth, endWidth }: Branching): Stroke[] {
  const draw = draws(seed);
  const strokes: Stroke[] = [];
  const widthAt = (reached: number) => startWidth + (endWidth - startWidth) * Math.min(1, reached / 18);
  const grow = (start: Point, startHeading: number, startReach: number, forksLeft: number) => {
    let [from, heading, reached, left] = [start, startHeading, startReach, forksLeft];
    let nextFork = draw(5, 8);
    while (reached < LANDS_REACH) {
      heading += draw(-1, 1) * bend;
      if (reached > 2) heading += turnBetween(heading, Math.atan2(from.y, from.x)) * 0.3;
      const to = moved(from, heading, 3);
      strokes.push({ from, to, startWidth: widthAt(reached), endWidth: widthAt(reached + 3) });
      [from, reached] = [to, reached + 3];
      if (left === 0 || reached <= nextFork) continue;
      const side = draw(0, 1) < 0.5 ? -1 : 1;
      left--;
      grow(from, heading + side * draw(0.6, 0.95), reached, left);
      heading -= side * 0.25;
      nextFork = reached + draw(5, 8);
    }
  };
  const first = draw(0, FULL_TURN);
  for (let arm = 0; arm < count; arm++)
    grow({ x: 0, y: 0 }, first + ((arm + draw(-0.15, 0.15)) * FULL_TURN) / count, 0, forks);
  return strokes;
}

const turnBetween = (heading: number, wanted: number): number =>
  Math.atan2(Math.sin(wanted - heading), Math.cos(wanted - heading));

const distanceToStrokes = (point: Point, strokes: readonly Stroke[]): number =>
  strokes.reduce((nearest, stroke) => Math.min(nearest, distanceToStroke(point, stroke)), Infinity);

function distanceToStroke({ x, y }: Point, { from, to, startWidth, endWidth }: Stroke): number {
  const [dx, dy] = [to.x - from.x, to.y - from.y];
  const share = Math.max(0, Math.min(1, ((x - from.x) * dx + (y - from.y) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(x - from.x - share * dx, y - from.y - share * dy) - (startWidth + (endWidth - startWidth) * share);
}
