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

interface ChunkOrigin {
  startRow: number;
  startCol: number;
}

export const chunkKeyOf = (startRow: number, startCol: number): `${number},${number}` => `${startRow},${startCol}`;

export function readChunkKey(chunkKey: string): ChunkOrigin | null {
  const tokens = chunkKey.split(",").map((token) => token.trim());
  if (tokens.length !== 2 || tokens.some((token) => token.length === 0)) return null;
  const [startRow, startCol] = tokens.map(Number);
  return Number.isFinite(startRow) && Number.isFinite(startCol) ? { startRow, startCol } : null;
}

export function parseChunkKey(chunkKey: string): ChunkOrigin {
  const origin = readChunkKey(chunkKey);
  if (!origin) throw new Error(`Invalid chunk key: ${chunkKey}`);
  return origin;
}

/**
 * Compute the center of a chunk given its start row/col and chunk stride.
 * Uses the same rounding strategy everywhere to keep managers in sync.
 */
export function getChunkCenter(startRow: number, startCol: number, chunkSize: number): { row: number; col: number } {
  const halfChunk = chunkSize / 2;
  return {
    row: Math.round(startRow + halfChunk),
    col: Math.round(startCol + halfChunk),
  };
}

/**
 * Compute render bounds (in hex coordinates) for a chunk.
 * This must be shared across map/army/structure managers to avoid edge mismatches.
 */
export function getRenderBounds(
  startRow: number,
  startCol: number,
  renderSize: ChunkRenderSize,
  chunkSize: number,
): ChunkBounds {
  const { row: chunkCenterRow, col: chunkCenterCol } = getChunkCenter(startRow, startCol, chunkSize);
  const width = Math.max(0, Math.floor(renderSize.width));
  const height = Math.max(0, Math.floor(renderSize.height));
  const minCol = chunkCenterCol - Math.floor(width / 2);
  const minRow = chunkCenterRow - Math.floor(height / 2);
  return {
    minCol,
    maxCol: minCol + width - 1,
    minRow,
    maxRow: minRow + height - 1,
  };
}

export function isHexWithinRenderBounds(
  col: number,
  row: number,
  startRow: number,
  startCol: number,
  renderSize: ChunkRenderSize,
  chunkSize: number,
): boolean {
  const bounds = getRenderBounds(startRow, startCol, renderSize, chunkSize);
  return col >= bounds.minCol && col <= bounds.maxCol && row >= bounds.minRow && row <= bounds.maxRow;
}

interface AnalyticalChunkKeyOverlapInput {
  col: number;
  row: number;
  renderSize: ChunkRenderSize;
  chunkSize: number;
  hasChunkKey: (chunkKey: string) => boolean;
}

export function getChunkKeysContainingHexInRenderBoundsAnalytically(input: AnalyticalChunkKeyOverlapInput): string[] {
  const referenceBounds = getRenderBounds(0, 0, input.renderSize, input.chunkSize);
  const minStartCol = input.col - referenceBounds.maxCol;
  const maxStartCol = input.col - referenceBounds.minCol;
  const minStartRow = input.row - referenceBounds.maxRow;
  const maxStartRow = input.row - referenceBounds.minRow;

  const startColMinStep = Math.ceil(minStartCol / input.chunkSize);
  const startColMaxStep = Math.floor(maxStartCol / input.chunkSize);
  const startRowMinStep = Math.ceil(minStartRow / input.chunkSize);
  const startRowMaxStep = Math.floor(maxStartRow / input.chunkSize);
  const matches: string[] = [];

  for (let rowStep = startRowMinStep; rowStep <= startRowMaxStep; rowStep++) {
    for (let colStep = startColMinStep; colStep <= startColMaxStep; colStep++) {
      const chunkKey = chunkKeyOf(rowStep * input.chunkSize, colStep * input.chunkSize);
      if (input.hasChunkKey(chunkKey)) {
        matches.push(chunkKey);
      }
    }
  }

  return matches;
}
