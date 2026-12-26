import type { SkinState } from "./ui-skin";
import { tileDrawnSize, tileMargin, tileSlice, type UiTile } from "./ui-tile-pen";

export interface UiRendered {
  url: string;
  tile?: UiTile & { state: SkinState };
  face: { left: number; top: number; width: number; height: number };
  ends: readonly [left: number, right: number];
  tips?: readonly [left: number, right: number];
  mask?: string;
  nine?: { tops: readonly [top: number, foot: number]; pixels: number; rim: number; corner?: number };
  tall?: { over: number; as: UiRendered };
  small?: { under: number; as: UiRendered };
  narrow?: UiRendered;
}

const NO_FACE = { left: 0, top: 0, width: 1, height: 1 } as const;
const NO_ENDS = [0, 0] as const;

export const tileOf = (tile: UiTile, state: SkinState): UiRendered => {
  const name = ["tile", tile.face, tile.crossed && "crossed", tile.cut].filter(Boolean).join("-");
  return { url: `${name}-${state}`, mask: `${name}-mask`, tile: { ...tile, state }, face: NO_FACE, ends: NO_ENDS };
};

const atHeight = (picture: UiRendered, height: number): UiRendered => {
  const { tall, small } = picture;
  if (tall && height > tall.over) return tall.as;
  if (small && height < small.under) return small.as;
  return picture;
};

const isShorterThanItsEnds = ({ face, ends }: UiRendered, width: number, height: number): boolean =>
  width < ((ends[0] + ends[1]) * height) / face.height;

export const renderedAt = (picture: UiRendered, width: number, height: number): UiRendered => {
  const fitting = atHeight(picture, height);
  return fitting.narrow && isShorterThanItsEnds(fitting, width, height) ? fitting.narrow : fitting;
};

export interface TilePiece {
  x: number;
  y: number;
  width: number;
  height: number;
  source: { left: number; top: number; width: number; height: number };
}

interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

type Size = Pick<Box, "width" | "height">;

interface Run {
  at: number;
  length: number;
  from: number;
  taken: number;
}

const HEXAGON_TIP = 1 / (2 * Math.sqrt(3));

export const tipsOf = (
  { face, nine, tips, tile }: UiRendered,
  { width, height }: Size,
): [left: number, right: number] => {
  if (nine || tile) return [0, 0];
  const [left, right] = tips ? tips.map((tip) => tip / face.height) : [HEXAGON_TIP, HEXAGON_TIP];
  const within = (tip: number) => Math.max(-width / 2, Math.min(width / 2, tip * height));
  return [within(left!), within(right!)];
};

const isDrawn = ({ length }: Run): boolean => length > 0;

const piecesOf = (across: readonly Run[], down: readonly Run[]): TilePiece[] =>
  down.filter(isDrawn).flatMap((row) =>
    across.filter(isDrawn).map((column) => ({
      x: column.at,
      y: row.at,
      width: column.length,
      height: row.length,
      source: { left: column.from, top: row.from, width: column.taken, height: row.taken },
    })),
  );

const cutRuns = (at: number, length: number, side: number, first: number, last = first): Run[] => {
  const kept = (end: number) => Math.min(end, Math.floor((length * end) / (first + last)));
  const [head, foot] = [kept(first), kept(last)];
  return [
    { at, length: head, from: 0, taken: first },
    { at: at + head, length: length - head - foot, from: first, taken: side - first - last },
    { at: at + length - foot, length: foot, from: side - last, taken: last },
  ];
};

export const shownScale = ({ width, height }: Size, { face, ends, nine }: UiRendered): number => {
  if (!nine) return height / face.height;
  const shortest = nine.corner === undefined ? nine.tops[0] + nine.tops[1] : 2 * nine.corner;
  return Math.min(1 / nine.pixels, width / (ends[0] + ends[1]), height / shortest);
};

const shortenedTo = (height: number, top: number, foot: number): readonly [top: number, foot: number] => {
  if (top + foot <= height) return [top, foot];
  const kept = Math.floor((height * top) / (top + foot));
  return [kept, height - kept];
};

export const renderedBox = ({ x, y, width, height }: Box, plate: UiRendered, picture: Size): Box => {
  const { face } = plate;
  const scale = shownScale({ width, height }, plate);
  return {
    x: x - face.left * scale,
    y: y - face.top * scale,
    width: width + (picture.width - face.width) * scale,
    height: height + (picture.height - face.height) * scale,
  };
};

export const cutRendered = (
  { x, y, width, height }: Box,
  { face, ends, nine }: UiRendered,
  picture: Size,
  drawn: Size,
) => {
  const scale = drawn.height / picture.height;
  const left = Math.round((face.left + ends[0]) * scale);
  const right = Math.round((picture.width - face.left - face.width + ends[1]) * scale);
  const across = cutRuns(x, width, drawn.width, left, right);
  if (!nine) return piecesOf(across, [{ at: y, length: height, from: 0, taken: drawn.height }]);
  const top = Math.round((face.top + nine.tops[0]) * scale);
  const foot = Math.round((picture.height - face.top - face.height + nine.tops[1]) * scale);
  return piecesOf(across, cutRuns(y, height, drawn.height, ...shortenedTo(height, top, foot)));
};

export const tileBox = ({ x, y, width, height }: Box, tile: UiTile): Box => {
  const margin = tileMargin(tile);
  return { x: x - margin, y: y - margin, width: width + margin * 2, height: height + margin * 2 };
};

export const cutTile = (placed: Box, tile: UiTile, size: Size, drawn: Size, scale: number): TilePiece[] => {
  const kept = tileDrawnSize(tile, size);
  const runs = (at: number, length: number, side: number, whole: number, shown: number): Run[] => {
    if (shown === whole) return [{ at, length, from: 0, taken: side }];
    return cutRuns(at, length, side, Math.round(tileSlice(tile, whole) * scale));
  };
  return piecesOf(
    runs(placed.x, placed.width, drawn.width, size.width, kept.width),
    runs(placed.y, placed.height, drawn.height, size.height, kept.height),
  );
};
