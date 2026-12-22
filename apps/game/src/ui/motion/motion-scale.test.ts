import { describe, expect, it } from "vitest";
import { momentSpeed } from "./motion-scale";

describe("momentSpeed", () => {
  it("halves a moment from its third play within five minutes", () => {
    const start = 1_000_000;
    expect([0, 1_000, 2_000].map((offset) => momentSpeed("chest-a", 0, start + offset))).toEqual([1, 1, 0.5]);
    expect(momentSpeed("chest-a", 0, start + 6 * 60_000)).toBe(1);
  });

  it("always plays an epic in full", () => {
    const start = 2_000_000;
    [0, 1, 2].forEach((offset) => momentSpeed("chest-b", 3, start + offset));
    expect(momentSpeed("chest-b", 3, start + 3)).toBe(1);
  });
});
