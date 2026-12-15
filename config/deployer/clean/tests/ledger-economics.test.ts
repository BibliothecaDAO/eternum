import { describe, expect, it } from "bun:test";
import { buildMysteryChestPreset } from "../../../../contracts/l2/ledger/scripts/chest-preset.js";

describe("mystery chest economics", () => {
  it("gives cosmetics only and keeps every band's odds at 100 percent", () => {
    for (const band of buildMysteryChestPreset().bands) {
      expect([band.lords_shares, band.odds.lords, band.odds.sword, band.odds.shield]).toEqual([0, 0, 0, 0]);
      expect(Object.values(band.odds).reduce((sum, weight) => sum + weight, 0)).toBe(10000);
    }
  });
  it("keeps the rehearsal's rarity proportions to within one basis point", () => {
    const rehearsal = [
      [2000, 2000, 2000, 1500, 1000],
      [2500, 2200, 1800, 1000, 500],
      [3000, 2000, 1200, 600, 200],
      [3000, 1800, 800, 300, 100],
      [2500, 1500, 700, 200, 100],
    ];
    buildMysteryChestPreset().bands.forEach((band, index) => {
      const weights = rehearsal[index]!;
      const total = weights.reduce((sum, weight) => sum + weight, 0);
      const { common, uncommon, rare, epic, legendary } = band.odds;
      [common, uncommon, rare, epic, legendary].forEach((actual, position) =>
        expect(Math.abs(actual - (weights[position]! * 10000) / total)).toBeLessThan(1),
      );
    });
  });
});
