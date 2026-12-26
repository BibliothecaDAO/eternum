import { readFile, writeFile } from "node:fs/promises";
import sharp from "sharp";
import { ShapeUtils, Vector2 } from "three";

const EDGE = 127.5;
const STRAIGHT_WITHIN = 0.8;
const SMALLEST_LINE = 30;
const POINTS_PER_PIXEL = 4;
const PATH_STEP = 2;
const GAP_COST = 3;

const drawingOf = async (picture) => {
  const { data, info } = await sharp(picture)
    .ensureAlpha()
    .extractChannel("alpha")
    .raw()
    .toBuffer({ resolveWithObject: true });
  const { width, height } = info;
  const inkAt = (x, y) => (x < 0 || y < 0 || x >= width || y >= height ? 0 : data[y * width + x]);
  return { width, height, inkAt };
};

const areaOf = (line) =>
  line.reduce((sum, [x, y], at) => {
    const [nextX, nextY] = line[(at + 1) % line.length];
    return sum + x * nextY - nextX * y;
  }, 0) / 2;

const isInside = ([x, y], line) =>
  line.reduce((inside, [ax, ay], at) => {
    const [bx, by] = line.at(at - 1);
    return ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax ? !inside : inside;
  }, false);

const edgesOf = ({ width, height, inkAt }) => {
  const next = new Map();
  const keyOf = (point) => point.map((value) => value.toFixed(3)).join();
  const between = (ax, ay, bx, by) => {
    const share = (EDGE - inkAt(ax, ay)) / (inkAt(bx, by) - inkAt(ax, ay));
    return [ax + (bx - ax) * share, ay + (by - ay) * share];
  };
  for (let y = -1; y < height; y++)
    for (let x = -1; x < width; x++) {
      const corners = [inkAt(x, y), inkAt(x + 1, y), inkAt(x + 1, y + 1), inkAt(x, y + 1)];
      const inked = corners.reduce((sum, ink, corner) => sum + (ink > EDGE ? 1 << corner : 0), 0);
      const sides = {
        top: () => between(x, y, x + 1, y),
        right: () => between(x + 1, y, x + 1, y + 1),
        foot: () => between(x, y + 1, x + 1, y + 1),
        left: () => between(x, y, x, y + 1),
      };
      for (const [from, to] of CROSSINGS[inked]) {
        const start = sides[from]();
        next.set(keyOf(start), [start, sides[to]()]);
      }
    }
  const lines = [];
  while (next.size) {
    const line = [];
    let [key] = next.keys();
    while (next.has(key)) {
      const [start, end] = next.get(key);
      next.delete(key);
      line.push(start);
      key = keyOf(end);
    }
    lines.push(line);
  }
  return lines;
};

const CROSSINGS = [
  [],
  [["left", "top"]],
  [["top", "right"]],
  [["left", "right"]],
  [["right", "foot"]],
  [
    ["left", "top"],
    ["right", "foot"],
  ],
  [["top", "foot"]],
  [["left", "foot"]],
  [["foot", "left"]],
  [["foot", "top"]],
  [
    ["top", "right"],
    ["foot", "left"],
  ],
  [["foot", "right"]],
  [["right", "left"]],
  [["right", "top"]],
  [["top", "left"]],
  [],
];

const distanceTo = ([x, y], [ax, ay], [bx, by]) => {
  const long = Math.hypot(bx - ax, by - ay);
  return long ? Math.abs((bx - ax) * (ay - y) - (by - ay) * (ax - x)) / long : Math.hypot(x - ax, y - ay);
};

const straightened = (line) => {
  if (line.length < 3) return line;
  const strays = line.slice(1, -1).map((point) => distanceTo(point, line[0], line.at(-1)));
  const widest = Math.max(...strays);
  if (widest <= STRAIGHT_WITHIN) return [line[0], line.at(-1)];
  const turn = strays.indexOf(widest) + 1;
  return [...straightened(line.slice(0, turn + 1)).slice(0, -1), ...straightened(line.slice(turn))];
};

const straightenedLoop = (loop) => {
  const away = loop.map(([x, y]) => Math.hypot(x - loop[0][0], y - loop[0][1]));
  const half = away.indexOf(Math.max(...away));
  return [
    ...straightened(loop.slice(0, half + 1)).slice(0, -1),
    ...straightened([...loop.slice(half), loop[0]]).slice(0, -1),
  ].map((point) => point.map((value) => Number(value.toFixed(1))));
};

const nearestFirst = () => {
  const heap = [];
  const swap = (one, other) => ([heap[one], heap[other]] = [heap[other], heap[one]]);
  const put = (entry) => {
    let at = heap.push(entry) - 1;
    while (at > 0 && heap[(at - 1) >> 1][0] > heap[at][0]) {
      swap(at, (at - 1) >> 1);
      at = (at - 1) >> 1;
    }
  };
  const take = () => {
    const first = heap[0];
    const last = heap.pop();
    if (heap.length === 0) return first;
    heap[0] = last;
    for (let at = 0; ; ) {
      const least = [at, 2 * at + 1, 2 * at + 2]
        .filter((child) => child < heap.length)
        .reduce((best, child) => (heap[child][0] < heap[best][0] ? child : best));
      if (least === at) return first;
      swap(at, least);
      at = least;
    }
  };
  return { put, take, isEmpty: () => heap.length === 0 };
};

const NEIGHBOURS = [-1, 0, 1].flatMap((down) => [-1, 0, 1].map((right) => [right, down])).filter(([x, y]) => x || y);

const climbFromTheFoot = ({ width, height, inkAt }) => {
  const [wide, tall] = [width / PATH_STEP, height / PATH_STEP];
  const isGold = (x, y) => inkAt(x * PATH_STEP, y * PATH_STEP) > EDGE;
  const far = new Float64Array(wide * tall).fill(Infinity);
  const queue = nearestFirst();
  const middle = Math.floor(wide / 2);
  const foot = Array.from({ length: tall }, (_, y) => y).findLast((y) => isGold(middle, y));
  far[foot * wide + middle] = 0;
  queue.put([0, middle, foot]);
  while (!queue.isEmpty()) {
    const [walked, x, y] = queue.take();
    if (walked > far[y * wide + x]) continue;
    for (const [right, down] of NEIGHBOURS) {
      const [nextX, nextY] = [x + right, y + down];
      if (nextX < 0 || nextY < 0 || nextX >= wide || nextY >= tall) continue;
      const reached = walked + Math.hypot(right, down) * (isGold(nextX, nextY) ? 1 : GAP_COST);
      if (reached >= far[nextY * wide + nextX]) continue;
      far[nextY * wide + nextX] = reached;
      queue.put([reached, nextX, nextY]);
    }
  }
  const gold = Array.from(far)
    .filter((_, spot) => isGold(spot % wide, Math.floor(spot / wide)))
    .toSorted((one, other) => one - other);
  const within = (value, most) => Math.min(most - 1, Math.max(0, Math.round(value / PATH_STEP)));
  return ([x, y]) => {
    const walked = far[within(y, tall) * wide + within(x, wide)];
    const passed = gold.findIndex((each) => each >= walked);
    return (passed < 0 ? gold.length : passed) / gold.length;
  };
};

const openingMark = async (picture) => {
  const drawing = await drawingOf(picture);
  const loops = edgesOf(drawing)
    .filter((loop) => Math.abs(areaOf(loop)) > SMALLEST_LINE)
    .map(straightenedLoop);
  const depthOf = (loop) => loops.filter((other) => other !== loop && isInside(loop[0], other)).length;
  const lines = loops.filter((loop) => areaOf(loop) < 0);
  const holes = loops.filter((loop) => areaOf(loop) > 0);
  const litAt = climbFromTheFoot(drawing);
  const mark = {
    size: [drawing.width * POINTS_PER_PIXEL, drawing.height * POINTS_PER_PIXEL],
    points: [],
    lit: [],
    level: [],
    starts: [],
    ends: [],
    index: [],
  };
  const pointCount = () => mark.points.length / 2;
  for (const line of lines) {
    const own = holes.filter((hole) => isInside(hole[0], line) && depthOf(hole) === depthOf(line) + 1);
    const start = pointCount();
    mark.starts.push(start);
    mark.level.push(depthOf(line) / 2);
    for (const loop of [line, ...own]) {
      mark.points.push(...loop.flat().map((value) => Math.round(value * POINTS_PER_PIXEL)));
      mark.lit.push(...loop.map((point) => Math.round(litAt(point) * 255)));
      mark.ends.push(pointCount() - 1);
    }
    const [outline, ...cuts] = [line, ...own].map((loop) => loop.map(([x, y]) => new Vector2(x, y)));
    mark.index.push(
      ...ShapeUtils.triangulateShape(outline, cuts)
        .flat()
        .map((point) => start + point),
    );
  }
  return mark;
};

const [picture, out] = process.argv.slice(2);
if (!out) throw new Error("usage: build-opening-mark.mjs <realms-lettered-gold.png> <out.json>");
await writeFile(out, `${JSON.stringify(await openingMark(await readFile(picture)))}\n`);
