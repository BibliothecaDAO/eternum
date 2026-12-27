export interface MarkCanvas {
  canvas: OffscreenCanvas;
  pixels: number;
  box: number;
  mark: string;
}
export type MarkOrder = MarkCanvas | { pixels: number } | { share: number } | { rests: true } | { opens: boolean };
export type MarkNews = "drawn" | "gone";

interface MarkDrawing {
  size: readonly [width: number, height: number];
  points: readonly number[];
  lit: readonly number[];
  level: readonly number[];
  starts: readonly number[];
  ends: readonly number[];
  index: readonly number[];
}

declare const VERTEX_SHADER: string;
declare const MARK_SHADER: string;

const DEEP = 0.05;
const BEVEL = 0.0017;
const SHARPEST = 0.45;
const ROUND_ABOVE = 0.75;
const FLOATS = [3, 3, 3] as const;
const FLOATS_EACH = 9;
const RISE = 0.06;
const CATCHES_UP = 6;
const WHOLE_WITHIN_S = 0.12;
const REST = { turn: 0.012, share: 0.01, shortestMs: 40, longestMs: 150 } as const;
const OPENING = { apart: 1.9, seconds: 0.6, facesInS: 0.2, fadesAfterS: 0.28, fadesInS: 0.3 } as const;

type Flat = readonly [x: number, y: number];

const tell = (news: MarkNews): void => self.postMessage(news);
const eased = (share: number): number => {
  const held = Math.min(1, Math.max(0, share));
  return held * held * (3 - 2 * held);
};

const raiseMark = ({ size: [width, height], points, lit, level, starts, ends, index }: MarkDrawing) => {
  const count = points.length / 2;
  const at = (point: number): Flat => [
    (points[2 * point]! - width / 2) / height,
    (height / 2 - points[2 * point + 1]!) / height,
  ];
  const next = Array.from({ length: count }, (_, point) => point + 1);
  const last = Array.from({ length: count }, (_, point) => point - 1);
  ends.forEach((end, loop) => {
    const start = loop ? ends[loop - 1]! + 1 : 0;
    next[end] = start;
    last[start] = end;
  });
  const ofLine = (line: number) =>
    Array.from({ length: (starts[line + 1] ?? count) - starts[line]! }, (_, step) => starts[line]! + step);
  const levels = starts.flatMap((_, line) => ofLine(line).map(() => level[line]!));
  const ways = starts.flatMap((_, line) => {
    const isAboveTheName = ofLine(line).every((point) => at(point)[1] > 0);
    return ofLine(line).map(() => (isAboveTheName ? 1 : -1));
  });
  const sides = next.map((to, point): Flat => {
    const [[ax, ay], [bx, by]] = [at(point), at(to)];
    const long = Math.hypot(bx - ax, by - ay) || 1;
    return [(by - ay) / long, (ax - bx) / long];
  });
  const corners = sides.map(([x, y], point) => {
    const [lastX, lastY] = sides[last[point]!]!;
    const long = Math.hypot(x + lastX, y + lastY) || 1;
    return { out: [(x + lastX) / long, (y + lastY) / long] as Flat, straight: x * lastX + y * lastY };
  });
  const spots: number[] = [];
  const faces = [...index];
  const put = (point: number, [x, y]: Flat, z: number, [outX, outY]: Flat, up: number) => {
    spots.push(x, y, z, outX, outY, up, lit[point]! / 255, levels[point]!, ways[point]!);
    return spots.length / FLOATS_EACH - 1;
  };
  const inset = (point: number): Flat => {
    const { out, straight } = corners[point]!;
    const [x, y] = at(point);
    const by = BEVEL / Math.max(SHARPEST, Math.sqrt((1 + straight) / 2));
    return [x - out[0] * by, y - out[1] * by];
  };
  const quad = (one: number, two: number, three: number, four: number) => faces.push(one, two, three, one, three, four);
  for (let point = 0; point < count; point++) put(point, inset(point), 0, [0, 0], 1);
  for (let point = 0; point < count; point++) {
    const to = next[point]!;
    const outAt = (corner: number) => (corners[corner]!.straight > ROUND_ABOVE ? corners[corner]!.out : sides[point]!);
    const [out, outNext] = [outAt(point), outAt(to)];
    quad(
      put(point, inset(point), 0, out, 1),
      put(to, inset(to), 0, outNext, 1),
      put(to, at(to), -BEVEL, outNext, 1),
      put(point, at(point), -BEVEL, out, 1),
    );
    quad(
      put(point, at(point), -BEVEL, out, 0),
      put(to, at(to), -BEVEL, outNext, 0),
      put(to, at(to), -DEEP, outNext, 0),
      put(point, at(point), -DEEP, out, 0),
    );
  }
  return { spots: new Float32Array(spots), faces: new Uint16Array(faces) };
};

interface MarkMoment {
  turn: Flat;
  rise: number;
  share: number;
  apart: number;
  shown: number;
}

const markPainter = (gl: WebGL2RenderingContext, drawing: MarkDrawing, box: number) => {
  const { spots, faces } = raiseMark(drawing);
  const program = gl.createProgram();
  for (const [kind, source] of [
    [gl.VERTEX_SHADER, VERTEX_SHADER],
    [gl.FRAGMENT_SHADER, MARK_SHADER],
  ] as const) {
    const shader = gl.createShader(kind)!;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error("opening_mark_not_linked");
  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, spots, gl.STATIC_DRAW);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, faces, gl.STATIC_DRAW);
  FLOATS.forEach((floats, slot) => {
    const before = FLOATS.slice(0, slot).reduce((sum, each) => sum + each, 0);
    gl.enableVertexAttribArray(slot);
    gl.vertexAttribPointer(slot, floats, gl.FLOAT, false, FLOATS_EACH * 4, before * 4);
  });
  gl.enable(gl.DEPTH_TEST);
  const at = (name: string) => gl.getUniformLocation(program, name);
  gl.uniform1f(at("box"), box);
  const places = { turn: at("turn"), rise: at("rise"), share: at("share"), apart: at("apart"), shown: at("shown") };
  return ({ turn, rise, share, apart, shown }: MarkMoment): void => {
    gl.viewport(0, 0, gl.canvas.width, gl.canvas.height);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.uniform2f(places.turn, ...turn);
    gl.uniform1f(places.rise, rise);
    gl.uniform1f(places.share, share);
    gl.uniform1f(places.apart, apart);
    gl.uniform1f(places.shown, shown);
    gl.drawElements(gl.TRIANGLES, faces.length, gl.UNSIGNED_SHORT, 0);
  };
};

const swaying = (seconds: number): Flat => {
  const begun = eased(seconds / 1.6);
  return [0.34 * Math.sin(seconds * 0.9) * begun, (0.05 * Math.sin(seconds * 0.6) - 0.1) * begun];
};

const restAfter = (seconds: number, shareLeft: number): number => {
  const [[across, nod], [acrossNext, nodNext]] = [swaying(seconds), swaying(seconds + 0.1)];
  const turnsIn100Ms = Math.hypot(acrossNext - across, nodNext - nod);
  if (shareLeft > REST.share) return REST.shortestMs;
  return Math.min(REST.longestMs, Math.max(REST.shortestMs, (100 * REST.turn) / turnsIn100Ms));
};

const opened = (seconds: number) => {
  const { apart, seconds: lasts, facesInS, fadesAfterS, fadesInS } = OPENING;
  const share = Math.min(1, Math.max(0, seconds / lasts));
  return {
    apart: eased(share) * share * apart,
    sways: 1 - eased(seconds / facesInS),
    shown: 1 - eased((seconds - fadesAfterS) / fadesInS),
  };
};

const asked: { share: number; rests: boolean; opensAt: number | null } = { share: 0, rests: false, opensAt: null };

let wake: (() => void) | null = null;

const startMark = async ({ canvas, box, mark }: MarkCanvas): Promise<void> => {
  const gl = canvas.getContext("webgl2", { antialias: true, failIfMajorPerformanceCaveat: true });
  if (!gl) return tell("gone");
  const paint = markPainter(gl, (await (await fetch(mark)).json()) as MarkDrawing, box);
  const startedAt = performance.now();
  let [share, lastAt] = [0, startedAt];
  const rest = (forMs: number): void => {
    const resting = setTimeout(() => wake?.(), forMs);
    wake = () => {
      clearTimeout(resting);
      wake = null;
      requestAnimationFrame(draw);
    };
  };
  const draw = (): void => {
    const now = performance.now();
    const leaving = asked.opensAt === null ? 0 : (now - asked.opensAt) / 1000;
    const { apart, sways, shown } = opened(leaving - WHOLE_WITHIN_S);
    if (shown === 0) return tell("gone");
    share += (asked.share - share) * (1 - Math.exp((-CATCHES_UP * (now - lastAt)) / 1000));
    share = Math.max(share, eased(leaving / WHOLE_WITHIN_S));
    lastAt = now;
    const seconds = (now - startedAt) / 1000;
    const [across, nod] = swaying(seconds);
    paint({ turn: [across * sways, nod * sways], rise: RISE, share, apart, shown });
    if (asked.rests && asked.opensAt === null) rest(restAfter(seconds, asked.share - share));
    else requestAnimationFrame(draw);
  };
  draw();
  tell("drawn");
};

let drawing: OffscreenCanvas | null = null;
const fit = (pixels: number): void => {
  if (drawing) drawing.width = drawing.height = pixels;
};
self.onmessage = ({ data }: MessageEvent<MarkOrder>) => {
  if ("canvas" in data) {
    drawing = data.canvas;
    fit(data.pixels);
    startMark(data).catch(() => tell("gone"));
  } else if ("pixels" in data) fit(data.pixels);
  else if ("share" in data) asked.share = data.share;
  else if ("rests" in data) asked.rests = data.rests;
  else {
    asked.opensAt = data.opens ? performance.now() : null;
    wake?.();
  }
};
