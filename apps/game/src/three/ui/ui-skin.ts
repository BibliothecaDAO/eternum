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

type Fall = readonly [top: string, foot: string];
interface Slab {
  face: Fall;
  light: string;
  lip: string;
}
const PALETTE = {
  night: "#080a13",
  shadow: "rgba(3,5,12,.6)",
  letterShadow: "rgba(4,6,14,.85)",
  ink: "#f6f3ea",
  muted: "#b9c0d4",
  selected: "#ffcf5c",
  selectedWash: "rgba(255,207,92,.17)",
  selectedClear: "rgba(255,207,92,0)",
  offInk: "#8d94a6",
  offMuted: "#7b8294",
  information: {
    rest: "rgba(150,172,230,.08)",
    hover: "rgba(150,172,230,.18)",
    pressed: "rgba(150,172,230,.12)",
    off: "rgba(150,172,230,.04)",
  },
  sunken: { rest: "rgba(6,8,16,.72)", hover: "rgba(24,30,50,.8)", off: "rgba(6,8,16,.45)" },
  sunkenLine: "rgba(147,167,222,.3)",
  panel: { rest: ["#1a2032", "#111521"], hover: ["#232b43", "#171c2c"], off: ["#1b1e28", "#15181f"] },
  panelLight: "rgba(190,206,250,.26)",
  quiet: {
    rest: "rgba(84,98,136,.46)",
    hover: "rgba(108,126,176,.6)",
    pressed: "rgba(40,50,80,.7)",
    off: "rgba(42,47,61,.5)",
  },
  button: { face: ["#5b6786", "#3e4863"], light: "#a3b2d8", lip: "#0c1020" },
  main: { face: ["#ffd565", "#f0a42a"], light: "#fff3bd", lip: "#6e3f06" },
  danger: { face: ["#c04a3a", "#8a2a20"], light: "#ffb09a", lip: "#2c0906" },
  off: { face: ["#2a2f3d", "#262b38"], light: "#3b4253", lip: "#262b38" },
  hoverLight: "rgba(255,255,255,.12)",
  pressedShade: "rgba(0,0,0,.2)",
  own: { face: ["#2fa98c", "#0f6a5c"], rim: "#a5f3dc" },
  ally: { face: ["#4a8bd2", "#24559a"], rim: "#b9d9ff" },
  foe: { face: ["#c84a38", "#7c2016"], rim: "#ffb9a6" },
  person: { face: ["#2c3654", "#141a2a"], rim: "#93a7de" },
} as const;

const fall = (pen: Pen, y: number, h: number, tones: readonly string[]) => {
  const fade = pen.createLinearGradient(0, y, 0, y + h);
  tones.forEach((tone, index) => fade.addColorStop(index / Math.max(1, tones.length - 1), tone));
  return fade;
};
const box = (pen: Pen, x: number, y: number, w: number, h: number, round: number) => {
  pen.beginPath();
  pen.roundRect(x, y, w, h, round);
};
const cutCorners = (pen: Pen, x: number, y: number, w: number, h: number, bite: number) => {
  pen.beginPath();
  pen.moveTo(x + bite, y);
  pen.lineTo(x + w - bite, y);
  pen.lineTo(x + w, y + bite);
  pen.lineTo(x + w, y + h - bite);
  pen.lineTo(x + w - bite, y + h);
  pen.lineTo(x + bite, y + h);
  pen.lineTo(x, y + h - bite);
  pen.lineTo(x, y + bite);
  pen.closePath();
};
const circle = (pen: Pen, size: number) => {
  pen.beginPath();
  pen.arc(0, 0, size / 2, 0, Math.PI * 2);
};
const cast = (pen: Pen, tone: string, blur: number, drop: number, shape: () => void) => {
  const { a } = pen.getTransform();
  pen.save();
  pen.shadowColor = tone;
  pen.shadowBlur = blur * a;
  pen.shadowOffsetY = drop * a;
  pen.fillStyle = PALETTE.night;
  shape();
  pen.fill();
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

const PANEL_ROUND = 4;
const BUTTON_CUT = 8;

const panel = (pen: Pen, size: number, state: SkinState) => {
  const shape = () => box(pen, 0, 0, size, size, PANEL_ROUND);
  cast(pen, PALETTE.shadow, 14, 5, shape);
  flood(pen, fall(pen, 0, size, byState<readonly string[]>(state, PALETTE.panel)), shape);
  pen.fillStyle = PALETTE.panelLight;
  pen.fillRect(PANEL_ROUND - 1, 0, size - (PANEL_ROUND - 1) * 2, 1);
  if (state === "chosen") stroke(pen, PALETTE.selected, 2, () => box(pen, 1, 1, size - 2, size - 2, PANEL_ROUND - 1));
};
const flat =
  (fills: { rest: string } & Partial<Record<SkinState, string>>, line?: string) =>
  (pen: Pen, size: number, state: SkinState) => {
    const shape = () => box(pen, 0.5, 0.5, size - 1, size - 1, PANEL_ROUND);
    flood(pen, byState(state, { chosen: PALETTE.selectedWash, ...fills }), shape);
    if (state === "chosen") stroke(pen, PALETTE.selected, 1.6, shape);
    else if (line) stroke(pen, line, 1, shape);
  };
const button =
  (given: Slab, raise = 4) =>
  (pen: Pen, size: number, state: SkinState) => {
    const { face, light, lip } = state === "off" ? PALETTE.off : given;
    const lifted = state === "off" ? 0 : raise;
    const down = state === "pressed" ? lifted - 1 : 0;
    const shape = (inset: number, drop: number) => () =>
      cutCorners(pen, inset, inset + drop, size - inset * 2, size - inset * 2, BUTTON_CUT - inset * 0.4);
    if (lifted) {
      cast(pen, PALETTE.shadow, 7, lifted + 2, shape(0, 0));
      flood(pen, lip, shape(0, lifted));
    }
    flood(pen, fall(pen, down, size, face), shape(0, down));
    if (state === "hover") flood(pen, PALETTE.hoverLight, shape(0, down));
    if (state === "pressed") flood(pen, PALETTE.pressedShade, shape(0, down));
    pen.save();
    shape(0, down)();
    pen.clip();
    pen.fillStyle = light;
    pen.fillRect(0, down, size, 1.6);
    pen.restore();
    if (state === "chosen") stroke(pen, PALETTE.selected, 2.6, shape(1.2, 0));
  };
const quietButton = (pen: Pen, size: number, state: SkinState) => {
  const shape = () => cutCorners(pen, 0.7, 0.7, size - 1.4, size - 1.4, BUTTON_CUT);
  flood(pen, byState(state, { chosen: PALETTE.selectedWash, ...PALETTE.quiet }), shape);
  if (state === "chosen") stroke(pen, PALETTE.selected, 2.4, shape);
};
const selectedFoot = (pen: Pen, size: number) => {
  const shape = () => box(pen, 0, 0, size, size, 0);
  flood(pen, fall(pen, 0, size, [PALETTE.selectedClear, PALETTE.selectedWash]), shape);
  pen.fillStyle = PALETTE.selected;
  pen.fillRect(0, size - 3, size, 3);
};
const sideTag =
  ({ face }: { face: Fall }, round: number) =>
  (pen: Pen, size: number) => {
    const shape = () => box(pen, 0, 0, size, size, round);
    cast(pen, PALETTE.shadow, 5, 2, shape);
    flood(pen, fall(pen, 0, size, face), shape);
    stroke(pen, PALETTE.night, 1.2, shape);
  };
const buttonDisc = (given: Slab) => (pen: Pen, size: number, state: SkinState) => {
  pen.save();
  pen.translate(-size / 2, -size / 2);
  button(given, 3)(pen, size, state);
  pen.restore();
};
const personDisc =
  ({ face, rim }: { face: Fall; rim: string }) =>
  (pen: Pen, size: number, state: SkinState) => {
    const lit = state === "chosen";
    cast(pen, PALETTE.shadow, 6, 3, () => circle(pen, size));
    flood(pen, lit ? PALETTE.selected : rim, () => circle(pen, size));
    flood(pen, fall(pen, -size / 2, size, face), () => circle(pen, size - (lit ? 5 : 3)));
  };

const onDark: Letters = { ink: PALETTE.ink, muted: PALETTE.muted, shadow: PALETTE.letterShadow };
const onGold: Letters = { ink: "#2b1700", muted: "#5c3a06", shadow: "rgba(255,240,190,.45)" };
const onSelectedTab: Letters = { ...onDark, ink: "#ffd877", muted: "#e4c889" };
const offLetters = { off: { ...onDark, ink: PALETTE.offInk, muted: PALETTE.offMuted } } as const;
const PANEL: Tile = { size: 48, cut: 8, out: 20, draw: panel };
const buttonTile = (given: Slab): Tile => ({ size: 44, cut: 12, out: 16, draw: button(given) });
export const UI_SKIN: UiSkin = {
  tone: {
    ink: PALETTE.ink,
    muted: PALETTE.muted,
    dark: onGold.ink,
    gold: onSelectedTab.ink,
    good: "#7deebd",
    bad: "#ff9a86",
    warn: "#ffc25a",
    accent: PALETTE.selected,
    line: "#7285b8",
    divider: "rgba(160,180,235,.17)",
    ground: "#0a0d17",
    surface: "#151a29",
    raised: "#262f49",
    well: "#0c0f1a",
  },
  surface: {
    row: { ...onDark, tile: { size: 40, cut: 8, out: 2, draw: flat(PALETTE.information) }, states: offLetters },
    well: {
      ...onDark,
      tile: { size: 40, cut: 8, out: 2, draw: flat(PALETTE.sunken, PALETTE.sunkenLine) },
      states: offLetters,
    },
    tag: { ...onDark, tile: { size: 28, cut: 8, out: 2, draw: flat(PALETTE.sunken) } },
    sheet: { ...onDark, tile: PANEL },
    card: { ...onDark, tile: PANEL, states: offLetters },
    notice: { ...onDark, tile: PANEL },
    primary: { ...onGold, tile: buttonTile(PALETTE.main), states: offLetters },
    secondary: { ...onDark, tile: buttonTile(PALETTE.button), states: offLetters },
    danger: { ...onDark, muted: "#ffd2c4", tile: buttonTile(PALETTE.danger), states: offLetters },
    quiet: { ...onDark, tile: { size: 44, cut: 12, out: 2, draw: quietButton }, states: offLetters },
    tab: { ...onSelectedTab, tile: { size: 40, cut: 10, out: 0, draw: selectedFoot } },
    own: { ...onDark, tile: { size: 28, cut: 12, out: 14, draw: sideTag(PALETTE.own, 11) } },
    ally: { ...onDark, tile: { size: 28, cut: 12, out: 14, draw: sideTag(PALETTE.ally, 11) } },
    foe: { ...onDark, tile: { size: 28, cut: 10, out: 14, draw: sideTag(PALETTE.foe, 3) } },
  },
  disc: {
    button: { ...onDark, out: 14, draw: buttonDisc(PALETTE.button), states: offLetters },
    add: { ...onGold, out: 14, draw: buttonDisc(PALETTE.main), states: offLetters },
    portrait: { ...onDark, out: 14, draw: personDisc(PALETTE.person) },
    own: { ...onDark, out: 14, draw: personDisc(PALETTE.own) },
    ally: { ...onDark, out: 14, draw: personDisc(PALETTE.ally) },
    foe: { ...onDark, out: 14, draw: personDisc(PALETTE.foe) },
  },
  bar: {
    track: PALETTE.night,
    edge: "rgba(147,167,222,.35)",
    fill: {
      good: ["#7deebd", "#27a37c"],
      gold: ["#ffe08a", "#eda32c"],
      bad: ["#ff8f78", "#c0392b"],
      warn: ["#ffc870", "#c9701a"],
    },
  },
  ring: { track: "rgba(8,10,19,.8)" },
  count: { fill: ["#ff5b45", "#d62020"], rim: "#ffffff", ink: "#ffffff" },
  focus: { color: "#fff6cf" },
  title: { gold: { ink: onSelectedTab.ink, edge: PALETTE.night }, lilac: { ink: "#cdb4ff", edge: "#1d0f3d" } },
  shade: { top: "#080b16", foot: "#080b16" },
};
