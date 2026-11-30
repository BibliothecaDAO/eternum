import { describe, expect, it, vi } from "vitest";

import { reconcileClipTroopArmyRepresentations } from "./clip-troop-army-representation";

describe("clip-troop army representation", () => {
  it("hides the fallback model of each army whose clip troops are ready and restores it when they leave", () => {
    const activeEntityIds = new Set<number>();
    const setLegacyModelVisible = vi.fn();
    const reconcile = (readyEntityIds: ReadonlySet<number>) =>
      reconcileClipTroopArmyRepresentations({
        activeEntityIds,
        readyEntityIds,
        setLegacyModelVisible,
      });

    reconcile(new Set([11, 12]));
    expect(activeEntityIds).toEqual(new Set([11, 12]));
    expect(setLegacyModelVisible.mock.calls).toEqual([
      [11, false],
      [12, false],
    ]);

    reconcile(new Set([12, 13]));
    expect(activeEntityIds).toEqual(new Set([12, 13]));
    expect(setLegacyModelVisible.mock.calls.slice(2)).toEqual([
      [11, true],
      [13, false],
    ]);

    reconcile(new Set());
    expect(activeEntityIds).toEqual(new Set());
    expect(setLegacyModelVisible.mock.calls.slice(4)).toEqual([
      [12, true],
      [13, true],
    ]);
  });
});
