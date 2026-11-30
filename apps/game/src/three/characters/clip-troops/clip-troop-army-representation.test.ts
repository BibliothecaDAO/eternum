import { describe, expect, it, vi } from "vitest";

import { reconcileClipTroopArmyRepresentations } from "./clip-troop-army-representation";

describe("clip-troop army representation", () => {
  it("switches model and prop slots atomically and restores removed fallbacks", () => {
    const activeEntityIds = new Set<number>();
    const setLegacyModelVisible = vi.fn();
    const setLegacyAttachmentsVisible = vi.fn();
    const reconcile = (readyEntityIds: ReadonlySet<number>) =>
      reconcileClipTroopArmyRepresentations({
        activeEntityIds,
        readyEntityIds,
        setLegacyAttachmentsVisible,
        setLegacyModelVisible,
      });

    reconcile(new Set([11, 12]));
    expect(activeEntityIds).toEqual(new Set([11, 12]));
    expect(setLegacyModelVisible.mock.calls).toEqual([
      [11, false],
      [12, false],
    ]);
    expect(setLegacyAttachmentsVisible.mock.calls).toEqual([
      [11, false],
      [12, false],
    ]);

    reconcile(new Set([12, 13]));
    expect(activeEntityIds).toEqual(new Set([12, 13]));
    expect(setLegacyModelVisible.mock.calls.slice(2)).toEqual([
      [11, true],
      [13, false],
    ]);
    expect(setLegacyAttachmentsVisible.mock.calls.slice(2)).toEqual([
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
