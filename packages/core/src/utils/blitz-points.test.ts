import { describe, expect, it } from "vitest";
import { VICTORY_POINTS_MULTIPLIER } from "@bibliothecadao/types";

import { blitzPlaces, blitzStanding, type BlitzRace, blitzWinReached, readSettledBlitzRace } from "./blitz-points";

const points = (count: number) => BigInt(count) * BigInt(VICTORY_POINTS_MULTIPLIER);

const RACE: BlitzRace = {
  end: 2_000n,
  toWin: points(5_000),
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
      toWin: null,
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

describe("a settled Blitz", () => {
  const entry = (owner: string, player: string) => ({ key: owner, value: { game_id: 7, owner, player } });
  const pointsRow = (account: string, count: number) => ({
    key: account,
    value: { game_id: 7, player: account, points: String(points(count)) },
  });

  it("counts each player's points under their gameplay account and ranks them by their Realms identity", () => {
    const snapshot = {
      confirmed_block: 10,
      game_id: "7",
      models: [
        { model: "PlayerEntry", rows: [entry("0xa1", "0xb1"), entry("0xa2", "0xb2"), entry("0xa3", "0xb3")] },
        { model: "BlitzPoints", rows: [pointsRow("0xa1", 1_200), pointsRow("0xa2", 3_400)] },
      ],
    };
    expect(blitzPlaces(readSettledBlitzRace(snapshot), 0n)).toEqual([
      { player: 0xb2n, points: 3_400, place: 1 },
      { player: 0xb1n, points: 1_200, place: 2 },
      { player: 0xb3n, points: 0, place: 3 },
    ]);
  });
});

describe("blitzWinReached", () => {
  it.each([
    [1_833n, false],
    [1_834n, true],
    [2_000n, false],
  ])("at second %s a racer has reached the points to win: %s", (now, reached) => {
    expect(blitzWinReached(RACE, now)).toBe(reached);
  });

  it("never ends a race that has no points to win", () => {
    expect(blitzWinReached({ ...RACE, toWin: null }, 1_834n)).toBe(false);
  });
});
