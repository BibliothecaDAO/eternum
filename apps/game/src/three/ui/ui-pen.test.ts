import { expect, it, vi } from "vitest";

import { image } from "./ui-node";
import { cutOf, drawPicture } from "./ui-pen";

const PICTURE = { naturalWidth: 200, naturalHeight: 100 } as HTMLImageElement;

const cornersDrawn = (cut: number | undefined) => {
  const corners: [number, number][] = [];
  const add = (x: number, y: number) => void corners.push([x, y]);
  const pen = { beginPath: vi.fn(), closePath: vi.fn(), clip: vi.fn(), drawImage: vi.fn(), moveTo: add, lineTo: add };
  const drawn = cutOf(image("/scene.webp", 100, { height: 50, cut }), 2);
  drawPicture(pen as unknown as CanvasRenderingContext2D, PICTURE, drawn);
  return { corners, clips: pen.clip.mock.calls.length };
};

it("cuts a picture's four corners by the length asked, and leaves another whole", () => {
  expect(cornersDrawn(10)).toEqual({
    corners: [
      [20, 0],
      [180, 0],
      [200, 20],
      [200, 80],
      [180, 100],
      [20, 100],
      [0, 80],
      [0, 20],
    ],
    clips: 1,
  });
  expect(cornersDrawn(undefined)).toEqual({ corners: [], clips: 0 });
});
