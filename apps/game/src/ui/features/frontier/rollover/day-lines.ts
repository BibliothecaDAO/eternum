import { courtIcon } from "@/ui/features/frontier/frame/court-icons";
import type { ProcessedStoryEvent, ReadableStory } from "@/hooks/store/use-story-events-store";
import { realmMeaning, troopTypeMeaning } from "@/ui/design-system/domain-icon-meaning";
import { words } from "@/ui/design-system/kit/words";
import type { NativeRows } from "@bibliothecadao/eternum/game-client";
import { fightVerdict, type QuestId, rankName, scaledToUnits } from "@bibliothecadao/types";

import { oneStoryPerAction } from "../../event-feed/event-stories";
import type { ToldPart } from "../../event-feed/told-stories";
import { dayQuestFace } from "../day/day-quest-face";
import { battleRecordOf } from "../sites/fight-record";
import type { DayBestLine, DayLine } from "./day-end-screen";
import { guardBeatenAt } from "./day-share";

const DAY_LINES = 3;
const UPGRADE = "StructureLevelUpStory";

const DAY_ORDER = ["rank", "fight", "armies", "quest", "found", "building", "realm", "rest"] as const;

type DayMoment = (typeof DAY_ORDER)[number];

const MOMENTS: Record<ReadableStory, DayMoment> = {
  StructureLevelUpStory: "rank",
  SitePayout: "fight",
  StructureCapturedStory: "fight",
  BattleEvent: "fight",
  SpireDiscovered: "found",
  PetFreed: "found",
  ExplorationReward: "found",
  BuildingPaymentStory: "building",
  BuildingPlacementStory: "building",
  RealmCreatedStory: "realm",
  BlitzFinalized: "rest",
  ResourceReceiveArrivalStory: "rest",
  ResourceTransferStory: "rest",
  RelicCollected: "rest",
  ProductionStory: "rest",
  ResourceBurnStory: "rest",
  ExplorerCreateStory: "rest",
  ExplorerAddStory: "rest",
  ExplorerDeleteStory: "rest",
  GuardAddStory: "rest",
  GuardDeleteStory: "rest",
  TroopsTransferred: "rest",
  LordsWithdrawn: "rest",
  SiteUsed: "rest",
  GiftSealBought: "rest",
};

interface ArmiesGone {
  armies: number;
  troops: number;
  category: NativeRows["ExplorerTroops"]["troops"]["category"];
}

export const armiesGone = (ended: readonly Pick<NativeRows["ExplorerTroops"], "troops">[]): ArmiesGone | null => {
  const [largest] = ended.toSorted((a, b) => Number(b.troops.count - a.troops.count));
  if (!largest) return null;
  const { category } = largest.troops;
  return {
    armies: ended.length,
    troops: ended.reduce((total, { troops }) => total + Math.floor(scaledToUnits(troops.count)), 0),
    category,
  };
};

interface DayStory {
  moment: DayMoment;
  story: ProcessedStoryEvent;
}

type FoundSite = (story: ProcessedStoryEvent) => boolean;

export const plainStoriesOf = (stories: readonly ProcessedStoryEvent[], foundSite: FoundSite): DayStory[] => {
  const told = oneStoryPerAction(stories)
    .toReversed()
    .map((story) => ({ story, moment: momentOf(story, foundSite) }))
    .filter(({ moment }) => moment !== "rank");
  const fights = told
    .filter(({ moment }) => moment === "fight")
    .toSorted((a, b) => foeBeaten(b.story, stories) - foeBeaten(a.story, stories));
  return inDayOrder(oneOfEach([...fights, ...told.filter(({ moment }) => moment !== "fight")]));
};

const momentOf = (story: ProcessedStoryEvent, foundSite: FoundSite): DayMoment => {
  const moment = MOMENTS[story.story as ReadableStory] ?? "rest";
  return happened(story, foundSite) ? moment : "rest";
};

const happened = (story: ProcessedStoryEvent, foundSite: FoundSite): boolean => {
  if (story.story === "BattleEvent") return isWon(story);
  if (story.story === "ExplorationReward") return foundSite(story);
  if (story.story === "BuildingPlacementStory") return story.storyPayload.change === "Created";
  return true;
};

const isWon = ({ storyPayload }: ProcessedStoryEvent): boolean => {
  const { army, guard } = battleRecordOf(storyPayload);
  return fightVerdict({ army: army.after, guard: guard.after }) === "victory";
};

const foeBeaten = ({ story, storyPayload, entity_id }: ProcessedStoryEvent, stories: readonly ProcessedStoryEvent[]) =>
  story === "BattleEvent"
    ? battleRecordOf(storyPayload).guard.before
    : (guardBeatenAt(story === "SitePayout" ? storyPayload.site_id : entity_id, stories) ?? 0);

const oneOfEach = (stories: readonly DayStory[]): DayStory[] => {
  const kindOf = ({ moment, story }: DayStory) => (moment === "rest" ? story.story : moment);
  return stories.filter((story, index) => stories.findIndex((other) => kindOf(other) === kindOf(story)) === index);
};

const inDayOrder = <Line extends { moment: DayMoment }>(lines: readonly Line[]): Line[] =>
  lines.toSorted((a, b) => DAY_ORDER.indexOf(a.moment) - DAY_ORDER.indexOf(b.moment)).slice(0, DAY_LINES);

interface DayBests {
  level: number | null;
  questDone: QuestId | null;
  gone: ArmiesGone | null;
}

export const levelReached = (stories: readonly ProcessedStoryEvent[]): number | null => {
  const levels = stories.flatMap(({ story, storyPayload }) =>
    story === UPGRADE ? [Number(storyPayload.new_level)] : [],
  );
  return levels.length > 0 ? Math.max(...levels) : null;
};

interface DayMomentLine {
  moment: DayMoment;
  line: DayLine;
}

export const dayLinesOf = (told: readonly DayMomentLine[], { level, questDone, gone }: DayBests): DayLine[] => {
  const bests: DayMomentLine[] = [
    ...(level === null ? [] : [{ moment: "rank" as const, line: castleLine(level) }]),
    ...(gone === null ? [] : [{ moment: "armies" as const, line: armiesLine(gone) }]),
    ...(questDone === null ? [] : [{ moment: "quest" as const, line: questLine(questDone) }]),
  ];
  return inDayOrder([...bests, ...told]).map(({ line }) => line);
};

const youDid = (did: string): ToldPart[] => [{ name: words.you, aspect: null, mine: true }, ` ${did}`];

const castleLine = (level: number): DayBestLine => ({
  best: "castle",
  pictureUrl: courtIcon(realmMeaning(level)),
  parts: youDid(words.dayDone.upgradedTo(rankName(level))),
});

const questLine = (quest: QuestId): DayBestLine => ({
  best: "quest",
  pictureUrl: dayQuestFace(quest).iconUrl,
  parts: youDid(words.dayDone.finishedQuest),
});

const armiesLine = ({ armies, troops, category }: ArmiesGone): DayBestLine => ({
  best: "armies",
  pictureUrl: courtIcon(troopTypeMeaning(category)),
  parts: [words.dayDone.armiesGone(armies, troops)],
});
