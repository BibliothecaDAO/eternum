import type { SkinState } from "./ui-skin";

export type TileFace =
  | "stone"
  | "slate"
  | "window"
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
  cut?: "left" | "right";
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
const LINE = { in: 4.6, over: 26, width: 1 } as const;
const OUTLINE = { out: 1.8, color: "#140a05" } as const;
const CUT_BY_INSET = 0.586;
export const TILE_SHADOW = { down: 5, blur: 10, color: "rgba(4,2,12,.75)" } as const;
const GLOW = { over: 40, out: 3, blur: 20, color: "rgb(122,53,255)" } as const;
const MARGIN = { usual: 16, lit: 28 } as const;
const SLICED_MOST = 240;
const SLICE = 0.4;
const CROSS = { share: 0.16, width: 4, color: "#ffe9b8" } as const;

const RIM_OUTSIDE: Stops = [
  [0, "#ffe9ad"],
  [0.16, "#e9b24c"],
  [0.5, "#a8661b"],
  [0.8, "#7a430f"],
  [1, "#e0a03c"],
];
const RIM_INSIDE: Stops = [
  [0, "#6b3b0d"],
  [0.6, "#d1963a"],
  [1, "#ffe3a0"],
];
const RIM_FOOT = "#120a0a";
const SHEEN: Stops = [
  [0, "rgba(255,255,255,.17)"],
  [0.25, "rgba(255,255,255,.03)"],
  [1, "rgba(5,3,15,.55)"],
];
const SHEEN_ON_COLOUR: Stops = [
  [0, "rgba(255,255,255,.2)"],
  [0.25, "rgba(255,255,255,.04)"],
  [1, "rgba(5,3,15,.2)"],
];
const LIGHT = { color: "#ffeec2", width: 3, blur: 12, out: 2.5 } as const;
const COLOURED: readonly TileFace[] = ["red", "green", "blue"];
export const VIOLET: Stops = [
  [0, "#b98bff"],
  [0.3, "#8a4df0"],
  [0.7, "#5a22b8"],
  [1, "#8f4ff2"],
];
const VIOLET_FOOT: Stops = [
  [0, "rgba(240,200,255,.95)"],
  [0.5, "rgba(176,108,255,.4)"],
  [1, "rgba(138,77,240,0)"],
];
const FLAT: Readonly<Record<Exclude<TileFace, "stone" | "slate" | "violet" | "gold" | "light" | "lit">, string>> = {
  window: "#17131f",
  pane: "#1e1a2b",
  clear: "rgba(20,15,30,.62)",
  well: "#0a0713",
  red: "#ee2f22",
  green: "#1f7a54",
  blue: "#3a72b8",
};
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
const HELD = "#7a6844";
const SLATE: Stops = [
  [0, "#4a4558"],
  [1, "#2d2936"],
];
const SLATE_HELD: Stops = [
  [0, "#8a6a34"],
  [1, "#5c4320"],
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
const GLOWS: Partial<Record<SkinState, number>> = { hover: 1.7, pressed: 0.5 };
export const TILE_LINES = { usual: "rgba(214, 176, 106, 0.3)", lit: "rgba(230, 207, 255, 0.55)" } as const;
const MASK = { metal: "#ff0000", face: "#00ff00" } as const;

const within = (value: number, least: number, most: number): number => Math.min(most, Math.max(least, value));
const shorter = ({ width, height }: Size): number => Math.min(width, height);

const tileCorner = (size: Size): number => within(Math.round(shorter(size) * CORNER.share), CORNER.least, CORNER.most);
export const tileRim = (size: Size, face?: TileFace): number =>
  face && THIN.includes(face) ? THIN_RIM : within(shorter(size) * RIM.share, RIM.least, RIM.most);
const isSliced = ({ face }: UiTile): boolean =>
  face === "window" || face === "pane" || face === "clear" || face === "well";

export const tileMargin = ({ face }: UiTile): number =>
  face === "violet" || face === "light" ? MARGIN.lit : MARGIN.usual;

export const tileDrawnSize = (tile: UiTile, { width, height }: Size): Size =>
  isSliced(tile) ? { width: Math.min(width, SLICED_MOST), height: Math.min(height, SLICED_MOST) } : { width, height };

export const tileSlice = (tile: UiTile, side: number): number => tileMargin(tile) + Math.min(side, SLICED_MOST) * SLICE;

export const tileCut = (size: Size, inset: number): number => Math.max(1, tileCorner(size) - inset * CUT_BY_INSET);
export const tileInsets = (size: Size, face?: TileFace) => ({
  face: tileRim(size, face) + FACE_IN,
  line: tileRim(size, face) + LINE.in,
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

const footGlow = (pen: Pen, { width, height }: Size): void => {
  const reach = 0.75;
  pen.save();
  pen.clip();
  pen.translate(width / 2, height * 1.02);
  pen.scale(width, height);
  const gradient = pen.createRadialGradient(0, 0, 0, 0, 0, reach);
  for (const [at, color] of VIOLET_FOOT) gradient.addColorStop(at, color);
  pen.fillStyle = gradient;
  pen.fillRect(-1, -2, 2, 3);
  pen.restore();
};

const litPath = (pen: Pen, size: Size, cut: UiTile["cut"]): void => {
  const inset = tileInsets(size).face;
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

type DrawnFace = Exclude<TileFace, "lit">;

const groundOf = (
  pen: Pen,
  { face, state }: { face: DrawnFace; state: TileDrawn["state"] },
  height: number,
  stone: CanvasImageSource,
) => {
  if (face === "stone") return state === "chosen" ? HELD : pen.createPattern(stone, "repeat")!;
  if (face === "slate") return downward(pen, height, state === "chosen" ? SLATE_HELD : SLATE);
  if (face === "violet") return state === "off" ? pen.createPattern(stone, "repeat")! : downward(pen, height, VIOLET);
  if (face === "gold") return downward(pen, height, GOLD);
  return face === "light" ? LIGHT.color : FLAT[face];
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
  const metal = tileRimLayers(size, face).map(
    ([inset, fill]) => [inset, typeof fill === "string" ? fill : downward(pen, size.height, fill)] as const,
  );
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
    pen.fillStyle = fill;
    pen.fill();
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

export function drawTile(pen: Pen, tile: TileDrawn, size: Size, scale: number, stone: CanvasImageSource): void {
  const { face, state, crossed, cut } = tile;
  const insets = tileInsets(size, face);
  const margin = tileMargin(tile);
  const isLit = face === "violet" && state !== "off";
  pen.scale(scale, scale);
  pen.translate(margin, margin);
  if (state === "mask") return drawMask(pen, size, insets.face);
  if (face === "light") return drawLight(pen, size, scale);
  if (face === "lit") return drawLit(pen, size, cut);
  if (isLit && shorter(size) > GLOW.over) drawGlow(pen, size, scale, GLOWS[state] ?? 1);
  if (state === "pressed") pen.translate(0, PRESSED_DOWN);
  drawRim(pen, size, scale, tile);
  if (face === "clear") clearInside(pen, size, insets.face);
  tilePath(pen, size, insets.face);
  const overs = [
    state === "off" && UNDER_OFF,
    !THIN.includes(face) && downward(pen, size.height, COLOURED.includes(face) ? SHEEN_ON_COLOUR : SHEEN),
    OVER[state],
  ];
  for (const fill of [groundOf(pen, { face, state }, size.height, stone), ...overs]) {
    if (!fill) continue;
    pen.fillStyle = fill;
    pen.fill();
  }
  if (isLit) footGlow(pen, size);
  if (shorter(size) > LINE.over && !THIN.includes(face)) {
    tilePath(pen, size, insets.line);
    pen.lineWidth = LINE.width;
    pen.strokeStyle = isLit ? TILE_LINES.lit : TILE_LINES.usual;
    pen.stroke();
  }
  if (crossed) drawCross(pen, size);
}
