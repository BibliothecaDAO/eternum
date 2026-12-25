import type { ProcessedStoryEvent } from "@/hooks/store/use-story-events-store";
import { words } from "@/ui/design-system/kit/words";
import { nativeQuestConstants } from "@bibliothecadao/eternum/game-client";
import { dailyQuests, rankName, RealmLevels, RESOURCE_PRECISION_BIGINT } from "@bibliothecadao/types";
import { expect, it } from "vitest";

import type { ToldStory } from "../../event-feed/told-stories";
import { dayQuestFace } from "../day/day-quest-face";
import type { DayLine } from "./day-end-screen";
import { armiesGone, dayLinesOf, levelReached } from "./day-lines";

const told = (id: string) => ({ story: { id }, parts: [id] }) as unknown as ToldStory;
const HUNT = nativeQuestConstants.HUNT;
const PLAIN = [told("built"), told("raised"), told("explored")];
const NONE = { level: null, questDone: null, gone: null };
const army = (troops: number, category = "Knight") =>
  ({ troops: { count: BigInt(troops) * RESOURCE_PRECISION_BIGINT, category, tier: "T1" } }) as never;
const saidOf = (lines: readonly DayLine[]) =>
  lines.map(({ parts }) =>
    parts.map((part) => (typeof part === "object" && "name" in part ? part.name : part)).join(""),
  );
const upgradeTo = (new_level: number) =>
  ({ story: "StructureLevelUpStory", storyPayload: { new_level } }) as unknown as ProcessedStoryEvent;

it("tells the castle, the quest and the armies gone on a day with all three", () => {
  const gone = armiesGone([army(343), army(2_015)]);
  expect(saidOf(dayLinesOf(PLAIN, { level: RealmLevels.City, questDone: HUNT, gone }))).toEqual([
    `${words.you} ${words.dayDone.upgradedTo(rankName(RealmLevels.City))}`,
    `${words.you} ${words.dayDone.finishedQuest}`,
    words.dayDone.armiesGone(2, 2_358),
  ]);
});

it("keeps the day's plain lines where a best is missing, never more than three", () => {
  expect(saidOf(dayLinesOf(PLAIN, NONE))).toEqual(["built", "raised", "explored"]);
  expect(saidOf(dayLinesOf(PLAIN, { ...NONE, questDone: HUNT }))).toEqual([
    "built",
    `${words.you} ${words.dayDone.finishedQuest}`,
    "raised",
  ]);
  expect(saidOf(dayLinesOf([], { ...NONE, gone: armiesGone([army(1_704)]) }))).toEqual([
    words.dayDone.armiesGone(1, 1_704),
  ]);
});

it("reads the highest level of the day, and pictures the largest army of those gone", () => {
  expect(levelReached([upgradeTo(RealmLevels.City), upgradeTo(RealmLevels.Kingdom)])).toBe(RealmLevels.Kingdom);
  expect(levelReached([])).toBeNull();
  expect(armiesGone([army(10), army(900, "Archer")])).toMatchObject({ armies: 2, troops: 910, category: "Archer" });
  expect(armiesGone([])).toBeNull();
});

it.each(dailyQuests)("signs $name with the picture the day's window gives it", ({ id }) => {
  expect(dayLinesOf([], { ...NONE, questDone: id })).toEqual([
    expect.objectContaining({ best: "quest", icon: dayQuestFace(id).icon }),
  ]);
});
