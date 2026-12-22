import { expect, it } from "vitest";
import { questWeek, type NativeFactStore } from "@bibliothecadao/eternum/game-client";
import { dailyQuests } from "@bibliothecadao/types";

import { readQuestWeek } from "./quest-week";

const store = (taken: ReadonlySet<number>) =>
  ({
    require: () => ({ seed: 42n }),
    get: (_model: string, key: { day: number }) => (taken.has(key.day) ? { claimed: true } : undefined),
  }) as unknown as NativeFactStore;

it("lists the seven days of the week today falls in, today standing as its quest does and past days claimed when their reward was taken", () => {
  const week = readQuestWeek(store(new Set([7, 8])), 1, 5n, 9, "completed");
  expect(week.map(({ day }) => day)).toEqual([8, 9, 10, 11, 12, 13, 14]);
  expect(week.map(({ when }) => when)).toEqual(["past", "past", "today", "ahead", "ahead", "ahead", "ahead"]);
  expect(week.map(({ standing }) => standing)).toEqual([
    "collected",
    "collected",
    "completed",
    "running",
    "running",
    "running",
    "running",
  ]);
});

it("shows every daily quest in a week, each day's as the game draws it", () => {
  const names = readQuestWeek(store(new Set()), 1, 5n, 0, "running").map(({ quest }) => quest.name);
  expect(names).toEqual(questWeek(42n, 0).map(({ quest }) => dailyQuests.find(({ id }) => id === quest)!.name));
  expect(new Set(names).size).toBe(dailyQuests.length);
});
