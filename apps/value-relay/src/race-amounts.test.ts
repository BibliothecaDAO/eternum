import { describe, expect, it } from "vitest";
import { raceFundingCents, raceRewards } from "@bibliothecadao/types";

const LORDS = 10n ** 18n;
const GLORY = 10n ** 9n;

describe("raceRewards", () => {
  it("shares the funded pool by the Glory each home still holds", () => {
    const result = raceRewards(
      [
        { home: 7n, held: 300n * GLORY },
        { home: 5n, held: 100n * GLORY },
      ],
      4_000n * LORDS,
    );
    expect(result.rewards).toEqual([
      { home: 5n, amount: 1_000n * LORDS },
      { home: 7n, amount: 3_000n * LORDS },
    ]);
    expect(result.total).toBe(4_000n * LORDS);
  });

  it("shares from 1 Glory held, gives nothing below it and counts only sharing Glory in the shares", () => {
    const result = raceRewards(
      [
        { home: 1n, held: GLORY },
        { home: 2n, held: 3n * GLORY },
        { home: 3n, held: GLORY - 1n },
        { home: 4n, held: 0n },
      ],
      400n * LORDS,
    );
    expect(result.rewards).toEqual([
      { home: 1n, amount: 100n * LORDS },
      { home: 2n, amount: 300n * LORDS },
    ]);
  });

  it("floors each share to the wei and never owes more than the pool", () => {
    const members = [1n, 2n, 3n].map((home) => ({ home, held: 100n * GLORY }));
    const result = raceRewards(members, 10n * LORDS);
    expect(result.rewards.map((reward) => reward.amount)).toEqual(Array(3).fill(3_333_333_333_333_333_333n));
    expect(result.total).toBe(10n * LORDS - 1n);
  });

  it("owes nothing when nobody holds a whole Glory or the pool is empty", () => {
    expect(raceRewards([{ home: 1n, held: GLORY - 1n }], 10n * LORDS)).toEqual({ total: 0n, rewards: [] });
    expect(raceRewards([{ home: 1n, held: GLORY }], 0n)).toEqual({ total: 0n, rewards: [] });
  });

  it.each([
    [
      "race_member_duplicated",
      [
        { home: 1n, held: 0n },
        { home: 1n, held: GLORY },
      ],
      1n,
    ],
    ["race_member_invalid", [{ home: 0n, held: GLORY }], 1n],
    ["race_member_invalid", [{ home: 1n, held: -1n }], 1n],
    ["race_pool_invalid", [{ home: 1n, held: GLORY }], -1n],
  ])("refuses holdings that cannot be a finished race: %s", (error, members, pool) => {
    expect(() => raceRewards(members, pool)).toThrow(error);
  });
});

describe("raceFundingCents", () => {
  it("funds the lower of the dollar pool and 1 cent for each whole Glory held", () => {
    const members = [
      { home: 1n, held: 300n * GLORY + 5n },
      { home: 2n, held: GLORY - 1n },
    ];
    expect(raceFundingCents(members, 1_000)).toBe(300);
    expect(raceFundingCents(members, 200)).toBe(200);
  });
});
