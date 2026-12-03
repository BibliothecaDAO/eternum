import { chunkKeyOf, getRenderBounds, parseChunkKey } from "../utils/chunk-geometry";

interface ChunkRenderSize {
  width: number;
  height: number;
}

interface ChunkBounds {
  minCol: number;
  maxCol: number;
  minRow: number;
  maxRow: number;
}

export function isHexInsideAnyBounds(col: number, row: number, bounds: readonly ChunkBounds[]): boolean {
  return bounds.some(
    (candidate) =>
      col >= candidate.minCol && col <= candidate.maxCol && row >= candidate.minRow && row <= candidate.maxRow,
  );
}

export function getRenderAreaKeyForChunk(chunkKey: string, chunkSize: number, superAreaStrides: number): string {
  const { startRow, startCol } = parseChunkKey(chunkKey);
  const chunkRowIdx = startRow / chunkSize;
  const chunkColIdx = startCol / chunkSize;
  const areaRowIdx = Math.floor(chunkRowIdx / superAreaStrides) * superAreaStrides;
  const areaColIdx = Math.floor(chunkColIdx / superAreaStrides) * superAreaStrides;

  return chunkKeyOf(areaRowIdx * chunkSize, areaColIdx * chunkSize);
}

export function getRenderFetchBoundsForChunk(
  chunkKey: string,
  renderSize: ChunkRenderSize,
  chunkSize: number,
): ChunkBounds {
  const { startRow, startCol } = parseChunkKey(chunkKey);
  return getRenderBounds(startRow, startCol, renderSize, chunkSize);
}

export function getRenderFetchBoundsForArea(
  areaKey: string,
  renderSize: ChunkRenderSize,
  chunkSize: number,
  superAreaStrides: number,
): ChunkBounds {
  const { startRow: areaStartRow, startCol: areaStartCol } = parseChunkKey(areaKey);
  const firstBounds = getRenderBounds(areaStartRow, areaStartCol, renderSize, chunkSize);
  const lastChunkStartRow = areaStartRow + (superAreaStrides - 1) * chunkSize;
  const lastChunkStartCol = areaStartCol + (superAreaStrides - 1) * chunkSize;
  const lastBounds = getRenderBounds(lastChunkStartRow, lastChunkStartCol, renderSize, chunkSize);

  return {
    minCol: firstBounds.minCol,
    maxCol: lastBounds.maxCol,
    minRow: firstBounds.minRow,
    maxRow: lastBounds.maxRow,
  };
}
