export interface UiGrain {
  key: string;
  size: number;
  inset: number;
  strength: number;
  draw(pen: CanvasRenderingContext2D): void;
}

export interface UiTile {
  key: string;
  size: number;
  cut: number;
  out: number;
  draw(pen: CanvasRenderingContext2D): void;
  grain?: UiGrain;
  small?: { under: number; tile: UiTile };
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

const cutRuns = (at: number, length: number, side: number, corner: number): Run[] => {
  const kept = Math.min(corner, Math.floor(length / 2));
  return [
    { at, length: kept, from: 0, taken: corner },
    { at: at + kept, length: length - kept * 2, from: corner, taken: side - corner * 2 },
    { at: at + length - kept, length: kept, from: side - corner, taken: corner },
  ];
};

export const cutInNine = ({ x, y, width, height }: Box, tile: UiTile, ratio: number): TilePiece[] => {
  const side = tileSidePx(tile, ratio);
  const corner = Math.round((tile.cut + tile.out) * ratio);
  return piecesOf(cutRuns(x, width, side, corner), cutRuns(y, height, side, corner));
};

const repeatRuns = (at: number, length: number, side: number): Run[] =>
  Array.from({ length: Math.max(0, Math.ceil(length / side)) }, (_, index) => {
    const taken = Math.min(side, length - index * side);
    return { at: at + index * side, length: taken, from: 0, taken };
  });

export const repeated = ({ x, y, width, height }: Box, side: number): TilePiece[] =>
  piecesOf(repeatRuns(x, width, side), repeatRuns(y, height, side));
