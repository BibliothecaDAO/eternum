import { describe, expect, it } from "vitest";
import {
  prizePoolStandings,
  RACE_POOL_LORDS,
  racePoolsOf,
  raceRewards,
  raceTermsOf,
  type RaceModel,
  type RacePool,
  type RaceRows,
} from "@bibliothecadao/types";

const LORDS = 10n ** 18n;
const GLORY = 10n ** 9n;
const pool = (name: RacePool["name"], ...held: [bigint, bigint][]): RacePool => ({
  name,
  holdings: held.map(([home, amount]) => ({ home, held: amount })),
});

describe("raceRewards", () => {
  it("holds the three pools the rules name", () => {
    expect(RACE_POOL_LORDS).toEqual({
      glory: 100_000n * LORDS,
      progress: 100_000n * LORDS,
      winnersBonus: 50_000n * LORDS,
    });
  });

  it("shares a funded pool by what each home holds, in home order", () => {
    expect(raceRewards([pool("funded", [7n, 300n], [5n, 100n])], 4_000n * LORDS)).toEqual({
      total: 4_000n * LORDS,
      rewards: [
        { home: 5n, amount: 1_000n * LORDS },
        { home: 7n, amount: 3_000n * LORDS },
      ],
    });
  });

  it("adds the shares of a home that is in several pools", () => {
    expect(raceRewards([pool("glory", [1n, 1n], [2n, 3n]), pool("winnersBonus", [2n, 9n])], 0n)).toEqual({
      total: 150_000n * LORDS,
      rewards: [
        { home: 1n, amount: 25_000n * LORDS },
        { home: 2n, amount: 125_000n * LORDS },
      ],
    });
  });

  it("floors each share of each pool to the wei and never owes more than the pools", () => {
    const thirds: [bigint, bigint][] = [
      [1n, 100n],
      [2n, 100n],
      [3n, 100n],
    ];
    const result = raceRewards([pool("glory", ...thirds), pool("progress", ...thirds)], 0n);
    expect(result.rewards.map((reward) => reward.amount)).toEqual(Array(3).fill(66_666_666_666_666_666_666_666n));
    expect(result.total).toBe(200_000n * LORDS - 2n);
  });

  it("pays nobody from an empty pool and adds nothing to the other pools", () => {
    expect(raceRewards([pool("glory"), pool("progress", [1n, 1n])], 0n)).toEqual({
      total: 100_000n * LORDS,
      rewards: [{ home: 1n, amount: 100_000n * LORDS }],
    });
    expect(raceRewards([pool("funded", [1n, 1n])], 0n)).toEqual({ total: 0n, rewards: [] });
  });

  it("refuses a negative funding", () => {
    expect(() => raceRewards([pool("funded", [1n, 1n])], -1n)).toThrow("race_pool_invalid");
  });
});

type Rows = Partial<Record<RaceModel, Record<string, unknown>[]>>;
const rowsOf = (rows: Rows): RaceRows => ({
  of: (model) => rows[model] ?? [],
  uint: (value) => BigInt(String(value)),
});
const threePoolRace = { sharesThreePools: true, winner: 2n };
const fundedRace = { sharesThreePools: false, winner: 2n };
const realm = (aspect: number, glory: bigint, progress: bigint, bosses: number, spent = 0n) =>
  rowsOf({
    HomeAspect: [{ home: 5, aspect }],
    RaceMember: [{ entity_id: 5, glory, contribution: progress }],
    GlorySpent: [{ entity_id: 5, spent }],
    Achievement: [{ entity_id: 5, achievement: 11, count: bosses }],
  });

describe("racePoolsOf", () => {
  it.each([
    [2n, 150_000n],
    [1n, 100_000n],
    [null, 100_000n],
  ] as const)("pays an Altar-only Realm for half a minute's share with winner %s", (winner, amount) => {
    const pools = racePoolsOf({ ...threePoolRace, winner }, realm(2, 0n, GLORY / 10n, 0));
    expect(raceRewards(pools, 0n)).toEqual({
      total: amount * LORDS,
      rewards: [{ home: 5n, amount: amount * LORDS }],
    });
  });

  it("refuses rows that cannot be a race", () => {
    const [home] = realm(1, 1n, 1n, 1).of("HomeAspect");
    expect(() => racePoolsOf(threePoolRace, rowsOf({ HomeAspect: [home!, home!] }))).toThrow("race_member_duplicated");
    expect(() => racePoolsOf(threePoolRace, rowsOf({ HomeAspect: [{ home: 0, aspect: 1 }] }))).toThrow(
      "race_member_invalid",
    );
    expect(() => racePoolsOf(fundedRace, realm(1, GLORY, 0n, 0, 2n * GLORY))).toThrow("race_member_invalid");
  });
});

describe("prizePoolStandings", () => {
  const rivals = rowsOf({
    HomeAspect: [
      { home: 5, aspect: 1 },
      { home: 6, aspect: 2 },
    ],
    RaceMember: [
      { entity_id: 5, glory: 300n, contribution: 0n },
      { entity_id: 6, glory: 100n, contribution: 7n },
    ],
    Achievement: [5, 6].map((entity_id) => ({ entity_id, achievement: 11, count: 1 })),
  });

  it("gives a Realm its share of each pool so far, and none where it does not qualify", () => {
    expect(prizePoolStandings(5n, 1n, rivals)).toEqual([
      { name: "glory", lords: 100_000n * LORDS, share: 75_000n * LORDS },
      { name: "progress", lords: 100_000n * LORDS, share: null },
      { name: "winnersBonus", lords: 50_000n * LORDS, share: null },
    ]);
  });

  it("counts the winners' bonus for a Realm of the Aspect given as the winner alone", () => {
    const bonus = (winner: bigint | null) => prizePoolStandings(6n, winner, rivals)[2]!.share;
    expect([bonus(2n), bonus(1n), bonus(null)]).toEqual([50_000n * LORDS, null, null]);
  });
});

describe("the prize a player reads", () => {
  const share = (rows: RaceRows, winner: bigint | null = 2n) =>
    prizePoolStandings(5n, winner, rows).flatMap((pool) => (pool.share === null ? [] : [pool.name]));

  it.each([
    ["Glory and no Veil boss", realm(1, 500n * GLORY, 0n, 0), []],
    ["Glory and a Veil boss", realm(1, 500n * GLORY, 0n, 1), ["glory"]],
    ["Progress only", realm(1, 0n, 1n, 0), ["progress"]],
    ["Progress only, in the winning Aspect", realm(2, 0n, 1n, 0), ["progress", "winnersBonus"]],
    ["a Veil boss and Progress, in the winning Aspect", realm(2, 1n, 1n, 1), ["glory", "progress", "winnersBonus"]],
    ["neither, in the winning Aspect", realm(2, 0n, 0n, 0), []],
  ])("names the pools of a Realm with %s", (_, rows, shared) => {
    expect(share(rows)).toEqual(shared);
  });

  it("names no winners' bonus when the Mist wins", () => {
    expect(share(realm(2, 1n, 1n, 1), null)).toEqual(["glory", "progress"]);
  });

  it("is what the relay pays, to the last unit", () => {
    const thirds = rowsOf({
      HomeAspect: [5, 6, 7].map((home) => ({ home, aspect: 2 })),
      RaceMember: [5, 6, 7].map((entity_id) => ({ entity_id, glory: 1n, contribution: 1n })),
      Achievement: [5, 6].map((entity_id) => ({ entity_id, achievement: 11, count: 1 })),
    });
    const { rewards } = raceRewards(racePoolsOf(threePoolRace, thirds), 0n);
    const read = [5n, 6n, 7n].map((home) => ({
      home,
      amount: prizePoolStandings(home, 2n, thirds).reduce((sum, pool) => sum + (pool.share ?? 0n), 0n),
    }));
    expect(read).toEqual(rewards);
  });
});

describe("raceTermsOf", () => {
  const terms = (created_release_id: number, RaceResult: Record<string, unknown>[]) =>
    raceTermsOf(rowsOf({ GameRelease: [{ release_id: 52, created_release_id }], RaceResult }));

  it("tells the seasons apart by the release a game was created on, whatever release it runs now", () => {
    expect(terms(51, [{ winner: 2 }])).toEqual({ sharesThreePools: false, winner: 2n });
    expect(terms(52, [{ winner: null }])).toEqual({ sharesThreePools: true, winner: null });
    expect(terms(52, [])).toEqual({ sharesThreePools: true, winner: null });
    expect(() => raceTermsOf(rowsOf({}))).toThrow("race_release_missing");
  });
});
