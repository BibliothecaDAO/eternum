import { describe, expect, it } from "bun:test";
import { buildMysteryChestPreset } from "../../../../contracts/l2/ledger/scripts/chest-preset.js";

describe("mystery chest economics", () => {
  it("pays no LORDS and keeps every band's odds at 100 percent", () => {
    for (const band of buildMysteryChestPreset().bands) {
      expect(band.lords_shares).toBe(0);
      expect(band.odds.lords).toBe(0);
      expect(Object.values(band.odds).reduce((sum, weight) => sum + weight, 0)).toBe(10000);
    }
  });
  it("keeps the rehearsal's proportions to within one basis point", () => {
    const rehearsal = [
      [2000, 2000, 2000, 1500, 1000, 250, 250],
      [2500, 2200, 1800, 1000, 500, 500, 500],
      [3000, 2000, 1200, 600, 200, 1250, 1250],
      [3000, 1800, 800, 300, 100, 1800, 1800],
      [2500, 1500, 700, 200, 100, 2500, 2500],
    ];
    buildMysteryChestPreset().bands.forEach((band, index) => {
      const weights = rehearsal[index]!;
      const total = weights.reduce((sum, weight) => sum + weight, 0);
      const { common, uncommon, rare, epic, legendary, sword, shield } = band.odds;
      [common, uncommon, rare, epic, legendary, sword, shield].forEach((actual, position) =>
        expect(Math.abs(actual - (weights[position]! * 10000) / total)).toBeLessThan(1),
      );
    });
  });
});
