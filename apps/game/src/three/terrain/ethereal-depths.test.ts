import { describe, expect, it } from "vitest";
import { etherealSurfaceAt } from "./ethereal-depths";

const rules = { spacing: 100, dayUnitSeconds: 3600, startMainAt: 0, scheduledEndAt: 999999, endAt: 999999, seed: 1n };

describe("Frontier depth presentation", () => {
  it("selects the layer from contract rows across days and band boundaries", () => {
    for (const day of [0, 1, 20]) {
      const surface = day * 400;
      for (const depth of [0, 1, 2, 3])
        for (const offset of [0, 99])
          expect(etherealSurfaceAt(rules, { col: 50, row: surface + depth * 100 + offset, alt: false }, false)).toBe(
            depth === 3 ? 3 : "dark",
          );
      expect(etherealSurfaceAt(rules, { col: 50, row: surface + 50, alt: false }, false)).toBeUndefined();
      for (const depth of [1, 2, 3] as const) {
        for (const offset of [35, 65])
          expect(etherealSurfaceAt(rules, { col: 50, row: surface + depth * 100 + offset, alt: false }, false)).toBe(
            depth,
          );
      }
    }
  });

  it.each([0, 1, 2])("gives the Dark its own floor past layer %i", (depth) => {
    for (const spire of [true, false]) {
      expect(etherealSurfaceAt(rules, { col: 66, row: depth * 100 + 50, alt: false }, spire)).toBe("dark");
    }
  });

  it("retains Eternum's alternate material and the surface Spire transition", () => {
    for (const row of [50, 150, 250, 350]) {
      expect(etherealSurfaceAt(null, { col: 50, row, alt: true }, false)).toBe("ethereal");
      expect(etherealSurfaceAt(rules, { col: 50, row, alt: true }, false)).toBe("ethereal");
      expect(etherealSurfaceAt(null, { col: 50, row, alt: false }, false)).toBeUndefined();
    }
    expect(etherealSurfaceAt(rules, { col: 50, row: 50, alt: false }, true)).toBe("ethereal");
    expect(etherealSurfaceAt(rules, { col: 50, row: 150, alt: false }, true)).toBe(1);
  });
});
