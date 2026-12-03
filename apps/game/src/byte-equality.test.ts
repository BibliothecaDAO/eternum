import { expect, it } from "vitest";

it("compares bytes by their content, at memory speed", () => {
  const model = Buffer.alloc(4_000_000, 7);
  const copy = Buffer.from(model);
  const started = performance.now();
  expect(copy).toEqual(model);
  expect(performance.now() - started).toBeLessThan(100);
  copy[copy.length - 1] = 8;
  expect(copy).not.toEqual(model);
  expect(new Uint8Array([1, 2])).not.toEqual(new Uint8Array([1, 2, 3]));
});
