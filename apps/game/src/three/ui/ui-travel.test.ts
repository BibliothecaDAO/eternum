import { DataTexture, Texture } from "three";
import { expect, it } from "vitest";

import { UiTravel } from "./ui-travel";

const mistOf = (travel: UiTravel): DataTexture => {
  const pictures: DataTexture[] = [];
  travel.mist.material.colorNode!.traverse((node) => {
    const picture = (node as { value?: unknown }).value;
    if (picture instanceof DataTexture) pictures.push(picture);
  });
  return pictures[0]!;
};

it("draws a mist that joins its own far edge, so its drift shows no seam", () => {
  const { data, width, height } = mistOf(new UiTravel(new Texture())).image as {
    data: Uint8Array;
    width: number;
    height: number;
  };
  const steps = (column: number) =>
    Array.from({ length: height }, (_, line) =>
      Math.abs(data[line * width + column]! - data[line * width + ((column + 1) % width)]!),
    );
  const widest = Math.max(...Array.from({ length: width - 1 }, (_, column) => Math.max(...steps(column))));
  expect(Math.max(...steps(width - 1))).toBeLessThanOrEqual(widest);
  expect([Math.min(...data), Math.max(...data)]).toEqual([0, 255]);
});
