import { expect, it } from "vitest";

import { mistNoise } from "./ui-travel";

it("draws a mist that joins its own far edge, so its drift shows no seam", () => {
  const noise = mistNoise();
  const steps = (column: number) =>
    Array.from({ length: noise.length / 128 }, (_, line) =>
      Math.abs(noise[line * 128 + column]! - noise[line * 128 + ((column + 1) % 128)]!),
    );
  const widest = Math.max(...Array.from({ length: 127 }, (_, column) => Math.max(...steps(column))));
  expect(Math.max(...steps(127))).toBeLessThanOrEqual(widest);
  expect([Math.min(...noise), Math.max(...noise)]).toEqual([0, 255]);
});
