import { describe, expect, it } from "vitest";
import { RACE_POOL_LORDS, raceRewards } from "@bibliothecadao/types";

const LORDS = 10n ** 18n;

describe("raceRewards", () => {
  it("holds the three pools the rules name", () => {
    expect(RACE_POOL_LORDS).toEqual({
      glory: 100_000n * LORDS,
      progress: 100_000n * LORDS,
      winnersBonus: 50_000n * LORDS,
    });
  });

  it("shares a pool by what each home holds, in home order", () => {
    const holdings = [
      { home: 7n, held: 300n },
      { home: 5n, held: 100n },
      { home: 6n, held: 0n },
    ];
    expect(raceRewards([{ lords: 4_000n * LORDS, holdings }])).toEqual({
      total: 4_000n * LORDS,
      rewards: [
        { home: 5n, amount: 1_000n * LORDS },
        { home: 7n, amount: 3_000n * LORDS },
      ],
    });
  });

  it("adds the shares of a home that is in several pools", () => {
    const first = [
      { home: 1n, held: 1n },
      { home: 2n, held: 3n },
    ];
    const pools = [
      { lords: 400n, holdings: first },
      { lords: 50n, holdings: [{ home: 2n, held: 9n }] },
    ];
    expect(raceRewards(pools)).toEqual({
      total: 450n,
      rewards: [
        { home: 1n, amount: 100n },
        { home: 2n, amount: 350n },
      ],
    });
  });

  it("floors each share of each pool to the wei and never owes more than the pools", () => {
    const holdings = [1n, 2n, 3n].map((home) => ({ home, held: 100n }));
    const pools = [
      { lords: 10n * LORDS, holdings },
      { lords: 10n * LORDS, holdings },
    ];
    const result = raceRewards(pools);
    expect(result.rewards.map((reward) => reward.amount)).toEqual(Array(3).fill(6_666_666_666_666_666_666n));
    expect(result.total).toBe(20n * LORDS - 2n);
  });

  it("pays nobody from an empty pool and adds nothing to the other pools", () => {
    const shared = { lords: 100n, holdings: [{ home: 1n, held: 1n }] };
    const paid = { total: 100n, rewards: [{ home: 1n, amount: 100n }] };
    expect(raceRewards([{ lords: 900n, holdings: [] }, shared])).toEqual(paid);
    expect(raceRewards([{ lords: 900n, holdings: [{ home: 2n, held: 0n }] }, shared])).toEqual(paid);
    expect(raceRewards([{ ...shared, lords: 0n }])).toEqual({ total: 0n, rewards: [] });
  });

  it.each([
    [
      "race_member_duplicated",
      [
        { home: 1n, held: 0n },
        { home: 1n, held: 1n },
      ],
      1n,
    ],
    ["race_member_invalid", [{ home: 0n, held: 1n }], 1n],
    ["race_member_invalid", [{ home: 1n, held: -1n }], 1n],
    ["race_pool_invalid", [{ home: 1n, held: 1n }], -1n],
  ])("refuses holdings that cannot be a finished race: %s", (error, holdings, lords) => {
    expect(() => raceRewards([{ lords, holdings }])).toThrow(error);
  });
});
