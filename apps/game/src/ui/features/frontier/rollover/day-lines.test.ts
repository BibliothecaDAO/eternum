import type { ProcessedStoryEvent } from "@/hooks/store/use-story-events-store";
import { words } from "@/ui/design-system/kit/words";
import { nativeQuestConstants } from "@bibliothecadao/eternum/game-client";
import { dailyQuests, rankName, RealmLevels, RESOURCE_PRECISION_BIGINT } from "@bibliothecadao/types";
import { expect, it } from "vitest";

import type { ToldStory } from "../../event-feed/told-stories";
import { dayQuestFace } from "../day/day-quest-face";
import type { DayLine } from "./day-end-screen";
import { armiesGone, dayLinesOf, levelReached, plainStoriesOf } from "./day-lines";

const told = (id: string) => ({ story: { id }, parts: [id] }) as unknown as ToldStory;
const HUNT = nativeQuestConstants.HUNT;
const NONE = { level: null, questDone: null, gone: null };
const army = (troops: number, category = "Knight") =>
  ({ troops: { count: BigInt(troops) * RESOURCE_PRECISION_BIGINT, category, tier: "T1" } }) as never;
const saidOf = (lines: readonly DayLine[]) =>
  lines.map(({ parts }) =>
    parts.map((part) => (typeof part === "object" && "name" in part ? part.name : part)).join(""),
  );
const upgradeTo = (new_level: number) =>
  ({ story: "StructureLevelUpStory", storyPayload: { new_level } }) as unknown as ProcessedStoryEvent;

let written = 0n;
const story = (kind: string, storyPayload: Record<string, unknown> = {}, entity_id = 0) => {
  const at = written++;
  const id = `${kind}:${at}`;
  return {
    id,
    event_id: `0:${at}`,
    tx_hash: `0x${at + 1n}`,
    story: kind,
    storyPayload,
    entity_id,
  } as unknown as ProcessedStoryEvent;
};
const fight = (site: number, guard: number, left: number) =>
  story("BattleEvent", {
    attacker_id: 70,
    defender_id: site,
    attacker: { player: "0x510", before: "900000000000", after: left > 0 ? "0" : "800000000000" },
    defender: { player: "0x0", before: `${guard}000000000`, after: `${left}000000000` },
  });
const clearedBy = (won: ProcessedStoryEvent) => ({
  ...story("SitePayout", { site_id: won.storyPayload.defender_id, reward: null }),
  tx_hash: won.tx_hash,
});
const clear = (site: number, guard: number) => {
  const won = fight(site, guard, 0);
  return [clearedBy(won), won];
};
const newestFirst = (stories: ProcessedStoryEvent[]) => stories.toReversed();
const kindsOf = (stories: ProcessedStoryEvent[], found = () => false) =>
  plainStoriesOf(newestFirst(stories), found).map((day) => `${day.moment}: ${day.story.story}`);

it("puts the fight won before the Barracks and the Realm's making, whatever the hour", () => {
  const firstDay = [
    story("RealmCreatedStory"),
    story("BuildingPlacementStory", { change: "Created" }),
    story("ExplorerCreateStory"),
    fight(1, 900, 200),
    ...clear(2, 300),
  ];
  expect(kindsOf(firstDay)).toEqual([
    "fight: SitePayout",
    "building: BuildingPlacementStory",
    "realm: RealmCreatedStory",
  ]);
});

it("tells the day's largest win, and never a lost fight as one", () => {
  const [day] = plainStoriesOf(newestFirst([...clear(1, 300), ...clear(2, 900), fight(3, 4_000, 100)]), () => false);
  expect(day!.story.storyPayload.site_id).toBe(2);
  expect(kindsOf([fight(3, 4_000, 100)])).toEqual(["rest: BattleEvent"]);
});

it("tells a place found before a building, and land alone after everything", () => {
  const day = [story("ExplorationReward"), story("BuildingPlacementStory", { change: "Created" })];
  expect(kindsOf(day, () => true)).toEqual(["found: ExplorationReward", "building: BuildingPlacementStory"]);
  expect(kindsOf(day)).toEqual(["building: BuildingPlacementStory", "rest: ExplorationReward"]);
});

it("gives the first three that happened: a new rank, the fight won, the armies gone, the quest, then the rest", () => {
  const gone = armiesGone([army(343), army(2_015)]);
  const plain = [
    { moment: "fight" as const, line: told("cleared") },
    { moment: "building" as const, line: told("built") },
    { moment: "realm" as const, line: told("made") },
  ];
  const rank = `${words.you} ${words.dayDone.upgradedTo(rankName(RealmLevels.City))}`;
  const quest = `${words.you} ${words.dayDone.finishedQuest}`;
  const armies = words.dayDone.armiesGone(2, 2_358);
  expect(saidOf(dayLinesOf(plain, { level: RealmLevels.City, questDone: HUNT, gone }))).toEqual([
    rank,
    "cleared",
    armies,
  ]);
  expect(saidOf(dayLinesOf(plain, { ...NONE, questDone: HUNT, gone }))).toEqual(["cleared", armies, quest]);
  expect(saidOf(dayLinesOf(plain, { ...NONE, questDone: HUNT }))).toEqual(["cleared", quest, "built"]);
  expect(saidOf(dayLinesOf(plain, NONE))).toEqual(["cleared", "built", "made"]);
});

it("reads the highest level of the day, and pictures the largest army of those gone", () => {
  expect(levelReached([upgradeTo(RealmLevels.City), upgradeTo(RealmLevels.Kingdom)])).toBe(RealmLevels.Kingdom);
  expect(levelReached([])).toBeNull();
  expect(armiesGone([army(10), army(900, "Archer")])).toMatchObject({ armies: 2, troops: 910, category: "Archer" });
  expect(armiesGone([])).toBeNull();
});

it.each(dailyQuests)("signs $name with the picture the day's window gives it", ({ id }) => {
  expect(dayLinesOf([], { ...NONE, questDone: id })).toEqual([
    expect.objectContaining({ best: "quest", pictureUrl: dayQuestFace(id).iconUrl }),
  ]);
});
