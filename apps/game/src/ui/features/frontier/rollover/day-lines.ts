import type { ProcessedStoryEvent } from "@/hooks/store/use-story-events-store";
import { realmMeaning, troopMeaning } from "@/ui/design-system/domain-icon-meaning";
import { words } from "@/ui/design-system/kit/words";
import type { NativeRows } from "@bibliothecadao/eternum/game-client";
import { type QuestId, rankName, scaledToUnits } from "@bibliothecadao/types";

import { oneStoryPerAction } from "../../event-feed/event-stories";
import type { ToldPart, ToldStory } from "../../event-feed/told-stories";
import { dayQuestFace } from "../day/day-quest-face";
import type { DayBestLine, DayLine } from "./day-end-screen";

const DAY_LINES = 3;
const UPGRADE = "StructureLevelUpStory";

interface ArmiesGone {
  armies: number;
  troops: number;
  category: string;
  tier: string;
}

export const armiesGone = (ended: readonly Pick<NativeRows["ExplorerTroops"], "troops">[]): ArmiesGone | null => {
  const [largest] = ended.toSorted((a, b) => Number(b.troops.count - a.troops.count));
  if (!largest) return null;
  const { category, tier } = largest.troops;
  return {
    armies: ended.length,
    troops: ended.reduce((total, { troops }) => total + Math.floor(scaledToUnits(troops.count)), 0),
    category,
    tier,
  };
};

export const plainStoriesOf = (stories: readonly ProcessedStoryEvent[]): ProcessedStoryEvent[] =>
  oneKindEach(oneStoryPerAction(stories.filter(({ story }) => story !== UPGRADE)).reverse()).slice(0, DAY_LINES);

const oneKindEach = (stories: readonly ProcessedStoryEvent[]): ProcessedStoryEvent[] =>
  stories.filter((story, index) => stories.findIndex((other) => other.story === story.story) === index);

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

export const dayLinesOf = (told: readonly ToldStory[], { level, questDone, gone }: DayBests): DayLine[] => {
  const plain = [...told];
  const bests = [
    level === null ? null : castleLine(level),
    questDone === null ? null : questLine(questDone),
    gone === null ? null : armiesLine(gone),
  ];
  return bests.flatMap((best) => best ?? plain.shift() ?? []);
};

const youDid = (did: string): ToldPart[] => [{ name: words.you, aspect: null, mine: true }, ` ${did}`];

const castleLine = (level: number): DayBestLine => ({
  best: "castle",
  icon: realmMeaning(level),
  parts: youDid(words.dayDone.upgradedTo(rankName(level))),
});

const questLine = (quest: QuestId): DayBestLine => ({
  best: "quest",
  icon: dayQuestFace(quest).icon,
  parts: youDid(words.dayDone.finishedQuest),
});

const armiesLine = ({ armies, troops, category, tier }: ArmiesGone): DayBestLine => ({
  best: "armies",
  icon: troopMeaning({ category, tier }),
  parts: [words.dayDone.armiesGone(armies, troops)],
});
