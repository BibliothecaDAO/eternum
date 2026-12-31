import design from "../constants/kit/look.json";
import type { SkinState } from "./ui-skin";

export type TileFace =
  | "metal"
  | "silk"
  | "pennant"
  | "stone"
  | "slate"
  | "window"
  | "paper"
  | "pane"
  | "clear"
  | "well"
  | "violet"
  | "red"
  | "green"
  | "blue"
  | "gold"
  | "light"
  | "lit";
export interface UiTile {
  face: TileFace;
  cut?: "left" | "right" | "alone";
  crossed?: boolean;
}
interface TileDrawn extends UiTile {
  state: SkinState | "mask";
}
interface Size {
  width: number;
  height: number;
}
type Pen = CanvasRenderingContext2D;
type Stops = readonly (readonly [at: number, color: string])[];

const CORNER = { share: 0.08, least: 3, most: 5 } as const;
const RIM = { share: 0.04, least: 1.5, most: 3 } as const;
const THIN_RIM = 1;
const DEEP: readonly TileFace[] = ["violet", "red", "green", "blue", "gold"];

const CUT_BY_INSET = 0.586;
const TILE_SHADOW = { down: 5, blur: 10, color: "rgba(4, 2, 12, 0.75)" } as const;
const GLOW = { over: 40, out: 3, blur: 20, color: "rgb(122,53,255)" } as const;
const MARGIN = { usual: 16, lit: 28 } as const;
const SLICED_MOST = 240;
const SLICE = 0.4;
const CROSS = { share: 0.16, width: 2, color: design.tone.ink } as const;

const SHEEN_ON_COLOUR: Stops = [
  [0, "rgba(255,255,255,.2)"],
  [0.25, "rgba(255,255,255,.04)"],
  [1, "rgba(5,3,15,.2)"],
];
const LIGHT = { color: "#ffeec2", width: 3, blur: 12, out: 2.5 } as const;
const VIOLET: Stops = [
  [0, "#a77be6"],
  [1, "#6433a1"],
];
const EDGE: Stops = [
  [0, design.tone.gold],
  [1, "#967647"],
];
const STONE: Stops = [
  [0, design.tone.raised],
  [1, design.tone.surface],
];
const PAPER: Stops = [
  [0, "#e4c28e"],
  [1 / 3, "#f5debb"],
  [2 / 3, "#efcf9e"],
  [1, "#e4c28e"],
];
const COLOURS = { red: "#892f30", green: "#0f5648", blue: "#27538a" } as const;
export const GOLD_RIM = "#fff2bd";
export const GOLD: Stops = [
  [0, "#fff0b0"],
  [0.5, design.surface.primary.fill],
  [1, "#eea03e"],
];
const LIT: Stops = [
  [0, "#ffd26500"],
  [0.94, "#ffb04035"],
  [0.97, "#ffc252"],
  [1, "#ffb04035"],
];
const UNDER_OFF = "rgba(13,10,28,.55)";
const OVER: Partial<Record<SkinState, string>> = {
  hover: "rgba(255,236,190,.16)",
  pressed: "rgba(8,4,18,.38)",
};
const RIM_OVER: Partial<Record<SkinState, string>> = {
  hover: "rgba(255,247,214,.42)",
  pressed: "rgba(20,8,4,.3)",
  off: "rgba(38,34,50,.62)",
};
const PRESSED_DOWN = 2;
const GLOWS: Partial<Record<SkinState, number>> = { rest: 1.4, hover: 1.7, pressed: 0.5 };
const MASK = { metal: "#ff0000", face: "#00ff00" } as const;

const within = (value: number, least: number, most: number): number => Math.min(most, Math.max(least, value));
const shorter = ({ width, height }: Size): number => Math.min(width, height);

const tileCorner = (size: Size): number => within(Math.round(shorter(size) * CORNER.share), CORNER.least, CORNER.most);
export const tileRim = (size: Size, face: TileFace): number =>
  !DEEP.includes(face) ? THIN_RIM : within(shorter(size) * RIM.share, RIM.least, RIM.most);
const isSliced = ({ face }: UiTile): boolean =>
  face === "paper" || face === "window" || face === "pane" || face === "clear" || face === "well";

export const tileMargin = ({ face }: UiTile): number =>
  face === "violet" || face === "light" ? MARGIN.lit : MARGIN.usual;

export const tileDrawnSize = (tile: UiTile, { width, height }: Size): Size =>
  isSliced(tile) ? { width: Math.min(width, SLICED_MOST), height: Math.min(height, SLICED_MOST) } : { width, height };

export const tileSlice = (tile: UiTile, side: number): number => tileMargin(tile) + Math.min(side, SLICED_MOST) * SLICE;

export const tileCut = (size: Size, inset: number): number => Math.max(1, tileCorner(size) - inset * CUT_BY_INSET);

export const tileOutline = (size: Size, inset: number, tile?: UiTile): readonly (readonly [x: number, y: number])[] => {
  const cut = tileCut(size, inset);
  const [left, top, right, foot] = [inset, inset, size.width - inset, size.height - inset];
  if (tile?.face === "pennant") {
    const shoulder = size.height * 0.83 - inset;
    return [
      [left, top],
      [right, top],
      [right, shoulder],
      [size.width / 2, foot],
      [left, shoulder],
    ];
  }
  if (
    tile?.face === "metal" ||
    tile?.face === "silk" ||
    tile?.face === "window" ||
    tile?.face === "paper" ||
    tile?.face === "pane"
  )
    return [
      [left, top],
      [right, top],
      [right, foot],
      [left, foot],
    ];
  if (tile?.crossed) {
    const radius = shorter(size) / 2 - inset;
    return Array.from({ length: 32 }, (_, i) => {
      const angle = (i * Math.PI) / 16;
      return [size.width / 2 + Math.cos(angle) * radius, size.height / 2 + Math.sin(angle) * radius] as const;
    });
  }
  if (tile?.face === "gold" || tile?.face === "violet") {
    const tip = Math.min(shorter(size) / 4, 14);
    return [
      [left, size.height / 2],
      [left + tip, top],
      [right - tip, top],
      [right, size.height / 2],
      [right - tip, foot],
      [left + tip, foot],
    ];
  }
  return [
    [left + cut, top],
    [right - cut, top],
    [right, top + cut],
    [right, foot - cut],
    [right - cut, foot],
    [left + cut, foot],
    [left, foot - cut],
    [left, top + cut],
  ];
};

function tilePath(pen: Pen, size: Size, inset = 0, tile?: UiTile): void {
  pen.beginPath();
  for (const [x, y] of tileOutline(size, inset, tile)) pen.lineTo(x, y);
  pen.closePath();
}

const downward = (pen: Pen, height: number, stops: Stops): CanvasGradient => {
  const gradient = pen.createLinearGradient(0, 0, 0, height);
  for (const [at, color] of stops) gradient.addColorStop(at, color);
  return gradient;
};

const litPath = (pen: Pen, size: Size, cut: UiTile["cut"]): void => {
  const inset = tileRim(size, "lit");
  if (cut === "alone") return tilePath(pen, size, inset);
  const corner = tileCut(size, inset);
  const ends = { left: cut === "left" ? inset : 0, right: size.width - (cut === "right" ? inset : 0) };
  const corners = { left: cut === "left" ? corner : 0, right: cut === "right" ? corner : 0 };
  const [top, foot] = [inset, size.height - inset];
  pen.beginPath();
  for (const [x, y] of [
    [ends.left + corners.left, top],
    [ends.right - corners.right, top],
    [ends.right, top + corners.right],
    [ends.right, foot - corners.right],
    [ends.right - corners.right, foot],
    [ends.left + corners.left, foot],
    [ends.left, foot - corners.left],
    [ends.left, top + corners.left],
  ] as const)
    pen.lineTo(x, y);
  pen.closePath();
};

const drawLit = (pen: Pen, size: Size, cut: UiTile["cut"]): void => {
  litPath(pen, size, cut);
  pen.fillStyle = downward(pen, size.height, LIT);
  pen.fill();
};

const drawMask = (pen: Pen, size: Size, faceIn: number, tile: UiTile): void => {
  tilePath(pen, size, 0, tile);
  pen.fillStyle = MASK.metal;
  pen.fill();
  tilePath(pen, size, faceIn, tile);
  pen.fillStyle = MASK.face;
  pen.fill();
};

const drawCross = (pen: Pen, { width, height }: Size): void => {
  const reach = shorter({ width, height }) * CROSS.share;
  pen.beginPath();
  for (const side of [-1, 1]) {
    pen.moveTo(width / 2 - reach * side, height / 2 - reach);
    pen.lineTo(width / 2 + reach * side, height / 2 + reach);
  }
  pen.lineWidth = CROSS.width;
  pen.lineCap = "round";
  pen.strokeStyle = CROSS.color;
  pen.stroke();
};

const shadowed = (pen: Pen, scale: number, shadow: { down: number; blur: number; color: string }): void => {
  pen.shadowColor = shadow.color;
  pen.shadowBlur = shadow.blur * scale;
  pen.shadowOffsetY = shadow.down * scale;
};

const drawRim = (pen: Pen, size: Size, scale: number, tile: TileDrawn): void => {
  const { face, state } = tile;
  const edge = face === "gold" ? GOLD_RIM : face === "violet" ? "#e4befd" : EDGE;
  const layers = [edge, state === "mask" ? undefined : RIM_OVER[state]];
  pen.save();
  if (state !== "pressed" && face !== "slate") shadowed(pen, scale, TILE_SHADOW);
  for (const fill of layers) {
    if (!fill) continue;
    tilePath(pen, size, 0, tile);
    if (typeof fill === "string") {
      pen.fillStyle = fill;
      pen.fill();
    } else fillDiagonal(pen, size, fill);
    pen.shadowColor = "transparent";
  }
  pen.restore();
};

const clearInside = (pen: Pen, size: Size, faceIn: number): void => {
  pen.save();
  pen.globalCompositeOperation = "destination-out";
  tilePath(pen, size, faceIn);
  pen.fillStyle = "#000000";
  pen.fill();
  pen.restore();
};

const drawGlow = (pen: Pen, size: Size, scale: number, power: number): void => {
  const away = (size.width + size.height) * 4;
  pen.save();
  pen.shadowColor = GLOW.color;
  pen.shadowBlur = GLOW.blur * scale * power;
  pen.shadowOffsetX = away * scale;
  pen.translate(-away, 0);
  tilePath(pen, size, -GLOW.out * power);
  pen.fillStyle = GLOW.color;
  pen.fill();
  pen.restore();
};

const drawLight = (pen: Pen, size: Size, scale: number): void => {
  pen.shadowColor = LIGHT.color;
  pen.shadowBlur = LIGHT.blur * scale;
  pen.strokeStyle = LIGHT.color;
  pen.lineWidth = LIGHT.width;
  tilePath(pen, size, -LIGHT.out);
  pen.stroke();
  pen.stroke();
};

function fillDiagonal(pen: Pen, size: Size, colours: Stops) {
  pen.save();
  pen.scale(size.width, size.height);
  const ramp = pen.createLinearGradient(0, 0, 0.85, 1);
  for (const [at, color] of colours) ramp.addColorStop(at, color);
  pen.fillStyle = ramp;
  pen.fill();
  pen.restore();
}

function paintStone(pen: Pen, size: Size, face: TileFace, state: SkinState) {
  if (face === "clear" || face === "well") {
    pen.fillStyle = face === "clear" ? "rgba(7,20,32,.8)" : design.tone.well;
    pen.fill();
  } else if (face !== "lit") fillDiagonal(pen, size, face === "violet" ? VIOLET : STONE);
  const overlay = state === "chosen" ? "rgba(255,204,104,.2)" : state === "off" ? UNDER_OFF : OVER[state];
  if (overlay) {
    pen.fillStyle = overlay;
    pen.fill();
  }
}

function paintPaper(pen: Pen, size: Size, stone: CanvasImageSource | null) {
  fillDiagonal(pen, size, PAPER);
  pen.save();
  pen.clip();
  if (stone) {
    pen.globalAlpha = 0.05;
    pen.fillStyle = pen.createPattern(stone, "repeat")!;
    pen.fill();
    pen.globalAlpha = 1;
  }
  pen.fillStyle = downward(pen, size.height, [
    [0, "#ecf0f38a"],
    [0.12, "#e7ebee00"],
    [0.8, "#e7ebee00"],
    [1, "#e8ebee80"],
  ]);
  pen.fill();
  pen.restore();
}

function paintColour(pen: Pen, size: Size, face: keyof typeof COLOURS | "gold", state: SkinState) {
  const ground = face === "gold" ? downward(pen, size.height, GOLD) : COLOURS[face];
  for (const fill of [
    ground,
    state === "off" && UNDER_OFF,
    face !== "gold" && downward(pen, size.height, SHEEN_ON_COLOUR),
    OVER[state],
  ]) {
    if (!fill) continue;
    pen.fillStyle = fill;
    pen.fill();
  }
}

function drawCourt(pen: Pen, size: Size, tile: UiTile) {
  const { metal, silk, glow } = design.court;
  const { width, height } = size;
  const focus = tile.face === "pennant";
  const rim = pen.createLinearGradient(0, 0, width, height * 0.35);
  rim.addColorStop(0, metal.start);
  rim.addColorStop(0.5, metal.light);
  rim.addColorStop(1, metal.end);
  tilePath(pen, size, focus ? 1.5 : 0.5, tile);
  pen.closePath();
  if (tile.face === "metal") {
    const { glass } = design.court;
    const alpha = (amount: number) =>
      Math.round(amount * 255)
        .toString(16)
        .padStart(2, "0");
    const tint = pen.createLinearGradient(0, 0, 0, height);
    tint.addColorStop(0, glass.top + alpha(glass.topAlpha));
    tint.addColorStop(1, glass.foot + alpha(glass.footAlpha));
    pen.fillStyle = tint;
    pen.fill();
  }
  if (tile.face === "silk") {
    const cloth = pen.createRadialGradient(width / 2, 0, 0, width / 2, 0, width * 0.6);
    cloth.addColorStop(0, silk.top);
    cloth.addColorStop(1, silk.foot);
    pen.fillStyle = cloth;
    pen.fill();
    const sun = pen.createRadialGradient(width / 2, height * 0.28, 0, width / 2, height * 0.28, height * 0.8);
    sun.addColorStop(0, glow.color);
    sun.addColorStop(1, glow.color + "00");
    pen.globalAlpha = glow.alpha;
    pen.fillStyle = sun;
    pen.fill();
    pen.globalAlpha = 1;
  }
  pen.strokeStyle = rim;
  pen.lineWidth = focus ? 3 : 1;
  pen.stroke();
}

export function drawTile(pen: Pen, tile: TileDrawn, size: Size, scale: number, stone: CanvasImageSource | null): void {
  const { face, state, crossed, cut } = tile;
  const inset = tileRim(size, face);
  const margin = tileMargin(tile);
  const isLit = face === "violet" && state !== "off";
  pen.scale(scale, scale);
  pen.translate(margin, margin);
  if (state === "mask") return drawMask(pen, size, inset, tile);
  if (face === "metal" || face === "pennant" || face === "silk") return drawCourt(pen, size, tile);
  if (face === "light") return drawLight(pen, size, scale);
  if (face === "lit") {
    drawLit(pen, size, cut);
    paintStone(pen, size, face, state);
    return;
  }
  if (isLit && shorter(size) > GLOW.over) drawGlow(pen, size, scale, GLOWS[state] ?? 1);
  if (state === "pressed") pen.translate(0, PRESSED_DOWN);
  if (face === "paper") {
    tilePath(pen, size, 0, tile);
    return paintPaper(pen, size, stone);
  }
  drawRim(pen, size, scale, tile);
  if (face === "clear") clearInside(pen, size, inset);
  tilePath(pen, size, inset, tile);
  if (face === "gold" || face === "red" || face === "blue" || face === "green") paintColour(pen, size, face, state);
  else paintStone(pen, size, face, state);
  if (crossed) drawCross(pen, size);
}
