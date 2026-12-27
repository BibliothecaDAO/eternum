import type { SkinState } from "./ui-skin";
import { tileDrawnSize, tileMargin, tileSlice, type UiTile } from "./ui-tile-pen";

export interface UiRendered {
  url: string;
  tile: UiTile & { state: SkinState };
  mask: string;
}

export const tileOf = (tile: UiTile, state: SkinState): UiRendered => {
  const name = ["tile", tile.face, tile.crossed && "crossed", tile.cut].filter(Boolean).join("-");
  return { url: `${name}-${state}`, mask: `${name}-mask`, tile: { ...tile, state } };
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

const cutRuns = (at: number, length: number, side: number, first: number): Run[] => {
  const head = Math.min(first, Math.floor(length / 2));
  return [
    { at, length: head, from: 0, taken: first },
    { at: at + head, length: length - 2 * head, from: first, taken: side - 2 * first },
    { at: at + length - head, length: head, from: side - first, taken: first },
  ];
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
