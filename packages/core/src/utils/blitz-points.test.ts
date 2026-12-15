import { describe, expect, it } from "vitest";
import { VICTORY_POINTS_MULTIPLIER } from "@bibliothecadao/types";

import { blitzPlaces, blitzStanding, type BlitzRace } from "./blitz-points";

const points = (count: number) => BigInt(count) * BigInt(VICTORY_POINTS_MULTIPLIER);

const RACE: BlitzRace = {
  end: 2_000n,
  racers: [
    { player: 0x5n, paid: points(2_500) },
    { player: 0x6n, paid: points(4_000) },
    { player: 0x7n, paid: points(1_000) },
  ],
  hyperstructures: [
    { entity: 1n, holder: 0x5n, perSecond: points(3), until: 1_000n },
    { entity: 2n, holder: 0x7n, perSecond: points(1), until: 1_000n },
    { entity: 3n, holder: 0x6n, perSecond: points(3), until: null },
    { entity: 4n, holder: 0n, perSecond: points(1), until: 1_000n },
  ],
};

describe("blitzStanding", () => {
  it.each([
    [0x5n, 900n, 2_500, 2],
    [0x5n, 1_000n, 2_500, 2],
    [0x5n, 1_100n, 2_800, 2],
    [0x5n, 1_600n, 4_300, 1],
    [0x5n, 2_000n, 5_500, 1],
    [0x5n, 3_000n, 5_500, 1],
    [0x6n, 1_600n, 4_000, 2],
    [0x9n, 1_600n, 0, 4],
  ])("player %s at second %s has %s points in place %s", (player, now, points, place) => {
    expect(blitzStanding(RACE, player, now)).toEqual({ player, points, place });
  });
});

describe("blitzPlaces", () => {
  it.each([
    [
      1_100n,
      [
        { player: 0x6n, points: 4_000, place: 1 },
        { player: 0x5n, points: 2_800, place: 2 },
        { player: 0x7n, points: 1_100, place: 3 },
      ],
    ],
    [
      1_600n,
      [
        { player: 0x5n, points: 4_300, place: 1 },
        { player: 0x6n, points: 4_000, place: 2 },
        { player: 0x7n, points: 1_600, place: 3 },
      ],
    ],
  ])("at second %s ranks every racer", (now, places) => {
    expect(blitzPlaces(RACE, now)).toEqual(places);
  });

  it("gives players with the same points the same place", () => {
    const tied: BlitzRace = {
      end: 0n,
      racers: [
        { player: 0x2n, paid: points(10) },
        { player: 0x1n, paid: points(10) },
      ],
      hyperstructures: [],
    };
    expect(blitzPlaces(tied, 0n)).toEqual([
      { player: 0x1n, points: 10, place: 1 },
      { player: 0x2n, points: 10, place: 1 },
    ]);
  });
});
