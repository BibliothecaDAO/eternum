export interface UiDisc {
  key: string;
  out: number;
  draw(pen: CanvasRenderingContext2D, size: number): void;
}

export interface UiTile {
  key: string;
  size: number;
  cut: number;
  out: number;
  draw(pen: CanvasRenderingContext2D): void;
  small?: { under: number; tile: UiTile };
}

export interface UiRendered {
  url: string;
  face: { left: number; top: number; width: number; height: number };
  ends: readonly [left: number, right: number];
  mask?: string;
  nine?: { tops: readonly [top: number, foot: number]; pixels: number };
}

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

export const tileFor = (tile: UiTile, height: number): UiTile =>
  tile.small && height < tile.small.under ? tileFor(tile.small.tile, height) : tile;

export const tileSidePx = ({ size, out }: UiTile, ratio: number): number => Math.round((size + out * 2) * ratio);

const cutRuns = (at: number, length: number, side: number, first: number, last = first): Run[] => {
  const kept = (end: number) => Math.min(end, Math.floor((length * end) / (first + last)));
  const [head, foot] = [kept(first), kept(last)];
  return [
    { at, length: head, from: 0, taken: first },
    { at: at + head, length: length - head - foot, from: first, taken: side - first - last },
    { at: at + length - foot, length: foot, from: side - last, taken: last },
  ];
};

export const cutInNine = ({ x, y, width, height }: Box, tile: UiTile, ratio: number): TilePiece[] => {
  const side = tileSidePx(tile, ratio);
  const corner = Math.round((tile.cut + tile.out) * ratio);
  return piecesOf(cutRuns(x, width, side, corner), cutRuns(y, height, side, corner));
};

export const renderedBox = ({ x, y, width, height }: Box, { face, nine }: UiRendered, picture: Size): Box => {
  const scale = nine ? 1 / nine.pixels : height / face.height;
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
  return piecesOf(across, cutRuns(y, height, drawn.height, top, foot));
};
