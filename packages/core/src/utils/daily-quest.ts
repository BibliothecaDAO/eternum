import { shortString } from "starknet";
import { nativeQuestConstants as quest } from "../../../../contracts/l3/world-native/schema/balance.gen";
import { poseidonOf } from "./hashing";

/** The contract's quest bag, including its boundary swap. Day indices start at zero. */
export function dailyQuest(seed: bigint, day: number): number {
  if (!Number.isSafeInteger(day) || day < 0) throw new Error("Invalid quest day");
  const round = Math.floor(day / quest.QUEST_COUNT);
  const bag = shuffledBag(seed, round);
  const index = day % quest.QUEST_COUNT;
  if (round > 0 && index < 2 && shuffledBag(seed, round - 1).at(-1) === bag[0]) return bag[1 - index];
  return bag[index];
}

export const DAILY_QUEST_SALT = shortString.encodeShortString("daily-quest");

const bags = new Map<string, readonly number[]>();

function shuffledBag(seed: bigint, round: number): readonly number[] {
  const key = `${seed}:${round}`;
  let bag = bags.get(key);
  if (!bag) bags.set(key, (bag = shuffleBag(seed, round)));
  return bag;
}

function shuffleBag(seed: bigint, round: number): number[] {
  const bag = Array.from({ length: quest.QUEST_COUNT }, (_, index) => index);
  const root = BigInt(poseidonOf([seed, round, DAILY_QUEST_SALT]));
  const low = root & ((1n << 128n) - 1n);
  const high = root >> 128n;
  for (let remaining = quest.QUEST_COUNT; remaining > 1; remaining--) {
    const chosen = Number(BigInt(poseidonOf([low, high, remaining])) % BigInt(remaining));
    [bag[chosen], bag[remaining - 1]] = [bag[remaining - 1], bag[chosen]];
  }
  return bag;
}

const DAYS_PER_WEEK = 7;

/** The quests of the seven days a day falls in, by day index: the week the Today page shows. */
export function questWeek(seed: bigint, day: number): { day: number; quest: number }[] {
  const first = Math.floor(day / DAYS_PER_WEEK) * DAYS_PER_WEEK;
  return Array.from({ length: DAYS_PER_WEEK }, (_, index) => ({
    day: first + index,
    quest: dailyQuest(seed, first + index),
  }));
}
