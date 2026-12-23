export type SurfaceName =
  | "sheet"
  | "card"
  | "row"
  | "well"
  | "primary"
  | "secondary"
  | "quiet"
  | "danger"
  | "notice"
  | "tag"
  | "own"
  | "ally"
  | "foe"
  | "tab";
export type DiscName = "button" | "own" | "ally" | "foe" | "portrait" | "add";
export type SkinState = "rest" | "hover" | "pressed" | "chosen" | "off";
type Pen = CanvasRenderingContext2D;

export interface Letters {
  ink: string;
  muted: string;
  shadow: string;
}
interface Tile {
  size: number;
  cut: number;
  out: number;
  draw(pen: Pen, size: number, state: SkinState): void;
}
interface Face extends Letters {
  tile: Tile;
  states?: Partial<Record<SkinState, Partial<Letters>>>;
}
export interface Frame {
  edge: number;
  corner: number;
}
export interface Surface extends Face {
  frame?: Frame;
  small?: Face & { under: number };
}
export interface Disc extends Letters {
  out: number;
  draw(pen: Pen, size: number, state: SkinState): void;
  states?: Partial<Record<SkinState, Partial<Letters>>>;
}
type Tone =
  | "ink"
  | "muted"
  | "dark"
  | "gold"
  | "good"
  | "bad"
  | "warn"
  | "accent"
  | "line"
  | "divider"
  | "ground"
  | "surface"
  | "raised"
  | "well";
type Fill = "good" | "gold" | "bad" | "warn";
export interface UiSkin {
  tone: Readonly<Record<Tone, string>>;
  surface: Readonly<Record<SurfaceName, Surface>>;
  disc: Readonly<Record<DiscName, Disc>>;
  bar: { track: string; edge: string; fill: Readonly<Record<Fill, [string, string]>> };
  ring: { track: string };
  count: { fill: [string, string]; rim: string; ink: string };
  focus: { color: string };
  title: Readonly<Record<"gold" | "lilac", { ink: string; edge: string }>>;
  shade: { top: string; foot: string };
}

const fall = (pen: Pen, y: number, h: number, tones: readonly string[]) => {
  const fade = pen.createLinearGradient(0, y, 0, y + h);
  tones.forEach((tone, index) => fade.addColorStop(index / Math.max(1, tones.length - 1), tone));
  return fade;
};
const box = (pen: Pen, x: number, y: number, w: number, h: number, round: number) => {
  pen.beginPath();
  pen.roundRect(x, y, w, h, round);
};
const notched = (pen: Pen, x: number, y: number, w: number, h: number, bite: number) => {
  pen.beginPath();
  pen.arc(x, y, bite, Math.PI / 2, 0, true);
  pen.arc(x + w, y, bite, Math.PI, Math.PI / 2, true);
  pen.arc(x + w, y + h, bite, -Math.PI / 2, Math.PI, true);
  pen.arc(x, y + h, bite, 0, -Math.PI / 2, true);
  pen.closePath();
};
const circle = (pen: Pen, size: number) => {
  pen.beginPath();
  pen.arc(0, 0, size / 2, 0, Math.PI * 2);
};
const cast = (pen: Pen, tone: string, blur: number, drop: number, shape: () => void, times = 1) => {
  const { a } = pen.getTransform();
  pen.save();
  pen.shadowColor = tone;
  pen.shadowBlur = blur * a;
  pen.shadowOffsetY = drop * a;
  pen.fillStyle = "#120a05";
  for (let turn = 0; turn < times; turn++) {
    shape();
    pen.fill();
  }
  pen.restore();
};
const stroke = (pen: Pen, tone: string | CanvasGradient, width: number, shape: () => void) => {
  pen.lineWidth = width;
  pen.strokeStyle = tone;
  shape();
  pen.stroke();
};
const flood = (pen: Pen, tone: string | CanvasGradient, shape: () => void) => {
  pen.fillStyle = tone;
  shape();
  pen.fill();
};
const byState = <Value>(state: SkinState, values: { rest: Value } & Partial<Record<SkinState, Value>>): Value =>
  values[state] ?? values.rest;

const BEAM = {
  rest: ["#c08345", "#8a5427", "#5b3215"],
  chosen: ["#ffe9a0", "#f0b23a", "#a5630f"],
  off: ["#80776b", "#5e574d", "#3e3932"],
} as const;
const beams = (pen: Pen, size: number, wide: number, tones: readonly string[]) => {
  const side = (turn: number) => {
    pen.save();
    pen.translate(size / 2, size / 2);
    pen.rotate((turn * Math.PI) / 2);
    pen.translate(-size / 2, -size / 2);
    pen.beginPath();
    pen.moveTo(0, 0);
    pen.lineTo(size, 0);
    pen.lineTo(size - wide, wide);
    pen.lineTo(wide, wide);
    pen.closePath();
    const lit = [tones, [tones[1]!, tones[1]!, tones[2]!], [tones[2]!, tones[1]!, tones[2]!], tones][turn]!;
    pen.fillStyle = fall(pen, 0, wide, lit);
    pen.fill();
    pen.restore();
  };
  for (let turn = 0; turn < 4; turn++) side(turn);
  stroke(pen, "rgba(255,226,170,.35)", 0.8, () => box(pen, 1.2, 1.2, size - 2.4, size - 2.4, 2));
  stroke(pen, "rgba(16,6,0,.9)", 1.4, () => box(pen, wide, wide, size - wide * 2, size - wide * 2, 0));
};
const LEAF = {
  rest: ["#e2a25a", "#a7642c", "#5c3113"],
  chosen: ["#fff0b0", "#f0b23a", "#92540c"],
  off: ["#99907f", "#6d655a", "#3f3a33"],
} as const;
const carvedCorner = (pen: Pen, size: number, tones: readonly string[]) => {
  const at = (value: number) => value * size;
  const lit = pen.createLinearGradient(0, 0, at(0.8), at(0.8));
  tones.forEach((tone, index) => lit.addColorStop(index / 2, tone));
  const body = () => {
    pen.beginPath();
    pen.moveTo(at(0.06), at(0.02));
    pen.quadraticCurveTo(at(0.5), at(-0.05), at(1), at(0.03));
    pen.quadraticCurveTo(at(0.8), at(0.2), at(0.8), at(0.42));
    pen.quadraticCurveTo(at(0.83), at(0.62), at(0.74), at(0.74));
    pen.quadraticCurveTo(at(0.62), at(0.83), at(0.42), at(0.8));
    pen.quadraticCurveTo(at(0.2), at(0.8), at(0.03), at(1));
    pen.quadraticCurveTo(at(-0.05), at(0.5), at(0.02), at(0.06));
    pen.closePath();
  };
  cast(pen, "rgba(10,3,0,.75)", 4, 1.5, body);
  flood(pen, lit, body);
  pen.save();
  body();
  pen.clip();
  for (const mirrored of [false, true]) {
    pen.save();
    if (mirrored) pen.transform(0, 1, 1, 0, 0, 0);
    for (const [root, tip, bend] of [
      [0.62, [0.93, 0.05], 0.34],
      [0.44, [0.68, 0.03], 0.24],
      [0.27, [0.42, 0.02], 0.14],
      [0.7, [0.82, 0.36], 0.6],
    ] as const) {
      const leaf = () => {
        pen.beginPath();
        pen.moveTo(at(root), at(root));
        pen.quadraticCurveTo(at(root - 0.06), at(bend - 0.12), at(tip[0]), at(tip[1]));
        pen.quadraticCurveTo(at(root + 0.24), at(bend + 0.12), at(root), at(root));
        pen.closePath();
      };
      const shade = pen.createLinearGradient(at(root - 0.05), at(bend), at(root + 0.2), at(bend + 0.1));
      shade.addColorStop(0, tones[0]!);
      shade.addColorStop(1, tones[2]!);
      flood(pen, shade, leaf);
      stroke(pen, "rgba(40,14,0,.75)", Math.max(0.6, size * 0.022), leaf);
    }
    pen.restore();
  }
  pen.lineCap = "round";
  const vein = () => {
    pen.beginPath();
    pen.moveTo(at(0.1), at(0.1));
    pen.lineTo(at(0.7), at(0.7));
  };
  stroke(pen, "rgba(40,14,0,.8)", size * 0.085, vein);
  stroke(pen, tones[0]!, size * 0.04, vein);
  pen.restore();
  stroke(pen, "#1d0c03", Math.max(1, size * 0.04), body);
};
const fourCorners = (pen: Pen, size: number, carved: number, out: number, tones: readonly string[]) => {
  for (let turn = 0; turn < 4; turn++) {
    pen.save();
    pen.translate(size / 2, size / 2);
    pen.rotate((turn * Math.PI) / 2);
    pen.translate(-size / 2 - out, -size / 2 - out);
    carvedCorner(pen, carved, tones);
    pen.restore();
  }
};
const INSIDE = { rest: ["#3a2719", "#1d120b"], hover: ["#4a3322", "#291a10"], off: ["#332e2a", "#211d1a"] } as const;
const framedIn = (wide: number, carved: number, out: number): Frame => ({
  edge: wide,
  corner: Math.max(wide, carved - out),
});
const woodFramed = (wide: number, carved: number, out: number) => (pen: Pen, size: number, state: SkinState) => {
  const [tones, leaf] = [BEAM, LEAF].map((wood) => byState<readonly string[]>(state, wood));
  const plain = () => box(pen, 0, 0, size, size, 3);
  if (state === "chosen") cast(pen, "rgba(255,196,96,.95)", 15, 0, plain, 2);
  cast(pen, "rgba(8,3,0,.7)", 10, 5, plain);
  flood(pen, "#120a04", () => box(pen, -1.5, -1.5, size + 3, size + 4, 4));
  flood(pen, fall(pen, 0, size, byState<readonly string[]>(state, INSIDE)), plain);
  beams(pen, size, wide, tones!);
  const within = () => box(pen, wide, wide, size - wide * 2, size - wide * 2, 0);
  pen.save();
  within();
  pen.clip();
  pen.shadowColor = "rgba(6,2,0,.8)";
  pen.shadowBlur = 7 * pen.getTransform().a;
  stroke(pen, "rgba(6,2,0,.85)", 1.6, within);
  pen.restore();
  if (carved) fourCorners(pen, size, carved, out, leaf!);
};

interface Metal {
  face: readonly string[];
  rim: readonly string[];
  lip: string;
}
const EDGE = ["#ffe9a8", "#d9a548", "#8a5a1c"] as const;
const GOLD: Metal = {
  face: ["#ffe68c", "#f6b941", "#d98412"],
  rim: ["#fff6cc", "#ffd368", "#b9700f"],
  lip: "#6d3a08",
};
const OAK: Metal = { face: ["#3a2719", "#1d120b"], rim: EDGE, lip: "#160c05" };
const RED: Metal = { face: ["#b8402f", "#64190f"], rim: ["#ffc89a", "#d9713f", "#7a2f14"], lip: "#260806" };
const TEAL: Metal = { face: ["#3fb99a", "#0f6a5c"], rim: EDGE, lip: "#3c2408" };
const BLUE: Metal = { ...TEAL, face: ["#3f7fc4", "#1d4a86"] };
const ASH: Metal = { face: ["#3a342f", "#231f1c"], rim: ["#a39888", "#7d7367", "#4d463d"], lip: "#12100e" };
type Shape = (pen: Pen, inset: number, size: number) => void;
const rounded =
  (round: number): Shape =>
  (pen, inset, size) =>
    box(pen, inset, inset, size - inset * 2, size - inset * 2, Math.max(0, round - inset));
const bitten =
  (bite: number): Shape =>
  (pen, inset, size) =>
    notched(pen, inset, inset, size - inset * 2, size - inset * 2, bite);
const GLOW = "rgba(255,199,102,.9)";
interface Make {
  rim?: number;
  lip?: number;
  gloss?: number;
  lit?: boolean;
}
const plated =
  (metal: Metal, shape: Shape, { rim = 2.2, lip = 3, gloss = 0, lit = false }: Make = {}) =>
  (pen: Pen, size: number, state: SkinState) => {
    const { face, rim: edge, lip: under } = state === "off" ? ASH : metal;
    const wide = state === "chosen" ? rim + 1.6 : rim;
    if (state === "chosen" || (lit && state !== "off")) cast(pen, GLOW, 13, 0, () => shape(pen, 0, size));
    cast(pen, "rgba(8,3,0,.6)", 9, 3 + lip, () => shape(pen, 0, size));
    pen.save();
    pen.translate(0, lip);
    flood(pen, "#120a04", () => shape(pen, -1.2, size));
    flood(pen, under, () => shape(pen, 0, size));
    pen.restore();
    pen.save();
    pen.translate(0, state === "pressed" ? lip - 1 : 0);
    flood(pen, "#120a04", () => shape(pen, -1.2, size));
    flood(pen, fall(pen, 0, size, state === "chosen" ? GOLD.rim : edge), () => shape(pen, 0, size));
    flood(pen, "rgba(30,12,0,.75)", () => shape(pen, wide, size));
    const inside = () => shape(pen, wide + 0.9, size);
    flood(pen, fall(pen, 0, size, face), inside);
    if (state === "hover") flood(pen, "rgba(255,240,205,.13)", inside);
    if (state === "pressed") flood(pen, "rgba(40,14,0,.28)", inside);
    pen.save();
    inside();
    pen.clip();
    if (gloss) {
      pen.fillStyle = `rgba(255,255,255,${state === "pressed" ? gloss * 0.2 : gloss})`;
      pen.fillRect(0, wide + 1.2, size, 1.8);
    } else {
      pen.shadowColor = "rgba(6,2,0,.8)";
      pen.shadowBlur = 7 * pen.getTransform().a;
      stroke(pen, "rgba(6,2,0,.75)", 1.2, inside);
    }
    pen.restore();
    pen.restore();
  };
const recess = (round: number, fill: string) => (pen: Pen, size: number, state: SkinState) => {
  const shape = () => box(pen, 0.5, 0.5, size - 1, size - 1, round);
  flood(pen, byState(state, { rest: fill, hover: "rgba(66,42,24,.85)", pressed: "rgba(12,5,1,.9)" }), shape);
  pen.save();
  shape();
  pen.clip();
  pen.shadowColor = "rgba(0,0,0,.9)";
  pen.shadowBlur = 5 * pen.getTransform().a;
  pen.shadowOffsetY = 2 * pen.getTransform().a;
  stroke(pen, "rgba(8,3,0,.9)", 1.5, shape);
  pen.restore();
  const line = byState(state, { rest: "rgba(190,146,78,.62)", chosen: "#ffd769", off: "rgba(150,140,126,.45)" });
  stroke(pen, line, state === "chosen" ? 2.4 : 1.3, shape);
};
const goldRing =
  (face: readonly string[], { wide = 0.045, rim = EDGE as readonly string[] } = {}) =>
  (pen: Pen, size: number, state: SkinState) => {
    const width = Math.max(2, size * wide);
    const edge = state === "off" ? ASH.rim : rim;
    if (state === "chosen") {
      cast(pen, GLOW, 12, 0, () => circle(pen, size + 7), 2);
      flood(pen, fall(pen, -size / 2, size, GOLD.rim), () => circle(pen, size + 9));
      flood(pen, "#2a1407", () => circle(pen, size + 4));
    }
    cast(pen, "rgba(8,3,0,.65)", 8, 4, () => circle(pen, size));
    pen.save();
    pen.translate(0, state === "pressed" ? 0 : 2.5);
    flood(pen, "#120a04", () => circle(pen, size + 1.5));
    pen.restore();
    pen.save();
    if (state === "pressed") pen.translate(0, 2);
    flood(pen, "#120a04", () => circle(pen, size + 1.5));
    flood(pen, fall(pen, -size / 2, size, edge), () => circle(pen, size));
    flood(pen, "#120a04", () => circle(pen, size - width * 2 + 1));
    const inside = () => circle(pen, size - width * 2 - 1);
    flood(pen, fall(pen, -size / 2, size, state === "off" ? ASH.face : face), inside);
    if (state === "hover") flood(pen, "rgba(255,226,160,.16)", inside);
    if (state === "pressed") flood(pen, "rgba(0,0,0,.28)", inside);
    pen.restore();
  };

const cream: Letters = { ink: "#fff3da", muted: "#d9c19a", shadow: "rgba(10,4,0,.85)" };
const onGold: Letters = { ink: "#3d1a03", muted: "#6b3a0c", shadow: "rgba(255,238,180,.55)" };
const ashen = { off: { ink: "#b5aca0", muted: "#968c80" } } as const;
const ashenGold = { off: { ...ashen.off, shadow: cream.shadow } } as const;
const SHEET_WOOD = [10, 38, 6] as const;
const CARD_WOOD = [6, 24, 4] as const;
const PLAIN_WOOD = [4, 0, 0] as const;
export const UI_SKIN: UiSkin = {
  tone: {
    ink: "#fff3da",
    muted: "#d9c19a",
    dark: "#3d1a03",
    gold: "#ffd877",
    good: "#8ff0c4",
    bad: "#ff9a80",
    warn: "#ffc25a",
    accent: "#ffd769",
    line: "#a98245",
    divider: "rgba(226,170,96,.32)",
    ground: "#140b06",
    surface: "#24160d",
    raised: "#3a2719",
    well: "#170d07",
  },
  surface: {
    sheet: {
      ...cream,
      frame: framedIn(...SHEET_WOOD),
      tile: { size: 128, cut: 44, out: 22, draw: woodFramed(...SHEET_WOOD) },
      small: { ...cream, under: 96, tile: { size: 80, cut: 26, out: 22, draw: woodFramed(...CARD_WOOD) } },
    },
    card: {
      ...cream,
      frame: framedIn(...CARD_WOOD),
      tile: { size: 80, cut: 26, out: 22, draw: woodFramed(...CARD_WOOD) },
      states: ashen,
      small: { ...cream, under: 56, tile: { size: 64, cut: 9, out: 20, draw: woodFramed(...PLAIN_WOOD) } },
    },
    notice: {
      ...cream,
      frame: framedIn(...PLAIN_WOOD),
      tile: { size: 64, cut: 9, out: 20, draw: woodFramed(...PLAIN_WOOD) },
    },
    row: { ...cream, tile: { size: 64, cut: 12, out: 4, draw: recess(8, "rgba(24,13,7,.72)") }, states: ashen },
    well: { ...cream, tile: { size: 64, cut: 12, out: 4, draw: recess(8, "rgba(14,7,3,.8)") }, states: ashen },
    primary: {
      ...onGold,
      tile: {
        size: 72,
        cut: 26,
        out: 26,
        draw: plated(GOLD, bitten(12), { rim: 3.2, lip: 5, gloss: 0.4, lit: true }),
      },
      states: ashenGold,
      small: {
        ...onGold,
        under: 60,
        tile: { size: 44, cut: 13, out: 20, draw: plated(GOLD, rounded(8), { rim: 2.6, lip: 4, gloss: 0.4 }) },
        states: ashenGold,
      },
    },
    secondary: { ...cream, tile: { size: 44, cut: 13, out: 20, draw: plated(OAK, rounded(8)) }, states: ashen },
    quiet: { ...cream, tile: { size: 44, cut: 12, out: 4, draw: recess(8, "rgba(24,13,7,.5)") }, states: ashen },
    danger: {
      ...cream,
      muted: "#ffd2bd",
      tile: { size: 44, cut: 13, out: 20, draw: plated(RED, rounded(8), { gloss: 0.2 }) },
      states: ashen,
    },
    tag: { ...cream, tile: { size: 28, cut: 9, out: 14, draw: plated(OAK, rounded(7), { rim: 1.6, lip: 1.5 }) } },
    own: {
      ...cream,
      tile: { size: 28, cut: 12, out: 24, draw: plated(TEAL, rounded(11), { rim: 2, lip: 2.5, gloss: 0.2 }) },
    },
    ally: {
      ...cream,
      tile: { size: 28, cut: 12, out: 24, draw: plated(BLUE, rounded(11), { rim: 2, lip: 2.5, gloss: 0.2 }) },
    },
    foe: {
      ...cream,
      tile: { size: 28, cut: 10, out: 24, draw: plated(RED, bitten(4), { rim: 1.6, lip: 2, gloss: 0.15 }) },
    },
    tab: {
      ...onGold,
      tile: { size: 40, cut: 12, out: 16, draw: plated(GOLD, rounded(7), { rim: 2.2, lip: 2.5, gloss: 0.4 }) },
    },
  },
  disc: {
    button: { ...cream, out: 26, draw: goldRing(["#3a2719", "#170d07"]), states: ashen },
    own: { ...cream, out: 26, draw: goldRing(TEAL.face) },
    ally: { ...cream, out: 26, draw: goldRing(BLUE.face) },
    foe: { ...cream, out: 26, draw: goldRing(RED.face, { rim: RED.rim }) },
    portrait: { ...cream, out: 26, draw: goldRing(["#3a2719", "#170d07"], { wide: 0.07, rim: GOLD.rim }) },
    add: { ...onGold, out: 26, draw: goldRing(GOLD.face, { wide: 0.08, rim: GOLD.rim }), states: ashenGold },
  },
  bar: {
    track: "#160c06",
    edge: "#8a6430",
    fill: {
      good: ["#8ff0c4", "#2f9f7f"],
      gold: ["#ffe9a0", "#dd9422"],
      bad: ["#ff8f78", "#c0392b"],
      warn: ["#ffc870", "#c9701a"],
    },
  },
  ring: { track: "#1a100a" },
  count: { fill: ["#ff5b45", "#c81e1e"], rim: "#fff1dd", ink: "#ffffff" },
  focus: { color: "#fff6cf" },
  title: { gold: { ink: "#ffd877", edge: "#120a06" }, lilac: { ink: "#cdb4ff", edge: "#1d0f3d" } },
  shade: { top: "#1b1420", foot: "#120a06" },
};
