import { describe, expect, it } from "vitest";

import { prepareProceduralUnitAssembly } from "./procedural-unit-assembly";
import {
  applyProceduralUnitConfigPatch,
  createDefaultProceduralUnitConfig,
  PROCEDURAL_UNIT_KINDS,
} from "./procedural-unit-config";

describe("procedural unit assembly", () => {
  it("keeps every procedural unit kind assemblable when switching from knight", () => {
    const knight = applyProceduralUnitConfigPatch(createDefaultProceduralUnitConfig(), { kind: "knight" });
    expect(knight.melee).toMatchObject({ weaponId: "iron-longsword", offhandId: "round-shield" });
    for (const { id } of PROCEDURAL_UNIT_KINDS) {
      const changed = applyProceduralUnitConfigPatch(knight, { kind: id });
      expect(() => prepareProceduralUnitAssembly(changed)).not.toThrow();
    }
  });

  it("keeps fanning one humanoid configuration across every kind without throwing", () => {
    let config = applyProceduralUnitConfigPatch(createDefaultProceduralUnitConfig(), { kind: "knight" });
    for (const kind of ["archer", "knight", "paladin", "crossbowman", "knight"] as const) {
      config = applyProceduralUnitConfigPatch(config, { kind });
      expect(() => prepareProceduralUnitAssembly(config)).not.toThrow();
    }
  });
});
