import { HUD_MODES } from "../../tokens";
import type { SkinState } from "./ui-skin";

export type TileFace =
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
export type Stops = readonly (readonly [at: number, color: string])[];

const CORNER = { share: 0.13, least: 5, most: 16 } as const;
const RIM = { share: 0.042, least: 2.4, most: 6, inner: 0.55 } as const;
const THIN_RIM = 1.8;
const THIN: readonly TileFace[] = ["pane", "clear", "slate", "gold"];
const FACE_IN = 1.4;
const LINE_IN = 4.6;
const OUTLINE = { out: 1.8, color: "#140a05" } as const;
const CUT_BY_INSET = 0.586;
export const TILE_SHADOW = { down: 5, blur: 10, color: "rgba(4, 2, 12, 0.75)" } as const;
const GLOW = { over: 40, out: 3, blur: 20, color: "rgb(122,53,255)" } as const;
const MARGIN = { usual: 16, lit: 28 } as const;
const SLICED_MOST = 240;
const SLICE = 0.4;
const CROSS = { share: 0.16, width: 4, color: "#ffe9b8" } as const;

const RIM_OUTSIDE: Stops = [
  [0, "#fffbd6"],
  [0.25, "#ffe790"],
  [0.5, "#ffad42"],
  [0.75, "#9e6031"],
  [1, "#563a5b"],
];
const RIM_INSIDE: Stops = [
  [0, "#ffb332"],
  [0.25, "#ac5119"],
  [0.5, "#7f4219"],
  [0.75, "#f6b548"],
  [1, "#987186"],
];
const RIM_FOOT = "#120a0a";
const SHEEN_ON_COLOUR: Stops = [
  [0, "rgba(255,255,255,.2)"],
  [0.25, "rgba(255,255,255,.04)"],
  [1, "rgba(5,3,15,.2)"],
];
const LIGHT = { color: "#ffeec2", width: 3, blur: 12, out: 2.5 } as const;
export const VIOLET: Stops = [
  [0, "#cb94ff"],
  [1 / 3, "#9856ff"],
  [2 / 3, "#702fd2"],
  [1, "#4c1aa1"],
];
const SLATE: Stops = [
  [0, "#665064"],
  [1 / 3, "#413654"],
  [2 / 3, "#211b39"],
  [1, HUD_MODES.frontier["surface-to"]],
];
const STONE: Stops = [
  [0, "#633917"],
  [1 / 3, "#29223e"],
  [2 / 3, "#19142c"],
  [1, "#100e20"],
];
const PAPER: Stops = [
  [0, "#e4c28e"],
  [1 / 3, "#f5debb"],
  [2 / 3, "#efcf9e"],
  [1, "#e4c28e"],
];
const COLOURS = { red: "#ee2f22", green: "#1f7a54", blue: "#3a72b8" } as const;
const GOLD: Stops = [
  [0, "#fbd17e"],
  [0.5, "#e4b35b"],
  [1, "#cc8d31"],
];
const LIT: Stops = [
  [0, "rgba(150,92,24,.12)"],
  [0.35, "rgba(160,94,22,.34)"],
  [0.7, "rgba(176,102,24,.72)"],
  [0.9, "rgba(214,136,40,.92)"],
  [1, "rgba(255,214,130,1)"],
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
export const VIOLET_LINE = "rgba(230, 207, 255, 0.55)";
const MASK = { metal: "#ff0000", face: "#00ff00" } as const;

const within = (value: number, least: number, most: number): number => Math.min(most, Math.max(least, value));
const shorter = ({ width, height }: Size): number => Math.min(width, height);

const tileCorner = (size: Size): number => within(Math.round(shorter(size) * CORNER.share), CORNER.least, CORNER.most);
export const tileRim = (size: Size, face?: TileFace): number =>
  face && THIN.includes(face) ? THIN_RIM : within(shorter(size) * RIM.share, RIM.least, RIM.most);
const isSliced = ({ face }: UiTile): boolean =>
  face === "paper" || face === "window" || face === "pane" || face === "clear" || face === "well";

export const tileMargin = ({ face }: UiTile): number =>
  face === "violet" || face === "light" ? MARGIN.lit : MARGIN.usual;

export const tileDrawnSize = (tile: UiTile, { width, height }: Size): Size =>
  isSliced(tile) ? { width: Math.min(width, SLICED_MOST), height: Math.min(height, SLICED_MOST) } : { width, height };

export const tileSlice = (tile: UiTile, side: number): number => tileMargin(tile) + Math.min(side, SLICED_MOST) * SLICE;

export const tileCut = (size: Size, inset: number): number => Math.max(1, tileCorner(size) - inset * CUT_BY_INSET);
export const tileInsets = (size: Size, face?: TileFace) => ({
  face: tileRim(size, face) + FACE_IN,
  line: tileRim(size, face) + LINE_IN,
});

export const tileOutline = (size: Size, inset: number): readonly (readonly [x: number, y: number])[] => {
  const cut = tileCut(size, inset);
  const [left, top, right, foot] = [inset, inset, size.width - inset, size.height - inset];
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

export const tileRimLayers = (
  size: Size,
  face?: TileFace,
): readonly (readonly [inset: number, fill: string | Stops])[] => [
  [-OUTLINE.out, OUTLINE.color],
  [0, RIM_OUTSIDE],
  [tileRim(size, face) * RIM.inner, RIM_INSIDE],
  [tileRim(size, face), RIM_FOOT],
];

function tilePath(pen: Pen, size: Size, inset = 0): void {
  pen.beginPath();
  for (const [x, y] of tileOutline(size, inset)) pen.lineTo(x, y);
  pen.closePath();
}

const downward = (pen: Pen, height: number, stops: Stops): CanvasGradient => {
  const gradient = pen.createLinearGradient(0, 0, 0, height);
  for (const [at, color] of stops) gradient.addColorStop(at, color);
  return gradient;
};

const litPath = (pen: Pen, size: Size, cut: UiTile["cut"]): void => {
  const inset = tileInsets(size).face;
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

const drawMask = (pen: Pen, size: Size, faceIn: number): void => {
  tilePath(pen, size);
  pen.fillStyle = MASK.metal;
  pen.fill();
  tilePath(pen, size, faceIn);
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

const drawRim = (pen: Pen, size: Size, scale: number, { face, state }: TileDrawn): void => {
  const metal = tileRimLayers(size, face);
  const layers = [
    ...metal.slice(0, -1),
    [0, state === "mask" ? undefined : RIM_OVER[state]],
    ...metal.slice(-1),
  ] as const;
  pen.save();
  if (state !== "pressed" && face !== "slate") shadowed(pen, scale, TILE_SHADOW);
  for (const [inset, fill] of layers) {
    if (!fill) continue;
    tilePath(pen, size, inset);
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

function drawFacets(pen: Pen, { width, height }: Size) {
  pen.save();
  pen.clip();
  const plane = (colour: string, points: number[]) => {
    const path = new Path2D();
    for (let i = 0; i < points.length; i += 2) path.lineTo(points[i]!, points[i + 1]!);
    pen.fillStyle = colour;
    pen.fill(path);
  };
  pen.globalAlpha = 0.4;
  const edge = Math.min(height * 0.32, 26);
  plane("#ff991180", [0, 0, 85, 0, 52, edge * 0.46, 23, edge * 0.55, 0, edge * 1.6]);
  plane("#ffce5377", [0, 0, 48, 0, 19, edge * 0.54, 0, edge * 1.3]);
  plane("#ffac1838", [0, edge * 1.3, 19, edge * 0.54, 9, edge * 1.75, 0, 37]);
  plane("#110b2438", [9, edge * 1.75, 19, edge * 0.54, 52, edge * 0.46, 34, edge]);
  plane("#c8acff18", [52, edge * 0.46, 85, 0, 94, 0, 87, edge * 0.38, 63, edge * 0.8]);
  pen.translate(width, height);
  plane("#8971ce38", [0, -43, -15, -edge, -61, 0, 0, 0]);
  plane("#bba1ff32", [0, -43, -4, -17, -15, -edge]);
  plane("#140d3388", [-15, -edge, -4, -17, 0, 0, -38, 0]);
  plane("#7766b122", [-85, 0, -53, -edge * 0.74, -15, -edge, -61, 0]);
  pen.restore();
}

function paintStone(pen: Pen, size: Size, { face, state }: TileDrawn) {
  const violet = face === "violet" && state !== "off";
  const chosen = state === "chosen" || face === "lit";
  if (face === "clear") {
    pen.fillStyle = "rgba(20,15,30,.62)";
    pen.fill();
  } else if (face !== "lit") fillDiagonal(pen, size, violet ? VIOLET : face === "slate" ? SLATE : STONE);
  drawFacets(pen, size);
  if (face !== "lit") {
    pen.fillStyle = downward(pen, size.height, [
      [0, "#ffad54aa"],
      [0.13, "#2e184338"],
      [0.5, violet ? "#29086833" : "#0a05202b"],
      [1, `${HUD_MODES.frontier["surface-to"]}00`],
    ]);
    pen.fill();
  }
  if (chosen || violet) {
    pen.save();
    pen.clip();
    pen.translate(size.width * 0.46, size.height);
    pen.scale(size.width, size.height);
    const light = pen.createRadialGradient(0, 0, 0, 0, 0, 0.44);
    light.addColorStop(0, "#ffc56b");
    light.addColorStop(0.24, "#e1924199");
    light.addColorStop(1, "#7144f000");
    pen.fillStyle = light;
    pen.fillRect(-1, -1, 2, 1);
    pen.restore();
  }
  if (state === "hover" || state === "pressed" || state === "off") {
    pen.fillStyle =
      state === "hover" ? (violet ? "#28004d10" : "#ffbf7619") : state === "pressed" ? "#09061b75" : "#151221cc";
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

export function drawTile(pen: Pen, tile: TileDrawn, size: Size, scale: number, stone: CanvasImageSource | null): void {
  const { face, state, crossed, cut } = tile;
  const insets = tileInsets(size, face);
  const margin = tileMargin(tile);
  const isLit = face === "violet" && state !== "off";
  pen.scale(scale, scale);
  pen.translate(margin, margin);
  if (state === "mask") return drawMask(pen, size, insets.face);
  if (face === "light") return drawLight(pen, size, scale);
  if (face === "lit") {
    drawLit(pen, size, cut);
    paintStone(pen, size, tile);
    return;
  }
  if (isLit && shorter(size) > GLOW.over) drawGlow(pen, size, scale, GLOWS[state] ?? 1);
  if (state === "pressed") pen.translate(0, PRESSED_DOWN);
  if (face === "paper") {
    tilePath(pen, size);
    return paintPaper(pen, size, stone);
  }
  drawRim(pen, size, scale, tile);
  if (face === "clear") clearInside(pen, size, insets.face);
  tilePath(pen, size, insets.face);
  if (face === "gold" || face === "red" || face === "blue" || face === "green") paintColour(pen, size, face, state);
  else paintStone(pen, size, tile);
  if (crossed) drawCross(pen, size);
}
