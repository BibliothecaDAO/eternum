import { courtIcon } from "@/ui/features/frontier/frame/court-icons";
import { words } from "@/ui/design-system/kit/words";
import { nativeQuestConstants as quest } from "@bibliothecadao/eternum/game-client";
import { dailyQuests, type QuestId } from "@bibliothecadao/types";
import type { DayQuestFace } from "./quest-dock-view";

const QUEST_ICONS = {
  [quest.DEPLOY]: courtIcon("deploy"),
  [quest.MAP]: courtIcon("map"),
  [quest.HUNT]: courtIcon("beasts"),
  [quest.UPGRADE]: courtIcon("upgrade"),
} satisfies Record<QuestId, string>;

const questDetail = (id: QuestId): string | undefined =>
  id === quest.UPGRADE ? words.dayBanner.upgradeDetail(quest.UPGRADE_DAYS_BEFORE + 1) : undefined;

export function dayQuestFace(id: QuestId): DayQuestFace {
  const quest = dailyQuests.find((quest) => quest.id === id);
  if (!quest) throw new Error(`Missing quest ${id}`);
  return { iconUrl: QUEST_ICONS[id], name: quest.name, verb: quest.verb, unit: quest.unit, detail: questDetail(id) };
}
