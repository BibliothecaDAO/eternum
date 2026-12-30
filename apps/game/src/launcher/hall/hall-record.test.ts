import { type AchievementName, achievementTargets } from "@bibliothecadao/eternum/game-client";
import { achievementLine } from "@realms-world/identity";
import { expect, it } from "vitest";

import type { SeasonRecord } from "@/shell/season-tab/season-records";

import { freshLines, hallRecordOf } from "./hall-record";

const steps = (name: AchievementName, done: number): [AchievementName, bigint] => [
  name,
  BigInt(done === 0 ? 0 : achievementTargets(name)[done - 1]!),
];
const seasonOf = (season: number, over: Partial<SeasonRecord> = {}): SeasonRecord => ({
  season,
  counts: new Map(),
  glory: 0,
  rank: null,
  ...over,
});
const counted = (...reached: [AchievementName, bigint][]) => new Map(reached);
const every = (...names: AchievementName[]) =>
  counted(...names.map((name) => steps(name, achievementTargets(name).length)));

it("casts a trophy in stone at nothing, bronze under half its steps, silver from half and gold at all of them", () => {
  const metalOfVeil = (counts: SeasonRecord["counts"]) =>
    hallRecordOf([seasonOf(2, { counts })], [], null).trophies.find(({ place }) => place === "veil")!.metal;
  const [slayer, conqueror] = [achievementTargets("SLAYER").length, achievementTargets("CONQUEROR").length];
  const half = Math.ceil((slayer + conqueror) / 2);
  expect(metalOfVeil(counted())).toBe("stone");
  expect(metalOfVeil(counted(steps("SLAYER", 1)))).toBe("bronze");
  expect(
    metalOfVeil(counted(steps("SLAYER", Math.min(slayer, half)), steps("CONQUEROR", half - Math.min(slayer, half)))),
  ).toBe("silver");
  expect(metalOfVeil(every("SLAYER", "CONQUEROR"))).toBe("gold");
});

it("marks new only the steps the account has not seen, and none while what it saw is unread", () => {
  const record = [seasonOf(2, { counts: counted(steps("SLAYER", 2), steps("FIGHTER", 1)) })];
  const freshIn = (seen: ReadonlySet<string> | null) =>
    hallRecordOf(record, [], seen).trophies.flatMap((trophy) => freshLines(trophy));
  expect(freshIn(new Set([achievementLine("SLAYER", 1)]))).toEqual([
    achievementLine("FIGHTER", 1),
    achievementLine("SLAYER", 2),
  ]);
  expect(freshIn(new Set([achievementLine("SLAYER", 2), achievementLine("FIGHTER", 1)]))).toEqual([]);
  expect(freshIn(null)).toEqual([]);
});

it("keeps the highest rank and the most Glory with their seasons, and adds Season 1's Glory to the sum", () => {
  const archived = [seasonOf(0, { rank: 12 }), seasonOf(1, { rank: 4, glory: 5_228 })];
  const played = [seasonOf(2, { rank: 4, glory: 2_000 }), seasonOf(3, { glory: 7_000 })];
  const { seasons } = hallRecordOf(played, archived, null);
  expect(seasons).toEqual({
    played: [0, 1],
    rank: { best: 4, season: 1 },
    glory: { most: 7_000, season: 3, allTime: 14_228 },
  });
});

it("gives a player who never played no shield, no rank and no Glory", () => {
  expect(hallRecordOf([], [], null).seasons).toEqual({
    played: [],
    rank: null,
    glory: null,
  });
});
