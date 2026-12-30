import { RealmLevels, StructureType } from "@bibliothecadao/types";
import { describe, expect, it, vi } from "vitest";

import { resolvePlaceableTerrainSettlementInfluence } from "./terrain-settlements";

describe("terrain settlement influence", () => {
  it("leaves out a settlement it cannot place, reporting it once, instead of failing the page", () => {
    const report = vi.spyOn(console, "error").mockImplementation(() => {});
    const unknownCategory = anchor(99 as StructureType, RealmLevels.Settlement);

    expect(resolvePlaceableTerrainSettlementInfluence(unknownCategory)).toBeNull();
    expect(resolvePlaceableTerrainSettlementInfluence(unknownCategory)).toBeNull();
    expect(report).toHaveBeenCalledOnce();
    expect(resolvePlaceableTerrainSettlementInfluence(anchor(StructureType.Realm, RealmLevels.City))).not.toBeNull();
    report.mockRestore();
  });
});

function anchor(structureType: StructureType, level: number) {
  return { col: 0, level, row: 0, structureId: "fixture", structureType };
}
