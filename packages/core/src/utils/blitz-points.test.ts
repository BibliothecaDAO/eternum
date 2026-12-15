import { describe, expect, it } from "vitest";
import { VICTORY_POINTS_MULTIPLIER } from "@bibliothecadao/types";

import { blitzPointsAt, blitzStanding, type BlitzRace } from "./blitz-points";

const points = (count: number) => BigInt(count) * BigInt(VICTORY_POINTS_MULTIPLIER);

const RACE: BlitzRace = {
  end: 2_000n,
  racers: [
    { player: 0x5n, paid: points(2_500), held: [{ until: 1_000n, perSecond: points(3) }] },
    { player: 0x6n, paid: points(4_000), held: [] },
    { player: 0x7n, paid: points(1_000), held: [{ until: 1_000n, perSecond: points(1) }] },
  ],
};

describe("a Blitz player's live points", () => {
  it.each([
    [900n, 2_500],
    [1_000n, 2_500],
    [1_100n, 2_800],
    [2_000n, 5_500],
    [3_000n, 5_500],
  ] as const)("at second %s a holder paid 2,500 and holding 3 a second since 1,000 has %s", (now, shown) => {
    expect(blitzPointsAt(RACE.racers[0]!, now, RACE.end) / points(1)).toBe(BigInt(shown));
  });

  it.each([
    [1_100n, 0x5n, { points: 2_800, place: 2 }],
    [1_600n, 0x5n, { points: 4_300, place: 1 }],
    [1_600n, 0x6n, { points: 4_000, place: 2 }],
    [1_600n, 0x9n, { points: 0, place: 4 }],
  ] as const)("at second %s the player %s stands at %o", (now, player, standing) => {
    expect(blitzStanding(RACE, player, now)).toEqual(standing);
  });
});
