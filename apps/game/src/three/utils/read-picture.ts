import type { RenderTarget } from "three";

export interface PictureReader {
  backend?: { isWebGPUBackend?: boolean };
  readRenderTargetPixelsAsync(
    target: RenderTarget,
    x: number,
    y: number,
    width: number,
    height: number,
  ): Promise<ArrayLike<number>>;
}

const BYTES_PER_PIXEL = 4;

export const readPicture = async (
  renderer: PictureReader,
  target: RenderTarget,
): Promise<Uint8ClampedArray<ArrayBuffer>> => {
  const { width, height } = target;
  const read = await renderer.readRenderTargetPixelsAsync(target, 0, 0, width, height);
  return rowsFromTheTop(read, width, height, renderer.backend?.isWebGPUBackend === true);
};

const rowsFromTheTop = (
  read: ArrayLike<number>,
  width: number,
  height: number,
  startsAtTheTop: boolean,
): Uint8ClampedArray<ArrayBuffer> => {
  const rowBytes = width * BYTES_PER_PIXEL;
  const stride = height > 1 ? (read.length - rowBytes) / (height - 1) : rowBytes;
  const pixels = new Uint8ClampedArray(rowBytes * height);
  for (let row = 0; row < height; row += 1) {
    const source = (startsAtTheTop ? row : height - 1 - row) * stride;
    for (let byte = 0; byte < rowBytes; byte += 1) pixels[row * rowBytes + byte] = read[source + byte]!;
  }
  return pixels;
};
