import { RenderTarget } from "three";
import { expect, it } from "vitest";

import { readPicture } from "./read-picture";

const TOP = [1, 2, 3, 4];
const FOOT = [5, 6, 7, 8];
const readingBack = (bytes: number[], isWebGPUBackend: boolean) => ({
  backend: { isWebGPUBackend },
  readRenderTargetPixelsAsync: async () => Uint8Array.from(bytes),
});

it("gives a picture's rows from the top, whichever end the graphics card starts at and however it pads a row", async () => {
  const target = new RenderTarget(1, 2);
  const padding = Array<number>(252).fill(0);
  expect([...(await readPicture(readingBack([...TOP, ...padding, ...FOOT], true), target))]).toEqual([...TOP, ...FOOT]);
  expect([...(await readPicture(readingBack([...FOOT, ...TOP], false), target))]).toEqual([...TOP, ...FOOT]);
});
