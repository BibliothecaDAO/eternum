import { describe, expect, it, vi } from "vitest";

vi.mock("../utils/combat-directions", () => ({
  getBattleTimerLeft: (battleCooldownEnd?: number) =>
    battleCooldownEnd !== undefined && battleCooldownEnd > 100 ? battleCooldownEnd - 100 : undefined,
}));

import { filterPendingIncomingTroopArrivals, resolveTimedStructureLabelState } from "./structure-label-state";

describe("structure label state", () => {
  it("filters incoming troop arrivals to only future entries", () => {
    const result = filterPendingIncomingTroopArrivals(
      [
        { resourceId: 1, troopTier: 1, count: 10, arrivesAt: 90 },
        { resourceId: 1, troopTier: 2, count: 20, arrivesAt: 130 },
      ] as any,
      100,
    );

    expect(result).toEqual([{ resourceId: 1, troopTier: 2, count: 20, arrivesAt: 130 }]);
  });

  it("recomputes timed label state and drops expired arrivals", () => {
    const result = resolveTimedStructureLabelState({
      battleCooldownEnd: 90,
      incomingTroopArrivals: [
        { resourceId: 1, troopTier: 1, count: 10, arrivesAt: 80 },
        { resourceId: 1, troopTier: 2, count: 20, arrivesAt: 140 },
      ] as any,
      nowSeconds: 100,
    });

    expect(result).toEqual({
      battleTimerLeft: undefined,
      incomingTroopArrivals: [{ resourceId: 1, troopTier: 2, count: 20, arrivesAt: 140 }],
      isActive: true,
    });
  });
});
