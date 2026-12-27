export interface MistCanvas {
  canvas: OffscreenCanvas;
  width: number;
  height: number;
  isStill: boolean;
}
export type MistOrder = MistCanvas | { width: number; height: number } | { share: number } | { opens: boolean };
export type MistNews = "drawn" | "slow" | "cleared";

declare const VERTEX_SHADER: string;
declare const NOISE_SHADER: string;
declare const MIST_SHADER: string;

const NOISE = { pixels: 1024, span: 16 } as const;
const STARTS_AT = 9;
const BURST = { after: 0.12, seconds: 1.4 } as const;
const GLOW_CATCHES_UP = 4;
const SMALL = { share: 0.5, restMs: 40 } as const;
const TIMED_FRAMES = 8;
const DRAWS_WHOLE_WITHIN_MS = 4;
const CLOUD_SIZE = { tall: 2, wide: 2.2 } as const;

const tell = (news: MistNews): void => self.postMessage(news);

const programOf = (gl: WebGL2RenderingContext, fragment: string): WebGLProgram => {
  const program = gl.createProgram();
  for (const [kind, source] of [
    [gl.VERTEX_SHADER, VERTEX_SHADER],
    [gl.FRAGMENT_SHADER, fragment],
  ] as const) {
    const shader = gl.createShader(kind)!;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error("opening_mist_not_linked");
  return program;
};

const drawNoiseOnce = (gl: WebGL2RenderingContext): void => {
  if (!gl.getExtension("EXT_color_buffer_float") && !gl.getExtension("EXT_color_buffer_half_float"))
    throw new Error("opening_mist_not_drawable");
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  gl.texStorage2D(gl.TEXTURE_2D, 1, gl.R16F, NOISE.pixels, NOISE.pixels);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.MIRRORED_REPEAT);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.MIRRORED_REPEAT);
  const target = gl.createFramebuffer();
  const texture = gl.getParameter(gl.TEXTURE_BINDING_2D) as WebGLTexture;
  gl.bindFramebuffer(gl.FRAMEBUFFER, target);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
  const program = programOf(gl, NOISE_SHADER);
  gl.useProgram(program);
  gl.uniform1f(gl.getUniformLocation(program, "pixels"), NOISE.pixels);
  gl.uniform1f(gl.getUniformLocation(program, "span"), NOISE.span);
  gl.viewport(0, 0, NOISE.pixels, NOISE.pixels);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
};

interface MistMoment {
  seconds: number;
  burst: number;
  glow: number;
}

interface MistPainter {
  paint(moment: MistMoment): void;
  timed(moment: MistMoment): number;
}

const mistPainter = (canvas: OffscreenCanvas): MistPainter | null => {
  const gl = canvas.getContext("webgl2", { antialias: false, depth: false, failIfMajorPerformanceCaveat: true });
  if (!gl) return null;
  drawNoiseOnce(gl);
  const program = programOf(gl, MIST_SHADER);
  gl.useProgram(program);
  const at = (name: string) => gl.getUniformLocation(program, name);
  gl.uniform1f(at("span"), NOISE.span);
  const places = { size: at("size"), cloudSize: at("cloudSize") };
  const moments = { seconds: at("seconds"), burst: at("burst"), glow: at("glow") };
  const paint = (moment: MistMoment) => {
    const { width, height } = canvas;
    gl.viewport(0, 0, width, height);
    gl.uniform2f(places.size, width, height);
    gl.uniform1f(places.cloudSize, width < height ? CLOUD_SIZE.tall : CLOUD_SIZE.wide);
    gl.uniform1f(moments.seconds, moment.seconds);
    gl.uniform1f(moments.burst, moment.burst);
    gl.uniform1f(moments.glow, moment.glow);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };
  const timed = (moment: MistMoment) => {
    const before = performance.now();
    paint(moment);
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
    return performance.now() - before;
  };
  return { paint, timed };
};

const startMist = ({ canvas, width, height, isStill }: MistCanvas): ((order: MistOrder) => void) => {
  let page = { width, height };
  let isWhole = isStill;
  const fit = () => {
    const share = isWhole ? 1 : SMALL.share;
    canvas.width = Math.round(page.width * share);
    canvas.height = Math.round(page.height * share);
  };
  fit();
  const painter = mistPainter(canvas);
  if (!painter) return () => {};
  let timedFrames = 0;
  let quickest = Infinity;
  const paintInTime = (now: MistMoment) => {
    if (timedFrames === TIMED_FRAMES) return painter.paint(now);
    quickest = Math.min(quickest, painter.timed(now));
    timedFrames += 1;
    isWhole = timedFrames === TIMED_FRAMES && quickest <= DRAWS_WHOLE_WITHIN_MS;
    if (timedFrames === TIMED_FRAMES && !isWhole) tell("slow");
    if (!isWhole) return;
    fit();
    painter.paint(now);
  };
  const restBetweenFrames = () => (isWhole || timedFrames < TIMED_FRAMES ? 0 : SMALL.restMs);
  const startedAt = performance.now();
  const moment: MistMoment = { seconds: STARTS_AT, burst: 0, glow: 0 };
  let [share, lastAt] = [0, startedAt];
  let opensAt: number | null = null;
  const draw = () => {
    const now = performance.now();
    moment.seconds = STARTS_AT + (now - startedAt) / 1000;
    moment.glow += (share - moment.glow) * (1 - Math.exp((-GLOW_CATCHES_UP * (now - lastAt)) / 1000));
    moment.burst =
      opensAt === null ? 0 : Math.min(1, Math.max(0, ((now - opensAt) / 1000 - BURST.after) / BURST.seconds));
    lastAt = now;
    paintInTime(moment);
    if (moment.burst === 1) tell("cleared");
    else if (opensAt === null) setTimeout(() => requestAnimationFrame(draw), restBetweenFrames());
    else requestAnimationFrame(draw);
  };
  if (isStill) painter.paint(moment);
  else draw();
  tell("drawn");
  return (order) => {
    if ("share" in order) share = order.share;
    else if ("opens" in order) opensAt = order.opens ? performance.now() : null;
    else {
      page = order;
      fit();
      painter.paint(moment);
    }
  };
};

let follow: ((order: MistOrder) => void) | null = null;
self.onmessage = ({ data }: MessageEvent<MistOrder>) => {
  if ("canvas" in data) follow = startMist(data);
  else follow?.(data);
};
