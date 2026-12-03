import { chunkKeyOf, parseChunkKey } from "../utils/chunk-geometry";

export interface DirectionalPrefetchInput {
  forwardChunkKey: string;
  chunkSize: number;
  forwardDepthStrides: number;
  sideRadiusStrides: number;
  movementAxis: "x" | "z";
  movementSign: -1 | 1;
}

export function deriveDirectionalPrefetchChunkKeys(input: DirectionalPrefetchInput): string[] {
  const { startRow: forwardRow, startCol: forwardCol } = parseChunkKey(input.forwardChunkKey);
  const chunkKeys: string[] = [];

  for (let forwardStride = 0; forwardStride <= input.forwardDepthStrides; forwardStride += 1) {
    for (let sideStride = -input.sideRadiusStrides; sideStride <= input.sideRadiusStrides; sideStride += 1) {
      const row =
        input.movementAxis === "z"
          ? forwardRow + forwardStride * input.movementSign * input.chunkSize
          : forwardRow + sideStride * input.chunkSize;
      const col =
        input.movementAxis === "x"
          ? forwardCol + forwardStride * input.movementSign * input.chunkSize
          : forwardCol + sideStride * input.chunkSize;
      chunkKeys.push(chunkKeyOf(row, col));
    }
  }

  return chunkKeys;
}
