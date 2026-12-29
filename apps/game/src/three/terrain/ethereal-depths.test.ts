import { TileOccupier } from "@bibliothecadao/types";
import { describe, expect, it } from "vitest";
import { etherealSurfaceAt } from "./ethereal-depths";

const rules = { spacing: 100, dayUnitSeconds: 3600, startMainAt: 0, scheduledEndAt: 999999, endAt: 999999, seed: 1n };

describe("Frontier depth presentation", () => {
  it("selects the layer from contract rows across days and band boundaries", () => {
    for (const day of [0, 1, 20]) {
      const surface = day * 400;
      for (const depth of [0, 1, 2, 3])
        for (const offset of [0, 99])
          expect(
            etherealSurfaceAt(rules, { col: 50, row: surface + depth * 100 + offset, alt: false }, undefined),
          ).toBe(depth === 3 ? 3 : "dark");
      expect(etherealSurfaceAt(rules, { col: 50, row: surface + 50, alt: false }, undefined)).toBeUndefined();
      for (const depth of [1, 2, 3] as const) {
        for (const offset of [35, 65])
          expect(
            etherealSurfaceAt(rules, { col: 50, row: surface + depth * 100 + offset, alt: false }, undefined),
          ).toBe(depth);
      }
    }
  });

  it.each([0, 1, 2])("uncovers the layer for every explored tile in the Dark on layer %i", (depth) => {
    const hex = { col: 66, row: depth * 100 + 50, alt: false };
    for (const occupierType of [TileOccupier.Beasts, TileOccupier.ExplorerKnightT1, TileOccupier.None]) {
      expect(etherealSurfaceAt(rules, hex, { biome: 3, occupierType })).toBe(depth || undefined);
    }
    expect(etherealSurfaceAt(rules, hex, undefined)).toBe("dark");
  });

  it("retains Eternum's alternate material and the surface Spire transition", () => {
    for (const row of [50, 150, 250, 350]) {
      expect(etherealSurfaceAt(null, { col: 50, row, alt: true }, undefined)).toBe("ethereal");
      expect(etherealSurfaceAt(rules, { col: 50, row, alt: true }, undefined)).toBe("ethereal");
      expect(etherealSurfaceAt(null, { col: 50, row, alt: false }, undefined)).toBeUndefined();
    }
    expect(
      etherealSurfaceAt(rules, { col: 50, row: 50, alt: false }, { biome: 3, occupierType: TileOccupier.Spire }),
    ).toBe("ethereal");
    expect(
      etherealSurfaceAt(rules, { col: 50, row: 150, alt: false }, { biome: 3, occupierType: TileOccupier.Spire }),
    ).toBe(1);
  });
});
